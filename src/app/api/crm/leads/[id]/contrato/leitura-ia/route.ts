/**
 * POST { versionId } — lê o contrato anexado (Word ou PDF) com a IA da importação de contratos
 * e grava o resultado na versão (`data_snapshot.aiReading`). A tela chama logo depois de anexar
 * e no botão "Ler de novo". Quem anexa o contrato pode pedir a leitura.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { evaluateLeadAction } from "@/lib/auth/crm-access-policy";
import { forbiddenResponse, requireCrmActorApi } from "@/lib/auth/crm-actor";
import { lerContratoAnexado } from "@/lib/crm/contrato-arquivo/leitura-ia";
import { internalErrorResponse } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Texto + IA (prazo de 90 s na IA).
export const maxDuration = 180;

const bodySchema = z.object({ versionId: z.string().uuid("Versão inválida.") });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCrmActorApi();
    if (!auth.ok) return auth.response;

    const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message ?? "Pedido inválido." }, { status: 400 });
    }
    const { id: rawId } = await params;
    const oportunidadeId = decodeURIComponent(rawId);
    const supabase = createSupabaseAdminClient();

    const { data: task } = await supabase
      .from("contract_review_tasks")
      .select("assigned_to")
      .eq("oportunidade_id", oportunidadeId)
      .maybeSingle();
    const decision = evaluateLeadAction(auth.actor, {
      action: "contract.review.update",
      assignedToAppUserId: task?.assigned_to ?? null,
    });
    if (!decision.allowed) return forbiddenResponse(decision);

    const leitura = await lerContratoAnexado(supabase, { oportunidadeId, versionId: parsed.data.versionId });
    return NextResponse.json({ ok: true, leitura });
  } catch (error) {
    return internalErrorResponse("contrato/leitura-ia", error, "Não foi possível ler o contrato.");
  }
}
