/**
 * Proposta e contrato por arquivo (03/12/2026; `src/lib/crm/documentos-por-arquivo.ts`).
 *
 * GET  ?tipo=proposta|contrato — versões do documento do lead (subidas e geradas).
 * POST { tipo, action: "create-upload-url", filename } — URL assinada para o navegador subir
 *      o arquivo direto ao bucket `generated-documents` (a função da Vercel aceita ~4,5 MB).
 * POST { tipo, action: "confirm", storagePath, originalFilename } — confere o objeto e grava a
 *      nova versão (`document_versions`), que satisfaz as travas "proposta gerada" e
 *      "contrato gerado".
 *
 * Proposta: admin/comercial (`proposal.manage`) em Elaboração da Proposta ou Proposta Enviada.
 * Contrato: quem conclui a revisão (`contract.review.update`: admin, comercial, Societário e
 * Contratos, designado) em Elaboração do Contrato ou Contrato Elaborado.
 */
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { evaluateLeadAction } from "@/lib/auth/crm-access-policy";
import { forbiddenResponse, requireCrmActorApi } from "@/lib/auth/crm-actor";
import {
  documentoArquivoBloqueio,
  limparEnviosAbandonados,
  listDocumentoArquivoVersoes,
  registrarVersaoArquivo,
} from "@/lib/crm/documento-arquivo-server";
import {
  DOCUMENTO_ARQUIVO_FORMATO_ERRO,
  DOCUMENTO_ARQUIVO_MAX_BYTES,
  DOCUMENTO_ARQUIVO_TIPOS_MIME,
  documentoArquivoExtensao,
  documentoArquivoPasta,
  isDocumentUploadMode,
  type DocumentoArquivoTipo,
} from "@/lib/crm/documentos-por-arquivo";
import { GENERATED_DOCUMENTS_BUCKET } from "@/lib/crm/generated-document-storage";
import { notifyAudience } from "@/lib/crm/notifications/crm-notify";
import { recordLeadActivityEvent } from "@/lib/crm/record-lead-activity";
import { internalErrorResponse, logServerError } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { OpportunityStage } from "@/modules/crm/domain/entities";

export const maxDuration = 60;

const STAGES_BY_TIPO: Record<DocumentoArquivoTipo, ReadonlySet<OpportunityStage>> = {
  proposta: new Set<OpportunityStage>(["confeccao_proposta", "proposta_enviada"]),
  contrato: new Set<OpportunityStage>(["confeccao_contrato", "contrato_elaborado"]),
};

const STAGE_ERROR: Record<DocumentoArquivoTipo, string> = {
  proposta: "A proposta é anexada em Elaboração da Proposta (ou Proposta Enviada).",
  contrato: "O contrato é anexado em Elaboração do Contrato (ou Contrato Elaborado, antes do envio).",
};

const tipoSchema = z.enum(["proposta", "contrato"]);

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create-upload-url"),
    tipo: tipoSchema,
    filename: z.string().trim().min(1, "Informe o nome do arquivo.").max(240),
  }),
  z.object({
    action: z.literal("confirm"),
    tipo: tipoSchema,
    storagePath: z.string().trim().min(1),
    originalFilename: z.string().trim().min(1, "Informe o nome do arquivo.").max(240),
  }),
]);

type SupabaseAdmin = ReturnType<typeof createSupabaseAdminClient>;

async function loadLead(supabase: SupabaseAdmin, oportunidadeId: string) {
  const { data, error } = await supabase
    .from("oportunidades")
    .select("id, etapa, solicitante_nome")
    .eq("id", oportunidadeId)
    .maybeSingle();
  if (error) throw error;
  return data as { id: string; etapa: OpportunityStage; solicitante_nome: string | null } | null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCrmActorApi();
    if (!auth.ok) return auth.response;
    const tipo = tipoSchema.safeParse(request.nextUrl.searchParams.get("tipo"));
    if (!tipo.success) return NextResponse.json({ ok: false, error: "Tipo de documento inválido." }, { status: 400 });

    const { id: rawId } = await params;
    const oportunidadeId = decodeURIComponent(rawId);
    const supabase = createSupabaseAdminClient();
    const lead = await loadLead(supabase, oportunidadeId);
    if (!lead) return NextResponse.json({ ok: false, error: "Negociação não encontrada." }, { status: 404 });

    const versions = await listDocumentoArquivoVersoes(supabase, oportunidadeId, tipo.data);
    return NextResponse.json({ ok: true, versions });
  } catch (error) {
    return internalErrorResponse("documento-arquivo/get", error, "Não foi possível carregar os arquivos.");
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCrmActorApi();
    if (!auth.ok) return auth.response;

    if (!isDocumentUploadMode()) {
      return NextResponse.json(
        { ok: false, error: "Os montadores de proposta e contrato estão ativos: gere o documento pelo editor." },
        { status: 409 },
      );
    }

    const parsed = postSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Pedido inválido." },
        { status: 400 },
      );
    }
    const body = parsed.data;
    const { id: rawId } = await params;
    const oportunidadeId = decodeURIComponent(rawId);
    const supabase = createSupabaseAdminClient();

    const lead = await loadLead(supabase, oportunidadeId);
    if (!lead) return NextResponse.json({ ok: false, error: "Negociação não encontrada." }, { status: 404 });

    // Permissão
    let reviewTask: { id: string; status: string; assigned_to: string | null; created_by: string | null } | null = null;
    if (body.tipo === "proposta") {
      const decision = evaluateLeadAction(auth.actor, { action: "proposal.manage" });
      if (!decision.allowed) return forbiddenResponse(decision);
    } else {
      const { data: task, error: taskError } = await supabase
        .from("contract_review_tasks")
        .select("id, status, assigned_to, created_by")
        .eq("oportunidade_id", oportunidadeId)
        .maybeSingle();
      if (taskError) throw taskError;
      reviewTask = task;
      const decision = evaluateLeadAction(auth.actor, {
        action: "contract.review.update",
        assignedToAppUserId: task?.assigned_to ?? null,
      });
      if (!decision.allowed) return forbiddenResponse(decision);
    }

    if (!STAGES_BY_TIPO[body.tipo].has(lead.etapa)) {
      return NextResponse.json({ ok: false, error: STAGE_ERROR[body.tipo] }, { status: 422 });
    }
    const bloqueio = await documentoArquivoBloqueio(supabase, oportunidadeId);
    if (bloqueio) return NextResponse.json({ ok: false, error: bloqueio }, { status: 422 });

    const pasta = documentoArquivoPasta(body.tipo, oportunidadeId);

    if (body.action === "create-upload-url") {
      const ext = documentoArquivoExtensao(body.filename);
      if (!ext) return NextResponse.json({ ok: false, error: DOCUMENTO_ARQUIVO_FORMATO_ERRO }, { status: 422 });
      const storagePath = `${pasta}envio-${randomUUID()}${ext}`;
      const { data: signed, error: signError } = await supabase.storage
        .from(GENERATED_DOCUMENTS_BUCKET)
        .createSignedUploadUrl(storagePath);
      if (signError || !signed) {
        logServerError("documento-arquivo/sign", signError, { oportunidadeId });
        return NextResponse.json({ ok: false, error: "Não foi possível preparar o envio do arquivo." }, { status: 500 });
      }
      return NextResponse.json({
        ok: true,
        token: signed.token,
        storagePath,
        contentType: DOCUMENTO_ARQUIVO_TIPOS_MIME[ext],
      });
    }

    // confirm
    const ext = documentoArquivoExtensao(body.originalFilename);
    if (!ext) return NextResponse.json({ ok: false, error: DOCUMENTO_ARQUIVO_FORMATO_ERRO }, { status: 422 });
    const fileName = body.storagePath.slice(pasta.length);
    if (
      !body.storagePath.startsWith(`${pasta}envio-`) ||
      fileName.includes("/") ||
      !body.storagePath.toLowerCase().endsWith(ext)
    ) {
      return NextResponse.json({ ok: false, error: "Caminho do arquivo inválido." }, { status: 400 });
    }

    const { data: info, error: infoError } = await supabase.storage
      .from(GENERATED_DOCUMENTS_BUCKET)
      .info(body.storagePath);
    if (infoError || !info) {
      return NextResponse.json(
        { ok: false, error: "O arquivo não chegou ao Storage. Tente enviar de novo." },
        { status: 422 },
      );
    }
    const byteSize = Number(info.size ?? 0);
    if (byteSize <= 0 || byteSize > DOCUMENTO_ARQUIVO_MAX_BYTES) {
      await supabase.storage.from(GENERATED_DOCUMENTS_BUCKET).remove([body.storagePath]);
      return NextResponse.json(
        {
          ok: false,
          error: byteSize <= 0 ? "O arquivo está vazio." : "Arquivo muito grande (máx. 25 MB).",
        },
        { status: 422 },
      );
    }

    let registered: Awaited<ReturnType<typeof registrarVersaoArquivo>>;
    try {
      registered = await registrarVersaoArquivo({
        supabase,
        oportunidadeId,
        tipo: body.tipo,
        storagePath: body.storagePath,
        originalFilename: body.originalFilename,
        byteSize,
        appUserId: auth.profile.id,
        appUserName: auth.profile.full_name ?? null,
      });
    } catch (error) {
      // A versão não foi gravada: o arquivo enviado não fica perdido no Storage.
      await supabase.storage.from(GENERATED_DOCUMENTS_BUCKET).remove([body.storagePath]);
      throw error;
    }
    await limparEnviosAbandonados(supabase, pasta, body.storagePath).catch(() => undefined);

    const isProposta = body.tipo === "proposta";
    await recordLeadActivityEvent(supabase, {
      oportunidadeId,
      kind: isProposta ? "proposta_arquivo_enviado" : "contrato_arquivo_enviado",
      title: isProposta ? "Arquivo da proposta anexado" : "Arquivo do contrato anexado",
      detail: `v${registered.versionNumber} · ${body.originalFilename}`,
      etapa: lead.etapa,
      actorAppUserId: auth.profile.id,
      sourceId: `arquivo:${registered.versionId}`,
      metadata: { version_id: registered.versionId, filename: body.originalFilename },
    });

    if (!isProposta && reviewTask?.status === "concluido") {
      // Contrato já marcado como pronto: a versão nova volta para conferência. O envio à
      // D4Sign só libera quando a equipe marcar como pronto de novo (manda a versão conferida).
      const { error: reopenError } = await supabase
        .from("contract_review_tasks")
        .update({ status: "em_revisao", concluido_em: null, approved_by: null, document_version_id: null })
        .eq("id", reviewTask.id);
      if (reopenError) logServerError("documento-arquivo/reopen", reopenError, { oportunidadeId });
    }

    if (!isProposta) {
      // Quem pediu o contrato e o responsável do lead ficam sabendo que o arquivo chegou.
      try {
        await notifyAudience(
          supabase,
          { leadOwnerOf: oportunidadeId, appUserIds: [reviewTask?.created_by] },
          {
            tipo: "contrato_arquivo_enviado",
            title: "Contrato anexado pela equipe de contratos",
            preview: `${lead.solicitante_nome ?? "Lead"} · ${body.originalFilename}`,
            path: `/crm/leads/${encodeURIComponent(oportunidadeId)}?tab=contract`,
            idempotencyKey: `contrato-arquivo:${registered.versionId}`,
          },
          { email: false },
        );
      } catch (error) {
        logServerError("documento-arquivo/notify", error, { oportunidadeId });
      }
    }

    return NextResponse.json({
      ok: true,
      version: {
        id: registered.versionId,
        version_number: registered.versionNumber,
        generated_file_path: registered.filePath,
        generated_at: registered.snapshot.uploadedAt,
        file_available: true,
        upload: registered.snapshot,
      },
    });
  } catch (error) {
    return internalErrorResponse("documento-arquivo/post", error, "Não foi possível anexar o arquivo.");
  }
}
