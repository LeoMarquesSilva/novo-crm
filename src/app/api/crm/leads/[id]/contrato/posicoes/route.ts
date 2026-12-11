/**
 * Posições de assinatura e rubrica sobre o contrato anexado.
 *
 * GET — o arquivo que vai para a D4Sign, quem pode assinar e as posições já marcadas.
 * PUT — grava as posições da versão atual (`{ versionId, pins }`; lista vazia apaga).
 *
 * Marca quem envia o contrato (`contract.send`) ou quem cuida da conferência dele
 * (`contract.review.update`). Nada aqui chama a D4Sign: os pins vão no envio.
 */
import { NextRequest, NextResponse } from "next/server";

import { forbiddenResponse, requireCrmActorApi } from "@/lib/auth/crm-actor";
import { evaluateLeadAction, type CrmActor } from "@/lib/auth/crm-access-policy";
import { posicoesDaVersaoSchema } from "@/lib/crm/contrato-posicoes/posicoes";
import { gravarPosicoes, loadArquivoDasPosicoes, loadPosicoesView } from "@/lib/crm/contrato-posicoes/posicoes-server";
import { documentoArquivoBloqueio } from "@/lib/crm/documento-arquivo-server";
import { internalErrorResponse } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type SupabaseAdmin = ReturnType<typeof createSupabaseAdminClient>;

async function podeMarcar(supabase: SupabaseAdmin, actor: CrmActor, oportunidadeId: string) {
  const envio = evaluateLeadAction(actor, { action: "contract.send" });
  if (envio.allowed) return envio;
  const { data } = await supabase
    .from("contract_review_tasks")
    .select("assigned_to")
    .eq("oportunidade_id", oportunidadeId)
    .maybeSingle();
  return evaluateLeadAction(actor, { action: "contract.review.update", assignedToAppUserId: data?.assigned_to ?? null });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCrmActorApi();
    if (!auth.ok) return auth.response;
    const oportunidadeId = decodeURIComponent((await params).id);
    const supabase = createSupabaseAdminClient();
    const decision = await podeMarcar(supabase, auth.actor, oportunidadeId);
    if (!decision.allowed) return forbiddenResponse(decision);
    const view = await loadPosicoesView(supabase, oportunidadeId);
    if (!view) return NextResponse.json({ ok: false, error: "Negociação não encontrada." }, { status: 404 });
    return NextResponse.json({ ok: true, data: view });
  } catch (error) {
    return internalErrorResponse("contrato/posicoes/get", error, "Não foi possível carregar as posições de assinatura.");
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCrmActorApi();
    if (!auth.ok) return auth.response;
    const oportunidadeId = decodeURIComponent((await params).id);
    const supabase = createSupabaseAdminClient();
    const decision = await podeMarcar(supabase, auth.actor, oportunidadeId);
    if (!decision.allowed) return forbiddenResponse(decision);

    const parsed = posicoesDaVersaoSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Posições inválidas." },
        { status: 400 },
      );
    }

    const bloqueio = await documentoArquivoBloqueio(supabase, oportunidadeId);
    if (bloqueio) return NextResponse.json({ ok: false, error: bloqueio }, { status: 409 });

    const { instance, arquivo } = await loadArquivoDasPosicoes(supabase, oportunidadeId);
    if (!instance || !arquivo) {
      return NextResponse.json(
        { ok: false, error: "Anexe o arquivo do contrato antes de marcar as posições." },
        { status: 422 },
      );
    }
    if (parsed.data.versionId !== arquivo.versionId) {
      return NextResponse.json(
        {
          ok: false,
          error: "O arquivo do contrato mudou. Feche, atualize a tela e marque de novo.",
          code: "POSICOES_DESATUALIZADAS",
        },
        { status: 409 },
      );
    }
    if (!arquivo.pdf && parsed.data.pins.length > 0) {
      return NextResponse.json(
        { ok: false, error: "As posições só podem ser marcadas em um contrato em PDF." },
        { status: 422 },
      );
    }

    const gravadas = await gravarPosicoes(supabase, {
      instanceId: instance.id,
      versionId: parsed.data.versionId,
      pins: parsed.data.pins,
      appUserId: auth.profile.id,
    });
    return NextResponse.json({ ok: true, gravadas });
  } catch (error) {
    return internalErrorResponse("contrato/posicoes/put", error, "Não foi possível salvar as posições de assinatura.");
  }
}
