import type { PropostaEscopoDetalhe, PropostaEscopoDetalheEntry } from "@/data/proposta-tipos-catalog";
import { normalizePracticeAreaKey } from "@/lib/crm/area-keys-alignment";
import { getEscopoEntriesForArea, isEscopoEntryLivre } from "@/lib/crm/proposta-escopo-entry";
import { createEscopoEntryId, parseAreasList, parseEscopoJson } from "@/lib/crm/proposta-escopo-json";

/** Escopo e honorários de uma área escritos em texto livre (proposta por arquivo, 03/12/2026). */
export type AreaTextoLivre = { textoLivre: string; investimentoLivre: string };

/** Texto livre da área: o bloco escrito à mão (ou vazio). */
export function textoLivreDaArea(entries: PropostaEscopoDetalheEntry[]): AreaTextoLivre {
  const livre = entries.find((e) => isEscopoEntryLivre(e)) ?? entries.find((e) => !e.tipoId?.trim()) ?? null;
  return {
    textoLivre: livre?.textoLivre ?? "",
    investimentoLivre: livre?.investimentoLivre ?? "",
  };
}

/** Blocos da área montados pelo catálogo (tipo/subtipo). */
export function catalogEntriesCount(entries: PropostaEscopoDetalheEntry[]): number {
  return entries.filter((e) => e.tipoId?.trim() || e.subtipoId?.trim()).length;
}

/**
 * A área passa a ter um único bloco em texto livre. Blocos do catálogo saem: com o editor
 * inativo ninguém mais os completa, e um bloco do catálogo incompleto impediria a área de
 * contar como preenchida.
 */
export function applyTextoLivreToArea(
  escopo: PropostaEscopoDetalhe,
  area: string,
  texto: AreaTextoLivre,
): PropostaEscopoDetalhe {
  const entries = getEscopoEntriesForArea(escopo, area);
  const keepId = entries.find((e) => isEscopoEntryLivre(e))?.id ?? entries[0]?.id ?? createEscopoEntryId();
  const entry: PropostaEscopoDetalheEntry = { id: keepId, tipoId: "", subtipoId: "" };
  if (texto.textoLivre.trim()) entry.textoLivre = texto.textoLivre;
  if (texto.investimentoLivre.trim()) entry.investimentoLivre = texto.investimentoLivre;
  const canonical = normalizePracticeAreaKey(area);
  const next: PropostaEscopoDetalhe = {};
  for (const [key, value] of Object.entries(escopo)) {
    if (key === area || normalizePracticeAreaKey(key) === canonical) continue;
    next[key] = value;
  }
  next[area] = [entry];
  return next;
}

/** Escopo de cada área da proposta, na ordem das áreas escolhidas (para o pedido do contrato). */
export function areasTextoLivreDaProposta(params: {
  areasObjeto: string;
  escopoJson: string;
}): Array<{ area: string } & AreaTextoLivre & { blocosCatalogo: number }> {
  const escopo = parseEscopoJson(params.escopoJson);
  return parseAreasList(params.areasObjeto).map((area) => {
    const entries = getEscopoEntriesForArea(escopo, area);
    return { area, ...textoLivreDaArea(entries), blocosCatalogo: catalogEntriesCount(entries) };
  });
}
