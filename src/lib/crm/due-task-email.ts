/**
 * E-mails da DUE com a identidade do escritório (09/12/2026): a mesma moldura do e-mail de novo lead
 * (cabeçalho navy com a logo clara, fio dourado, faixa de destaques, botão e rodapé; tabelas e estilos
 * inline para o Outlook). Antes eram um parágrafo solto com um link "Abrir no CRM".
 * Puro (sem banco): `due-area-tasks.ts` lê os dados e manda pelo Outlook. Todo texto que vem do banco é
 * escapado aqui.
 */
import { formatDateYmdBr } from "@/lib/format-datetime";
import {
  brandedEmailFrame,
  button,
  highlight,
  highlightsBox,
  section,
  steps,
  titleBlock,
} from "@/modules/crm/application/services/lead-email-branded-template";
import {
  LEAD_EMAIL_BRAND as B,
  LEAD_EMAIL_FONT as F,
  leadEmailLogo,
} from "@/modules/crm/application/services/lead-email-html-utils";
import { escapeHtml } from "@/modules/crm/application/services/lead-email-interpolate";

export type DueTaskEmail = { subject: string; html: string };

/** Texto de uma linha para o assunto (sem quebras nem espaços repetidos). */
function umaLinha(value: string | null | undefined): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Prazo da due do cadastro (`data_entrega_due` + `horario_entrega_due`, já no horário de Brasília):
 * "26/10/2026 às 18:00", só a data sem horário, vazio sem data.
 */
export function prazoDaDueTexto(data: string | null | undefined, horario: string | null | undefined): string {
  const dia = formatDateYmdBr(data);
  if (!dia) return "";
  const m = /^(\d{1,2}):(\d{2})/.exec(String(horario ?? "").trim());
  return m ? `${dia} às ${m[1]!.padStart(2, "0")}:${m[2]}` : dia;
}

function paragrafo(html: string): string {
  return `<p style="margin:0 0 14px;${F}font-size:14px;line-height:1.55;color:${B.text};">${html}</p>`;
}

/** Faixa de destaques: o cliente e, se houver, o prazo ao lado. */
function destaques(cliente: { valor: string; sub?: string }, prazo: { rotulo: string; valor: string } | null): string {
  const clienteCell = highlight("Cliente", escapeHtml(cliente.valor || "Não informado"), cliente.sub ? escapeHtml(cliente.sub) : "");
  if (!prazo?.valor) {
    return highlightsBox(`<td style="padding:14px 16px;vertical-align:top;">${clienteCell}</td>`);
  }
  return highlightsBox(`<td width="58%" style="padding:14px 16px;vertical-align:top;">${clienteCell}</td>
<td width="42%" style="padding:14px 16px;vertical-align:top;border-left:1px solid ${B.line};">${highlight(prazo.rotulo, escapeHtml(prazo.valor))}</td>`);
}

/** Próximo passo em uma frase e o botão principal logo abaixo. */
function proximoPasso(texto: string, link: string, rotuloBotao: string): string {
  const href = link.trim();
  return section(
    "Próximo passo",
    `${paragrafo(texto)}${href ? button(escapeHtml(href), rotuloBotao, "primary") : ""}`,
  );
}

// ─── Compilação ───────────────────────────────────────────────────────────────

export type DueCompilacaoAreaLinha = {
  area: string;
  /** Entregou: relatório anexado, pasta confirmada ou sem processos ativos. */
  entregue: boolean;
  /** O que a área entregou ("planilha anexada", "sem processos ativos"…). */
  detalhe: string;
};

function areaStatus(linha: DueCompilacaoAreaLinha, primeira: boolean): string {
  const marca = linha.entregue
    ? `<span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:999px;background:${B.navy};color:${B.gold};${F}font-size:12px;font-weight:700;text-align:center;">&#10003;</span>`
    : `<span style="display:inline-block;width:20px;height:20px;line-height:20px;border-radius:999px;border:1px solid ${B.gold};background:${B.cream};color:${B.goldText};${F}font-size:12px;font-weight:700;text-align:center;">!</span>`;
  const detalhe = linha.entregue ? linha.detalhe || "entregue" : "levantamento pendente";
  return `<tr>
<td width="34" style="padding:10px 0 10px 14px;vertical-align:middle;${primeira ? "" : `border-top:1px solid ${B.line};`}">${marca}</td>
<td style="padding:10px 14px 10px 8px;vertical-align:middle;${primeira ? "" : `border-top:1px solid ${B.line};`}${F}">
<p style="margin:0;font-size:15px;line-height:1.4;font-weight:700;color:${B.navy};">${escapeHtml(linha.area)}</p>
<p style="margin:2px 0 0;font-size:13px;line-height:1.4;color:${linha.entregue ? B.muted : B.goldText};">${escapeHtml(detalhe)}</p>
</td>
</tr>`;
}

function areasTabela(areas: DueCompilacaoAreaLinha[]): string {
  if (areas.length === 0) {
    return `<p style="margin:0;${F}font-size:14px;color:${B.muted};">Nenhuma área registrada no levantamento.</p>`;
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${B.line};border-radius:10px;border-collapse:separate;">${areas
    .map((linha, i) => areaStatus(linha, i === 0))
    .join("")}</table>`;
}

/**
 * Aviso a quem compila: a DUE chegou à Compilação. Mostra o cliente, o prazo da due, o que cada área
 * entregou e o botão "Abrir a compilação no CRM". Se o lead foi movido à mão com área pendente, a
 * área aparece como pendente em vez de o e-mail dizer que todas entregaram.
 */
export function buildDueCompilacaoEmail(input: {
  cliente: string;
  areas: DueCompilacaoAreaLinha[];
  /** Prazo da due já formatado em Brasília (`prazoDaDueTexto`); vazio some da faixa. */
  prazo: string | null;
  /** Ficha do lead na seção de compilação (`dueLeadPath(id, "due-compilacao")` com a URL pública). */
  link: string;
  logoHtml?: string;
}): DueTaskEmail {
  const cliente = umaLinha(input.cliente);
  const total = input.areas.length;
  const entregues = input.areas.filter((a) => a.entregue).length;
  const resumo =
    total === 0
      ? "O levantamento foi concluído."
      : entregues === total
        ? total === 1
          ? "A área concluiu o levantamento."
          : `As ${total} áreas concluíram o levantamento.`
        : `${entregues} de ${total} áreas entregaram o levantamento.`;

  const rows = [
    titleBlock("Due diligence · Compilação", "DUE pronta para compilação", escapeHtml(resumo)),
    destaques({ valor: cliente }, { rotulo: "Prazo da due diligence", valor: umaLinha(input.prazo) }),
    proximoPasso(
      "Montar a apresentação com o material das áreas e anexar o PPT da compilação no CRM.",
      input.link,
      "Abrir a compilação no CRM",
    ),
    section(`Entregas das áreas${total ? ` · ${entregues}/${total}` : ""}`, areasTabela(input.areas)),
  ].join("\n");

  return {
    subject: cliente ? `DUE pronta para compilação · ${cliente}` : "DUE pronta para compilação",
    html: brandedEmailFrame({
      logoHtml: input.logoHtml ?? leadEmailLogo(),
      rows,
      preheader: escapeHtml(`${resumo}${cliente ? ` Cliente: ${cliente}.` : ""}`),
    }),
  };
}

// ─── Revisão ──────────────────────────────────────────────────────────────────

/**
 * Aviso ao revisor da área: a DUE entrou em Revisão (ciclo 1) ou voltou para a revisão depois dos
 * ajustes (ciclo 2 em diante). Botão "Abrir a revisão no CRM".
 */
export function buildDueRevisaoEmail(input: {
  cliente: string;
  area: string;
  ciclo: number;
  /** Prazo da revisão já formatado em Brasília; vazio some da faixa. */
  prazo: string | null;
  /** Ficha do lead na seção de revisão (`dueLeadPath(id, "due-revisao")` com a URL pública). */
  link: string;
  logoHtml?: string;
}): DueTaskEmail {
  const cliente = umaLinha(input.cliente);
  const area = umaLinha(input.area);
  const ciclo = Math.max(1, Math.trunc(Number(input.ciclo) || 1));
  const volta = ciclo > 1;
  const titulo = volta ? "DUE de volta para revisão" : "DUE pronta para revisão";
  const resumo = volta
    ? `Os ajustes da compilação foram feitos. Confira de novo a parte de ${area} (ciclo ${ciclo}).`
    : `A compilação está pronta. Confira a parte de ${area}.`;

  const rows = [
    titleBlock("Due diligence · Revisão", titulo, escapeHtml(resumo)),
    destaques(
      { valor: cliente, sub: `${area} · ciclo ${ciclo}` },
      { rotulo: "Prazo da revisão", valor: umaLinha(input.prazo) },
    ),
    proximoPasso(
      "Baixar o PPT na seção Revisão da ficha, conferir e, no CRM, aprovar ou pedir ajustes.",
      input.link,
      "Abrir a revisão no CRM",
    ),
    section(
      "O que conferir",
      steps([
        ["Cliente", "identificação do cliente e CNPJs"],
        ["Bases e valores", "números da área na apresentação"],
        ["Processos", "ações e fase processual"],
      ]),
    ),
  ].join("\n");

  const subjectBase = volta ? `DUE de volta para revisão · ${area}` : `Revisar DUE · ${area}`;
  return {
    subject: cliente ? `${subjectBase} · ${cliente}` : subjectBase,
    html: brandedEmailFrame({
      logoHtml: input.logoHtml ?? leadEmailLogo(),
      rows,
      preheader: escapeHtml(`${resumo}${cliente ? ` Cliente: ${cliente}.` : ""}`),
    }),
  };
}
