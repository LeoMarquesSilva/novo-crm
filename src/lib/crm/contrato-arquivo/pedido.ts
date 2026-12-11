import { z } from "zod";

import { CONTRACT_ADJUSTMENT_INDICES, CONTRACT_ADJUSTMENT_PERIODS } from "@/lib/crm/contract-engine/adjustment";
import type { ContractAdjustmentIndex } from "@/lib/crm/contract-engine/types";
import type { ContractImportExtraction } from "@/lib/contract-import/schemas";

/**
 * Pedido do contrato à equipe de contratos (proposta/contrato por arquivo, 03/12/2026).
 *
 * Ao chegar em Elaboração do Contrato, o responsável confere os dados da proposta e preenche o
 * que a equipe de Societário e Contratos precisa para montar o Word. Os campos que já existem
 * no funil gravam nos mesmos códigos (`cc_*`, `cp_gestor_contrato`, `cp_primeiro_vencimento`),
 * que o resto do CRM já lê; o reajuste grava em `contract_adjustment` (mesma chave do montador),
 * e o resto em `document_instances.data_json.pedido_contrato` do contrato.
 */

/** Campo do funil ↔ chave do formulário do pedido. */
export const PEDIDO_CONTRATO_FIELD_CODES = {
  tipoInstrumento: "cc_tipo_instrumento",
  tipoPagamento: "cc_tipo_pagamento",
  valores: "cc_valores",
  objeto: "cc_objeto",
  prazo: "cc_prazo_revisao",
  gestorContratoId: "cp_gestor_contrato",
  primeiroVencimento: "cp_primeiro_vencimento",
} as const;

export type PedidoContratoFieldKey = keyof typeof PEDIDO_CONTRATO_FIELD_CODES;

const ymd = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida (dd/mm/aaaa).");

export const pedidoContratoSchema = z.object({
  tipoInstrumento: z.string().trim().min(1, "Escolha o tipo de instrumento.").max(200),
  tipoPagamento: z.string().trim().min(1, "Escolha o tipo de pagamento.").max(200),
  valores: z.string().trim().min(1, "Informe os honorários e o vencimento.").max(4000),
  objeto: z.string().trim().max(6000).default(""),
  gestorContratoId: z.string().trim().uuid("Gestor do contrato inválido.").nullable().default(null),
  primeiroVencimento: ymd.or(z.literal("")).default(""),
  reajusteIndice: z.enum(CONTRACT_ADJUSTMENT_INDICES as unknown as [ContractAdjustmentIndex, ...ContractAdjustmentIndex[]], {
    message: "Escolha o índice de reajuste (ou Sem reajuste).",
  }),
  reajustePeriodicidade: z.number().int().min(1).max(120).nullable().default(12),
  vigencia: z.string().trim().min(1, "Informe a vigência do contrato.").max(500),
  signatarioNome: z.string().trim().max(160).default(""),
  signatarioEmail: z.string().trim().email("E-mail de quem assina pelo cliente inválido.").or(z.literal("")).default(""),
  observacoes: z.string().trim().max(4000).default(""),
  prazo: ymd.refine((v) => v.length > 0, "Informe até quando a equipe de contratos deve entregar."),
});

export type PedidoContratoInput = z.infer<typeof pedidoContratoSchema>;

/** Parte do pedido que não tem campo no funil (`data_json.pedido_contrato`). */
export type PedidoContratoGravado = {
  vigencia: string;
  signatarioNome: string;
  signatarioEmail: string;
  observacoes: string;
  enviadoEm: string;
  enviadoPorAppUserId: string;
  enviadoPorNome: string | null;
  /**
   * Cópia do que foi enviado nos campos do funil: vale quando o campo não está configurado no
   * banco (a gravação em `field_values` pula campo sem definição).
   */
  campos?: Partial<Record<PedidoContratoFieldKey, string>>;
};

export const PEDIDO_CONTRATO_DATA_KEY = "pedido_contrato";

export function parsePedidoContratoGravado(dataJson: unknown): PedidoContratoGravado | null {
  if (!dataJson || typeof dataJson !== "object" || Array.isArray(dataJson)) return null;
  const raw = (dataJson as Record<string, unknown>)[PEDIDO_CONTRATO_DATA_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  if (!str(o.enviadoEm)) return null;
  const camposRaw = o.campos && typeof o.campos === "object" && !Array.isArray(o.campos) ? (o.campos as Record<string, unknown>) : {};
  const campos: Partial<Record<PedidoContratoFieldKey, string>> = {};
  for (const key of Object.keys(PEDIDO_CONTRATO_FIELD_CODES) as PedidoContratoFieldKey[]) {
    if (typeof camposRaw[key] === "string") campos[key] = camposRaw[key] as string;
  }
  return {
    campos,
    vigencia: str(o.vigencia),
    signatarioNome: str(o.signatarioNome),
    signatarioEmail: str(o.signatarioEmail),
    observacoes: str(o.observacoes),
    enviadoEm: str(o.enviadoEm),
    enviadoPorAppUserId: str(o.enviadoPorAppUserId),
    enviadoPorNome: typeof o.enviadoPorNome === "string" ? o.enviadoPorNome : null,
  };
}

export const PEDIDO_REAJUSTE_INDICES = CONTRACT_ADJUSTMENT_INDICES;
export const PEDIDO_REAJUSTE_PERIODOS = CONTRACT_ADJUSTMENT_PERIODS;

/** Valores iniciais do formulário: o que já foi gravado, senão o que a proposta sugere. */
export function buildPedidoContratoDefaults(params: {
  fieldByCode: Record<string, string>;
  gravado: PedidoContratoGravado | null;
  adjustment: { index: ContractAdjustmentIndex; periodMonths: number | null } | null;
  areasTexto: Array<{ area: string; textoLivre: string; investimentoLivre: string }>;
  /** Decisor do cadastro do lead: sugestão de quem assina quando o ponto focal está vazio. */
  decisor?: { nome: string; email: string } | null;
  /** Índice de reajuste que a IA leu da proposta anexada ("IPCA", "IGP-M"…): vale sem reajuste gravado. */
  reajusteDaProposta?: string | null;
  /** Vigência e forma de pagamento lidas da proposta (09/12/2026): valem quando o pedido ainda não tem. */
  vigenciaDaProposta?: string | null;
  tipoPagamentoDaProposta?: string | null;
  /** Objeto com os serviços lidos da proposta: vale antes do objeto curto da proposta. */
  objetoDaProposta?: string | null;
  /** Instrumento sugerido pelo tipo do lead (aditivo ou contrato novo), quando o pedido ainda não tem. */
  instrumentoSugerido?: string | null;
}): Omit<PedidoContratoInput, "reajusteIndice"> & { reajusteIndice: ContractAdjustmentIndex | "" } {
  // Campo do funil gravado prevalece; sem ele, a cópia guardada no pedido.
  const copia = params.gravado?.campos ?? {};
  const f: Record<string, string> = { ...params.fieldByCode };
  for (const [key, code] of Object.entries(PEDIDO_CONTRATO_FIELD_CODES) as Array<[PedidoContratoFieldKey, string]>) {
    if (!f[code]?.trim() && copia[key]?.trim()) f[code] = copia[key]!;
  }
  const honorariosDasAreas = params.areasTexto
    .filter((a) => a.investimentoLivre.trim())
    .map((a) => (params.areasTexto.length > 1 ? `${a.area}: ${a.investimentoLivre.trim()}` : a.investimentoLivre.trim()))
    .join("\n");
  const prazo = (f.cc_prazo_revisao ?? "").slice(0, 10);
  const primeiroVencimento = (f.cp_primeiro_vencimento ?? "").slice(0, 10);
  // Quem assina: ponto focal da proposta; sem ele, o decisor do cadastro (teste de usabilidade de
  // 08/12/2026: o e-mail do decisor tinha de ser digitado de novo). O e-mail do decisor só completa o
  // ponto focal quando é a mesma pessoa.
  const focalNome = (f.cp_nome_focal ?? "").trim();
  const focalEmail = (f.cp_email_focal ?? "").trim();
  const decisorNome = params.decisor?.nome.trim() ?? "";
  const decisorEmail = params.decisor?.email.trim() ?? "";
  const mesmaPessoa = !focalNome || focalNome.toLocaleLowerCase("pt-BR") === decisorNome.toLocaleLowerCase("pt-BR");
  return {
    tipoInstrumento: f.cc_tipo_instrumento?.trim() ? f.cc_tipo_instrumento : (params.instrumentoSugerido?.trim() ?? ""),
    tipoPagamento: f.cc_tipo_pagamento?.trim() ? f.cc_tipo_pagamento : (params.tipoPagamentoDaProposta?.trim() ?? ""),
    valores: f.cc_valores?.trim() ? f.cc_valores : honorariosDasAreas,
    objeto: f.cc_objeto?.trim() ? f.cc_objeto : params.objetoDaProposta?.trim() || (f.cp_objeto_proposta ?? ""),
    gestorContratoId: /^[0-9a-f-]{36}$/i.test(f.cp_gestor_contrato ?? "") ? f.cp_gestor_contrato! : null,
    primeiroVencimento: /^\d{4}-\d{2}-\d{2}$/.test(primeiroVencimento) ? primeiroVencimento : "",
    reajusteIndice: params.adjustment?.index ?? indiceDeReajuste(params.reajusteDaProposta) ?? "",
    reajustePeriodicidade: params.adjustment?.periodMonths ?? 12,
    vigencia: params.gravado?.vigencia || (params.vigenciaDaProposta?.trim() ?? ""),
    signatarioNome: params.gravado?.signatarioNome || focalNome || decisorNome,
    signatarioEmail: params.gravado?.signatarioEmail || focalEmail || (mesmaPessoa ? decisorEmail : ""),
    observacoes: params.gravado?.observacoes ?? "",
    prazo: /^\d{4}-\d{2}-\d{2}$/.test(prazo) ? prazo : "",
  };
}

const semAcentoMinusculo = (texto: string) =>
  texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLocaleLowerCase("pt-BR");

/**
 * Forma de pagamento lida pela IA ("Mensal fixo") → opção do campo no banco ("Fixo mensal" não casa;
 * "Mensal fixo + êxito" casa com "Mensal Fixo + Êxito"). Sem opções no banco (texto livre), vale o texto;
 * sem opção que bata, fica vazio para a pessoa escolher.
 */
export function opcaoDePagamento(lido: string | null | undefined, opcoes: readonly string[]): string {
  const alvo = semAcentoMinusculo(lido ?? "");
  if (!alvo) return "";
  if (opcoes.length === 0) return (lido ?? "").trim();
  const exata = opcoes.find((opcao) => semAcentoMinusculo(opcao) === alvo);
  if (exata) return exata;
  const contida = opcoes.filter((opcao) => {
    const o = semAcentoMinusculo(opcao);
    return o.includes(alvo) || alvo.includes(o);
  });
  return contida.length === 1 ? contida[0]! : "";
}

/**
 * Tipo de pagamento pelas cobranças que a IA estruturou (mais confiável que o texto livre): mensalidade
 * e êxito → "Fixo + Êxito"; só mensalidade → "Fixo mensal"; por processo; por hora; outra mistura →
 * "Personalizado". Os nomes são os das opções do campo no banco (casados depois por `opcaoDePagamento`).
 */
export function tipoDePagamentoDasCobrancas(extraction: ContractImportExtraction | null | undefined): string | null {
  if (!extraction?.components.length) return null;
  const tipos = new Set(extraction.components.map((c) => c.kind));
  const fixo = ["mensal_fixo", "mensal_preco_fechado", "mensal_escalonado", "manutencao"].some((k) => tipos.has(k as never));
  const exito = tipos.has("exito_percentual") || tipos.has("exito_valor_fixo");
  const processo = tipos.has("variavel_processo");
  const hora = tipos.has("variavel_hora");
  const outros = [...tipos].some(
    (k) =>
      ![
        "mensal_fixo",
        "mensal_preco_fechado",
        "mensal_escalonado",
        "manutencao",
        "exito_percentual",
        "exito_valor_fixo",
        "variavel_processo",
        "variavel_hora",
        "despesa_km",
        "reembolso",
      ].includes(k),
  );
  const marcados = [fixo, exito, processo, hora].filter(Boolean).length;
  if (marcados === 0 || outros) return "Personalizado";
  if (fixo && exito && marcados === 2) return "Fixo + Êxito";
  if (marcados > 1) return "Personalizado";
  if (fixo) return "Fixo mensal";
  if (exito) return "Êxito";
  if (processo) return "Por processo";
  return "Consultivo (horas)";
}

/** Instrumento pelo tipo do lead: aditivo → a opção de aditivo; senão, o contrato de prestação de serviços. */
export function instrumentoPeloTipoDoLead(tipoDoLead: string | null | undefined, opcoes: readonly string[]): string {
  const procura = (trecho: string) =>
    opcoes.find((opcao) => semAcentoMinusculo(opcao).includes(semAcentoMinusculo(trecho))) ?? "";
  return tipoDoLead === "aditivo" ? procura("aditivo") : procura("prestacao de servicos");
}

/** "IGPM", "igp-m", "ipca"… → índice do CRM, ou `null` quando não é um dos índices aceitos ("IPCA-E" fica de fora). */
export function indiceDeReajuste(raw: string | null | undefined): ContractAdjustmentIndex | null {
  const t = (raw ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().replace(/[^A-Z]/g, "");
  if (!t) return null;
  if (t === "IPCA") return "IPCA";
  if (t === "IGPM") return "IGP-M";
  if (t === "INPC") return "INPC";
  if (t.startsWith("SEMREAJUSTE") || t === "NENHUM") return "Sem reajuste";
  return null;
}

/** Texto da tarefa de revisão (aparece no cartão e no aviso da equipe de contratos). */
export function pedidoObservacaoResumo(input: Pick<PedidoContratoInput, "tipoInstrumento" | "vigencia" | "observacoes">): string {
  const partes = [`${input.tipoInstrumento} · vigência: ${input.vigencia}`];
  if (input.observacoes.trim()) partes.push(input.observacoes.trim());
  return partes.join("\n").slice(0, 2000);
}
