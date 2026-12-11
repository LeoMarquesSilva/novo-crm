import type { ContractImportExtraction } from "@/lib/contract-import/schemas";
import { summarizeImportedComponents } from "@/lib/contract-import/summarize-extraction";
import { normalizePracticeAreaKey } from "@/lib/crm/area-keys-alignment";
import { CRM_PRACTICE_AREAS } from "@/lib/crm/crm-areas";
import { TRIBUTACAO_ENGLOBANDO, TRIBUTACAO_LIQUIDO } from "@/lib/crm/proposta-tributacao";
import type { DetalhesProposta } from "./detalhes-proposta";

/** Campo do lead que a leitura da proposta pode preencher. */
export type CampoDaLeitura = { code: string; rotulo: string; valor: string };

const YMD = /^\d{4}-\d{2}-\d{2}$/;

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLocaleLowerCase("pt-BR");

/** Área lida pela IA ("Cível", "civel", nome antigo) → área do CRM, ou `null`. */
function areaDoCrm(raw: string): string | null {
  const alvo = semAcento(normalizePracticeAreaKey(raw));
  return CRM_PRACTICE_AREAS.find((area) => semAcento(area) === alvo) ?? null;
}

/**
 * O que a IA leu da proposta anexada vira valor dos campos das etapas seguintes (09/12/2026): o
 * responsável não digita de novo e o pedido do contrato já sai preenchido. Puro: quem grava decide
 * não sobrescrever o que alguém já preencheu à mão.
 *
 * - objeto da proposta ← objeto com os serviços (leitura própria da proposta); sem ela, o objeto curto;
 * - tributação ← honorários com ou sem tributos;
 * - 1º vencimento ← primeiro faturamento lido;
 * - honorários e vencimentos do pedido do contrato (`cc_valores`) ← cobranças lidas, uma por linha;
 * - áreas da proposta ← áreas lidas e áreas dos serviços (só as áreas do CRM).
 */
export function camposDaLeituraDaProposta(
  extraction: ContractImportExtraction,
  detalhes?: DetalhesProposta | null,
): CampoDaLeitura[] {
  const campos: CampoDaLeitura[] = [];

  const objeto = detalhes?.objeto?.trim() || extraction.extras?.objectText?.trim();
  if (objeto) campos.push({ code: "cp_objeto_proposta", rotulo: "Objeto da proposta", valor: objeto });

  if (extraction.taxMode === "included") {
    campos.push({ code: "cp_tributacao", rotulo: "Tributação", valor: TRIBUTACAO_ENGLOBANDO });
  } else if (extraction.taxMode === "added") {
    campos.push({ code: "cp_tributacao", rotulo: "Tributação", valor: TRIBUTACAO_LIQUIDO });
  }

  const vencimento = extraction.firstInvoiceAt?.trim().slice(0, 10) ?? "";
  if (YMD.test(vencimento)) {
    campos.push({ code: "cp_primeiro_vencimento", rotulo: "1º vencimento", valor: vencimento });
  }

  const honorarios = summarizeImportedComponents(extraction).filter((linha) => linha.trim());
  if (honorarios.length) {
    campos.push({ code: "cc_valores", rotulo: "Honorários e vencimentos", valor: honorarios.join("\n") });
  }

  const areas = [
    ...new Set(
      [...extraction.areas.map((area) => area.areaKey ?? ""), ...(detalhes?.servicos ?? []).map((s) => s.area)]
        .map((area) => areaDoCrm(area))
        .filter((area): area is string => Boolean(area)),
    ),
  ];
  if (areas.length) campos.push({ code: "cp_areas_objeto", rotulo: "Áreas da proposta", valor: areas.join(", ") });

  return campos;
}
