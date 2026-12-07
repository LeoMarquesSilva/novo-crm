"use client";

/**
 * Aba "Revisar quem indica" (/crm/indicacoes): cada gestor de área confere quem indicou os leads
 * da área dele e corrige nome (nome e sobrenome, com máscara), tipo e empresa (sempre em maiúsculas).
 * Fila de revisão: a lista de pessoas à esquerda e o painel da pessoa escolhida à direita, com
 * "Salvar e próxima". As revisões ficam em `indicacao_revisoes` (uma por pessoa × gestor) e chegam
 * aos outros na hora pelo Realtime, como sugestão. O RD não é alterado. Tour em `revisao-tour.tsx`.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  Compass,
  Download,
  ExternalLink,
  Loader2,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Undo2,
  UsersRound,
} from "lucide-react";

import { ClientLogo } from "@/components/crm/client-logo";
import { CrmSelectContent, CrmSelectItem, CrmSelectValue } from "@/components/crm/crm-select";
import { SegmentedTabs, focusRing } from "@/components/crm/icp/icp-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger } from "@/components/ui/select";
import { PracticeAreaIconBadge } from "@/lib/crm/area-lucide-icon";
import { BR_TIMEZONE } from "@/lib/format-datetime";
import type { IndicacaoRelatorio, PessoaTela } from "@/lib/crm/indicacoes/relatorio";
import {
  TIPOS_REVISAO,
  campoOrganizacao,
  csvDasRevisoes,
  ehTipoRevisao,
  mascaraNome,
  mascaraOrganizacao,
  normalizaTexto,
  opcoesDeNome,
  parecidosPorPessoa,
  pessoasParaRevisao,
  problemaNoNome,
  revisoesPorPessoa,
  SEM_RESPONSAVEL,
  situacaoDaPessoa,
  sugestaoInicial,
  sugestoesParecidas,
  type OpcaoNome,
  type PessoaRevisao,
  type RevisaoIndicador,
  type SituacaoRevisao,
  type TipoRevisao,
} from "@/lib/crm/indicacoes/revisao";
import { LIDERES } from "@/lib/crm/indicacoes/responsaveis";
import { createSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { AJUDA_REVISAO } from "./indicacoes-ajuda";
import { Ajuda, ComDica, PessoaAvatar, StatusPill, TipoIndicacaoTag, dataBr, plural } from "./indicacoes-ui";
import { TourRevisao, tourRevisaoJaVisto } from "./revisao-tour";

/** `equipe`: fila do sócio de área logado (null para admin, que vê todas). */
export type UsuarioRevisao = { appUserId: string; nome: string | null; equipe: string | null; lider: boolean };

/* ------------------------------------------------------------------ dados ao vivo */

type EstadoRevisoes = {
  carregando: boolean;
  revisoes: RevisaoIndicador[];
  migracaoPendente: boolean;
  erro: string | null;
  aoVivo: boolean;
};

/** Revisões de todos os gestores: carrega pela API e recarrega quando o Realtime avisa (reservas: a cada 30 s e ao voltar para a aba). */
function useRevisoes() {
  const [estado, setEstado] = useState<EstadoRevisoes>({ carregando: true, revisoes: [], migracaoPendente: false, erro: null, aoVivo: false });

  const carregar = useCallback(async () => {
    try {
      const res = await fetch("/api/crm/indicacoes/revisoes", { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; revisoes?: RevisaoIndicador[]; migrationPending?: boolean; error?: string } | null;
      if (res.status === 409 && body?.migrationPending) {
        setEstado((e) => ({ ...e, carregando: false, migracaoPendente: true, erro: null }));
        return;
      }
      if (!res.ok || !body?.ok) {
        setEstado((e) => ({ ...e, carregando: false, erro: body?.error ?? "Não foi possível carregar as revisões." }));
        return;
      }
      setEstado((e) => ({ ...e, carregando: false, migracaoPendente: false, erro: null, revisoes: body.revisoes ?? [] }));
    } catch {
      setEstado((e) => ({ ...e, carregando: false, erro: "Sem conexão com o CRM. Tentando de novo…" }));
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await carregar();
    })();
    const supabase = createSupabaseClient();
    let espera: ReturnType<typeof setTimeout> | null = null;
    const agenda = () => {
      if (espera) clearTimeout(espera);
      espera = setTimeout(() => {
        espera = null;
        void carregar();
      }, 250);
    };
    // Nome único por montagem: duas montagens seguidas (Strict Mode, recarga da página) com o mesmo
    // tópico faziam a saída do canal velho derrubar o novo, e o aviso de quem salvou se perdia.
    const canal = supabase
      .channel(`indicacao-revisoes-${globalThis.crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "indicacao_revisoes" }, agenda)
      .subscribe((status) => setEstado((e) => ({ ...e, aoVivo: status === "SUBSCRIBED" })));
    const intervalo = setInterval(() => {
      if (document.visibilityState === "visible") void carregar();
    }, 30_000);
    const aoVoltar = () => {
      if (document.visibilityState === "visible") agenda();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      if (espera) clearTimeout(espera);
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", aoVoltar);
      void supabase.removeChannel(canal);
    };
  }, [carregar]);

  const aplicar = useCallback((r: RevisaoIndicador) => {
    setEstado((e) => ({ ...e, revisoes: [r, ...e.revisoes.filter((x) => x.id !== r.id && !(x.chave === r.chave && x.autorId === r.autorId))] }));
  }, []);
  const remover = useCallback((chave: string, autorId: string) => {
    setEstado((e) => ({ ...e, revisoes: e.revisoes.filter((x) => !(x.chave === chave && x.autorId === autorId)) }));
  }, []);
  const marcarMigracaoPendente = useCallback(() => setEstado((e) => ({ ...e, migracaoPendente: true })), []);

  return { ...estado, aplicar, remover, marcarMigracaoPendente };
}

/* ------------------------------------------------------------------ aba */

type FiltroSituacao = "afazer" | SituacaoRevisao | "todas";
const TODAS_FILAS = "__todas__";
const liderDaFila = (fila: string) => LIDERES.find((l) => l.equipe === fila)?.nome ?? null;
const primeiroNome = (nome: string) => nome.split(" ")[0];
const POR_PAGINA = 40;

const ROTULO_SITUACAO: Record<SituacaoRevisao, string> = {
  falta: "Falta revisar",
  divergente: "Divergente",
  revisado: "Revisada",
  quadro: "Do quadro do RH",
};

/**
 * "A fazer" é por gestor: quem ele ainda não salvou (fora os do quadro do RH) e as divergências.
 * Assim a revisão de outro gestor aparece como sugestão para ele concordar, em vez de tirar a pessoa da lista.
 */
function casaSituacao(s: SituacaoRevisao, f: FiltroSituacao, euSalvei: boolean, doQuadro: boolean) {
  if (f === "todas") return true;
  if (f === "afazer") return s === "divergente" || (!euSalvei && !doQuadro);
  return s === f;
}

const nomeNaTela = (p: PessoaRevisao) => (p.chave.startsWith("deal:") ? `Sem nome no RD · ${p.leads[0]?.cliente ?? ""}` : p.nomeAtual);

export function AbaRevisao({
  rows,
  pessoas,
  usuario,
  onAbrirLead,
}: {
  rows: IndicacaoRelatorio[];
  pessoas: Record<string, PessoaTela>;
  usuario: UsuarioRevisao;
  onAbrirLead: (dealId: string) => void;
}) {
  const { carregando, revisoes, migracaoPendente, erro, aoVivo, aplicar, remover, marcarMigracaoPendente } = useRevisoes();
  const todas = useMemo(() => pessoasParaRevisao(rows, pessoas), [rows, pessoas]);
  const porPessoa = useMemo(() => revisoesPorPessoa(todas, revisoes), [todas, revisoes]);
  const parecidos = useMemo(() => parecidosPorPessoa(todas), [todas]);
  // Filas na ordem das equipes; "Sem responsável" por último.
  const filas = useMemo(() => {
    const usadas = new Set(todas.flatMap((p) => p.filas));
    return [...LIDERES.map((l) => l.equipe).filter((e) => usadas.has(e)), ...(usadas.has(SEM_RESPONSAVEL) ? [SEM_RESPONSAVEL] : [])];
  }, [todas]);
  const nomesDoQuadro = useMemo(
    () => [...new Set(Object.values(pessoas).filter((p) => p.colaborador && p.nomeCompleto).map((p) => p.nomeCompleto as string))],
    [pessoas],
  );
  const nomesDeHoje = useMemo(() => todas.map((p) => p.nomeAtual), [todas]);

  const [fila, setFila] = useState<string>(() => usuario.equipe ?? TODAS_FILAS);
  const [filtro, setFiltro] = useState<FiltroSituacao>("afazer");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  // Quem o gestor mexeu nesta visita continua na lista mesmo se sair do filtro (não "some" ao salvar).
  const [mexidas, setMexidas] = useState<Set<string>>(() => new Set());
  const marcaMexida = useCallback((chave: string) => setMexidas((s) => (s.has(chave) ? s : new Set(s).add(chave))), []);
  const [tour, setTour] = useState(false);

  const daArea = useMemo(() => (fila === TODAS_FILAS ? todas : todas.filter((p) => p.filas.includes(fila))), [todas, fila]);
  const euSalvei = useCallback(
    (p: PessoaRevisao) => (porPessoa.get(p.chave) ?? []).some((r) => r.autorId === usuario.appUserId),
    [porPessoa, usuario.appUserId],
  );
  const situacoes = useMemo(() => new Map(daArea.map((p) => [p.chave, situacaoDaPessoa(p, porPessoa.get(p.chave) ?? [])])), [daArea, porPessoa]);
  const contagem = useMemo(() => {
    const c: Record<SituacaoRevisao | "afazer", number> = { falta: 0, divergente: 0, revisado: 0, quadro: 0, afazer: 0 };
    for (const p of daArea) {
      const s = situacoes.get(p.chave) ?? "falta";
      c[s] += 1;
      if (casaSituacao(s, "afazer", euSalvei(p), p.doQuadro)) c.afazer += 1;
    }
    return c;
  }, [daArea, situacoes, euSalvei]);
  const q = normalizaTexto(busca);
  const visiveis = useMemo(
    () =>
      daArea.filter(
        (p) =>
          (mexidas.has(p.chave) || casaSituacao(situacoes.get(p.chave) ?? "falta", filtro, euSalvei(p), p.doQuadro)) &&
          (!q || normalizaTexto(`${p.nomeAtual} ${p.grafiaRd ?? ""} ${p.leads.map((l) => l.cliente).join(" ")}`).includes(q)),
      ),
    [daArea, mexidas, situacoes, filtro, q, euSalvei],
  );
  const atual = visiveis.find((p) => p.chave === escolhida) ?? visiveis[0] ?? null;
  const indice = atual ? visiveis.indexOf(atual) : -1;
  const parecidasDoAtual = useMemo(
    () => (atual ? sugestoesParecidas({ pessoa: atual, revisoes, nomesDoQuadro, pessoas: todas, euId: usuario.appUserId }) : []),
    [atual, revisoes, nomesDoQuadro, todas, usuario.appUserId],
  );
  const minhas = revisoes.filter((r) => r.autorId === usuario.appUserId).length;
  const prontas = contagem.revisado + contagem.quadro;
  const total = daArea.length;
  const rotuloArea = fila === TODAS_FILAS ? "no escritório" : fila === SEM_RESPONSAVEL ? "sem responsável" : `na fila de ${liderDaFila(fila) ?? fila}`;

  // Tour automático na primeira visita (por usuário); depois, pelo botão "Ver tour".
  useEffect(() => {
    if (carregando || tourRevisaoJaVisto(usuario.appUserId)) return;
    const t = window.setTimeout(() => setTour(true), 500);
    return () => window.clearTimeout(t);
  }, [carregando, usuario.appUserId]);

  const escolher = (chave: string) => {
    setEscolhida(chave);
    const i = visiveis.findIndex((p) => p.chave === chave);
    if (i >= limite) setLimite(i + 1);
  };
  const irPara = (delta: number) => {
    const p = visiveis[indice + delta];
    if (p) escolher(p.chave);
  };
  // "Pode ser a mesma pessoa" leva à outra, mesmo que esteja fora do filtro ou da área.
  const abrirOutra = (chave: string) => {
    if (!visiveis.some((p) => p.chave === chave)) {
      setFiltro("todas");
      setBusca("");
      if (!daArea.some((p) => p.chave === chave)) setFila(TODAS_FILAS);
    }
    marcaMexida(chave);
    setEscolhida(chave);
  };
  const mudaFiltro = (f: FiltroSituacao) => {
    setFiltro(f);
    setLimite(POR_PAGINA);
  };

  const baixarCsv = () => {
    const blob = new Blob([csvDasRevisoes(daArea, porPessoa)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `revisao-quem-indica-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`;

  return (
    <section aria-label="Revisão de quem indica" className="overflow-hidden rounded-(--radius-v2-xl) border border-border bg-white">
      {/* Cabeçalho e progresso */}
      <div className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div data-tour="progresso" className="min-w-0 flex-1 lg:max-w-xl">
          <h2 className="text-base font-semibold text-foreground">Revise quem indicou os leads</h2>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-muted-foreground">
            <strong className="text-xl font-bold tabular-nums text-foreground">{prontas}</strong>
            de {plural(total, "pessoa", "pessoas")} {rotuloArea} já conferidas
            <span aria-hidden>·</span>
            você salvou {plural(minhas, "revisão", "revisões")}
          </p>
          <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-neutral-100" aria-hidden>
            <span className="bg-success-text/80" style={{ width: pct(contagem.revisado) }} />
            <span className="bg-interactive-300" style={{ width: pct(contagem.quadro) }} />
            <span className="bg-warning-text/70" style={{ width: pct(contagem.divergente) }} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ComDica dica={AJUDA_REVISAO.aoVivo}>
            <span
              data-tour="aovivo"
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
                aoVivo ? "border-success-border bg-success-bg text-success-text" : "border-border bg-neutral-50 text-muted-foreground",
              )}
            >
              <Radio className={cn("size-3.5", aoVivo && "animate-pulse")} aria-hidden />
              {aoVivo ? "Ao vivo" : "Conectando…"}
            </span>
          </ComDica>
          <Button type="button" variant="outline" size="sm" onClick={() => setTour(true)}>
            <Compass className="mr-1.5 size-3.5" aria-hidden />
            Ver tour
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={baixarCsv} disabled={carregando || migracaoPendente}>
            <Download className="mr-1.5 size-3.5" aria-hidden />
            Baixar CSV
          </Button>
        </div>
      </div>

      {/* Fila (responsável), busca e situação */}
      <div data-tour="filtros" className="flex flex-col gap-3 border-t border-border bg-surface-subtle px-5 py-3 xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1">
            <Select
              value={fila}
              onValueChange={(v) => {
                setFila(v == null ? TODAS_FILAS : String(v));
                setLimite(POR_PAGINA);
              }}
            >
              <SelectTrigger size="sm" aria-label="Fila do responsável" className="h-9 min-w-[260px] bg-white text-[13px]">
                <span className="shrink-0 text-muted-foreground">Fila:</span>
                <CrmSelectValue
                  value={fila}
                  labels={{ [TODAS_FILAS]: "Todas", ...Object.fromEntries(filas.map((f) => [f, liderDaFila(f) ? `${f} · ${liderDaFila(f)}` : f])) }}
                  className="font-medium"
                />
              </SelectTrigger>
              <CrmSelectContent>
                <CrmSelectItem value={TODAS_FILAS}>Todas as filas</CrmSelectItem>
                {filas.map((f) => (
                  <CrmSelectItem key={f} value={f}>
                    <span className="flex min-w-0 flex-col">
                      <span>{f}</span>
                      {liderDaFila(f) && <span className="text-xs text-muted-foreground">{liderDaFila(f)}</span>}
                    </span>
                    {f === usuario.equipe && <span className="ml-auto pl-4 text-xs text-muted-foreground">sua fila</span>}
                  </CrmSelectItem>
                ))}
              </CrmSelectContent>
            </Select>
            <Ajuda dica={AJUDA_REVISAO.fila} />
          </span>
          <label className="relative">
            <span className="sr-only">Buscar pessoa ou cliente</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setLimite(POR_PAGINA);
              }}
              placeholder="Buscar pessoa ou cliente"
              className="h-9 w-[230px] bg-white pl-8 text-[13px]"
            />
          </label>
        </div>
        <div className="flex min-w-0 items-center gap-1 xl:ml-auto">
          <div className="min-w-0 overflow-x-auto">
            <SegmentedTabs<FiltroSituacao>
              label="Mostrar"
              value={filtro}
              onChange={mudaFiltro}
              options={[
                { key: "afazer", label: `A fazer por você (${contagem.afazer})` },
                { key: "divergente", label: `Divergentes (${contagem.divergente})` },
                { key: "revisado", label: `Revisadas (${contagem.revisado})` },
                { key: "quadro", label: `Do RH (${contagem.quadro})` },
                { key: "todas", label: `Todas (${total})` },
              ]}
            />
          </div>
          <Ajuda dica={AJUDA_REVISAO.situacao} />
        </div>
      </div>

      {migracaoPendente && (
        <p role="alert" className="border-t border-warning-border bg-warning-bg px-5 py-3 text-sm text-warning-text">
          A tabela das revisões ainda não foi criada no banco. Dá para conferir os nomes, mas salvar só funciona depois que ela for criada.
        </p>
      )}
      {erro && !migracaoPendente && (
        <p role="alert" className="border-t border-danger-border bg-danger-bg px-5 py-3 text-sm text-danger-text">
          {erro}
        </p>
      )}

      {/* Fila: lista + painel da pessoa */}
      {carregando ? (
        <p className="flex items-center gap-2 border-t border-border px-5 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Carregando as revisões…
        </p>
      ) : visiveis.length === 0 ? (
        <div className="flex flex-col items-center border-t border-border px-4 py-12 text-center">
          <CircleCheck className="size-6 text-success-text" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-foreground">{filtro === "afazer" ? "Você já revisou todo mundo daqui." : "Ninguém com esses filtros."}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Troque a área ou o filtro para ver as outras pessoas.</p>
        </div>
      ) : (
        <div className="grid border-t border-border lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]">
          <ListaPessoas
            pessoas={visiveis}
            limite={limite}
            situacoes={situacoes}
            porPessoa={porPessoa}
            euId={usuario.appUserId}
            pessoasTela={pessoas}
            escolhida={atual?.chave ?? null}
            onEscolher={escolher}
            onMais={() => setLimite((n) => n + POR_PAGINA)}
          />
          {atual && (
            <PainelPessoa
              key={atual.chave}
              pessoa={atual}
              pessoaTela={pessoas[atual.nomeAtual]}
              situacao={situacoes.get(atual.chave) ?? "falta"}
              revisoes={porPessoa.get(atual.chave) ?? []}
              todasRevisoes={revisoes}
              parecidos={parecidos.get(atual.chave) ?? []}
              nomesParecidos={parecidasDoAtual}
              usuario={usuario}
              nomesDoQuadro={nomesDoQuadro}
              nomesDeHoje={nomesDeHoje}
              bloqueado={migracaoPendente}
              posicao={{ indice, total: visiveis.length }}
              onAnterior={indice > 0 ? () => irPara(-1) : null}
              onProxima={indice < visiveis.length - 1 ? () => irPara(1) : null}
              onAbrirLead={onAbrirLead}
              onAbrirOutra={abrirOutra}
              onMexeu={marcaMexida}
              onSalvo={aplicar}
              onDesfeito={remover}
              onMigracaoPendente={marcarMigracaoPendente}
            />
          )}
        </div>
      )}

      <TourRevisao aberto={tour} usuarioId={usuario.appUserId} onFechar={() => setTour(false)} />
    </section>
  );
}

/* ------------------------------------------------------------------ lista */

function IconeSituacao({ situacao, euSalvei }: { situacao: SituacaoRevisao; euSalvei: boolean }) {
  if (situacao === "divergente") return <CircleAlert className="size-4 shrink-0 text-warning-text" aria-hidden />;
  if (euSalvei || situacao === "revisado") return <CircleCheck className="size-4 shrink-0 text-success-text" aria-hidden />;
  if (situacao === "quadro") return <ShieldCheck className="size-4 shrink-0 text-interactive-600" aria-hidden />;
  return <Circle className="size-4 shrink-0 text-neutral-300" aria-hidden />;
}

function ListaPessoas({
  pessoas,
  limite,
  situacoes,
  porPessoa,
  euId,
  pessoasTela,
  escolhida,
  onEscolher,
  onMais,
}: {
  pessoas: PessoaRevisao[];
  limite: number;
  situacoes: Map<string, SituacaoRevisao>;
  porPessoa: Map<string, RevisaoIndicador[]>;
  euId: string;
  pessoasTela: Record<string, PessoaTela>;
  escolhida: string | null;
  onEscolher: (chave: string) => void;
  onMais: () => void;
}) {
  return (
    <div data-tour="lista" className="min-w-0 border-b border-border lg:border-b-0 lg:border-r">
      <p className="px-4 pb-1 pt-3 text-xs font-medium text-muted-foreground">{plural(pessoas.length, "pessoa nesta lista", "pessoas nesta lista")}</p>
      <ul aria-label="Pessoas para revisar" className="max-h-[360px] space-y-0.5 overflow-y-auto px-2 pb-2 lg:max-h-[680px]">
        {pessoas.slice(0, limite).map((p) => {
          const situacao = situacoes.get(p.chave) ?? "falta";
          const minha = (porPessoa.get(p.chave) ?? []).some((r) => r.autorId === euId);
          const ativa = p.chave === escolhida;
          const nome = nomeNaTela(p);
          return (
            <li key={p.chave}>
              <button
                type="button"
                aria-current={ativa ? "true" : undefined}
                aria-label={`${nome}, ${p.tipoAtual}, ${plural(p.leads.length, "lead", "leads")}, ${ROTULO_SITUACAO[situacao]}${minha ? ", salva por você" : ""}`}
                onClick={() => onEscolher(p.chave)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-(--radius-v2-md) px-2.5 py-2 text-left transition-colors",
                  ativa ? "bg-interactive-50 ring-1 ring-inset ring-interactive-300" : "hover:bg-neutral-50",
                  focusRing,
                )}
              >
                <PessoaAvatar nome={p.chave.startsWith("deal:") ? "?" : p.nomeAtual} tipo={p.tipoAtual} pessoa={pessoasTela[p.nomeAtual]} tamanho={32} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[13px] font-semibold", ativa ? "text-interactive-700" : "text-foreground")}>{nome}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {p.tipoAtual} · {plural(p.leads.length, "lead", "leads")}
                  </span>
                </span>
                <IconeSituacao situacao={situacao} euSalvei={minha} />
              </button>
            </li>
          );
        })}
      </ul>
      {pessoas.length > limite && (
        <div className="border-t border-border px-4 py-2">
          <button type="button" onClick={onMais} className={cn("text-[13px] font-medium text-interactive-700 hover:underline", focusRing)}>
            Mostrar mais {Math.min(POR_PAGINA, pessoas.length - limite)} (faltam {pessoas.length - limite})
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ painel da pessoa */

type Formulario = { nome: string; tipo: TipoRevisao | ""; organizacao: string; soEmpresa: boolean };

function formularioInicial(pessoa: PessoaRevisao, minha: RevisaoIndicador | undefined): Formulario {
  if (minha) return { nome: minha.nome ?? "", tipo: minha.tipo, organizacao: mascaraOrganizacao(minha.organizacao ?? ""), soEmpresa: !minha.nome };
  const s = sugestaoInicial(pessoa.nomeAtual);
  return {
    nome: s.nome,
    tipo: ehTipoRevisao(pessoa.tipoAtual) ? pessoa.tipoAtual : "",
    organizacao: s.organizacao,
    soEmpresa: !s.nome && Boolean(s.organizacao),
  };
}

const igualAoSalvo = (f: Formulario, r: RevisaoIndicador | undefined) =>
  Boolean(r) &&
  (f.soEmpresa ? null : f.nome.trim()) === r!.nome &&
  f.tipo === r!.tipo &&
  (f.organizacao.trim() || null) === r!.organizacao;

const SELO: Record<SituacaoRevisao, string> = {
  falta: "border-border bg-neutral-50 text-neutral-600",
  divergente: "border-warning-border bg-warning-bg text-warning-text",
  revisado: "border-success-border bg-success-bg text-success-text",
  quadro: "border-interactive-300 bg-interactive-50 text-interactive-700",
};

const horaBr = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: BR_TIMEZONE });

const MAX_LEADS = 4;
const ROTULO = "mb-1.5 flex items-center gap-1 text-[13px] font-semibold text-foreground";

function PainelPessoa({
  pessoa,
  pessoaTela,
  situacao,
  revisoes,
  todasRevisoes,
  parecidos,
  nomesParecidos,
  usuario,
  nomesDoQuadro,
  nomesDeHoje,
  bloqueado,
  posicao,
  onAnterior,
  onProxima,
  onAbrirLead,
  onAbrirOutra,
  onMexeu,
  onSalvo,
  onDesfeito,
  onMigracaoPendente,
}: {
  pessoa: PessoaRevisao;
  pessoaTela: PessoaTela | undefined;
  situacao: SituacaoRevisao;
  revisoes: RevisaoIndicador[];
  todasRevisoes: RevisaoIndicador[];
  parecidos: PessoaRevisao[];
  /** Nomes parecidos com o de hoje, prontos para usar com um clique (`sugestoesParecidas`). */
  nomesParecidos: OpcaoNome[];
  usuario: UsuarioRevisao;
  nomesDoQuadro: string[];
  nomesDeHoje: string[];
  bloqueado: boolean;
  posicao: { indice: number; total: number };
  onAnterior: (() => void) | null;
  onProxima: (() => void) | null;
  onAbrirLead: (dealId: string) => void;
  onAbrirOutra: (chave: string) => void;
  onMexeu: (chave: string) => void;
  onSalvo: (r: RevisaoIndicador) => void;
  onDesfeito: (chave: string, autorId: string) => void;
  onMigracaoPendente: () => void;
}) {
  const minha = revisoes.find((r) => r.autorId === usuario.appUserId);
  const outras = revisoes.filter((r) => r.autorId !== usuario.appUserId);
  const [form, setForm] = useState<Formulario>(() => formularioInicial(pessoa, minha));
  const [tocado, setTocado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [todosLeads, setTodosLeads] = useState(false);
  const idBase = useId();
  const semNome = pessoa.chave.startsWith("deal:");
  const nome = nomeNaTela(pessoa);

  const muda = (parcial: Partial<Formulario>) => {
    setForm((f) => ({ ...f, ...parcial }));
    setErro(null);
    onMexeu(pessoa.chave);
  };

  const problemaNome = form.soEmpresa ? null : problemaNoNome(form.nome);
  const campoOrg = campoOrganizacao(form.tipo);
  const mostraOrg = Boolean(campoOrg) || form.soEmpresa;
  const problemaOrg = form.soEmpresa && form.organizacao.trim().length < 2 ? "Escreva a empresa." : null;
  const problemaTipo = form.tipo ? null : "Escolha o tipo.";
  const valido = !problemaNome && !problemaOrg && !problemaTipo;
  const salvo = igualAoSalvo(form, minha);

  async function salvar() {
    setTocado(true);
    if (!valido || !form.tipo) return;
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch("/api/crm/indicacoes/revisoes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chave: pessoa.chave,
          nomeAtual: pessoa.nomeAtual,
          tipoAtual: pessoa.tipoAtual,
          dealIds: pessoa.dealIds,
          nome: form.soEmpresa ? null : form.nome,
          tipo: form.tipo,
          organizacao: mostraOrg ? form.organizacao || null : null,
        }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; revisao?: RevisaoIndicador; error?: string; migrationPending?: boolean; ref?: string } | null;
      if (res.ok && body?.ok && body.revisao) {
        // A pessoa continua na lista (com o visto) mesmo saindo do filtro "A fazer".
        onMexeu(pessoa.chave);
        onSalvo(body.revisao);
        setForm(formularioInicial(pessoa, body.revisao));
        setTocado(false);
        onProxima?.();
        return;
      }
      if (body?.migrationPending) onMigracaoPendente();
      setErro(`${body?.error ?? "Não foi possível salvar."}${body?.ref ? ` (ref. ${body.ref})` : ""}`);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  async function desfazer() {
    if (!minha) return;
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch(`/api/crm/indicacoes/revisoes?chave=${encodeURIComponent(pessoa.chave)}`, { method: "DELETE" });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (res.ok && body?.ok) {
        onMexeu(pessoa.chave);
        onDesfeito(minha.chave, minha.autorId);
        setForm(formularioInicial(pessoa, undefined));
        return;
      }
      setErro(body?.error ?? "Não foi possível desfazer.");
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  const usar = (r: Pick<RevisaoIndicador, "nome" | "tipo" | "organizacao">) =>
    muda({ nome: r.nome ?? "", tipo: r.tipo, organizacao: mascaraOrganizacao(r.organizacao ?? ""), soEmpresa: !r.nome });

  const leads = todosLeads ? pessoa.leads : pessoa.leads.slice(0, MAX_LEADS);

  return (
    <section aria-label={`Revisão de ${nome}`} className="min-w-0 px-5 py-4 sm:px-6">
      {/* Quem é */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <PessoaAvatar nome={semNome ? "?" : pessoa.nomeAtual} tipo={pessoa.tipoAtual} pessoa={pessoaTela} tamanho={40} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="min-w-0 break-words text-base font-semibold leading-6 text-foreground">{semNome ? "O RD não tem o nome de quem indicou" : pessoa.nomeAtual}</h3>
              <TipoIndicacaoTag tipo={pessoa.tipoAtual} />
            </div>
            <p className="text-xs text-muted-foreground">
              Como está hoje no relatório
              {pessoa.grafiaRd && <> · no RD: “{pessoa.grafiaRd}”</>}
              {pessoa.tipoRd && <> · tipo no RD: {pessoa.tipoRd}</>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ComDica dica={AJUDA_REVISAO.situacao}>
            <span className={cn("inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs font-semibold", SELO[situacao])}>
              {situacao === "divergente" ? <CircleAlert className="size-3" aria-hidden /> : situacao === "falta" ? null : <Check className="size-3" aria-hidden />}
              {ROTULO_SITUACAO[situacao]}
            </span>
          </ComDica>
          <span className="flex items-center rounded-(--radius-v2-md) border border-border">
            <button
              type="button"
              onClick={onAnterior ?? undefined}
              disabled={!onAnterior}
              aria-label="Pessoa anterior"
              className={cn("inline-flex size-8 items-center justify-center text-neutral-600 hover:bg-neutral-50 disabled:opacity-40", focusRing)}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="px-1.5 text-xs tabular-nums text-muted-foreground">
              {posicao.indice + 1} de {posicao.total}
            </span>
            <button
              type="button"
              onClick={onProxima ?? undefined}
              disabled={!onProxima}
              aria-label="Próxima pessoa"
              className={cn("inline-flex size-8 items-center justify-center text-neutral-600 hover:bg-neutral-50 disabled:opacity-40", focusRing)}
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </span>
        </div>
      </div>

      {/* Leads que ela indicou */}
      <div data-tour="leads" className="mt-4">
        <p className={ROTULO}>
          {semNome ? "Lead" : `Leads indicados (${pessoa.leads.length})`} <Ajuda dica={AJUDA_REVISAO.leads} />
        </p>
        <ul className="divide-y divide-border rounded-(--radius-v2-md) border border-border">
          {leads.map((l) => (
            <li key={l.dealId} className="flex items-center gap-2 px-2 py-1.5">
              <button
                type="button"
                onClick={() => onAbrirLead(l.dealId)}
                className={cn("flex min-w-0 flex-1 items-center gap-2.5 rounded-(--radius-v2-sm) px-1 py-0.5 text-left hover:bg-neutral-50", focusRing)}
              >
                <ClientLogo name={l.cliente} logoUrl={l.logoUrl} size={24} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{l.cliente}</span>
                <span className="hidden shrink-0 items-center gap-0.5 md:inline-flex">
                  {l.areas.slice(0, 3).map((a) => (
                    <PracticeAreaIconBadge key={a} area={a} size="xs" />
                  ))}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{dataBr(l.data)}</span>
              </button>
              <ComDica dica={{ titulo: l.responsavel ? `Fila de ${l.responsavel.lider}` : SEM_RESPONSAVEL, texto: l.responsavel ? `Por quê: ${l.responsavel.motivo}.` : "Ninguém de uma equipe de área solicitou, cadastrou ou captou este lead. Os admins veem na fila Sem responsável." }}>
                <span className={cn("hidden shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:inline", l.responsavel ? "border-border bg-neutral-50 text-neutral-600" : "border-warning-border bg-warning-bg text-warning-text")}>
                  {l.responsavel ? primeiroNome(l.responsavel.lider) : "sem responsável"}
                </span>
              </ComDica>
              <StatusPill status={l.status} />
              <a
                href={l.linkRd}
                target="_blank"
                rel="noreferrer"
                aria-label={`Abrir ${l.cliente} no RD`}
                className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-(--radius-v2-md) text-muted-foreground hover:bg-neutral-100 hover:text-foreground", focusRing)}
              >
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
        {pessoa.leads.length > MAX_LEADS && (
          <button type="button" onClick={() => setTodosLeads((v) => !v)} className={cn("mt-1.5 text-xs font-medium text-interactive-700 hover:underline", focusRing)}>
            {todosLeads ? "Mostrar menos" : `Ver os outros ${pessoa.leads.length - MAX_LEADS}`}
          </button>
        )}
      </div>

      {/* Formulário */}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
        className="mt-5 space-y-4 border-t border-border pt-4"
      >
        <div data-tour="nome">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`${idBase}-nome`} className={ROTULO}>
              Nome e sobrenome de quem indicou <Ajuda dica={AJUDA_REVISAO.nome} />
            </label>
            <label className="mb-1.5 flex cursor-pointer items-center gap-1.5 text-[13px] text-neutral-600">
              <input type="checkbox" checked={form.soEmpresa} onChange={(e) => muda({ soEmpresa: e.target.checked })} className="size-4 accent-interactive-600" />
              Só sei a empresa
              <Ajuda dica={AJUDA_REVISAO.soEmpresa} />
            </label>
          </div>
          <CampoNome
            id={`${idBase}-nome`}
            valor={form.nome}
            desativado={form.soEmpresa}
            invalido={tocado && Boolean(problemaNome)}
            opcoes={(texto) => opcoesDeNome({ texto, revisoes: todasRevisoes, nomesDoQuadro, nomesDeHoje, euId: usuario.appUserId })}
            onChange={(v) => muda({ nome: v })}
            onEscolher={(o) => muda({ nome: o.nome, ...(o.tipo ? { tipo: o.tipo } : {}), ...(o.organizacao ? { organizacao: mascaraOrganizacao(o.organizacao) } : {}) })}
            onBlur={() => setTocado(true)}
          />
          {tocado && problemaNome ? (
            <p className="mt-1 text-xs text-danger-text">{problemaNome}</p>
          ) : (
            !form.soEmpresa && <p className="mt-1 text-xs text-muted-foreground">Sem abreviar. Comece a digitar para ver nomes já usados.</p>
          )}
          {!form.soEmpresa && nomesParecidos.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600">
                Nomes parecidos <Ajuda dica={AJUDA_REVISAO.nomesParecidos} />
              </span>
              {nomesParecidos.map((s) => {
                const emUso = normalizaTexto(s.nome) === normalizaTexto(form.nome);
                return (
                  <button
                    key={`${s.nome}-${s.origem}`}
                    type="button"
                    aria-pressed={emUso}
                    aria-label={`Usar ${s.nome} (${s.origem})`}
                    onClick={() =>
                      muda({ nome: s.nome, ...(s.tipo ? { tipo: s.tipo } : {}), ...(s.organizacao ? { organizacao: mascaraOrganizacao(s.organizacao) } : {}) })
                    }
                    className={cn(
                      "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
                      emUso
                        ? "border-success-border bg-success-bg text-success-text"
                        : "border-interactive-300 bg-interactive-50 text-interactive-700 hover:bg-interactive-100",
                      focusRing,
                    )}
                  >
                    {emUso ? <Check className="size-3 shrink-0" aria-hidden /> : <Sparkles className="size-3 shrink-0" aria-hidden />}
                    <span className="truncate font-medium">{s.nome}</span>
                    <span className="shrink-0 opacity-70">· {s.origem}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div data-tour="tipo-empresa" className={cn("grid gap-4", mostraOrg && "sm:grid-cols-2")}>
          <div>
            <p className={ROTULO}>
              Tipo <Ajuda dica={AJUDA_REVISAO.tipo} />
            </p>
            <Select value={form.tipo || null} onValueChange={(v) => v && ehTipoRevisao(String(v)) && muda({ tipo: String(v) as TipoRevisao })}>
              <SelectTrigger aria-label={`Tipo de ${nome}`} className={cn("h-10 w-full bg-white text-sm", tocado && problemaTipo && "border-danger-text")}>
                <CrmSelectValue value={form.tipo} labels={Object.fromEntries(TIPOS_REVISAO.map((t) => [t, t]))} placeholder="Escolha o tipo" />
              </SelectTrigger>
              <CrmSelectContent>
                {TIPOS_REVISAO.map((t) => (
                  <CrmSelectItem key={t} value={t}>
                    {t}
                  </CrmSelectItem>
                ))}
              </CrmSelectContent>
            </Select>
            {tocado && problemaTipo && <p className="mt-1 text-xs text-danger-text">{problemaTipo}</p>}
          </div>
          {mostraOrg && (
            <div>
              <label htmlFor={`${idBase}-org`} className={ROTULO}>
                {campoOrg?.rotulo ?? "Empresa"}
                {!form.soEmpresa && <span className="font-normal text-muted-foreground">(se souber)</span>}
                <Ajuda dica={AJUDA_REVISAO.organizacao} />
              </label>
              <Input
                id={`${idBase}-org`}
                value={form.organizacao}
                maxLength={120}
                placeholder={campoOrg?.exemplo ?? "Ex.: NOME DA EMPRESA"}
                onChange={(e) => muda({ organizacao: mascaraOrganizacao(e.target.value) })}
                aria-invalid={tocado && Boolean(problemaOrg)}
                className="h-10 bg-white text-sm uppercase placeholder:normal-case"
              />
              {tocado && problemaOrg && <p className="mt-1 text-xs text-danger-text">{problemaOrg}</p>}
            </div>
          )}
        </div>

        {erro && (
          <p role="alert" className="rounded-(--radius-v2-md) border border-danger-border bg-danger-bg px-3 py-2 text-[13px] text-danger-text">
            {erro}
          </p>
        )}

        <div data-tour="salvar" className="flex flex-wrap items-center justify-between gap-3">
          {minha && salvo ? (
            <p className="flex items-center gap-1.5 text-[13px] text-success-text">
              <CircleCheck className="size-4" aria-hidden /> Salvo por você em {horaBr(minha.atualizadoEm)}
            </p>
          ) : (
            <p className="text-[13px] text-muted-foreground">{minha ? "Você mudou algo: salve de novo." : "Está certo? Salve mesmo assim, para contar como conferido."}</p>
          )}
          <div className="flex items-center gap-2">
            {minha && (
              <Button type="button" variant="ghost" size="sm" onClick={desfazer} disabled={salvando || bloqueado}>
                <Undo2 className="mr-1 size-3.5" aria-hidden /> Desfazer
              </Button>
            )}
            <Button type="submit" disabled={salvando || bloqueado || (Boolean(minha) && salvo)}>
              {salvando ? <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden /> : <Check className="mr-1.5 size-4" aria-hidden />}
              {salvando ? "Salvando…" : onProxima ? "Salvar e ir para a próxima" : "Salvar"}
            </Button>
          </div>
        </div>
      </form>

      {/* O que os outros gestores salvaram */}
      {outras.length > 0 && (
        <div className="mt-5 border-t border-border pt-4">
          <p className={ROTULO}>
            {situacao === "divergente" ? "Os gestores escreveram diferente" : "Outros gestores já salvaram"} <Ajuda dica={AJUDA_REVISAO.sugestoes} />
          </p>
          <ul className="divide-y divide-border rounded-(--radius-v2-md) border border-border">
            {outras.map((r) => {
              const igual = r.nome === (form.soEmpresa ? null : form.nome.trim()) && r.tipo === form.tipo && (r.organizacao ?? "") === form.organizacao.trim();
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 text-[13px]">
                    <strong className="font-semibold text-foreground">{r.nome ?? r.organizacao}</strong>
                    <span className="text-muted-foreground">
                      {" "}· {r.tipo}
                      {r.nome && r.organizacao ? ` · ${r.organizacao}` : ""}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {r.autorNome} · {horaBr(r.atualizadoEm)}
                    </span>
                  </span>
                  {igual ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-success-text">
                      <Check className="size-3" aria-hidden /> Igual ao seu
                    </span>
                  ) : (
                    <Button type="button" variant="outline" size="sm" onClick={() => usar(r)} disabled={bloqueado}>
                      Usar esta
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Pode ser a mesma pessoa */}
      {parecidos.length > 0 && (
        <div className="mt-5 border-t border-border pt-4">
          <p className={ROTULO}>
            <UsersRound className="size-4 text-muted-foreground" aria-hidden /> Pode ser a mesma pessoa <Ajuda dica={AJUDA_REVISAO.parecidos} />
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {parecidos.slice(0, 6).map((o) => (
              <li key={o.chave}>
                <button
                  type="button"
                  onClick={() => onAbrirOutra(o.chave)}
                  className={cn("inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-1 text-xs text-neutral-700 hover:border-interactive-300 hover:bg-interactive-50", focusRing)}
                >
                  {o.nomeAtual} <span className="text-muted-foreground">· {o.tipoAtual} · {plural(o.leads.length, "lead", "leads")}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ campo do nome com sugestões */

function CampoNome({
  id,
  valor,
  desativado,
  invalido,
  opcoes,
  onChange,
  onEscolher,
  onBlur,
}: {
  id: string;
  valor: string;
  desativado: boolean;
  invalido: boolean;
  opcoes: (texto: string) => OpcaoNome[];
  onChange: (v: string) => void;
  onEscolher: (o: OpcaoNome) => void;
  onBlur: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const fechar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lista = useMemo(() => (aberto && !desativado ? opcoes(valor) : []), [aberto, desativado, opcoes, valor]);
  const listaId = `${id}-sugestoes`;

  useEffect(() => () => {
    if (fechar.current) clearTimeout(fechar.current);
  }, []);

  const escolher = (o: OpcaoNome) => {
    onEscolher(o);
    setAberto(false);
  };

  const teclado = (e: KeyboardEvent<HTMLInputElement>) => {
    if (lista.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAtivo((i) => (i + 1) % lista.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((i) => (i - 1 + lista.length) % lista.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      escolher(lista[Math.min(ativo, lista.length - 1)]);
    } else if (e.key === "Escape") {
      setAberto(false);
    }
  };

  return (
    <div className="relative">
      <Input
        id={id}
        value={desativado ? "" : valor}
        disabled={desativado}
        autoComplete="off"
        maxLength={80}
        placeholder={desativado ? "Só a empresa" : "Ex.: Rafael Sampaio"}
        role="combobox"
        aria-expanded={lista.length > 0}
        aria-controls={listaId}
        aria-autocomplete="list"
        aria-invalid={invalido}
        onChange={(e) => {
          onChange(mascaraNome(e.target.value));
          setAberto(true);
          setAtivo(0);
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => {
          fechar.current = setTimeout(() => setAberto(false), 120);
          onBlur();
        }}
        onKeyDown={teclado}
        className={cn("h-10 bg-white text-sm", invalido && "border-danger-text")}
      />
      {lista.length > 0 && (
        <ul
          id={listaId}
          role="listbox"
          aria-label="Nomes já usados"
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-(--radius-v2-xl) border border-border bg-white py-1 shadow-(--shadow-v2-sm)"
        >
          {lista.map((o, i) => (
            <li
              key={`${o.nome}-${o.origem}`}
              role="option"
              aria-selected={i === ativo}
              onMouseDown={(e) => {
                e.preventDefault();
                escolher(o);
              }}
              onMouseEnter={() => setAtivo(i)}
              className={cn("cursor-pointer px-3 py-2 text-[13px]", i === ativo ? "bg-interactive-50" : "hover:bg-neutral-50")}
            >
              <span className="font-medium text-foreground">{o.nome}</span>
              {(o.tipo || o.organizacao) && (
                <span className="text-muted-foreground">
                  {" "}· {[o.tipo, o.organizacao].filter(Boolean).join(" · ")}
                </span>
              )}
              <span className="block text-xs text-muted-foreground">{o.origem}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
