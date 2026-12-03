/**
 * Textos, fontes de dados e escalas de cor da tela do ICP. Cores sempre por token do
 * Design System V2 (classes Tailwind ligadas às custom properties de `globals.css`),
 * nunca hex local.
 */
import type {
  IcpData,
  IcpEmployeeBand,
  IcpGroupRow,
  IcpOverdueAgingKey,
  IcpSizeBucketKey,
  IcpTierKey,
} from "@/modules/icp/domain/compute";

export type IcpTabKey = "resumo" | "carteira" | "clientes" | "servicos" | "inadimplencia" | "marketing" | "comercial";

export const ICP_TABS: { key: IcpTabKey; label: string }[] = [
  { key: "resumo", label: "Resumo" },
  { key: "carteira", label: "Carteira" },
  { key: "clientes", label: "Clientes" },
  { key: "servicos", label: "Serviços" },
  { key: "inadimplencia", label: "Inadimplência" },
  { key: "marketing", label: "Marketing" },
  { key: "comercial", label: "Pauta comercial" },
];

/* ------------------------------------------------------------- Fontes de dados */

export type SourceSystem = "vios" | "rf" | "orq" | "li" | "sp";

export type Source = { system: SourceSystem; detail: string };

/**
 * Selo de cada sistema de origem. É uma categoria (não um estado), por isso usa tons
 * categóricos discretos: violeta (VIOS), azul informativo (Receita), neutro (LinkedIn)
 * e verde (ORQESTRAI, o sistema de marketing de onde vêm NPS, GA4 e WhatsApp).
 */
export const SOURCE_SYSTEM: Record<SourceSystem, { label: string; className: string }> = {
  vios: { label: "VIOS", className: "border-violet-border bg-violet-bg text-violet-text" },
  orq: { label: "ORQESTRAI", className: "border-success-border bg-success-bg text-success-text" },
  rf: { label: "Receita Federal", className: "border-info-border bg-info-bg text-info-text" },
  li: { label: "LinkedIn", className: "border-neutral-200 bg-neutral-100 text-neutral-700" },
  sp: { label: "SharePoint", className: "border-interactive-300 bg-interactive-100 text-interactive-800" },
};

/** Fontes usadas em cada bloco da tela. */
export const SRC = {
  honorarios: { system: "vios", detail: "financeiro · honorários pagos" },
  atraso: { system: "vios", detail: "financeiro · parcelas vencidas em aberto" },
  timesheet: { system: "vios", detail: "timesheet · horas apontadas por área" },
  custoPessoal: { system: "vios", detail: "financeiro · custo de pessoal por departamento" },
  departamento: { system: "vios", detail: "financeiro · departamento que faturou" },
  processos: { system: "vios", detail: "processos · primeiro processo do grupo" },
  pessoas: { system: "vios", detail: "cadastro de pessoas · cidade, UF e tipo" },
  cnae: { system: "rf", detail: "CNAE da empresa de referência do grupo" },
  sede: { system: "rf", detail: "município da sede da empresa de referência" },
  socios: { system: "rf", detail: "quadro de sócios e administradores (QSA)" },
  colaboradores: { system: "li", detail: "página da empresa · faixa de colaboradores e logo" },
  npsCargo: { system: "orq", detail: "NPS · cargo de quem respondeu" },
  npsNota: { system: "orq", detail: "NPS · nota de recomendação" },
  npsTemas: { system: "orq", detail: "NPS · classificação dos comentários" },
  linkedin: { system: "orq", detail: "LinkedIn Insights · última importação" },
  ga4: { system: "orq", detail: "Analytics (GA4) · sessões por cidade" },
  whatsapp: { system: "orq", detail: "WhatsApp · origem e etapa das conversas" },
  planoContas: { system: "vios", detail: "financeiro · plano de contas dos honorários pagos" },
  contratos: { system: "sp", detail: "3. CLIENTES · contratos, aditivos, distratos e propostas assinadas de cada grupo" },
} satisfies Record<string, Source>;

/* ---------------------------------------------------------------- Textos de ajuda */

/** Textos dos tooltips (principalmente da aba Carteira). */
export const INFO = {
  receita:
    "Honorários pagos pelo grupo nos últimos 12 meses, pelo financeiro do VIOS (plano de contas de honorários). Só conta quem está cadastrado como cliente; reembolsos e outras receitas ficam de fora.",
  icp: "Grupos que pagaram R$ 60 mil ou mais em 12 meses (faixas A e B). São o modelo de cliente ideal.",
  margemEscritorio:
    "Conta: (receita − custo de entrega) ÷ receita, somando os clientes que tiveram horas lançadas. Receita: honorários pagos em 12 meses (financeiro do VIOS). Custo de entrega: horas lançadas para o cliente (timesheet do VIOS) × custo da hora da área. Custo da hora: custo de pessoal da área no financeiro do VIOS (remuneração, encargos e benefícios) ÷ horas que a área lançou. Não entram sócios, estrutura e despesas gerais. O custo da hora ainda está em definição.",
  atraso:
    "Parcelas de honorários vencidas e não pagas até hoje, de qualquer data de vencimento, dos grupos que pagaram algo em 12 meses.",
  faixa: "Grupos classificados pelo honorário pago em 12 meses: A a partir de R$ 200 mil, B de R$ 60 a 200 mil, C de R$ 20 a 60 mil, D de R$ 10 a 20 mil e E abaixo de R$ 10 mil.",
  participacao: "Barra cinza: quanto a faixa representa do número de grupos pagantes. Barra azul: quanto representa da receita.",
  ticket: "Receita de 12 meses dividida por 12 e pelo número de clientes.",
  areasPorCliente: "Média de departamentos que faturaram honorários para o grupo nos últimos 12 meses.",
  tipoContrato:
    "Plano de contas de cada honorário pago em 12 meses, com o nome igual ao do SIOE (HONORÁRIOS MENSAIS, ADVOCATÍCIOS, SPOT, DE ÊXITO, DE SUCUMBÊNCIA, DE MANUTENÇÃO, POR HORA TRABALHADA). Nada é reagrupado.",
  gruposPorPlano:
    "Grupos que pagaram algum honorário neste plano em 12 meses. Um grupo que paga em mais de um plano conta em cada um deles.",
  ticketPorPlano: "Receita do plano em 12 meses dividida por 12 e pelo número de grupos que pagaram nele.",
  atrasoReceita: "Valor vencido em aberto hoje dividido pela receita de 12 meses. Acima de 50% fica em âmbar.",
  horas: "Horas lançadas no timesheet do VIOS para o grupo nos últimos 12 meses.",
  receitaHora:
    "Conta: receita ÷ horas lançadas, somando só os clientes que têm horas no timesheet. Receita: honorários pagos em 12 meses (financeiro do VIOS). Horas: timesheet do VIOS no mesmo período. Mostra quanto rendeu cada hora de trabalho.",
  pastasAtivas:
    "Pastas (processos) do cliente que estão ativas hoje no VIOS: processo não encerrado e com situação Ativo. É a foto de hoje, não dos últimos 12 meses. Com filtro de área, conta só as pastas da área.",
  pastasAtivasFaixa: "Média de pastas ativas hoje no VIOS por grupo da faixa (processo não encerrado e com situação Ativo).",
  receitaHoraEscritorio:
    "Média do escritório: receita de todos os clientes com horas lançadas ÷ todas as horas lançadas para eles em 12 meses (honorários pagos no financeiro e timesheet do VIOS). Cliente sem hora lançada, como só êxito, fica fora da conta para não inflar a média.",
  tipoContratoOrdem:
    "Plano de contas dos honorários pagos em 12 meses, com o nome igual ao do SIOE. Ao ordenar, a coluna segue a parte da receita em HONORÁRIOS MENSAIS.",
  custo:
    "Conta: horas lançadas para o cliente (timesheet do VIOS) × custo da hora da área. Custo da hora: custo de pessoal da área nos últimos 12 meses no financeiro do VIOS (remuneração, encargos e benefícios) ÷ todas as horas que a área lançou no período. Área sem custo de pessoal próprio usa a média do escritório. O critério ainda está em definição.",
  margem:
    "Conta: (receita − custo de entrega) ÷ receita. Receita: honorários pagos em 12 meses (financeiro do VIOS). Custo de entrega: horas lançadas para o cliente (timesheet do VIOS) × custo da hora da área. Não desconta sócios, estrutura e despesas gerais. Cliente sem horas lançadas fica sem margem. Abaixo de 30% fica em âmbar.",
  segmento: "Macrossetor do CNAE principal da empresa de referência do grupo, no cadastro da Receita Federal.",
  receitaArea: "Honorários pagos em 12 meses, separados pelo departamento que emitiu a cobrança.",
  servicos:
    "O que os contratos de cada grupo cobrem, lidos na pasta do cliente no SharePoint (3. CLIENTES): contrato, aditivos, alterações, distratos e propostas assinadas. Cada serviço tem a área (as mesmas do ICP) e a natureza: contencioso (processos), consultivo (orientação, contratos, pareceres) ou os dois. Serviço encerrado (distrato, rescisão ou contrato que substituiu) não entra na contagem. Grupo sem pasta achada ou sem contrato legível aparece na cobertura, não nas áreas.",
  servicosPagoArea:
    "Honorários que o grupo pagou nessa área em 12 meses, pelo departamento que faturou no financeiro do VIOS. Zero num serviço vigente pode ser êxito ainda não recebido, serviço parado ou cobrança lançada em outro departamento.",
  servicosFatura:
    "Dos grupos cujo contrato cobre a área, quantos pagaram honorário nela em 12 meses (departamento que faturou, no financeiro do VIOS). Contrato sem faturamento pode ser serviço só de êxito, parado ou cobrado em outro departamento.",
  servicosSemContrato:
    "Grupos com contrato lido que pagaram honorário na área em 12 meses, mas cujo contrato lido não cita essa área. Pode ser aditivo que não está na pasta, serviço avulso ou cobrança lançada no departamento errado.",
  amplitude: "Receita mediana de 12 meses dos grupos, separados pelo número de áreas que faturaram para eles.",
  entrada:
    "Área do primeiro processo cadastrado para o grupo no VIOS. Mostra a ordem de cadastro, não necessariamente a primeira contratação.",
  porteFaixa:
    "Como os grupos da faixa se dividem por número de colaboradores (a faixa que a empresa declara na página do LinkedIn), do azul claro (até 10) ao escuro (mais de 500). Só conta quem tem porte.",
  colaboradores:
    "Faixa de colaboradores que a empresa declara na página do LinkedIn. \"?\" marca correspondência média entre o grupo e a página; \"no LinkedIn\" aparece quando a página não declara a faixa e mostra só quantas pessoas se vinculam a ela.",
  mediaMensal: "Honorários pagos em 12 meses divididos por 12.",
  atrasoGrupo: "Parcelas de honorários vencidas e não pagas hoje, de qualquer data de vencimento.",
  areasGrupo: "Áreas que faturaram honorários para o grupo nos últimos 12 meses, da que mais faturou para a que menos.",
  atrasoTotal:
    "Parcelas de honorários vencidas e não pagas até a data do cálculo, de qualquer data de vencimento (financeiro do VIOS). Soma os grupos que pagaram algo em 12 meses e os que não pagaram nada no período. Só conta quem está cadastrado como cliente.",
  atrasoPagantes:
    "Atraso dos grupos que pagaram honorários em 12 meses (os das faixas A a E), comparado com a receita deles no mesmo período.",
  atrasoSemPagamento:
    "Grupos com honorário vencido em aberto que não pagaram nada em 12 meses. Ficam fora das faixas, que são pela receita, mas entram no total em atraso.",
  atrasoAntigo:
    "Parte do valor em aberto cuja parcela venceu há mais de 365 dias. Quanto mais antigo o atraso, menor a chance de receber.",
  envelhecimento:
    "Valor em aberto separado pelo tempo desde o vencimento de cada parcela, contado até a data do cálculo. Do amarelo (até 30 dias) ao vermelho escuro (mais de 1 ano).",
  devedoresFaixa: "Grupos com pelo menos uma parcela de honorário vencida e em aberto, sobre o total de grupos da faixa.",
  parteAtraso:
    "Quanto a linha representa de todo o valor em atraso do escritório, incluindo quem não pagou nada em 12 meses.",
  mediaDevedor: "Valor em atraso dividido pelo número de grupos que devem.",
  atrasoMaisAntigo: "Vencimento da parcela em aberto mais antiga do grupo e há quanto tempo ela venceu.",
  atrasoArea: "Valor em aberto separado pelo departamento que emitiu a cobrança.",
  atrasoAreasGrupo: "Áreas que emitiram as parcelas em aberto do grupo, da que tem mais valor para a que tem menos.",
  atrasoReceitaGrupo:
    "Valor em atraso dividido pelos honorários pagos em 12 meses. Acima de 50% fica em vermelho. Quem não pagou nada no período fica sem a conta.",
} as const;

/** Tempo de atraso: do amarelo (recente) ao vermelho escuro (mais de 1 ano). */
export const AGING_TONE: Record<IcpOverdueAgingKey, string> = {
  ate30: "bg-warning-border",
  "31a90": "bg-chart-3/55",
  "91a180": "bg-chart-3",
  "181a365": "bg-chart-5/70",
  mais365: "bg-danger-text",
};

/* -------------------------------------------------------------- Escalas de cor */

/**
 * Faixas de honorário: escala sequencial de um só azul (A mais escuro), sobre os tokens
 * `interactive-*` — a mesma família da série 1 da paleta de gráficos (§7.4).
 */
export const TIER_TONE: Record<IcpTierKey, { fill: string; onFill: string; badge: string }> = {
  A: { fill: "bg-interactive-800", onFill: "text-white", badge: "bg-interactive-800 text-white" },
  B: { fill: "bg-interactive-700", onFill: "text-white", badge: "bg-interactive-700 text-white" },
  C: { fill: "bg-interactive-500", onFill: "text-white", badge: "bg-interactive-500 text-white" },
  D: { fill: "bg-interactive-300", onFill: "text-brand-navy", badge: "bg-interactive-300 text-brand-navy" },
  E: { fill: "bg-interactive-100", onFill: "text-brand-navy", badge: "bg-interactive-100 text-interactive-800" },
};

/** Faixas de colaboradores: claro = empresa pequena, escuro = grande. */
export const EMPLOYEE_BAND_TONE: Record<IcpEmployeeBand, string> = {
  ate10: "bg-interactive-100",
  "11a50": "bg-interactive-300",
  "51a200": "bg-interactive-500",
  "201a500": "bg-interactive-700",
  "500mais": "bg-brand-navy",
};

/** Atraso sobre a receita: verde até 15%, âmbar até 50%, vermelho acima. */
export function overdueTone(ratioValue: number): string {
  if (ratioValue >= 0.5) return "bg-chart-5";
  if (ratioValue >= 0.15) return "bg-chart-3";
  return "bg-chart-2";
}

/* ------------------------------------------------------ Recorte por faixa (escopo) */

export type TierScope = "all" | "core" | IcpTierKey;

export const TIER_SCOPES: { key: TierScope; label: string }[] = [
  { key: "all", label: "Escritório todo" },
  { key: "core", label: "ICP (A e B)" },
  { key: "A", label: "Faixa A" },
  { key: "B", label: "Faixa B" },
  { key: "C", label: "Faixa C" },
  { key: "D", label: "Faixa D" },
  { key: "E", label: "Faixa E" },
];

export function groupsInScope(data: IcpData, scope: TierScope): IcpGroupRow[] {
  if (scope === "all") return data.groups;
  if (scope === "core") return data.groups.filter((g) => g.tier === "A" || g.tier === "B");
  return data.groups.filter((g) => g.tier === scope);
}

/** "que pagaram honorários em 12 meses", "do ICP (...)" ou "da faixa C (...)". */
export function scopeText(data: IcpData, scope: TierScope): string {
  if (scope === "all") return "que pagaram honorários em 12 meses";
  if (scope === "core") return "do ICP (faixas A e B: pagaram R$ 60 mil ou mais em 12 meses)";
  const tier = data.tiers.find((t) => t.key === scope);
  return `da faixa ${scope} (${tier?.range ?? ""} em 12 meses)`;
}

/* ------------------------------------------------- Maiores, médios e menores */

export const SIZE_BUCKET_LABEL: Record<IcpSizeBucketKey, { title: string; hint: string }> = {
  maiores: { title: "10 maiores", hint: "maior receita em 12 meses" },
  medios: { title: "10 médios", hint: "em volta da mediana" },
  menores: { title: "10 menores", hint: "menor receita entre os pagantes" },
};
