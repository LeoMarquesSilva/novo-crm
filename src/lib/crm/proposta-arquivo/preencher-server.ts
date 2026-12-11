import type { ContractImportExtraction } from "@/lib/contract-import/schemas";
import { patchLeadDetail, type PatchViewerContext } from "@/lib/crm/patch-lead-detail";
import { valueJsonToDisplayString } from "@/lib/crm/pipeline-field-values";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { camposDaLeituraDaProposta } from "./dados-da-leitura";
import type { DetalhesProposta } from "./detalhes-proposta";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type ResultadoDoPreenchimento = {
  /** Rótulos dos campos que a leitura preencheu agora. */
  preenchidos: string[];
  /** Rótulos dos campos que já tinham valor (ficaram como estavam). */
  mantidos: string[];
};

/**
 * Grava nos campos do lead o que a IA leu da proposta (09/12/2026), **só onde o campo está vazio**:
 * o que alguém digitou à mão nunca é trocado. Passa por `patchLeadDetail` (mesma validação, e o
 * histórico do lead mostra quem anexou). Campo que não existe no banco fica de fora.
 */
export async function preencherComLeituraDaProposta(
  supabase: AdminClient,
  params: {
    oportunidadeId: string;
    extraction: ContractImportExtraction;
    detalhes?: DetalhesProposta | null;
    viewer: PatchViewerContext;
  },
): Promise<ResultadoDoPreenchimento> {
  const campos = camposDaLeituraDaProposta(params.extraction, params.detalhes);
  const resultado: ResultadoDoPreenchimento = { preenchidos: [], mantidos: [] };
  if (campos.length === 0) return resultado;

  const { data: defs, error: defsError } = await supabase
    .from("field_definitions")
    .select("id, field_code")
    .eq("entity_name", "oportunidade")
    .in(
      "field_code",
      campos.map((campo) => campo.code),
    );
  if (defsError) throw defsError;
  const defIdPorCode = new Map((defs ?? []).map((def) => [def.field_code as string, def.id as string]));
  const defIds = [...defIdPorCode.values()];
  if (defIds.length === 0) return resultado;

  const { data: valores, error: valoresError } = await supabase
    .from("field_values")
    .select("field_definition_id, value_json, updated_at")
    .eq("entity_name", "oportunidade")
    .eq("entity_record_id", params.oportunidadeId)
    .in("field_definition_id", defIds)
    .order("updated_at", { ascending: false, nullsFirst: false });
  if (valoresError) throw valoresError;
  const atualPorDef = new Map<string, string>();
  for (const linha of valores ?? []) {
    const id = linha.field_definition_id as string;
    if (!atualPorDef.has(id)) atualPorDef.set(id, valueJsonToDisplayString(linha.value_json).trim());
  }

  for (const campo of campos) {
    const defId = defIdPorCode.get(campo.code);
    if (!defId) continue;
    if (atualPorDef.get(defId)) {
      resultado.mantidos.push(campo.rotulo);
      continue;
    }
    const gravado = await patchLeadDetail(
      supabase,
      params.oportunidadeId,
      { pipelineField: { fieldDefinitionId: defId, value: campo.valor } },
      { viewer: params.viewer },
    );
    if (gravado.ok) resultado.preenchidos.push(campo.rotulo);
  }
  return resultado;
}
