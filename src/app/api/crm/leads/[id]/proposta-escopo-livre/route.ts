/**
 * POST { area, textoLivre, investimentoLivre } — grava o escopo de UMA área em texto livre
 * (proposta por arquivo, 03/12/2026) em `cp_escopo_detalhe_json`.
 *
 * O JSON é lido no servidor na hora e só a área pedida muda: duas pessoas salvando áreas
 * diferentes ao mesmo tempo não apagam o texto uma da outra (o editor antigo mandava o JSON
 * inteiro montado na tela). A gravação passa por `patchLeadDetail`, que confere a permissão
 * (quem tem área no perfil só grava a própria) e marca a área como preenchida.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireCrmActorApi } from "@/lib/auth/crm-actor";
import { appUserAreaMatchesScopeKey, appUserAreaToEscopoJsonKey } from "@/lib/crm/area-keys-alignment";
import { documentoArquivoBloqueio } from "@/lib/crm/documento-arquivo-server";
import { patchLeadDetail } from "@/lib/crm/patch-lead-detail";
import { valueJsonToDisplayString } from "@/lib/crm/pipeline-field-values";
import { getEscopoEntriesForArea } from "@/lib/crm/proposta-escopo-entry";
import { parseEscopoJsonWithMeta, stringifyEscopoJsonWithMeta } from "@/lib/crm/proposta-escopo-json";
import { applyTextoLivreToArea } from "@/lib/crm/proposta-escopo-livre";
import { internalErrorResponse } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const bodySchema = z.object({
  area: z.string().trim().min(1, "Informe a área.").max(120),
  textoLivre: z.string().max(20_000),
  investimentoLivre: z.string().max(5_000),
});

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

    const { data: op, error: opError } = await supabase
      .from("oportunidades")
      .select("id, etapa")
      .eq("id", oportunidadeId)
      .maybeSingle();
    if (opError) throw opError;
    if (!op) return NextResponse.json({ ok: false, error: "Negociação não encontrada." }, { status: 404 });
    if (op.etapa !== "confeccao_proposta") {
      return NextResponse.json(
        { ok: false, error: "O escopo é escrito em Elaboração da Proposta." },
        { status: 422 },
      );
    }
    const bloqueio = await documentoArquivoBloqueio(supabase, oportunidadeId);
    if (bloqueio) return NextResponse.json({ ok: false, error: bloqueio }, { status: 422 });

    const { data: def, error: defError } = await supabase
      .from("field_definitions")
      .select("id")
      .eq("entity_name", "oportunidade")
      .eq("field_code", "cp_escopo_detalhe_json")
      .order("is_active", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (defError) throw defError;
    if (!def) {
      return NextResponse.json({ ok: false, error: "Campo do escopo não configurado." }, { status: 500 });
    }

    const { data: fv, error: fvError } = await supabase
      .from("field_values")
      .select("value_json")
      .eq("entity_name", "oportunidade")
      .eq("entity_record_id", oportunidadeId)
      .eq("field_definition_id", def.id)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (fvError) throw fvError;
    const currentRaw =
      fv?.value_json && typeof fv.value_json === "object"
        ? JSON.stringify(fv.value_json)
        : valueJsonToDisplayString(fv?.value_json);

    const current = parseEscopoJsonWithMeta(currentRaw);
    const area = parsed.data.area;
    const nextEscopo = applyTextoLivreToArea(current.escopo, area, {
      textoLivre: parsed.data.textoLivre,
      investimentoLivre: parsed.data.investimentoLivre,
    });

    // Quem tem área no perfil (exceto admin) manda só a própria área; o PATCH junta com o resto.
    const viewerArea = (auth.profile.area ?? "").trim();
    const restrita = auth.profile.role !== "admin" && Boolean(viewerArea);
    if (restrita && !appUserAreaMatchesScopeKey(viewerArea, area)) {
      return NextResponse.json({ ok: false, error: "Só pode alterar o escopo da sua área." }, { status: 403 });
    }
    const value = restrita
      ? JSON.stringify({ [appUserAreaToEscopoJsonKey(viewerArea)]: getEscopoEntriesForArea(nextEscopo, area) })
      : stringifyEscopoJsonWithMeta(nextEscopo, current.investimentoDocumento);

    const result = await patchLeadDetail(
      supabase,
      oportunidadeId,
      { pipelineField: { fieldDefinitionId: def.id, value } },
      {
        viewer: {
          authUserId: auth.user.id,
          appUserId: auth.profile.id,
          role: auth.profile.role,
          appArea: auth.profile.area,
        },
      },
    );
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status ?? 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return internalErrorResponse("proposta-escopo-livre", error, "Não foi possível salvar o escopo da área.");
  }
}
