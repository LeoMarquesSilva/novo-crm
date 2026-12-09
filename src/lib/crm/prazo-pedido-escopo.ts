import type { SupabaseClient } from "@supabase/supabase-js";
import { saoPauloDateYmd } from "@/lib/format-datetime";

/** Prazo usado quando a data limite falta ou já passou (o que valia para todos antes de 09/12/2026). */
export const PRAZO_ESCOPO_HORAS_PADRAO = 72;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Prazo do pedido de escopo às áreas (`proposta_escopo_solicitacao.prazo_ate`). Até 09/12/2026 era sempre
 * 72 h depois do envio e a "Data limite de preenchimento" (`cp_prazo_entrega`), obrigatória na janela
 * Reunião → Elaboração da Proposta, não era usada. Agora vale a data limite, até o fim do dia em Brasília
 * (23:59:59, UTC−3; o Brasil não tem horário de verão desde 2019). Sem data, com data inválida ou já
 * passada, ficam as 72 h.
 */
export function prazoDoPedidoDeEscopo(dataLimite: string | null | undefined, agora: Date = new Date()): string {
  const ymd = (dataLimite ?? "").trim().slice(0, 10);
  if (YMD.test(ymd) && ymd >= saoPauloDateYmd(agora)) {
    const fimDoDia = new Date(`${ymd}T23:59:59.000-03:00`);
    if (!Number.isNaN(fimDoDia.getTime())) return fimDoDia.toISOString();
  }
  return new Date(agora.getTime() + PRAZO_ESCOPO_HORAS_PADRAO * 60 * 60 * 1000).toISOString();
}

/** Data limite gravada no lead (`cp_prazo_entrega`, `yyyy-mm-dd`), ou `null`. Falha de leitura vira `null`. */
export async function lerDataLimiteDoEscopo(supabase: SupabaseClient, oportunidadeId: string): Promise<string | null> {
  try {
    const { data: def } = await supabase
      .from("field_definitions")
      .select("id")
      .eq("entity_name", "oportunidade")
      .eq("field_code", "cp_prazo_entrega")
      .limit(1)
      .maybeSingle();
    if (!def?.id) return null;
    const { data: rows } = await supabase
      .from("field_values")
      .select("value_json")
      .eq("entity_name", "oportunidade")
      .eq("entity_record_id", oportunidadeId)
      .eq("field_definition_id", def.id)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .limit(1);
    const valor = rows?.[0]?.value_json;
    const texto = typeof valor === "string" ? valor : valor == null ? "" : String(valor);
    const ymd = texto.trim().slice(0, 10);
    return YMD.test(ymd) ? ymd : null;
  } catch {
    return null;
  }
}
