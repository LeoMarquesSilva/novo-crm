"use client";

/**
 * Tela Indicações (BI comercial): quem indicou cada cliente, o serviço do contrato assinado,
 * honorários e repasses. Estrutura do DS §29.2: contexto e filtros → KPIs → visualizações → abas.
 * A barra de busca e filtros vale para a tela inteira (KPIs, gráfico, abas e repasses).
 * Todo número, coluna e selo tem explicação no hover (textos em `indicacoes-ajuda.ts`).
 */
import { useEffect, useId, useMemo, useRef, useState, type JSX, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Banknote, CalendarRange, ChevronDown, CircleCheck, CircleX, Database, FilterX, HandCoins, Handshake, PenLine, Search, ShieldCheck, Trophy, TriangleAlert, UsersRound, X } from "lucide-react";
import { ClientLogo } from "@/components/crm/client-logo";
import { CrmSelectContent, CrmSelectItem, CrmSelectValue } from "@/components/crm/crm-select";
import { Panel, SegmentedTabs, focusRing } from "@/components/crm/icp/icp-primitives";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PracticeAreaIconBadge } from "@/lib/crm/area-lucide-icon";
import { BR_TIMEZONE } from "@/lib/format-datetime";
import {
  CATEGORIAS_PENDENCIA,
  anoDe,
  categoriaDaPendencia,
  clientesParaTela,
  comissoesPorCaptador,
  composicaoDosRepasses,
  criarResolverDeClientes,
  nomeDoCliente,
  partesDoServico,
  repassesPorFavorecido,
  resumoGeral,
  resumoPorArea,
  resumoPorIndicador,
  resumoPorTipo,
  serieMensal,
  type CategoriaPendencia,
  type ChecagemAuditoria,
  type ClienteDoRepasse,
  type IndicacaoRelatorio,
  type IndicacaoStatus,
  type MotivoRepasse,
  type PessoaTela,
  type RelatorioIndicacoes,
  type RepasseRelatorio,
  type ResumoFavorecido,
  type ResumoIndicador,
} from "@/lib/crm/indicacoes/relatorio";
import { cn } from "@/lib/utils";
import { AJUDA, AJUDA_ASSINATURA, AJUDA_FONTES, AJUDA_MOTIVO, AJUDA_NATUREZA, AJUDA_PENDENCIA, AJUDA_STATUS, AJUDA_TIPO_INDICACAO, type ChaveAjuda, type Dica } from "./indicacoes-ajuda";
import { Anel, BarraComposicao, COR_PERDIDA, EvolucaoMensal, Legenda } from "./indicacoes-graficos";
import { IndicacaoDrawer } from "./indicacao-drawer";
import { aFazerDoGestor, pessoasParaRevisao } from "@/lib/crm/indicacoes/revisao";
import { AbaRevisao, useRevisoes, type UsuarioRevisao } from "./revisao-indicadores";
import {
  Ajuda,
  AreasIcones,
  AssinaturaPill,
  Barra,
  CartaoClicavel,
  ChipPessoa,
  ChipsClientes,
  ComDica,
  FontesDados,
  Honorarios,
  InstrumentoTag,
  Interativo,
  LeadsDoIndicador,
  Pessoa,
  PessoaAvatar,
  PilhaDeLogos,
  Rotulo,
  Servicos,
  StatusPill,
  TipoIcone,
  dataBr,
  money,
  pct,
  plural,
  situacaoAssinatura,
  tipoDoQuadro,
  type ClienteChip,
  type SituacaoAssinatura,
} from "./indicacoes-ui";

type Aba = "revisao" | "indicadores" | "clientes" | "servicos" | "repasses" | "conferencia";
const ABAS: { key: Aba; label: string; ajuda: ChaveAjuda }[] = [
  { key: "revisao", label: "Revisar quem indica", ajuda: "abaRevisao" },
  { key: "indicadores", label: "Quem indica", ajuda: "abaQuemIndica" },
  { key: "clientes", label: "Clientes", ajuda: "abaClientes" },
  { key: "servicos", label: "Serviços", ajuda: "abaServicos" },
  { key: "repasses", label: "Repasses", ajuda: "abaRepasses" },
  { key: "conferencia", label: "Conferência", ajuda: "abaConferencia" },
];

const normaliza = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const chaveIndicador = (r: IndicacaoRelatorio) => `${r.indicador.nome}\u0000${r.indicador.tipo}`;
const textoBusca = (r: IndicacaoRelatorio) => normaliza(`${nomeDoCliente(r)} ${r.cliente} ${r.indicador.nome}`);
const areasDe = (r: IndicacaoRelatorio) => [...new Set(r.servicos.map((s) => partesDoServico(s).area))];

/* ---------------------------------------------------------------------- filtros */

type Filtros = {
  ano: string;
  busca: string;
  indicador: string | null;
  tipo: string | null;
  area: string | null;
  situacao: IndicacaoStatus | null;
  assinatura: SituacaoAssinatura | null;
  pendencia: boolean;
};
const SEM_FILTRO: Filtros = { ano: "todos", busca: "", indicador: null, tipo: null, area: null, situacao: null, assinatura: null, pendencia: false };
const temFiltro = (f: Filtros) => f.ano !== "todos" || f.busca.trim() !== "" || Boolean(f.indicador || f.tipo || f.area || f.situacao || f.assinatura) || f.pendencia;

const ROTULO_SITUACAO: Record<IndicacaoStatus, string> = { Ganho: "Ganhas", "Em andamento": "Em andamento", Perdido: "Perdidas" };
const ORDEM_ASSINATURA: SituacaoAssinatura[] = ["Assinado", "Não confirmado", "Aguardando", "Cancelado"];

/** Aplica todos os filtros, menos o `ignorar` (para contar as opções de um filtro sem ele mesmo). */
function aplicaFiltros(rows: IndicacaoRelatorio[], f: Filtros, ignorar?: keyof Filtros): IndicacaoRelatorio[] {
  const q = normaliza(f.busca.trim());
  return rows.filter(
    (r) =>
      (ignorar === "ano" || f.ano === "todos" || anoDe(r.dataIndicacao) === f.ano) &&
      (ignorar === "busca" || !q || textoBusca(r).includes(q)) &&
      (ignorar === "indicador" || !f.indicador || chaveIndicador(r) === f.indicador) &&
      (ignorar === "tipo" || !f.tipo || r.indicador.tipo === f.tipo) &&
      (ignorar === "area" || !f.area || r.servicos.some((s) => partesDoServico(s).area === f.area)) &&
      (ignorar === "situacao" || !f.situacao || r.status === f.situacao) &&
      (ignorar === "assinatura" || !f.assinatura || (r.status === "Ganho" && situacaoAssinatura(r.assinatura) === f.assinatura)) &&
      (ignorar === "pendencia" || !f.pendencia || r.pendencias.length > 0),
  );
}

type Opcao = { valor: string; rotulo: string; n: number; icone?: ReactNode };

function contar(rows: IndicacaoRelatorio[], chaves: (r: IndicacaoRelatorio) => (string | null)[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) for (const k of chaves(r)) if (k) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}

/** Opções de cada filtro, com quantas indicações cada uma teria com os outros filtros aplicados. */
function opcoesDosFiltros(todas: IndicacaoRelatorio[], f: Filtros) {
  const totalTipo = contar(todas, (r) => [r.indicador.tipo]);
  const nTipo = contar(aplicaFiltros(todas, f, "tipo"), (r) => [r.indicador.tipo]);
  const tipos: Opcao[] = [...totalTipo.keys()]
    .sort((a, b) => (totalTipo.get(b) ?? 0) - (totalTipo.get(a) ?? 0))
    .map((t) => ({ valor: t, rotulo: t, n: nTipo.get(t) ?? 0, icone: <TipoIcone tipo={t} tamanho={20} /> }));
  const nArea = contar(aplicaFiltros(todas, f, "area"), areasDe);
  const areas: Opcao[] = [...contar(todas, areasDe).keys()]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((a) => ({ valor: a, rotulo: a, n: nArea.get(a) ?? 0, icone: <PracticeAreaIconBadge area={a} size="xs" /> }));
  const nSituacao = contar(aplicaFiltros(todas, f, "situacao"), (r) => [r.status]);
  const situacoes: Opcao[] = (["Ganho", "Em andamento", "Perdido"] as const).map((s) => ({ valor: s, rotulo: ROTULO_SITUACAO[s], n: nSituacao.get(s) ?? 0 }));
  const nAssinatura = contar(aplicaFiltros(todas, f, "assinatura"), (r) => [r.status === "Ganho" ? situacaoAssinatura(r.assinatura) : null]);
  const assinaturas: Opcao[] = ORDEM_ASSINATURA.map((s) => ({ valor: s, rotulo: s, n: nAssinatura.get(s) ?? 0 }));
  const pendencias = aplicaFiltros(todas, f, "pendencia").filter((r) => r.pendencias.length > 0).length;
  return { tipos, areas, situacoes, assinaturas, pendencias };
}

/* ------------------------------------------------------------- contrato × cliente */

type ModoValores = "contrato" | "cliente";

/** Honorários e repasses do cliente inteiro na janela da indicação (cargas antigas sem esses campos ficam como estão). */
function valoresDoCliente(r: IndicacaoRelatorio): IndicacaoRelatorio {
  if (r.status !== "Ganho" || r.recebidoCliente == null) return r;
  return {
    ...r,
    recebido: r.recebidoCliente,
    abertoVencido: r.abertoVencidoCliente ?? r.abertoVencido,
    repasses: r.repasses ? { ...r.repasses, pago: r.repasses.pagoCliente ?? r.repasses.pago, aberto: r.repasses.abertoCliente ?? r.repasses.aberto } : r.repasses,
  };
}

/* ---------------------------------------------------------------------- tela */

export function IndicacoesDashboard({
  relatorio,
  error,
  verRepasses = true,
  usuario,
}: {
  relatorio: RelatorioIndicacoes | null;
  error: string | null;
  /** Gestor de área vê a tela sem os repasses (o servidor já tirou os dados). */
  verRepasses?: boolean;
  usuario: UsuarioRevisao;
}): JSX.Element {
  // Gestor abre direto na revisão de quem indicou (o que ele veio fazer); os demais, no ranking.
  const [aba, setAba] = useState<Aba>(usuario.lider ? "revisao" : "indicadores");
  const abas = useMemo(() => ABAS.filter((a) => verRepasses || a.key !== "repasses"), [verRepasses]);
  const abasRef = useRef<HTMLDivElement>(null);
  const [filtros, setFiltros] = useState<Filtros>(SEM_FILTRO);
  const [detalhe, setDetalhe] = useState<IndicacaoRelatorio | null>(null);
  const [modo, setModo] = useState<ModoValores>("contrato");
  const muda = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros((f) => ({ ...f, [k]: v }));

  // "Cliente inteiro" troca honorários e repasses das ganhas pelos do cliente no período; o resto da tela não muda.
  const todas = useMemo(() => {
    const lista = relatorio?.indicacoes ?? [];
    return modo === "cliente" ? lista.map(valoresDoCliente) : lista;
  }, [relatorio, modo]);
  const originais = useMemo(() => new Map((relatorio?.indicacoes ?? []).map((r) => [r.dealId, r])), [relatorio]);
  const pessoas = useMemo(() => relatorio?.pessoas ?? {}, [relatorio]);
  const anos = useMemo(() => [...new Set(todas.map((r) => anoDe(r.dataIndicacao)))].sort(), [todas]);
  const base = useMemo(() => aplicaFiltros(todas, filtros), [todas, filtros]);
  const geral = useMemo(() => resumoGeral(base), [base]);
  // O painel "Por tipo" mostra todos os tipos (é ele que escolhe o tipo), com os demais filtros aplicados.
  const tipos = useMemo(() => resumoPorTipo(aplicaFiltros(todas, filtros, "tipo")), [todas, filtros]);
  const serie = useMemo(() => serieMensal(base), [base]);
  const opcoes = useMemo(() => opcoesDosFiltros(todas, filtros), [todas, filtros]);
  const filtrado = temFiltro(filtros);
  // Revisões ao vivo ficam na tela (não só na aba) para a aba "Revisar quem indica" mostrar quanto falta.
  const revisoesAoVivo = useRevisoes();
  const aFazerRevisao = useMemo(
    () => aFazerDoGestor(pessoasParaRevisao(relatorio?.indicacoes ?? [], pessoas), revisoesAoVivo.revisoes, usuario.appUserId, usuario.equipe),
    [relatorio, pessoas, revisoesAoVivo.revisoes, usuario.appUserId, usuario.equipe],
  );

  if (!relatorio) {
    return (
      <div className="flex flex-col items-center rounded-(--radius-v2-xl) border border-border bg-white px-4 py-12 text-center">
        <Database className="size-6 text-muted-foreground" aria-hidden />
        <p className="mt-3 text-sm font-semibold text-foreground">O relatório de indicações ainda não foi publicado.</p>
        <p className="mt-1 max-w-md text-[13px] leading-5 text-muted-foreground">{error ?? "Rode o script relatorio-indicacoes/gerar-relatorio.ps1 para gerar e publicar os dados."}</p>
      </div>
    );
  }

  const abrirIndicador = (chave: string) => {
    muda("indicador", chave);
    setAba("clientes");
  };
  const abaAtual = abas.find((a) => a.key === aba) ?? abas[0];

  const irParaRevisao = () => {
    setAba("revisao");
    abasRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  return (
    <TooltipProvider delayDuration={200} skipDelayDuration={150}>
      <Tabs value={aba} onValueChange={(v) => setAba(v as Aba)} className="w-full min-w-0 gap-6">
        {/* Abas no topo, logo abaixo do título: a revisão é a primeira e mostra quanto falta (08/12/2026). */}
        <div ref={abasRef} className="scroll-mt-4">
          <div className="max-w-full overflow-x-auto overflow-y-hidden border-b border-border">
            <TabsList variant="line" aria-label="Seções de indicações" className="h-auto min-w-max justify-start gap-1 bg-transparent p-0">
              {abas.map((t) => (
                <TabsTrigger key={t.key} value={t.key} className="h-10 flex-none px-3 text-sm font-medium group-data-horizontal/tabs:after:bottom-0">
                  {t.key === "revisao" && <PenLine className="mr-1.5 size-3.5" aria-hidden />}
                  {t.label}
                  {t.key === "revisao" && !revisoesAoVivo.carregando && aFazerRevisao > 0 && (
                    <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-gold px-1.5 text-[11px] font-semibold tabular-nums text-brand-navy">
                      {aFazerRevisao}
                      <span className="sr-only"> a fazer</span>
                    </span>
                  )}
                  {t.key === "conferencia" && geral.clientesComPendencia > 0 && <span className="ml-1.5 rounded-full bg-warning-bg px-1.5 text-[11px] font-semibold tabular-nums text-warning-text">{geral.clientesComPendencia}</span>}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <p className="mt-2.5 text-[13px] text-muted-foreground">{AJUDA[abaAtual.ajuda].texto}</p>
        </div>

        {/* Busca, filtros, números e gráficos só valem para as abas do relatório; a revisão usa todos os leads. */}
        {aba !== "revisao" && (
          <>
            {usuario.lider && (
              <section
                aria-label="Revisão de quem indica"
                className="flex flex-col gap-3 rounded-(--radius-v2-xl) border border-brand-gold/50 bg-brand-cream px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-navy">
                    <PenLine className="size-4 text-brand-gold" aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Revise quem indicou os leads da sua equipe
                      {!revisoesAoVivo.carregando && aFazerRevisao > 0 && <span className="font-normal text-muted-foreground"> · {plural(aFazerRevisao, "pessoa falta", "pessoas faltam")}</span>}
                    </p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      Combinado na reunião dos sócios: confira o nome, o tipo e a empresa de quem indicou cada lead. Uma pessoa de cada vez, em poucos minutos.
                    </p>
                  </div>
                </div>
                <Button type="button" onClick={irParaRevisao} className="shrink-0">
                  Ir para a revisão <ArrowRight className="ml-1.5 size-4" aria-hidden />
                </Button>
              </section>
            )}
            <section aria-label="Contexto, busca e filtros" className="rounded-(--radius-v2-xl) border border-border bg-white">
              {/* Contexto: período, data dos dados e fontes */}
              <div className="flex flex-col gap-3 rounded-t-(--radius-v2-xl) border-b border-border bg-surface-subtle px-4 py-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarRange className="size-4" aria-hidden />
                    <span>
                      Indicações de <strong className="font-semibold text-foreground">{dataBr(relatorio.carga.periodoInicio)}</strong> a <strong className="font-semibold text-foreground">{dataBr(relatorio.carga.periodoFim)}</strong>
                    </span>
                    <Ajuda chave="periodo" />
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    Dados de <span className="tabular-nums text-foreground">{new Date(relatorio.carga.geradoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: BR_TIMEZONE })}</span>
                    <Ajuda chave="atualizadoEm" />
                  </span>
                  {relatorio.carga.auditoria && <SeloAuditoria auditoria={relatorio.carga.auditoria} onAbrir={() => setAba("conferencia")} />}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    Fontes <Ajuda chave="fontes" />
                  </span>
                  <FontesDados ajuda={AJUDA_FONTES} />
                </div>
              </div>

              {/* Busca e filtros: valem para a tela inteira */}
              <div className="flex flex-col gap-3 px-4 py-3">
                <div className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-center">
                  <BuscaGlobal valor={filtros.busca} onChange={(v) => muda("busca", v)} todas={todas} pessoas={pessoas} onIndicador={abrirIndicador} onCliente={setDetalhe} />
                  <div className="flex items-center gap-1.5">
                    <SegmentedTabs label="Ano da indicação" value={filtros.ano} onChange={(v) => muda("ano", v)} options={[{ key: "todos", label: "24 meses" }, ...anos.map((a) => ({ key: a, label: a }))]} />
                    <Ajuda chave="filtroAno" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground">Valores</span>
                    <SegmentedTabs<ModoValores>
                      label={verRepasses ? "Honorários e repasses de" : "Honorários de"}
                      value={modo}
                      onChange={setModo}
                      options={[
                        { key: "contrato", label: "Contrato da indicação" },
                        { key: "cliente", label: "Cliente inteiro" },
                      ]}
                    />
                    <Ajuda chave="modoValores" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <FiltroSelect rotulo="Tipo" chave="filtroTipoIndicacao" valor={filtros.tipo} onChange={(v) => muda("tipo", v)} opcoes={opcoes.tipos} />
                  <FiltroSelect rotulo="Área" chave="filtroArea" valor={filtros.area} onChange={(v) => muda("area", v)} opcoes={opcoes.areas} />
                  <FiltroSelect rotulo="Situação" chave="filtroSituacao" valor={filtros.situacao} onChange={(v) => muda("situacao", v as IndicacaoStatus | null)} opcoes={opcoes.situacoes} />
                  <FiltroSelect rotulo="Assinatura" chave="filtroAssinatura" valor={filtros.assinatura} onChange={(v) => muda("assinatura", v as SituacaoAssinatura | null)} opcoes={opcoes.assinaturas} />
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={filtros.pendencia}
                      onClick={() => muda("pendencia", !filtros.pendencia)}
                      className={cn("inline-flex h-9 items-center gap-1.5 rounded-(--radius-v2-md) border px-3 text-[13px] font-medium transition-colors", filtros.pendencia ? "border-warning-border bg-warning-bg text-warning-text" : "border-input bg-white text-neutral-700 hover:bg-neutral-50", focusRing)}
                    >
                      <TriangleAlert className="size-3.5" aria-hidden />
                      Só com pendência
                      <span className="tabular-nums opacity-70">{opcoes.pendencias}</span>
                    </button>
                    <Ajuda chave="filtroPendencia" />
                  </span>
                </div>
              </div>

              {filtrado && <FiltrosAtivos filtros={filtros} todas={todas} pessoas={pessoas} total={todas.length} mostrando={base.length} onMuda={muda} onLimpar={() => setFiltros(SEM_FILTRO)} />}
            </section>

            {/* KPIs */}
            <section aria-label="Resumo" className={cn("grid gap-px overflow-hidden rounded-(--radius-v2-xl) border border-border bg-border sm:grid-cols-2", verRepasses ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
              <Kpi icone={Handshake} rotulo="Indicações" chave="kpiIndicacoes" valor={geral.indicacoes.toLocaleString("pt-BR")}>
                <BarraComposicao ganhas={geral.ganhas} emAndamento={geral.emAndamento} perdidas={geral.perdidas} />
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-[2px] bg-chart-2" aria-hidden />
                    {geral.ganhas} ganhas
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-[2px] bg-chart-1" aria-hidden />
                    {geral.emAndamento} em andamento
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className={cn("size-2 rounded-[2px]", COR_PERDIDA)} aria-hidden />
                    {geral.perdidas} perdidas
                  </span>
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  feitas por {plural(geral.indicadores, "pessoa ou empresa", "pessoas e empresas")} <Ajuda chave="kpiIndicadores" />
                </p>
              </Kpi>
              <Kpi icone={Trophy} rotulo="Clientes ganhos" chave="kpiGanhos" valor={geral.ganhas.toLocaleString("pt-BR")} lateral={<Anel valor={geral.conversao} />}>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <strong className="font-semibold text-foreground">{pct(geral.conversao)}</strong> de conversão <Ajuda chave="kpiConversao" />
                </p>
              </Kpi>
              <Kpi icone={Banknote} rotulo={modo === "cliente" ? "Pago pelos clientes" : "Honorários recebidos"} chave="kpiHonorarios" valor={money(geral.recebido)}>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span className={cn(geral.abertoVencido > 0 && "font-semibold text-warning-text")}>{money(geral.abertoVencido)}</span> vencidos em aberto <Ajuda chave="kpiVencidoAberto" />
                </p>
              </Kpi>
              {verRepasses && (
                <Kpi icone={HandCoins} rotulo={modo === "cliente" ? "Repasses pagos (cliente)" : "Repasses pagos (contrato)"} chave="kpiRepasses" valor={money(geral.repassesPagos)}>
                  <Barra valor={geral.repassesPagos} max={geral.recebido} cor="bg-chart-3" />
                  <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <strong className="font-semibold text-foreground">{pct(geral.recebido > 0 ? geral.repassesPagos / geral.recebido : null, 1)}</strong> dos honorários recebidos <Ajuda chave="kpiRepassesPercentual" />
                  </p>
                </Kpi>
              )}
            </section>

            {/* Evolução + por tipo */}
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <Panel title="Evolução das indicações" description="Por mês em que o negócio foi criado no RD. Passe o mouse numa coluna para ver o mês." info={AJUDA.porMes.texto} action={<Legenda />}>
                {serie.length > 0 ? <EvolucaoMensal serie={serie} altura={290} /> : <Vazio texto="Nenhuma indicação com esses filtros." />}
              </Panel>
              <PorTipo tipos={tipos} tipoAtivo={filtros.tipo} onTipo={(t) => muda("tipo", t)} />
            </div>
          </>
        )}

        <TabsContent value="revisao">
          <AbaRevisao
            rows={relatorio.indicacoes}
            pessoas={pessoas}
            fotosLideres={relatorio.fotosLideres}
            usuario={usuario}
            revisoesAoVivo={revisoesAoVivo}
            onAbrirLead={(dealId) => setDetalhe(todas.find((r) => r.dealId === dealId) ?? null)}
          />
        </TabsContent>
        <TabsContent value="indicadores">
          <AbaIndicadores rows={base} pessoas={pessoas} onIndicador={abrirIndicador} verRepasses={verRepasses} />
        </TabsContent>
        <TabsContent value="clientes">
          <AbaClientes rows={base} pessoas={pessoas} indicador={filtros.indicador} situacaoGlobal={filtros.situacao} onLimparIndicador={() => muda("indicador", null)} onAbrir={setDetalhe} verRepasses={verRepasses} />
        </TabsContent>
        <TabsContent value="servicos">
          <AbaServicos rows={base} />
        </TabsContent>
        {verRepasses && (
          <TabsContent value="repasses">
            <AbaRepasses relatorio={relatorio} rows={base} filtrado={filtrado} pessoas={pessoas} onAbrir={(dealId) => setDetalhe(todas.find((r) => r.dealId === dealId) ?? null)} />
          </TabsContent>
        )}
        <TabsContent value="conferencia">
          <AbaConferencia rows={base} pessoas={pessoas} onAbrir={setDetalhe} auditoria={relatorio.carga.auditoria} />
        </TabsContent>
      </Tabs>
      <IndicacaoDrawer row={detalhe ? (originais.get(detalhe.dealId) ?? detalhe) : null} pessoas={pessoas} onClose={() => setDetalhe(null)} verRepasses={verRepasses} />
    </TooltipProvider>
  );
}

/* ------------------------------------------------------------------- busca global */

type Sugestao =
  | { tipo: "indicador"; chave: string; nome: string; tipoIndicacao: string; indicacoes: number; ganhas: number }
  | { tipo: "cliente"; row: IndicacaoRelatorio };

/** Trecho buscado em destaque (só quando tirar acento não muda o tamanho do texto, o que vale para nomes em português). */
function Destaque({ texto, q }: { texto: string; q: string }) {
  const n = normaliza(texto);
  const i = q ? n.indexOf(q) : -1;
  if (i < 0 || n.length !== texto.length) return <>{texto}</>;
  return (
    <>
      {texto.slice(0, i)}
      <mark className="rounded-[2px] bg-brand-gold/30 text-inherit">{texto.slice(i, i + q.length)}</mark>
      {texto.slice(i + q.length)}
    </>
  );
}

/**
 * Busca da tela: o texto filtra tudo enquanto se digita; as sugestões levam direto a uma pessoa
 * (filtra a tela pelas indicações dela) ou a um cliente (abre o detalhe). Atalho: tecla "/".
 */
function BuscaGlobal({
  valor,
  onChange,
  todas,
  pessoas,
  onIndicador,
  onCliente,
}: {
  valor: string;
  onChange: (v: string) => void;
  todas: IndicacaoRelatorio[];
  pessoas: Record<string, PessoaTela>;
  onIndicador: (chave: string) => void;
  onCliente: (row: IndicacaoRelatorio) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listaId = useId();
  const q = normaliza(valor.trim());

  useEffect(() => {
    const atalho = (e: globalThis.KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (alvo && (alvo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName))) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", atalho);
    return () => window.removeEventListener("keydown", atalho);
  }, []);

  const sugestoes = useMemo<Sugestao[]>(() => {
    if (q.length < 2) return [];
    const porPessoa = new Map<string, Extract<Sugestao, { tipo: "indicador" }>>();
    for (const r of todas) {
      if (!normaliza(r.indicador.nome).includes(q)) continue;
      const chave = chaveIndicador(r);
      const atual = porPessoa.get(chave) ?? { tipo: "indicador" as const, chave, nome: r.indicador.nome, tipoIndicacao: r.indicador.tipo, indicacoes: 0, ganhas: 0 };
      atual.indicacoes += 1;
      if (r.status === "Ganho") atual.ganhas += 1;
      porPessoa.set(chave, atual);
    }
    const indicadores = [...porPessoa.values()].sort((a, b) => b.ganhas - a.ganhas || b.indicacoes - a.indicacoes).slice(0, 5);
    const clientes = todas
      .filter((r) => normaliza(`${nomeDoCliente(r)} ${r.cliente}`).includes(q))
      .sort((a, b) => Number(b.status === "Ganho") - Number(a.status === "Ganho") || b.recebido - a.recebido)
      .slice(0, 6)
      .map((row) => ({ tipo: "cliente" as const, row }));
    return [...indicadores, ...clientes];
  }, [todas, q]);

  const mostrar = aberto && q.length >= 2;
  const escolher = (s: Sugestao) => {
    if (s.tipo === "indicador") onIndicador(s.chave);
    else onCliente(s.row);
    onChange("");
    setAberto(false);
  };
  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && sugestoes.length > 0) {
      e.preventDefault();
      setAberto(true);
      setAtivo((i) => (i + 1) % sugestoes.length);
    } else if (e.key === "ArrowUp" && sugestoes.length > 0) {
      e.preventDefault();
      setAtivo((i) => (i - 1 + sugestoes.length) % sugestoes.length);
    } else if (e.key === "Enter" && mostrar && sugestoes[ativo]) {
      e.preventDefault();
      escolher(sugestoes[ativo]);
    } else if (e.key === "Escape") {
      if (mostrar) setAberto(false);
      else onChange("");
    }
  };
  const primeiroCliente = sugestoes.findIndex((s) => s.tipo === "cliente");

  return (
    <div className="relative w-full xl:max-w-[440px] xl:flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label="Buscar cliente ou quem indicou"
        aria-autocomplete="list"
        aria-expanded={mostrar}
        aria-controls={listaId}
        aria-activedescendant={mostrar && sugestoes[ativo] ? `${listaId}-${ativo}` : undefined}
        value={valor}
        onChange={(e) => {
          onChange(e.target.value);
          setAtivo(0);
          setAberto(true);
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onKeyDown={teclas}
        placeholder="Buscar cliente ou quem indicou"
        className={cn("h-10 w-full rounded-(--radius-v2-md) border border-input bg-white pl-9 pr-16 text-sm text-foreground placeholder:text-text-placeholder-v2 [&::-webkit-search-cancel-button]:hidden", "focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20")}
      />
      <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
        {valor ? (
          <button type="button" onClick={() => onChange("")} aria-label="Limpar a busca" className={cn("inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-neutral-100 hover:text-foreground", focusRing)}>
            <X className="size-3.5" aria-hidden />
          </button>
        ) : (
          <kbd className="rounded-[5px] border border-border bg-surface-subtle px-1.5 font-sans text-[11px] leading-5 text-muted-foreground" title='Atalho: tecla "/"'>
            /
          </kbd>
        )}
        <Ajuda chave="busca" />
      </span>

      {mostrar && (
        <div id={listaId} role="listbox" aria-label="Sugestões" className="absolute left-0 top-full z-40 mt-1.5 max-h-[440px] w-full min-w-[min(420px,calc(100vw-2rem))] overflow-y-auto rounded-(--radius-v2-xl) border border-border bg-popover p-1.5 shadow-(--shadow-v2-md)">
          {sugestoes.length === 0 && <p className="px-3 py-4 text-center text-[13px] text-muted-foreground">Nenhum cliente ou pessoa com “{valor.trim()}”.</p>}
          {sugestoes.map((s, i) => (
            <div key={s.tipo === "indicador" ? `i-${s.chave}` : `c-${s.row.dealId}`}>
              {i === 0 && s.tipo === "indicador" && <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Quem indicou</p>}
              {i === primeiroCliente && <p className={cn("px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground", i > 0 && "mt-1 border-t border-border pt-2.5")}>Clientes</p>}
              <div
                id={`${listaId}-${i}`}
                role="option"
                aria-selected={i === ativo}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(s)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-(--radius-v2-md) px-2.5 py-2", i === ativo && "bg-accent")}
              >
                {s.tipo === "indicador" ? (
                  <>
                    <PessoaAvatar nome={s.nome} tipo={s.tipoIndicacao} pessoa={pessoas[s.nome]} tamanho={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">
                        <Destaque texto={s.nome} q={q} />
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {s.tipoIndicacao} · {plural(s.indicacoes, "indicação", "indicações")} · {s.ganhas} {s.ganhas === 1 ? "ganha" : "ganhas"}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-interactive-700">Filtrar</span>
                  </>
                ) : (
                  <>
                    <ClientLogo name={nomeDoCliente(s.row)} logoUrl={s.row.logoUrl} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">
                        <Destaque texto={nomeDoCliente(s.row)} q={q} />
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {dataBr(s.row.dataIndicacao)} · indicado por {s.row.indicador.nome}
                      </span>
                    </span>
                    <StatusPill status={s.row.status} />
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- selects */

const TODOS = "__todos__";

function FiltroSelect({ rotulo, chave, valor, onChange, opcoes }: { rotulo: string; chave: ChaveAjuda; valor: string | null; onChange: (v: string | null) => void; opcoes: Opcao[] }) {
  const labels = useMemo(() => Object.fromEntries(opcoes.map((o) => [o.valor, o.rotulo])), [opcoes]);
  return (
    <span className="inline-flex items-center gap-1">
      <Select value={valor ?? TODOS} onValueChange={(v) => onChange(v == null || v === TODOS ? null : String(v))}>
        <SelectTrigger size="sm" aria-label={rotulo} className={cn("min-w-[148px] bg-white text-[13px]", valor && "border-interactive-300 bg-interactive-50 text-interactive-700")}>
          <span className={cn("shrink-0", valor ? "text-interactive-700/80" : "text-muted-foreground")}>{rotulo}:</span>
          <CrmSelectValue value={valor} labels={labels} placeholder="Todos" className="font-medium" />
        </SelectTrigger>
        <CrmSelectContent>
          <CrmSelectItem value={TODOS}>Todos</CrmSelectItem>
          {opcoes.map((o) => (
            <CrmSelectItem key={o.valor} value={o.valor}>
              {o.icone}
              <span className={cn(o.n === 0 && "text-muted-foreground")}>{o.rotulo}</span>
              <span className="ml-auto pl-6 text-xs tabular-nums text-muted-foreground">{o.n}</span>
            </CrmSelectItem>
          ))}
        </CrmSelectContent>
      </Select>
      <Ajuda chave={chave} />
    </span>
  );
}

/* ------------------------------------------------------------------- chips dos filtros */

function Chip({ rotulo, icone, dica, children, onRemover }: { rotulo: string; icone?: ReactNode; dica?: Dica; children: ReactNode; onRemover: () => void }) {
  return (
    <li className={cn("inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-interactive-300 bg-interactive-50 pr-1 text-xs font-medium text-interactive-700", icone ? "pl-0.5" : "pl-2.5")}>
      {icone}
      <ComDica dica={dica} className="min-w-0">
        <span className="truncate">{children}</span>
      </ComDica>
      <button type="button" onClick={onRemover} aria-label={`Tirar o filtro ${rotulo}`} className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full hover:bg-interactive-100", focusRing)}>
        <X className="size-3" aria-hidden />
      </button>
    </li>
  );
}

function FiltrosAtivos({
  filtros: f,
  todas,
  pessoas,
  total,
  mostrando,
  onMuda,
  onLimpar,
}: {
  filtros: Filtros;
  todas: IndicacaoRelatorio[];
  pessoas: Record<string, PessoaTela>;
  total: number;
  mostrando: number;
  onMuda: <K extends keyof Filtros>(k: K, v: Filtros[K]) => void;
  onLimpar: () => void;
}) {
  const indicador = f.indicador ? todas.find((r) => chaveIndicador(r) === f.indicador)?.indicador : null;
  return (
    <div className="flex flex-col gap-2 border-t border-border px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <ul className="flex min-w-0 flex-wrap items-center gap-1.5" aria-label="Filtros aplicados">
        {indicador && (
          <Chip rotulo={indicador.nome} dica={AJUDA.filtroIndicador} icone={<PessoaAvatar nome={indicador.nome} tipo={indicador.tipo} pessoa={pessoas[indicador.nome]} tamanho={24} />} onRemover={() => onMuda("indicador", null)}>
            Indicadas por {indicador.nome}
          </Chip>
        )}
        {f.busca.trim() && (
          <Chip rotulo="da busca" icone={<Search className="ml-1.5 size-3.5" aria-hidden />} onRemover={() => onMuda("busca", "")}>
            “{f.busca.trim()}”
          </Chip>
        )}
        {f.ano !== "todos" && (
          <Chip rotulo={`do ano ${f.ano}`} onRemover={() => onMuda("ano", "todos")}>
            Indicadas em {f.ano}
          </Chip>
        )}
        {f.tipo && (
          <Chip rotulo={f.tipo} icone={<TipoIcone tipo={f.tipo} tamanho={24} />} onRemover={() => onMuda("tipo", null)}>
            {f.tipo}
          </Chip>
        )}
        {f.area && (
          <Chip rotulo={f.area} icone={<PracticeAreaIconBadge area={f.area} size="xs" />} onRemover={() => onMuda("area", null)}>
            {f.area}
          </Chip>
        )}
        {f.situacao && (
          <Chip rotulo={f.situacao} dica={AJUDA_STATUS[f.situacao]} onRemover={() => onMuda("situacao", null)}>
            {ROTULO_SITUACAO[f.situacao]}
          </Chip>
        )}
        {f.assinatura && (
          <Chip rotulo={`assinatura ${f.assinatura}`} dica={AJUDA_ASSINATURA[f.assinatura]} onRemover={() => onMuda("assinatura", null)}>
            Contrato: {f.assinatura.toLowerCase()}
          </Chip>
        )}
        {f.pendencia && (
          <Chip rotulo="só com pendência" icone={<TriangleAlert className="ml-1.5 size-3.5" aria-hidden />} onRemover={() => onMuda("pendencia", false)}>
            Com pendência
          </Chip>
        )}
      </ul>
      <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
        <span>
          <strong className="font-semibold tabular-nums text-foreground">{mostrando.toLocaleString("pt-BR")}</strong> de {total.toLocaleString("pt-BR")} indicações
        </span>
        <button type="button" onClick={onLimpar} className={cn("inline-flex items-center gap-1 font-medium text-interactive-700 hover:underline", focusRing)}>
          <FilterX className="size-3.5" aria-hidden />
          Limpar filtros
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ KPIs */

function Kpi({ icone: Icone, rotulo, chave, valor, lateral, children }: { icone: typeof Handshake; rotulo: string; chave: ChaveAjuda; valor: string; lateral?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col bg-white p-4 sm:p-5">
      <p className="flex items-center gap-2 text-[13px] font-medium leading-5 text-muted-foreground">
        <Icone className="size-4 shrink-0" aria-hidden />
        {rotulo}
        <Ajuda chave={chave} />
      </p>
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-3xl font-bold leading-[38px] tracking-[-0.02em] tabular-nums text-foreground">{valor}</p>
        {lateral}
      </div>
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

/* --------------------------------------------------------------- Por tipo */

type OrdemTipo = "recebido" | "indicacoes" | "conversao";
const ORDEM_TIPO: Record<OrdemTipo, { rotulo: string; frase: string; cor: string }> = {
  recebido: { rotulo: "Honorários", frase: "honorários recebidos", cor: "bg-chart-3" },
  indicacoes: { rotulo: "Indicações", frase: "número de indicações", cor: "bg-chart-1" },
  conversao: { rotulo: "Conversão", frase: "conversão (ganhas ÷ encerradas)", cor: "bg-chart-2" },
};

const encerradas = (t: { ganhas: number; perdidas: number }) => t.ganhas + t.perdidas;

/**
 * Por tipo de quem indicou. O seletor escolhe a ordem; o número em destaque e a barra mostram a mesma medida, e a
 * linha de baixo traz todas (a escolhida em negrito), para a ordem nunca parecer fora de lugar.
 */
function PorTipo({ tipos, tipoAtivo, onTipo }: { tipos: ReturnType<typeof resumoPorTipo>; tipoAtivo: string | null; onTipo: (t: string | null) => void }) {
  const [ordem, setOrdem] = useState<OrdemTipo>("recebido");
  const ordenados = useMemo(
    () =>
      [...tipos].sort((a, b) =>
        ordem === "recebido"
          ? b.recebido - a.recebido || b.ganhas - a.ganhas
          : ordem === "indicacoes"
            ? b.indicacoes - a.indicacoes || b.ganhas - a.ganhas
            : (b.conversao ?? -1) - (a.conversao ?? -1) || encerradas(b) - encerradas(a),
      ),
    [tipos, ordem],
  );
  const valor = (t: (typeof tipos)[number]) => (ordem === "recebido" ? t.recebido : ordem === "indicacoes" ? t.indicacoes : (t.conversao ?? 0) * 100);
  const max = ordem === "conversao" ? 100 : Math.max(1, ...tipos.map(valor));
  const destaque = (t: (typeof tipos)[number]) =>
    ordem === "recebido" ? money(t.recebido) : ordem === "indicacoes" ? plural(t.indicacoes, "indicação", "indicações") : pct(t.conversao);
  const sub = (t: (typeof tipos)[number]) =>
    ordem === "conversao" ? `${t.ganhas} de ${plural(encerradas(t), "encerrada", "encerradas")}` : `${t.indicadores} ${t.indicadores === 1 ? "indicou" : "indicaram"}`;
  const forte = (k: OrdemTipo) => (ordem === k ? "font-semibold text-foreground" : "");

  return (
    <Panel title="Por tipo de indicação" description={`Ordenado por ${ORDEM_TIPO[ordem].frase}; a barra mostra a mesma medida. Clique num tipo para filtrar a tela toda.`} info={AJUDA.porTipo.texto}>
      <div className="mb-3 flex items-center gap-1.5">
        <SegmentedTabs<OrdemTipo>
          label="Ordenar por"
          value={ordem}
          onChange={setOrdem}
          options={(Object.keys(ORDEM_TIPO) as OrdemTipo[]).map((k) => ({ key: k, label: ORDEM_TIPO[k].rotulo }))}
        />
        <Ajuda chave="ordemPorTipo" />
      </div>
      {tipos.length === 0 && <Vazio texto="Nenhuma indicação com esses filtros." />}
      <ol className="-mx-2 space-y-1">
        {ordenados.map((t, i) => {
          const ativo = tipoAtivo === t.tipo;
          return (
            <li key={t.tipo}>
              <CartaoClicavel onClick={() => onTipo(ativo ? null : t.tipo)} rotulo={ativo ? `Tirar o filtro ${t.tipo}` : `Filtrar a tela por ${t.tipo}`} ativo={ativo} className={cn("rounded-(--radius-v2-md) transition-colors", ativo ? "bg-interactive-50 ring-1 ring-interactive-300" : "hover:bg-neutral-50")}>
                <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-2 py-2">
                  <span className="w-4 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <TipoIcone tipo={t.tipo} tamanho={32} />
                  <span className="min-w-0">
                    <Interativo>
                      <ComDica dica={AJUDA_TIPO_INDICACAO[t.tipo]}>
                        <span className="block truncate text-[13px] font-semibold text-foreground">{t.tipo}</span>
                      </ComDica>
                    </Interativo>
                    <span className="block text-xs leading-5 text-muted-foreground">
                      <span className={forte("indicacoes")}>{plural(t.indicacoes, "indicação", "indicações")}</span> · {t.ganhas} {t.ganhas === 1 ? "ganha" : "ganhas"} ·{" "}
                      <span className={forte("conversao")}>{pct(t.conversao)} conversão</span> · <span className={forte("recebido")}>{money(t.recebido)}</span>
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-[15px] font-bold tabular-nums text-foreground">{destaque(t)}</span>
                    <span className="block text-[11px] text-muted-foreground">{sub(t)}</span>
                  </span>
                  <Barra valor={valor(t)} max={max} cor={ORDEM_TIPO[ordem].cor} className="col-span-3 col-start-2" />
                </div>
              </CartaoClicavel>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

/* ------------------------------------------------------------------ Quem indica */

type OrdemIndicador = "recebido" | "ganhas" | "indicacoes" | "conversao" | "repassesPagos";

function AbaIndicadores({ rows, pessoas, onIndicador, verRepasses }: { rows: IndicacaoRelatorio[]; pessoas: Record<string, PessoaTela>; onIndicador: (chave: string) => void; verRepasses: boolean }) {
  const ranking = useMemo(() => resumoPorIndicador(rows), [rows]);
  const [todos, setTodos] = useState(false);
  const [ordem, setOrdem] = useState<OrdemIndicador>("recebido");
  const [desc, setDesc] = useState(true);
  const comGanho = useMemo(() => ranking.filter((r) => r.ganhas > 0), [ranking]);
  const ordenada = useMemo(() => {
    const lista = [...(todos ? ranking : comGanho)];
    lista.sort((a, b) => {
      const va = a[ordem] ?? -1;
      const vb = b[ordem] ?? -1;
      return (desc ? vb - va : va - vb) || b.recebido - a.recebido || a.nome.localeCompare(b.nome, "pt-BR");
    });
    return lista;
  }, [ranking, comGanho, todos, ordem, desc]);
  const podio = comGanho.slice(0, 3);

  const ordenar = (k: OrdemIndicador) => {
    if (k === ordem) setDesc((d) => !d);
    else {
      setOrdem(k);
      setDesc(true);
    }
  };

  if (ranking.length === 0) return <Vazio texto="Nenhuma indicação com esses filtros." />;

  return (
    <div className="space-y-5">
      {podio.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3">
          {podio.map((r, i) => (
            <CartaoPodio key={r.chave} posicao={i + 1} indicador={r} pessoa={pessoas[r.nome]} onAbrir={() => onIndicador(r.chave)} />
          ))}
        </div>
      )}

      <Panel
        title="Ranking de quem indica"
        description={`${plural(comGanho.length, "pessoa ou empresa trouxe", "pessoas e empresas trouxeram")} ao menos um cliente. Clique numa linha para ver os clientes.`}
        info={AJUDA.ranking.texto}
        action={
          <button type="button" onClick={() => setTodos((v) => !v)} className={cn("text-[13px] font-medium text-interactive-700 hover:underline", focusRing)}>
            {todos ? "Só quem trouxe cliente" : `Ver todos (${ranking.length})`}
          </button>
        }
      >
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-y border-border bg-surface-subtle text-left text-xs text-muted-foreground">
                <th className="py-2.5 pl-4 pr-2 font-medium sm:pl-5">Quem indicou</th>
                <Th rotulo="Indicações" chave="colIndicacoes" k="indicacoes" ordem={ordem} desc={desc} onOrdenar={ordenar} />
                <Th rotulo="Ganhas" chave="colGanhas" k="ganhas" ordem={ordem} desc={desc} onOrdenar={ordenar} />
                <Th rotulo="Conversão" chave="colConversao" k="conversao" ordem={ordem} desc={desc} onOrdenar={ordenar} />
                <th className="px-2 py-2.5 font-medium">
                  <Rotulo texto="Clientes" chave="colClientesGanhos" />
                </th>
                <th className="px-2 py-2.5 font-medium">
                  <Rotulo texto="Serviços" chave="colServicos" />
                </th>
                <Th rotulo="Honorários" chave="colHonorarios" k="recebido" ordem={ordem} desc={desc} onOrdenar={ordenar} ultima={!verRepasses} />
                {verRepasses && <Th rotulo="Repasses" chave="colRepasses" k="repassesPagos" ordem={ordem} desc={desc} onOrdenar={ordenar} ultima />}
              </tr>
            </thead>
            <tbody>
              {ordenada.map((r, i) => (
                <tr key={r.chave} onClick={() => onIndicador(r.chave)} className="group cursor-pointer border-b border-border last:border-b-0 hover:bg-interactive-50/40">
                  <td className="py-2.5 pl-4 pr-2 sm:pl-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                      <Pessoa nome={r.nome} tipo={r.tipo} pessoa={pessoas[r.nome]} tamanho={32} className="max-w-[260px]" />
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-neutral-700">{r.indicacoes}</td>
                  <td className="px-2 py-2.5 text-right font-semibold tabular-nums">{r.ganhas}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-neutral-700">{pct(r.conversao)}</td>
                  <td className="px-2 py-2.5">
                    {r.clientes.length === 0 && r.leads.length === 0 ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-col items-start gap-1">
                        {r.clientes.length > 0 && <PilhaDeLogos clientes={r.clientes} />}
                        <LeadsDoIndicador leads={r.leads} nomes={r.clientes.length === 0} />
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    <AreasIcones areas={r.areas.slice(0, 6)} />
                  </td>
                  <td className={cn("px-2 py-2.5 text-right font-semibold tabular-nums", !verRepasses && "pr-4 sm:pr-5")}>{r.recebido > 0 ? money(r.recebido) : "—"}</td>
                  {verRepasses && <td className="py-2.5 pl-2 pr-4 text-right tabular-nums text-neutral-700 sm:pr-5">{r.repassesPagos > 0 ? money(r.repassesPagos) : "—"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function Th({ rotulo, chave, k, ordem, desc, onOrdenar, ultima }: { rotulo: string; chave: ChaveAjuda; k: OrdemIndicador; ordem: OrdemIndicador; desc: boolean; onOrdenar: (k: OrdemIndicador) => void; ultima?: boolean }) {
  const ativa = ordem === k;
  const Seta = desc ? ArrowDown : ArrowUp;
  return (
    <th className={cn("px-2 py-2.5 text-right font-medium", ultima && "pr-4 sm:pr-5")} aria-sort={ativa ? (desc ? "descending" : "ascending") : "none"}>
      <span className="inline-flex items-center justify-end gap-1">
        <button type="button" onClick={() => onOrdenar(k)} className={cn("inline-flex items-center gap-1 rounded-sm hover:text-foreground", focusRing, ativa && "font-semibold text-foreground")}>
          {rotulo}
          <Seta className={cn("size-3", !ativa && "opacity-0")} aria-hidden />
        </button>
        <Ajuda chave={chave} />
      </span>
    </th>
  );
}

const MEDALHA = ["bg-brand-gold text-brand-navy", "bg-neutral-200 text-neutral-700", "bg-[#E8C9A6] text-[#6B4421]"];

function CartaoPodio({ posicao, indicador: r, pessoa, onAbrir }: { posicao: number; indicador: ResumoIndicador; pessoa: PessoaTela | undefined; onAbrir: () => void }) {
  return (
    <CartaoClicavel onClick={onAbrir} rotulo={`Ver os clientes indicados por ${r.nome}`} className="min-w-0 rounded-(--radius-v2-xl) border border-border bg-white transition-[border-color,box-shadow] hover:border-interactive-300 hover:shadow-(--shadow-v2-sm)">
      <div className="flex flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="relative">
            <PessoaAvatar nome={r.nome} tipo={r.tipo} pessoa={pessoa} tamanho={48} />
            <span className={cn("absolute -bottom-1 -right-1 inline-flex size-5 items-center justify-center rounded-full text-[10px] font-bold ring-2 ring-white", MEDALHA[posicao - 1])}>{posicao}º</span>
          </div>
          <span className="text-right">
            <span className="block text-xl font-bold tabular-nums text-foreground">{money(r.recebido)}</span>
            <span className="block text-xs text-muted-foreground">honorários recebidos</span>
          </span>
        </div>
        <p className="mt-3 line-clamp-2 break-words text-[15px] font-semibold leading-snug text-foreground">{r.nome}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {r.tipo} · {r.ganhas} de {r.indicacoes} {r.indicacoes === 1 ? "indicação ganha" : "indicações ganhas"} · {pct(r.conversao)}
        </p>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
          <Interativo>
            <PilhaDeLogos clientes={r.clientes} max={5} />
          </Interativo>
          <Interativo>
            <AreasIcones areas={r.areas.slice(0, 4)} />
          </Interativo>
        </div>
      </div>
    </CartaoClicavel>
  );
}

/* --------------------------------------------------------------------- Clientes */

type OrdemCliente = "recebido" | "data" | "repasses";

function AbaClientes({
  rows,
  pessoas,
  indicador,
  situacaoGlobal,
  onLimparIndicador,
  onAbrir,
  verRepasses,
}: {
  rows: IndicacaoRelatorio[];
  pessoas: Record<string, PessoaTela>;
  indicador: string | null;
  situacaoGlobal: IndicacaoStatus | null;
  onLimparIndicador: () => void;
  onAbrir: (row: IndicacaoRelatorio) => void;
  verRepasses: boolean;
}) {
  // Sem filtro de situação na barra, a lista abre só com os ganhos (é a pergunta do relatório); "Todas" mostra o resto.
  const [soGanhos, setSoGanhos] = useState(true);
  const [ordem, setOrdem] = useState<OrdemCliente>("recebido");
  const lista = useMemo(() => {
    const filtrada = rows.filter((r) => situacaoGlobal || !soGanhos || r.status === "Ganho");
    return filtrada.sort((a, b) =>
      ordem === "data" ? b.dataIndicacao.localeCompare(a.dataIndicacao) : ordem === "repasses" ? (b.repasses?.pago ?? 0) - (a.repasses?.pago ?? 0) : b.recebido - a.recebido || b.dataIndicacao.localeCompare(a.dataIndicacao),
    );
  }, [rows, situacaoGlobal, soGanhos, ordem]);
  const filtroIndicador = indicador ? rows.find((r) => chaveIndicador(r) === indicador) : null;
  const totalRecebido = lista.reduce((s, r) => s + (r.status === "Ganho" ? r.recebido : 0), 0);

  return (
    <Panel
      title={filtroIndicador ? `Clientes indicados por ${filtroIndicador.indicador.nome}` : "Clientes indicados"}
      description={`${plural(lista.length, "cliente", "clientes")} · ${money(totalRecebido)} recebidos. Clique num cliente para ver o detalhe.`}
      info={AJUDA.abaClientes.texto}
      action={
        filtroIndicador ? (
          <span className="flex items-center gap-2 rounded-full border border-interactive-300 bg-interactive-50 py-0.5 pl-0.5 pr-1">
            <PessoaAvatar nome={filtroIndicador.indicador.nome} tipo={filtroIndicador.indicador.tipo} pessoa={pessoas[filtroIndicador.indicador.nome]} tamanho={24} />
            <span className="text-xs font-medium text-interactive-700">{filtroIndicador.indicador.nome}</span>
            <button type="button" onClick={onLimparIndicador} className={cn("inline-flex size-5 items-center justify-center rounded-full text-interactive-700 hover:bg-interactive-100", focusRing)} aria-label="Ver as indicações de todos">
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ) : undefined
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {!situacaoGlobal && (
          <>
            <SegmentedTabs<"ganhos" | "todas">
              label="Mostrar"
              value={soGanhos ? "ganhos" : "todas"}
              onChange={(v) => setSoGanhos(v === "ganhos")}
              options={[
                { key: "ganhos", label: "Só ganhos" },
                { key: "todas", label: "Todas as indicações" },
              ]}
            />
            <Ajuda chave="filtroSituacao" />
          </>
        )}
        <SegmentedTabs<OrdemCliente>
          label="Ordenar por"
          value={ordem}
          onChange={setOrdem}
          className={cn(!situacaoGlobal && "ml-1")}
          options={[
            { key: "recebido", label: "Maior honorário" },
            ...(verRepasses ? [{ key: "repasses" as const, label: "Maior repasse" }] : []),
            { key: "data", label: "Mais recentes" },
          ]}
        />
      </div>

      <div className="-mx-4 overflow-x-auto sm:-mx-5">
        <table className="w-full min-w-[1040px] text-sm">
          <thead>
            <tr className="border-y border-border bg-surface-subtle text-left text-xs text-muted-foreground">
              <th className="py-2.5 pl-4 pr-2 font-medium sm:pl-5">
                <Rotulo texto="Cliente" chave="colCliente" />
              </th>
              <th className="px-2 py-2.5 font-medium">
                <Rotulo texto="Quem indicou" chave="colQuemIndicou" />
              </th>
              <th className="px-2 py-2.5 font-medium">
                <Rotulo texto="Indicação" chave="colDataIndicacao" />
              </th>
              <th className="px-2 py-2.5 font-medium">
                <Rotulo texto="Serviço contratado" chave="colServicoContratado" />
              </th>
              <th className="px-2 py-2.5 font-medium">
                <Rotulo texto="Contrato" chave="colContrato" />
              </th>
              <th className="px-2 py-2.5 text-right font-medium">
                <Rotulo texto="Honorários" chave="colHonorarios" alinhar="end" />
              </th>
              {verRepasses && (
                <th className="px-2 py-2.5 text-right font-medium">
                  <Rotulo texto="Repasses" chave="colRepasses" alinhar="end" />
                </th>
              )}
              <th className="py-2.5 pl-2 pr-4 font-medium sm:pr-5">
                <Rotulo texto="Conferir" chave="colConferir" />
              </th>
            </tr>
          </thead>
          <tbody>
            {lista.map((r) => (
              <tr key={r.dealId} onClick={() => onAbrir(r)} className="cursor-pointer border-b border-border align-top last:border-b-0 hover:bg-interactive-50/40">
                <td className="py-3 pl-4 pr-2 sm:pl-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <ClientLogo name={nomeDoCliente(r)} logoUrl={r.logoUrl} size={40} />
                    <div className="min-w-0 max-w-[220px]">
                      <p className="line-clamp-2 break-words font-semibold leading-snug text-foreground">{nomeDoCliente(r)}</p>
                      {r.cliente !== nomeDoCliente(r) && <p className="truncate text-xs text-muted-foreground">{r.cliente}</p>}
                    </div>
                  </div>
                </td>
                <td className="px-2 py-3">
                  <Pessoa nome={r.indicador.nome} tipo={r.indicador.tipo} pessoa={pessoas[r.indicador.nome]} tamanho={28} className="max-w-[200px]" />
                </td>
                <td className="whitespace-nowrap px-2 py-3">
                  <p className="mb-1 text-[13px] tabular-nums text-foreground">{dataBr(r.dataIndicacao)}</p>
                  <StatusPill status={r.status} />
                </td>
                <td className="px-2 py-3">
                  <div className="max-w-[260px]">
                    <Servicos servicos={r.servicos} />
                  </div>
                </td>
                <td className="px-2 py-3">
                  {r.status === "Ganho" ? (
                    <div className="flex flex-col items-start gap-1">
                      <AssinaturaPill assinatura={r.assinatura} />
                      <InstrumentoTag instrumento={r.instrumento} />
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-2 py-3 text-right font-semibold tabular-nums">
                  <Honorarios status={r.status} valor={r.recebido} />
                </td>
                {verRepasses && <td className="px-2 py-3 text-right tabular-nums text-neutral-700">{r.repasses && r.repasses.pago > 0 ? money(r.repasses.pago) : "—"}</td>}
                <td className="py-3 pl-2 pr-4 sm:pr-5">
                  {r.pendencias.length > 0 ? (
                    <ComDica
                      dica={{ titulo: plural(r.pendencias.length, "ponto a conferir", "pontos a conferir"), texto: "Clique na linha para ver o detalhe." }}
                      extra={
                        <ul className="space-y-0.5">
                          {r.pendencias.slice(0, 5).map((p) => (
                            <li key={p}>• {p}</li>
                          ))}
                        </ul>
                      }
                      side="left"
                    >
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-warning-border bg-warning-bg px-2 py-0.5 text-xs font-semibold text-warning-text">
                        <TriangleAlert className="size-3" aria-hidden />
                        {r.pendencias.length}
                      </span>
                    </ComDica>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
            {lista.length === 0 && (
              <tr>
                <td colSpan={8} className="px-5 py-10 text-center text-[13px] text-muted-foreground">
                  Nenhum cliente com esses filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* --------------------------------------------------------------------- Serviços */

const NATUREZAS = [
  { chave: "Contencioso", cor: "bg-chart-1" },
  { chave: "Contencioso + Consultivo", cor: "bg-chart-4" },
  { chave: "Consultivo", cor: "bg-chart-2" },
] as const;

function AbaServicos({ rows }: { rows: IndicacaoRelatorio[] }) {
  const areas = useMemo(() => resumoPorArea(rows), [rows]);
  const clientesPorArea = useMemo(() => {
    const m = new Map<string, { dealId: string; nome: string; logoUrl: string | null; recebido: number }[]>();
    for (const r of rows) {
      if (r.status !== "Ganho") continue;
      for (const a of areasDe(r)) {
        const l = m.get(a) ?? [];
        l.push({ dealId: r.dealId, nome: nomeDoCliente(r), logoUrl: r.logoUrl ?? null, recebido: r.recebido });
        m.set(a, l);
      }
    }
    for (const l of m.values()) l.sort((a, b) => b.recebido - a.recebido);
    return m;
  }, [rows]);
  const maxRecebido = Math.max(1, ...areas.map((a) => a.recebido));
  if (areas.length === 0) return <Vazio texto="Nenhum contrato ganho com esses filtros." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-1 text-[13px] text-muted-foreground">
          {AJUDA.servicosArea.texto} <Ajuda chave="servicosArea" />
        </p>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <li>
            <Ajuda chave="servicosNatureza" />
          </li>
          {NATUREZAS.map((n) => (
            <li key={n.chave}>
              <ComDica dica={AJUDA_NATUREZA[n.chave]}>
                <span className="inline-flex items-center gap-1.5">
                  <span className={cn("size-2.5 rounded-[3px]", n.cor)} aria-hidden />
                  {n.chave}
                </span>
              </ComDica>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {areas.map((a) => {
          const porNatureza = new Map(a.naturezas.map((n) => [n.natureza, n.contratos]));
          const totalNat = Math.max(1, a.naturezas.reduce((s, n) => s + n.contratos, 0));
          return (
            <section key={a.area} className="flex min-w-0 flex-col rounded-(--radius-v2-xl) border border-border bg-white p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <PracticeAreaIconBadge area={a.area} size="md" />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-semibold text-foreground">{a.area}</h3>
                  <p className="text-xs text-muted-foreground">{plural(a.contratos, "contrato", "contratos")}</p>
                </div>
                <ComDica dica={AJUDA.servicosHonorarios}>
                  <span className="text-right">
                    <span className="block text-lg font-bold tabular-nums text-foreground">{money(a.recebido)}</span>
                    <span className="block text-[11px] text-muted-foreground">recebidos</span>
                  </span>
                </ComDica>
              </div>
              <Barra valor={a.recebido} max={maxRecebido} className="mt-3" />

              {a.naturezas.length > 0 && (
                <div className="mt-4">
                  <div className="flex h-2 overflow-hidden rounded-full bg-neutral-100">
                    {NATUREZAS.map((n) => {
                      const v = porNatureza.get(n.chave) ?? 0;
                      return v > 0 ? <span key={n.chave} className={cn("h-full", n.cor)} style={{ width: `${(v / totalNat) * 100}%` }} /> : null;
                    })}
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {NATUREZAS.filter((n) => porNatureza.get(n.chave))
                      .map((n) => `${n.chave} ${porNatureza.get(n.chave)}`)
                      .join(" · ")}
                  </p>
                </div>
              )}

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3">
                <PilhaDeLogos clientes={clientesPorArea.get(a.area) ?? []} max={6} />
                <ComDica
                  dica={AJUDA.servicosIndicadoPor}
                  extra={
                    <ul className="space-y-1.5">
                      {a.porTipoIndicacao.map((t) => (
                        <li key={t.tipo} className="flex items-center gap-2">
                          <TipoIcone tipo={t.tipo} tamanho={20} />
                          <span className="min-w-0 flex-1 font-medium text-foreground">{t.tipo}</span>
                          <span className="shrink-0 pl-2 tabular-nums text-muted-foreground">{plural(t.contratos, "contrato", "contratos")}</span>
                        </li>
                      ))}
                    </ul>
                  }
                >
                  <span className="text-xs text-muted-foreground underline decoration-neutral-300 decoration-dotted underline-offset-2">{a.porTipoIndicacao[0] ? `mais via ${a.porTipoIndicacao[0].tipo}` : ""}</span>
                </ComDica>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- Repasses */

type QuemRecebe = "parceiro" | "colaborador" | "todos";

function AbaRepasses({
  relatorio,
  rows,
  filtrado,
  pessoas,
  onAbrir,
}: {
  relatorio: RelatorioIndicacoes;
  rows: IndicacaoRelatorio[];
  filtrado: boolean;
  pessoas: Record<string, PessoaTela>;
  onAbrir: (dealId: string) => void;
}) {
  const [quem, setQuem] = useState<QuemRecebe>("parceiro");
  // Nome solto do cliente (descrição do SIOE / planilha) → indicação dele (logo e detalhe) ou, sem indicação, logo do ICP.
  const resolver = useMemo(() => criarResolverDeClientes(relatorio.indicacoes, relatorio.logosClientes), [relatorio]);
  const porDeal = useMemo(() => new Map(relatorio.indicacoes.map((r) => [r.dealId, r])), [relatorio]);
  // Com algum filtro na barra, só os lançamentos ligados às indicações filtradas; sem filtro, tudo.
  const repasses = useMemo<RepasseRelatorio[]>(() => {
    if (!filtrado) return relatorio.repasses;
    const deals = new Set(rows.map((r) => r.dealId));
    return relatorio.repasses.filter((r) => r.dealId && deals.has(r.dealId));
  }, [relatorio, rows, filtrado]);
  // Colaborador ou parceiro vem do quadro do escritório, não da conta do SIOE (ex.: P2 Mr Adm, do Pivato, na conta antiga "Comissão").
  const favorecidos = useMemo(() => repassesPorFavorecido(repasses, (nome) => Boolean(pessoas[nome]?.colaborador)), [repasses, pessoas]);
  const captadores = useMemo(() => comissoesPorCaptador(repasses), [repasses]);
  const tipoDoIndicador = useMemo(() => new Map(relatorio.indicacoes.map((r) => [r.indicador.nome, r.indicador.tipo])), [relatorio]);
  const doGrupo = (nome: string) => quem === "todos" || (quem === "colaborador") === Boolean(pessoas[nome]?.colaborador);
  const lista = favorecidos.filter((f) => doGrupo(f.favorecido));
  const maxPago = Math.max(1, ...lista.map((f) => f.pago));
  const totalLista = lista.reduce((s, f) => s + f.pago, 0);
  const composicao = composicaoDosRepasses(repasses.filter((r) => doGrupo(r.favorecido)));
  const paraQuem = quem === "parceiro" ? " a parceiros" : quem === "colaborador" ? " a colaboradores" : "";

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <Panel
        title="Comissões pagas"
        description={filtrado ? `${money(totalLista)} pagos${paraQuem} no SIOE, ligados às indicações filtradas.` : `${money(totalLista)} pagos${paraQuem} no SIOE desde out/2024.`}
        info={AJUDA.comissoesPagas.texto}
        action={
          <div className="flex items-center gap-1.5">
            <SegmentedTabs<QuemRecebe>
              label="Quem recebeu"
              value={quem}
              onChange={setQuem}
              options={[
                { key: "parceiro", label: "Parceiros" },
                { key: "colaborador", label: "Colaboradores" },
                { key: "todos", label: "Todos" },
              ]}
            />
            <Ajuda chave="colaboradorOuParceiro" />
            <Ajuda chave="repassesSemFiltro" />
          </div>
        }
      >
        {!filtrado && <ComposicaoComissoes partes={composicao} />}
        {lista.length === 0 && <Vazio texto="Nenhuma comissão paga com esses filtros." />}
        <ul className="divide-y divide-border">
          {lista.map((f) => (
            <li key={f.favorecido} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-3">
                <Pessoa
                  nome={f.favorecido}
                  tipo={tipoDoQuadro(pessoas[f.favorecido]) ?? tipoDoIndicador.get(f.favorecido) ?? "Outros parceiros"}
                  pessoa={pessoas[f.favorecido]}
                  tamanho={32}
                  dica={!f.colaborador ? AJUDA.repasseParceiro : pessoas[f.favorecido]?.ativo === false ? AJUDA_TIPO_INDICACAO["Ex-colaborador"] : AJUDA.repasseInterno}
                  sub={`${!f.colaborador ? "Parceiro externo" : pessoas[f.favorecido]?.ativo === false ? "Ex-colaborador do escritório" : "Colaborador do escritório"} · ${plural(f.lancamentos, "lançamento", "lançamentos")}`}
                  className="max-w-[60%]"
                />
                <span className="flex shrink-0 flex-col items-end text-right">
                  <ComDica
                    dica={AJUDA.colaboradorOuParceiro}
                    extra={
                      <span className="block">
                        {f.porConta.map((c) => (
                          <span key={c.conta} className="flex justify-between gap-4">
                            <span>{c.conta} no SIOE</span>
                            <span className="tabular-nums">{money(c.pago)}</span>
                          </span>
                        ))}
                      </span>
                    }
                    side="left"
                  >
                    <span className="block text-sm font-semibold tabular-nums">{money(f.pago)}</span>
                  </ComDica>
                  {f.aberto > 0 && (
                    <ComDica dica={AJUDA.repasseAPagar}>
                      <span className="block text-xs tabular-nums text-muted-foreground">+ {money(f.aberto)} a pagar</span>
                    </ComDica>
                  )}
                </span>
              </div>
              <Barra valor={f.pago} max={maxPago} cor="bg-chart-3" className="ml-[42px] mt-2" />
              <OrigemDosClientes
                origem={f.origem}
                chipDoDeal={(c) => ({ nome: c.nome, logoUrl: porDeal.get(c.dealId)?.logoUrl ?? null, dealId: c.dealId })}
                soltos={(nomes) => clientesParaTela(nomes, resolver).map((c) => ({ ...c, dealId: null }))}
                indicador={(nome) => ({ tipo: tipoDoQuadro(pessoas[nome]) ?? tipoDoIndicador.get(nome) ?? null, pessoa: pessoas[nome] ?? null })}
                onAbrir={onAbrir}
              />
              {f.dobro.lancamentos > 0 && (
                <div className="ml-[42px] mt-2">
                  <ComDica dica={AJUDA.possivelDobro} extra={`${plural(f.dobro.lancamentos, "lançamento marcado", "lançamentos marcados")}, ${money(f.dobro.valor)} (já somados no total pago).`}>
                    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-warning-border bg-warning-bg px-2 text-xs font-medium text-warning-text">
                      <TriangleAlert className="size-3" aria-hidden />
                      {plural(f.dobro.lancamentos, "possível lançamento em dobro", "possíveis lançamentos em dobro")} · {money(f.dobro.valor)}
                    </span>
                  </ComDica>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Captadores" description={filtrado ? "Planilha Controle de Comissões da Tesouraria, só os clientes das indicações filtradas." : "Planilha Controle de Comissões da Tesouraria, todas as abas."} info={AJUDA.captadores.texto} action={<Ajuda chave="repassesSemFiltro" />}>
        {captadores.length === 0 && <Vazio texto="Nenhum captador com esses filtros." />}
        <ul className="space-y-4">
          {captadores.map((c) => (
            <li key={c.captador}>
              <div className="flex items-center justify-between gap-3">
                <Pessoa nome={pessoas[c.captador]?.nomeCompleto ?? c.captador} tipo={tipoDoQuadro(pessoas[c.captador])} pessoa={pessoas[c.captador]} tamanho={32} dica={AJUDA.captadores} sub={plural(c.clientes.length, "cliente", "clientes")} />
                <span className="text-sm font-semibold tabular-nums">{money(c.comissao)}</span>
              </div>
              <ul className="ml-[42px] mt-2 flex flex-wrap gap-1.5">
                {c.clientes.map((cl) => {
                  const percentual = cl.percentual != null ? `${(cl.percentual * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : null;
                  const cliente = resolver(cl.cliente);
                  return (
                    <li key={cl.cliente} className="min-w-0">
                      <ComDica
                        dica={cl.termoPendente ? AJUDA.termoPendente : AJUDA.captadorPercentual}
                        extra={
                          <span className="flex items-center gap-2">
                            <ClientLogo name={cliente.nome} logoUrl={cliente.logoUrl} size={20} />
                            <span>
                              <span className="font-semibold text-foreground">{cliente.nome}</span>: {percentual ? `${percentual} · ` : ""}
                              {money(cl.comissao)} de comissão no período
                            </span>
                          </span>
                        }
                      >
                        <span className={cn("inline-flex h-7 max-w-[220px] items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-xs font-medium", cl.termoPendente ? "border-warning-border bg-warning-bg text-warning-text" : "border-border bg-white text-neutral-700")}>
                          <ClientLogo name={cliente.nome} logoUrl={cliente.logoUrl} size={20} />
                          <span className="min-w-0 truncate">{cliente.nome}</span>
                          {percentual && <span className="shrink-0 tabular-nums opacity-70">{percentual}</span>}
                        </span>
                      </ComDica>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        {captadores.length > 0 && (
          <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2.5 rounded-full border border-warning-border bg-warning-bg" aria-hidden />
            Termo de comissão pendente na planilha
          </p>
        )}
      </Panel>
    </div>
  );
}

const COR_MOTIVO: Record<MotivoRepasse, string> = {
  ligado: "bg-chart-2",
  "cliente-sem-indicacao": "bg-chart-1",
  "sem-cliente": "bg-neutral-300",
  "antes-da-indicacao": "bg-chart-4",
  "indicacao-nao-ganha": "bg-chart-5",
};

/** Do que é feito o total de comissões pagas: barra + legenda com valor, % e o que entra em cada parte (hover). */
function ComposicaoComissoes({ partes }: { partes: { motivo: MotivoRepasse; pago: number; lancamentos: number }[] }) {
  const total = partes.reduce((s, p) => s + p.pago, 0);
  if (total <= 0) return null;
  return (
    <div className="mb-5 rounded-(--radius-v2-lg) border border-border bg-surface-subtle p-3.5">
      <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        Do que é feito o total <Ajuda chave="composicaoComissoes" />
      </p>
      <div className="mt-2.5 flex h-2.5 gap-px overflow-hidden rounded-full bg-neutral-100">
        {partes.map((p) => (
          <span key={p.motivo} className={cn("h-full", COR_MOTIVO[p.motivo])} style={{ width: `${(p.pago / total) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {partes.map((p) => (
          <li key={p.motivo} className="min-w-0">
            <ComDica dica={AJUDA_MOTIVO[p.motivo]} extra={plural(p.lancamentos, "lançamento pago", "lançamentos pagos")} className="w-full">
              <span className={cn("flex w-full items-center gap-2 text-xs", p.motivo === "ligado" && "font-semibold")}>
                <span className={cn("size-2.5 shrink-0 rounded-[3px]", COR_MOTIVO[p.motivo])} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-neutral-700">{AJUDA_MOTIVO[p.motivo].titulo}</span>
                <span className="shrink-0 tabular-nums text-foreground">{money(p.pago)}</span>
                <span className="w-9 shrink-0 text-right tabular-nums text-muted-foreground">{pct(p.pago / total)}</span>
              </span>
            </ComDica>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Clientes das comissões de uma pessoa, pela origem: que ela indicou, indicados por outra pessoa (com quem
 * indicou) e sem indicação no período. Cada grupo mostra quanto foi pago.
 */
function OrigemDosClientes({
  origem,
  chipDoDeal,
  soltos,
  indicador,
  onAbrir,
}: {
  origem: ResumoFavorecido["origem"];
  chipDoDeal: (c: ClienteDoRepasse) => ClienteChip;
  soltos: (nomes: string[]) => ClienteChip[];
  indicador: (nome: string) => { tipo: string | null; pessoa: PessoaTela | null };
  onAbrir: (dealId: string) => void;
}) {
  const porIndicador = new Map<string, ClienteDoRepasse[]>();
  for (const c of origem.deOutros.clientes) {
    const k = c.indicador ?? "(sem nome no RD)";
    porIndicador.set(k, [...(porIndicador.get(k) ?? []), c]);
  }
  const temSem = origem.semIndicacao.pago > 0 || origem.semIndicacao.clientes.length > 0;
  if (origem.proprias.clientes.length === 0 && origem.deOutros.clientes.length === 0 && !temSem) return null;
  return (
    <dl className="ml-[42px] mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3">
      {origem.proprias.clientes.length > 0 && (
        <Origem rotulo="Clientes que indicou" chave="origemPropria" valor={origem.proprias.pago}>
          <ChipsClientes clientes={origem.proprias.clientes.map(chipDoDeal)} max={6} onAbrir={onAbrir} />
        </Origem>
      )}
      {origem.deOutros.clientes.length > 0 && (
        <Origem rotulo="Indicados por outros" chave="origemOutros" valor={origem.deOutros.pago}>
          <ul className="space-y-1.5">
            {[...porIndicador].map(([nome, clientes]) => {
              const quem = indicador(nome);
              return (
                <li key={nome} className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <ChipPessoa nome={nome} tipo={quem.tipo} pessoa={quem.pessoa} />
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="indicou" />
                  <ChipsClientes clientes={clientes.map(chipDoDeal)} max={4} onAbrir={onAbrir} />
                </li>
              );
            })}
          </ul>
        </Origem>
      )}
      {temSem && (
        <Origem rotulo="Sem indicação no período" chave="origemSemIndicacao" valor={origem.semIndicacao.pago}>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {origem.semIndicacao.clientes.length > 0 && <ChipsClientes clientes={soltos(origem.semIndicacao.clientes)} max={6} />}
            {origem.semIndicacao.semClientePago > 0 && (
              <ComDica dica={AJUDA_MOTIVO["sem-cliente"]}>
                <span className="inline-flex h-7 items-center rounded-full border border-dashed border-border-strong px-2.5 text-xs text-muted-foreground">{money(origem.semIndicacao.semClientePago)} sem cliente na descrição</span>
              </ComDica>
            )}
          </div>
        </Origem>
      )}
    </dl>
  );
}

function Origem({ rotulo, chave, valor, children }: { rotulo: string; chave: ChaveAjuda; valor: number; children: ReactNode }) {
  return (
    <>
      <dt className="pt-0.5">
        <span className="flex items-center gap-1 whitespace-nowrap text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {rotulo}
          <Ajuda chave={chave} />
        </span>
        <span className="block text-xs font-semibold tabular-nums text-foreground">{money(valor)}</span>
      </dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/* ------------------------------------------------------------------ Conferência */

type Auditoria = NonNullable<RelatorioIndicacoes["carga"]["auditoria"]>;

const resumoAuditoria = (a: Auditoria) => {
  const calculo = a.checks.filter((c) => c.critica);
  return {
    erros: calculo.filter((c) => !c.ok).length,
    conferir: a.checks.filter((c) => !c.critica && !c.ok).length,
    calculoOk: calculo.filter((c) => c.ok).length,
    calculoTotal: calculo.length,
  };
};

/** Selo no topo da tela: resultado da auditoria da carga; leva à aba Conferência. */
function SeloAuditoria({ auditoria, onAbrir }: { auditoria: Auditoria; onAbrir: () => void }) {
  const r = resumoAuditoria(auditoria);
  const tom = r.erros > 0 ? "border-danger-border bg-danger-bg text-danger-text" : r.conferir > 0 ? "border-warning-border bg-warning-bg text-warning-text" : "border-success-border bg-success-bg text-success-text";
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={onAbrir} className={cn("inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-opacity hover:opacity-80", tom, focusRing)}>
        <ShieldCheck className="size-3.5" aria-hidden />
        Auditoria: {r.erros > 0 ? `${plural(r.erros, "erro", "erros")} de cálculo` : "cálculo ok"}
        {r.conferir > 0 && ` · ${r.conferir} para conferir`}
      </button>
      <Ajuda chave="auditoria" />
    </span>
  );
}

/** Painel da auditoria: o que pede atenção aberto, com exemplos; o que passou fica recolhido. */
function PainelAuditoria({ auditoria }: { auditoria: Auditoria }) {
  const [verOk, setVerOk] = useState(false);
  const r = resumoAuditoria(auditoria);
  const atencao = auditoria.checks.filter((c) => !c.ok).sort((a, b) => Number(b.critica) - Number(a.critica));
  const ok = auditoria.checks.filter((c) => c.ok);
  const linha = (c: ChecagemAuditoria) => {
    const Icone = c.ok ? CircleCheck : c.critica ? CircleX : TriangleAlert;
    const cor = c.ok ? "text-success-text" : c.critica ? "text-danger-text" : "text-warning-text";
    return (
      <li key={`${c.grupo}-${c.nome}`} className="flex items-start gap-2.5 py-2.5">
        <Icone className={cn("mt-0.5 size-4 shrink-0", cor)} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-foreground">
            {c.nome} <span className="font-normal text-muted-foreground">· {c.grupo}</span>
          </p>
          <p className="text-xs leading-5 text-muted-foreground">{c.detalhe}</p>
          {c.exemplos.length > 0 && !c.ok && (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {c.exemplos.map((e) => (
                <li key={e} title={e} className="max-w-full truncate rounded-(--radius-v2-sm) bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700">
                  {e}
                </li>
              ))}
            </ul>
          )}
        </div>
      </li>
    );
  };
  return (
    <Panel
      title="Auditoria dos dados"
      description={`Rodada automaticamente antes de publicar a carga (${new Date(auditoria.geradoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: BR_TIMEZONE })}). Erro de cálculo trava a publicação; os demais pontos são dados a conferir nas fontes.`}
      info={AJUDA.auditoria.texto}
    >
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <div className={cn("flex items-center gap-3 rounded-(--radius-v2-lg) border px-3.5 py-3", r.erros > 0 ? "border-danger-border bg-danger-bg" : "border-success-border bg-success-bg")}>
          {r.erros > 0 ? <CircleX className="size-5 text-danger-text" aria-hidden /> : <CircleCheck className="size-5 text-success-text" aria-hidden />}
          <span>
            <span className={cn("block text-sm font-semibold", r.erros > 0 ? "text-danger-text" : "text-success-text")}>
              Cálculo: {r.calculoOk} de {r.calculoTotal} ok
            </span>
            <span className="block text-xs text-muted-foreground">Contagens × RD, dinheiro × SIOE, divisão de comissões, valores válidos</span>
          </span>
        </div>
        <div className={cn("flex items-center gap-3 rounded-(--radius-v2-lg) border px-3.5 py-3", r.conferir > 0 ? "border-warning-border bg-warning-bg" : "border-success-border bg-success-bg")}>
          {r.conferir > 0 ? <TriangleAlert className="size-5 text-warning-text" aria-hidden /> : <CircleCheck className="size-5 text-success-text" aria-hidden />}
          <span>
            <span className={cn("block text-sm font-semibold", r.conferir > 0 ? "text-warning-text" : "text-success-text")}>{r.conferir > 0 ? plural(r.conferir, "ponto para conferir", "pontos para conferir") : "Nada para conferir"}</span>
            <span className="block text-xs text-muted-foreground">Planilha × SIOE, nomes, contratos, pós-venda, cobrança</span>
          </span>
        </div>
      </div>
      {atencao.length > 0 && <ul className="divide-y divide-border border-t border-border">{atencao.map(linha)}</ul>}
      <button type="button" onClick={() => setVerOk((v) => !v)} className={cn("mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-interactive-700 hover:underline", focusRing)}>
        <ChevronDown className={cn("size-3.5 transition-transform", verOk && "rotate-180")} aria-hidden />
        {verOk ? "Esconder as checagens ok" : `Ver as ${ok.length} checagens ok`}
      </button>
      {verOk && <ul className="mt-1 divide-y divide-border border-t border-border">{ok.map(linha)}</ul>}
    </Panel>
  );
}

function AbaConferencia({ rows, pessoas, onAbrir, auditoria }: { rows: IndicacaoRelatorio[]; pessoas: Record<string, PessoaTela>; onAbrir: (row: IndicacaoRelatorio) => void; auditoria: Auditoria | null }) {
  const [categoria, setCategoria] = useState<CategoriaPendencia | null>(null);
  const ganhas = rows.filter((r) => r.status === "Ganho" && r.pendencias.length > 0);
  const contagem = new Map<CategoriaPendencia, number>();
  for (const r of ganhas) for (const c of new Set(r.pendencias.map(categoriaDaPendencia))) contagem.set(c, (contagem.get(c) ?? 0) + 1);
  const lista = categoria ? ganhas.filter((r) => r.pendencias.some((p) => categoriaDaPendencia(p) === categoria)) : ganhas;

  return (
    <div className="space-y-4">
      {auditoria && <PainelAuditoria auditoria={auditoria} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CATEGORIAS_PENDENCIA.filter((c) => contagem.has(c)).map((c) => {
          const ativo = categoria === c;
          return (
            <CartaoClicavel key={c} onClick={() => setCategoria(ativo ? null : c)} rotulo={ativo ? `Tirar o filtro ${c}` : `Mostrar só ${c}`} ativo={ativo} className={cn("rounded-(--radius-v2-xl) border bg-white transition-colors", ativo ? "border-warning-border bg-warning-bg" : "border-border hover:border-border-strong")}>
              <div className="flex items-start justify-between gap-3 p-4">
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-[13px] font-medium text-foreground">
                    {c}
                    <Interativo>
                      <Ajuda dica={AJUDA_PENDENCIA[c]} />
                    </Interativo>
                  </span>
                  <span className="mt-1 block text-2xl font-bold tabular-nums text-foreground">{contagem.get(c)}</span>
                </span>
                <TriangleAlert className={cn("size-4 shrink-0", ativo ? "text-warning-text" : "text-neutral-300")} aria-hidden />
              </div>
            </CartaoClicavel>
          );
        })}
      </div>

      <Panel
        title={categoria ? `Para conferir: ${categoria}` : "Para conferir"}
        description={`${plural(lista.length, "cliente ganho", "clientes ganhos")} com algo a revisar. Clique para abrir o detalhe.`}
        info={AJUDA.conferencia.texto}
        action={
          categoria ? (
            <button type="button" onClick={() => setCategoria(null)} className={cn("text-[13px] font-medium text-interactive-700 hover:underline", focusRing)}>
              Ver todas
            </button>
          ) : undefined
        }
      >
        <ul className="-mx-4 divide-y divide-border sm:-mx-5">
          {lista.map((r) => (
            <li key={r.dealId}>
              <button type="button" onClick={() => onAbrir(r)} className={cn("flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-neutral-50 sm:px-5", focusRing)}>
                <ClientLogo name={nomeDoCliente(r)} logoUrl={r.logoUrl} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-sm font-semibold text-foreground">{nomeDoCliente(r)}</p>
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <PessoaAvatar nome={r.indicador.nome} tipo={r.indicador.tipo} pessoa={pessoas[r.indicador.nome]} tamanho={20} />
                      {r.indicador.nome}
                    </span>
                  </div>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {r.pendencias
                      .filter((p) => !categoria || categoriaDaPendencia(p) === categoria)
                      .map((p) => (
                        <li key={p} className="inline-flex max-w-full items-center rounded-(--radius-v2-sm) bg-neutral-100 px-2 py-0.5 text-xs leading-5 text-neutral-700">
                          <span className="truncate">{p}</span>
                        </li>
                      ))}
                  </ul>
                </div>
                <span className="shrink-0 text-xs font-medium text-interactive-700">Abrir</span>
              </button>
            </li>
          ))}
        </ul>
        {lista.length === 0 && <p className="py-6 text-center text-[13px] text-muted-foreground">Nada para conferir com esses filtros.</p>}
      </Panel>
    </div>
  );
}

function Vazio({ texto }: { texto: ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-(--radius-v2-xl) border border-dashed border-border bg-white px-4 py-10 text-[13px] text-muted-foreground">
      <UsersRound className="size-4" aria-hidden />
      {texto}
    </div>
  );
}
