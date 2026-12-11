import { isOwnLawFirm } from "@/lib/contract-import/match-carteira";
import {
  contractImportExtractionSchema,
  normalizeAdjustmentIndex,
  type ContractImportExtraction,
} from "@/lib/contract-import/schemas";
import { maskCpf, maskCnpj } from "@/lib/crm/br-document-mask";
import type { ContractAdjustmentIndex } from "@/lib/crm/contract-engine/types";
import { formatNumberPtBr2 } from "@/lib/crm/proposta-valor-brl-extenso";
import { formatDateYmdBr } from "@/lib/format-datetime";
import { detalhesPropostaSchema, type DetalhesProposta } from "@/lib/crm/proposta-arquivo/detalhes-proposta";

/** Leitura do contrato anexado pela IA, gravada em `document_versions.data_snapshot.aiReading`. */
export type ContratoLeituraIa =
  | {
      status: "read";
      readAt: string;
      model?: string;
      extraction: ContractImportExtraction;
      /** Só na proposta (09/12/2026): serviços por área, objeto completo, vigência e forma de pagamento. */
      detalhesProposta?: DetalhesProposta | null;
      message?: undefined;
    }
  | {
      status: "failed" | "scanned" | "empty";
      readAt: string;
      message: string;
      extraction?: undefined;
    };

export function parseContratoLeituraIa(raw: unknown): ContratoLeituraIa | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const readAt = typeof o.readAt === "string" ? o.readAt : "";
  if (o.status === "read") {
    const parsed = contractImportExtractionSchema.safeParse(o.extraction);
    if (!parsed.success) return null;
    const detalhes = o.detalhesProposta ? detalhesPropostaSchema.safeParse(o.detalhesProposta) : null;
    return {
      status: "read",
      readAt,
      model: typeof o.model === "string" ? o.model : undefined,
      extraction: parsed.data,
      detalhesProposta: detalhes?.success ? detalhes.data : null,
    };
  }
  if (o.status === "failed" || o.status === "scanned" || o.status === "empty") {
    return {
      status: o.status,
      readAt,
      message: typeof o.message === "string" && o.message ? o.message : "A IA não conseguiu ler o contrato.",
    };
  }
  return null;
}

export type ConferenciaItem = {
  /** `ok` confere, `alerta` diverge, `info` sem como comparar. */
  tone: "ok" | "alerta" | "info";
  label: string;
  /** O que está no lead/pedido (coluna "No pedido"). */
  pedido: string;
  /** O que a IA leu no contrato (coluna "No contrato"). */
  contrato: string;
  /** Frase que explica o resultado (leitor de tela e dica). */
  detail: string;
};

function digits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

function brl(cents: number): string {
  return `R$ ${formatNumberPtBr2(cents / 100)}`;
}

/** Valores escritos como "R$ 1.234,56" num texto livre, em centavos (sem repetir). */
export function valoresBrlDoTexto(texto: string): number[] {
  const found = new Set<number>();
  for (const match of texto.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?!\d)/g)) {
    const reais = Number(match[1]!.replace(/\./g, ""));
    const cents = reais * 100 + Number(match[2] ?? "0");
    if (cents > 0) found.add(cents);
  }
  return [...found];
}

/** Todos os valores em centavos que a IA leu na cobrança (total, parcela, unitário, cronograma). */
function valoresDaCobranca(extraction: ContractImportExtraction): number[] {
  const values = new Set<number>();
  for (const c of extraction.components) {
    for (const v of [c.amountCents, c.installmentAmountCents, c.unitAmountCents]) if (v) values.add(v);
    for (const p of c.installments ?? []) if (p.amountCents) values.add(p.amountCents);
  }
  return [...values];
}

/** 1º vencimento lido: o do contrato ou, sem ele, o mais cedo entre as cobranças. */
function primeiroVencimentoLido(extraction: ContractImportExtraction): string | null {
  const direto = extraction.firstInvoiceAt?.slice(0, 10);
  if (direto && /^\d{4}-\d{2}-\d{2}$/.test(direto)) return direto;
  const datas = extraction.components
    .map((c) => c.firstDueDate?.slice(0, 10) ?? "")
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  return datas[0] ?? null;
}

/**
 * Confere o que a IA leu no contrato com o lead: contratantes (pelo CPF/CNPJ) e, quando há pedido,
 * reajuste, valores e 1º vencimento. É só aviso — quem decide é a equipe de contratos.
 */
export function conferirLeituraComLead(params: {
  extraction: ContractImportExtraction;
  contratantes: Array<{ razaoSocial: string; documento: string }>;
  reajuste: ContractAdjustmentIndex | null;
  /** Valores e 1º vencimento do pedido enviado (sem pedido, não compara). */
  pedido?: { valores: string; primeiroVencimento: string } | null;
}): ConferenciaItem[] {
  const items: ConferenciaItem[] = [];
  const docsNoContrato = new Set(params.extraction.parties.map((p) => digits(p.documento)).filter(Boolean));

  for (const parte of params.contratantes) {
    const doc = digits(parte.documento);
    if (!doc) continue;
    const nome = parte.razaoSocial.trim() || "Contratante";
    const docBr = formatDocumentoLido(doc);
    items.push(
      docsNoContrato.has(doc)
        ? { tone: "ok", label: nome, pedido: docBr, contrato: docBr, detail: "CPF/CNPJ do lead aparece no contrato." }
        : {
            tone: "alerta",
            label: nome,
            pedido: docBr,
            contrato: "Não aparece",
            detail: "O CPF/CNPJ desta contratante do lead não aparece no contrato.",
          },
    );
  }

  const lido = normalizeAdjustmentIndex(params.extraction.adjustmentIndex) ?? params.extraction.adjustmentIndex?.trim() ?? null;
  if (params.reajuste) {
    const base = { label: "Reajuste", pedido: params.reajuste, contrato: lido ?? "Não citado" };
    if (params.reajuste === "Sem reajuste") {
      items.push(
        lido
          ? { ...base, tone: "alerta", detail: `O pedido diz sem reajuste, mas o contrato cita ${lido}.` }
          : { ...base, tone: "ok", contrato: "Sem reajuste", detail: "Sem reajuste, como no pedido." },
      );
    } else if (!lido) {
      items.push({
        ...base,
        tone: "alerta",
        detail: `O pedido pede reajuste pelo ${params.reajuste}, mas a IA não achou índice no contrato.`,
      });
    } else {
      const igual = lido.toUpperCase().replace(/\s+/g, "-") === params.reajuste.toUpperCase();
      items.push(
        igual
          ? { ...base, tone: "ok", detail: `${params.reajuste}, como no pedido.` }
          : { ...base, tone: "alerta", detail: `O pedido diz ${params.reajuste}; o contrato cita ${lido}.` },
      );
    }
  }

  const pedido = params.pedido;
  const valoresPedido = pedido ? valoresBrlDoTexto(pedido.valores) : [];
  if (valoresPedido.length > 0) {
    const lidos = valoresDaCobranca(params.extraction);
    const faltam = valoresPedido.filter((v) => !lidos.includes(v));
    const base = {
      label: "Valores",
      pedido: valoresPedido.map(brl).join(" · "),
      contrato: lidos.length ? [...lidos].sort((a, b) => b - a).map(brl).join(" · ") : "Não achou",
    };
    if (faltam.length === 0) {
      items.push({ ...base, tone: "ok", detail: `${valoresPedido.map(brl).join(", ")}, como no pedido.` });
    } else {
      items.push({
        ...base,
        tone: "alerta",
        detail:
          lidos.length === 0
            ? `A IA não achou valores de honorários no contrato (pedido: ${valoresPedido.map(brl).join(", ")}).`
            : `${faltam.map(brl).join(", ")} do pedido não ${faltam.length === 1 ? "aparece" : "aparecem"} na cobrança lida no contrato.`,
      });
    }
  }

  const vencPedido = pedido?.primeiroVencimento?.slice(0, 10) ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(vencPedido)) {
    const vencLido = primeiroVencimentoLido(params.extraction);
    const pedidoBr = formatDateYmdBr(vencPedido);
    const base = { label: "1º vencimento", pedido: pedidoBr };
    if (vencLido === vencPedido) {
      items.push({ ...base, tone: "ok", contrato: pedidoBr, detail: `${pedidoBr}, como no pedido.` });
    } else if (vencLido) {
      const lidoBr = formatDateYmdBr(vencLido);
      items.push({ ...base, tone: "alerta", contrato: lidoBr, detail: `O pedido diz ${pedidoBr}; o contrato diz ${lidoBr}.` });
    } else {
      const condicionado = params.extraction.firstInvoiceConditioned;
      items.push({
        ...base,
        tone: "info",
        contrato: condicionado ? "Condicionado a um evento" : "Sem data no contrato",
        detail: condicionado
          ? `O contrato condiciona o 1º vencimento a um evento; o pedido diz ${pedidoBr}.`
          : `A IA não achou uma data de 1º vencimento no contrato; o pedido diz ${pedidoBr}.`,
      });
    }
  }

  return items;
}

/** Placar da conferência: quantos conferem, divergem e ficaram sem como comparar. */
export function placarConferencia(items: ConferenciaItem[]): { ok: number; alerta: number; info: number } {
  return {
    ok: items.filter((i) => i.tone === "ok").length,
    alerta: items.filter((i) => i.tone === "alerta").length,
    info: items.filter((i) => i.tone === "info").length,
  };
}

/** CPF/CNPJ lido pela IA com máscara (o que não tiver 11 ou 14 dígitos fica como veio). */
export function formatDocumentoLido(documento: string): string {
  const d = digits(documento);
  if (d.length === 14) return maskCnpj(d);
  if (d.length === 11) return maskCpf(d);
  return documento.trim();
}

/** Partes do lado do cliente: o escritório (contratado) sai da lista. */
export function partesClienteDaLeitura(
  extraction: ContractImportExtraction,
): Array<{ razaoSocial: string; documento: string; relacionada: boolean }> {
  return extraction.parties
    .filter((p) => !isOwnLawFirm(p))
    .map((p) => ({
      razaoSocial: p.razaoSocial.trim(),
      documento: p.documento ? formatDocumentoLido(p.documento) : "",
      relacionada: p.role === "relacionada",
    }));
}

/** Vigência lida: início e fim (o fim vem das cobranças) ou prazo indeterminado. */
export function vigenciaDaLeitura(extraction: ContractImportExtraction): string {
  const inicio = extraction.startsAt ? formatDateYmdBr(extraction.startsAt.slice(0, 10)) : "";
  const fins = extraction.components
    .map((c) => c.effectiveTo?.slice(0, 10) ?? "")
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const fim = extraction.indefinite ? "" : formatDateYmdBr(fins[fins.length - 1] ?? "");
  const partes = [
    inicio ? `Início ${inicio}` : null,
    extraction.indefinite ? "prazo indeterminado" : fim ? `até ${fim}` : null,
  ].filter(Boolean);
  return partes.join(" · ") || "Não identificada";
}

/** Rótulo do status da leitura para a tela. */
export function leituraIaStatusLabel(reading: ContratoLeituraIa | null): string {
  if (!reading) return "Ainda não lido pela IA";
  if (reading.status === "read") return "Lido pela IA";
  if (reading.status === "scanned") return "PDF escaneado";
  if (reading.status === "empty") return "Arquivo sem texto";
  return "Leitura falhou";
}
