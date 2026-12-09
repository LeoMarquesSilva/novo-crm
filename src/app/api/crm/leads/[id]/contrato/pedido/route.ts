/**
 * Contrato por arquivo (03/12/2026; `src/lib/crm/documentos-por-arquivo.ts`).
 *
 * GET  — aba Contrato: resumo da proposta para conferir, campos do pedido (com o que já foi
 *        gravado ou sugerido pela proposta), tarefa de revisão, arquivos do contrato anexados
 *        (com a leitura da IA) e permissões.
 * POST — pedido do contrato à equipe de contratos (`contract.review.request`: admin/comercial),
 *        em Elaboração do Contrato: grava os campos, o reajuste e o pedido, cria/atualiza a
 *        tarefa de revisão com o prazo e avisa Societário e Contratos.
 */
import { NextRequest, NextResponse } from "next/server";

import { forbiddenResponse, requireCrmActorApi } from "@/lib/auth/crm-actor";
import { evaluateLeadAction } from "@/lib/auth/crm-access-policy";
import { pedidoContratoSchema } from "@/lib/crm/contrato-arquivo/pedido";
import { enviarPedidoContrato, loadPedidoContratoView } from "@/lib/crm/contrato-arquivo/pedido-server";
import { isDocumentUploadMode } from "@/lib/crm/documentos-por-arquivo";
import { internalErrorResponse } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCrmActorApi();
    if (!auth.ok) return auth.response;
    const { id: rawId } = await params;
    const supabase = createSupabaseAdminClient();
    const view = await loadPedidoContratoView(supabase, {
      oportunidadeId: decodeURIComponent(rawId),
      actor: auth.actor,
      appUserId: auth.profile.id,
    });
    if (!view) return NextResponse.json({ ok: false, error: "Negociação não encontrada." }, { status: 404 });
    return NextResponse.json({ ok: true, data: view });
  } catch (error) {
    return internalErrorResponse("contrato/pedido/get", error, "Não foi possível carregar o contrato.");
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCrmActorApi();
    if (!auth.ok) return auth.response;
    const decision = evaluateLeadAction(auth.actor, { action: "contract.review.request" });
    if (!decision.allowed) return forbiddenResponse(decision);
    if (!isDocumentUploadMode()) {
      return NextResponse.json(
        { ok: false, error: "O montador do contrato está ativo: use o builder para pedir a revisão." },
        { status: 409 },
      );
    }

    const parsed = pedidoContratoSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Pedido inválido." },
        { status: 400 },
      );
    }

    const { id: rawId } = await params;
    const supabase = createSupabaseAdminClient();
    const result = await enviarPedidoContrato(supabase, {
      oportunidadeId: decodeURIComponent(rawId),
      input: parsed.data,
      viewer: {
        authUserId: auth.user.id,
        appUserId: auth.profile.id,
        role: auth.profile.role,
        appArea: auth.profile.area,
        nome: auth.profile.full_name ?? null,
      },
    });
    return NextResponse.json({ ok: true, data: result });
  } catch (error) {
    return internalErrorResponse("contrato/pedido/post", error, "Não foi possível enviar o pedido do contrato.");
  }
}
