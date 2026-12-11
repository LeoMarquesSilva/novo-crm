/**
 * POST { versionId } — lê a proposta anexada (Word ou PDF) com a IA da importação de contratos,
 * grava a leitura na versão (`data_snapshot.aiReading`) e preenche os campos vazios do lead com o
 * que ela trouxe (objeto, tributação, 1º vencimento, honorários do pedido do contrato, áreas). A tela
 * chama logo depois de anexar e no "Ler de novo". Quem anexa a proposta (`proposal.manage`) pode pedir.
 * Lead só de consulta (RD sem conversão, perdido) é lido mas não preenchido.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { evaluateLeadAction } from "@/lib/auth/crm-access-policy";
import { forbiddenResponse, requireCrmActorApi } from "@/lib/auth/crm-actor";
import { lerPropostaAnexada } from "@/lib/crm/contrato-arquivo/leitura-ia";
import { documentoArquivoBloqueio } from "@/lib/crm/documento-arquivo-server";
import { preencherComLeituraDaProposta } from "@/lib/crm/proposta-arquivo/preencher-server";
import { internalErrorResponse, logServerError } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Texto + IA (prazo de 90 s na IA) + gravação dos campos.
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
    const decision = evaluateLeadAction(auth.actor, { action: "proposal.manage" });
    if (!decision.allowed) return forbiddenResponse(decision);

    const { id: rawId } = await params;
    const oportunidadeId = decodeURIComponent(rawId);
    const supabase = createSupabaseAdminClient();

    const leitura = await lerPropostaAnexada(supabase, { oportunidadeId, versionId: parsed.data.versionId });

    let preenchimento = { preenchidos: [] as string[], mantidos: [] as string[] };
    if (leitura.status === "read" && leitura.extraction) {
      const bloqueio = await documentoArquivoBloqueio(supabase, oportunidadeId);
      if (!bloqueio) {
        try {
          preenchimento = await preencherComLeituraDaProposta(supabase, {
            oportunidadeId,
            extraction: leitura.extraction,
            detalhes: leitura.detalhesProposta ?? null,
            viewer: {
              authUserId: auth.user.id,
              appUserId: auth.profile.id,
              role: auth.profile.role,
              appArea: auth.profile.area ?? null,
            },
          });
        } catch (error) {
          // A leitura fica gravada; o preenchimento pode ser refeito no "Ler de novo".
          logServerError("proposta/leitura-ia/preencher", error, { oportunidadeId });
        }
      }
    }

    return NextResponse.json({ ok: true, leitura, ...preenchimento });
  } catch (error) {
    return internalErrorResponse("proposta/leitura-ia", error, "Não foi possível ler a proposta.");
  }
}
