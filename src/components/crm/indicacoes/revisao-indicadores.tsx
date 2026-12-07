"use client";

/**
 * Aba "Revisar quem indica" (/crm/indicacoes): cada gestor de área confere quem indicou os leads
 * da área dele e corrige nome (nome e sobrenome, com máscara), tipo e empresa/escritório/fundo.
 * As revisões ficam em `indicacao_revisoes` (uma por pessoa × gestor) e chegam aos outros na hora
 * pelo Realtime; quem já foi salvo por outro gestor aparece como sugestão. O RD não é alterado.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, CircleAlert, CircleCheck, Download, ExternalLink, Loader2, Radio, Search, Undo2, UsersRound } from "lucide-react";

import { ClientLogo } from "@/components/crm/client-logo";
import { CrmSelectContent, CrmSelectItem, CrmSelectValue } from "@/components/crm/crm-select";
import { Panel, SegmentedTabs, focusRing } from "@/components/crm/icp/icp-primitives";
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
  situacaoDaPessoa,
  sugestaoInicial,
  type OpcaoNome,
  type PessoaRevisao,
  type RevisaoIndicador,
  type SituacaoRevisao,
  type TipoRevisao,
} from "@/lib/crm/indicacoes/revisao";
import { createSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { AJUDA_REVISAO } from "./indicacoes-ajuda";
import { Ajuda, ComDica, PessoaAvatar, StatusPill, TipoIndicacaoTag, dataBr, plural } from "./indicacoes-ui";

export type UsuarioRevisao = { appUserId: string; nome: string | null; area: string | null; gestor: boolean };

/* ------------------------------------------------------------------ dados ao vivo */

type EstadoRevisoes = {
  carregando: boolean;
  revisoes: RevisaoIndicador[];
  migracaoPendente: boolean;
  erro: string | null;
  aoVivo: boolean;
};

/** Revisões de todos os gestores: carrega pela API e recarrega quando o Realtime avisa (reserva: a cada 30 s). */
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
    const canal = supabase
      .channel("indicacao-revisoes")
      .on("postgres_changes", { event: "*", schema: "public", table: "indicacao_revisoes" }, agenda)
      .subscribe((status) => setEstado((e) => ({ ...e, aoVivo: status === "SUBSCRIBED" })));
    const intervalo = setInterval(() => {
      if (document.visibilityState === "visible") void carregar();
    }, 30_000);
    return () => {
      if (espera) clearTimeout(espera);
      clearInterval(intervalo);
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
const TODAS_AREAS = "__todas__";
const POR_PAGINA = 20;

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
  const areas = useMemo(() => [...new Set(todas.flatMap((p) => p.areas))].sort((a, b) => a.localeCompare(b, "pt-BR")), [todas]);
  const nomesDoQuadro = useMemo(
    () => [...new Set(Object.values(pessoas).filter((p) => p.colaborador && p.nomeCompleto).map((p) => p.nomeCompleto as string))],
    [pessoas],
  );
  const nomesDeHoje = useMemo(() => todas.map((p) => p.nomeAtual), [todas]);

  const [area, setArea] = useState<string>(() => (usuario.area && areas.includes(usuario.area) ? usuario.area : TODAS_AREAS));
  const [filtro, setFiltro] = useState<FiltroSituacao>("afazer");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);
  // Quem o gestor mexeu nesta visita continua na lista mesmo se sair do filtro (não "some" ao salvar).
  const [mexidas, setMexidas] = useState<Set<string>>(() => new Set());
  const marcaMexida = useCallback((chave: string) => setMexidas((s) => (s.has(chave) ? s : new Set(s).add(chave))), []);

  const daArea = useMemo(() => (area === TODAS_AREAS ? todas : todas.filter((p) => p.areas.includes(area))), [todas, area]);
  const situacoes = useMemo(() => new Map(daArea.map((p) => [p.chave, situacaoDaPessoa(p, porPessoa.get(p.chave) ?? [])])), [daArea, porPessoa]);
  const euSalvei = useCallback(
    (p: PessoaRevisao) => (porPessoa.get(p.chave) ?? []).some((r) => r.autorId === usuario.appUserId),
    [porPessoa, usuario.appUserId],
  );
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
  const minhas = revisoes.filter((r) => r.autorId === usuario.appUserId).length;
  const prontas = contagem.revisado + contagem.quadro;
  const total = daArea.length;

  const baixarCsv = () => {
    const blob = new Blob([csvDasRevisoes(daArea, porPessoa)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `revisao-quem-indica-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <Panel
        title="Revise quem indicou os leads"
        description="Confira o nome, o tipo e a empresa de quem indicou. Salve o que estiver certo ou corrigido; o que os outros gestores salvam aparece na hora."
        info={AJUDA_REVISAO.situacao.texto}
        action={
          <div className="flex items-center gap-2">
            <ComDica dica={AJUDA_REVISAO.aoVivo}>
              <span
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
                  aoVivo ? "border-success-border bg-success-bg text-success-text" : "border-border bg-neutral-50 text-muted-foreground",
                )}
              >
                <Radio className={cn("size-3.5", aoVivo && "animate-pulse")} aria-hidden />
                {aoVivo ? "Ao vivo" : "Conectando…"}
              </span>
            </ComDica>
            <Button type="button" variant="outline" size="sm" onClick={baixarCsv} disabled={carregando || migracaoPendente}>
              <Download className="mr-1.5 size-3.5" aria-hidden />
              Baixar CSV
            </Button>
          </div>
        }
      >
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-foreground">
                <strong className="text-2xl font-bold tabular-nums">{prontas}</strong>
                <span className="text-muted-foreground"> de {plural(total, "pessoa", "pessoas")} {area === TODAS_AREAS ? "no escritório" : `em ${area}`} já conferidas</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Você salvou {plural(minhas, "revisão", "revisões")} · {contagem.divergente > 0 ? `${plural(contagem.divergente, "divergência", "divergências")} entre gestores` : "nenhuma divergência"}
              </p>
            </div>
            <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-neutral-100" aria-hidden>
              <span className="bg-success-text/80" style={{ width: `${total ? (contagem.revisado / total) * 100 : 0}%` }} />
              <span className="bg-interactive-300" style={{ width: `${total ? (contagem.quadro / total) * 100 : 0}%` }} />
              <span className="bg-warning-text/70" style={{ width: `${total ? (contagem.divergente / total) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <Select value={area} onValueChange={(v) => { setArea(v == null ? TODAS_AREAS : String(v)); setLimite(POR_PAGINA); }}>
                <SelectTrigger size="sm" aria-label="Área dos leads" className="min-w-[200px] bg-white text-[13px]">
                  <span className="shrink-0 text-muted-foreground">Área:</span>
                  <CrmSelectValue value={area} labels={{ [TODAS_AREAS]: "Todas", ...Object.fromEntries(areas.map((a) => [a, a])) }} className="font-medium" />
                </SelectTrigger>
                <CrmSelectContent>
                  <CrmSelectItem value={TODAS_AREAS}>Todas as áreas</CrmSelectItem>
                  {areas.map((a) => (
                    <CrmSelectItem key={a} value={a}>
                      <PracticeAreaIconBadge area={a} size="xs" />
                      {a}
                      {a === usuario.area && <span className="ml-auto pl-4 text-xs text-muted-foreground">sua área</span>}
                    </CrmSelectItem>
                  ))}
                </CrmSelectContent>
              </Select>
              <Ajuda dica={AJUDA_REVISAO.area} />
            </span>
            <label className="relative">
              <span className="sr-only">Buscar pessoa ou cliente</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(POR_PAGINA); }} placeholder="Buscar pessoa ou cliente" className="h-9 w-[220px] pl-8 text-[13px]" />
            </label>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <SegmentedTabs<FiltroSituacao>
            label="Mostrar"
            value={filtro}
            onChange={(v) => { setFiltro(v); setLimite(POR_PAGINA); }}
            options={[
              { key: "afazer", label: `A fazer por você (${contagem.afazer})` },
              { key: "falta", label: `Falta revisar (${contagem.falta})` },
              { key: "divergente", label: `Divergentes (${contagem.divergente})` },
              { key: "revisado", label: `Revisadas (${contagem.revisado})` },
              { key: "quadro", label: `Do quadro do RH (${contagem.quadro})` },
              { key: "todas", label: `Todas (${total})` },
            ]}
          />
          <Ajuda dica={AJUDA_REVISAO.situacao} />
        </div>
      </Panel>

      {migracaoPendente && (
        <p role="alert" className="rounded-(--radius-v2-lg) border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning-text">
          A tabela das revisões ainda não foi criada no banco. Dá para conferir os nomes, mas salvar só funciona depois que ela for criada.
        </p>
      )}
      {erro && !migracaoPendente && (
        <p role="alert" className="rounded-(--radius-v2-lg) border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-text">
          {erro}
        </p>
      )}

      {carregando ? (
        <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Carregando as revisões…
        </p>
      ) : visiveis.length === 0 ? (
        <div className="flex flex-col items-center rounded-(--radius-v2-xl) border border-border bg-white px-4 py-10 text-center">
          <CircleCheck className="size-6 text-success-text" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-foreground">{filtro === "afazer" ? "Nada a fazer aqui." : "Ninguém com esses filtros."}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Troque a área ou o filtro para ver as outras pessoas.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {visiveis.slice(0, limite).map((p) => (
            <li key={p.chave}>
              <CartaoPessoa
                pessoa={p}
                pessoaTela={pessoas[p.nomeAtual]}
                situacao={situacoes.get(p.chave) ?? "falta"}
                revisoes={porPessoa.get(p.chave) ?? []}
                todasRevisoes={revisoes}
                parecidos={parecidos.get(p.chave) ?? []}
                usuario={usuario}
                nomesDoQuadro={nomesDoQuadro}
                nomesDeHoje={nomesDeHoje}
                bloqueado={migracaoPendente}
                onAbrirLead={onAbrirLead}
                onMexeu={marcaMexida}
                onSalvo={aplicar}
                onDesfeito={remover}
                onMigracaoPendente={marcarMigracaoPendente}
              />
            </li>
          ))}
        </ul>
      )}
      {visiveis.length > limite && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" onClick={() => setLimite((n) => n + POR_PAGINA)}>
            Mostrar mais {Math.min(POR_PAGINA, visiveis.length - limite)} de {visiveis.length - limite}
          </Button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ cartão de uma pessoa */

type Formulario = { nome: string; tipo: TipoRevisao | ""; organizacao: string; soEmpresa: boolean };

function formularioInicial(pessoa: PessoaRevisao, minha: RevisaoIndicador | undefined): Formulario {
  if (minha) return { nome: minha.nome ?? "", tipo: minha.tipo, organizacao: minha.organizacao ?? "", soEmpresa: !minha.nome };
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

function CartaoPessoa({
  pessoa,
  pessoaTela,
  situacao,
  revisoes,
  todasRevisoes,
  parecidos,
  usuario,
  nomesDoQuadro,
  nomesDeHoje,
  bloqueado,
  onAbrirLead,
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
  usuario: UsuarioRevisao;
  nomesDoQuadro: string[];
  nomesDeHoje: string[];
  bloqueado: boolean;
  onAbrirLead: (dealId: string) => void;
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
        onSalvo(body.revisao);
        setForm(formularioInicial(pessoa, body.revisao));
        setTocado(false);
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
    muda({ nome: r.nome ?? "", tipo: r.tipo, organizacao: r.organizacao ?? "", soEmpresa: !r.nome });

  const leads = todosLeads ? pessoa.leads : pessoa.leads.slice(0, MAX_LEADS);
  const semNome = pessoa.chave.startsWith("deal:");

  return (
    <article
      aria-label={semNome ? `Lead ${pessoa.leads[0]?.cliente ?? ""} sem quem indicou` : `Quem indicou: ${pessoa.nomeAtual}`}
      className={cn(
        "grid gap-4 rounded-(--radius-v2-xl) border bg-white p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-6",
        situacao === "divergente" ? "border-warning-border" : "border-border",
      )}
    >
      {/* Quem é hoje e os leads */}
      <div className="min-w-0">
        <div className="flex items-start gap-3">
          <PessoaAvatar nome={semNome ? "?" : pessoa.nomeAtual} tipo={pessoa.tipoAtual} pessoa={pessoaTela} tamanho={40} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="min-w-0 break-words text-[15px] font-semibold leading-snug text-foreground">{semNome ? "RD sem o nome de quem indicou" : pessoa.nomeAtual}</p>
              <TipoIndicacaoTag tipo={pessoa.tipoAtual} />
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Hoje no relatório
              {pessoa.grafiaRd && <> · no RD está “{pessoa.grafiaRd}”</>}
              {pessoa.tipoRd && <> · tipo no RD: {pessoa.tipoRd}</>}
            </p>
          </div>
          <ComDica dica={AJUDA_REVISAO.situacao}>
            <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs font-semibold", SELO[situacao])}>
              {situacao === "divergente" ? <CircleAlert className="size-3" aria-hidden /> : situacao === "falta" ? null : <Check className="size-3" aria-hidden />}
              {ROTULO_SITUACAO[situacao]}
            </span>
          </ComDica>
        </div>

        <div className="mt-3">
          <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-muted-foreground">
            {plural(pessoa.leads.length, "lead indicado", "leads indicados")} <Ajuda dica={AJUDA_REVISAO.leads} />
          </p>
          <ul className="space-y-1">
            {leads.map((l) => (
              <li key={l.dealId} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAbrirLead(l.dealId)}
                  className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-(--radius-v2-md) px-1.5 py-1 text-left hover:bg-neutral-50", focusRing)}
                >
                  <ClientLogo name={l.cliente} logoUrl={l.logoUrl} size={24} />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{l.cliente}</span>
                  <span className="hidden shrink-0 items-center gap-0.5 sm:inline-flex">
                    {l.areas.slice(0, 3).map((a) => (
                      <PracticeAreaIconBadge key={a} area={a} size="xs" />
                    ))}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{dataBr(l.data)}</span>
                </button>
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
            <button type="button" onClick={() => setTodosLeads((v) => !v)} className={cn("mt-1 text-xs font-medium text-interactive-700 hover:underline", focusRing)}>
              {todosLeads ? "Mostrar menos" : `Ver os outros ${pessoa.leads.length - MAX_LEADS}`}
            </button>
          )}
        </div>

        {parecidos.length > 0 && (
          <div className="mt-3 rounded-(--radius-v2-md) border border-dashed border-border bg-surface-subtle px-3 py-2">
            <p className="flex items-center gap-1 text-xs font-medium text-neutral-700">
              <UsersRound className="size-3.5" aria-hidden /> Pode ser a mesma pessoa <Ajuda dica={AJUDA_REVISAO.parecidos} />
            </p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {parecidos.slice(0, 5).map((o) => (
                <li key={o.chave} className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2 py-0.5 text-xs text-neutral-700">
                  {o.nomeAtual} <span className="text-muted-foreground">· {o.tipoAtual} · {plural(o.leads.length, "lead", "leads")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Formulário do gestor */}
      <div className="min-w-0 rounded-(--radius-v2-lg) border border-border bg-surface-subtle p-3 sm:p-4">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
          className="space-y-3"
        >
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label htmlFor={`${idBase}-nome`} className="flex items-center gap-1 text-xs font-semibold text-neutral-700">
                Nome e sobrenome <Ajuda dica={AJUDA_REVISAO.nome} />
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={form.soEmpresa}
                  onChange={(e) => muda({ soEmpresa: e.target.checked })}
                  className="size-3.5 accent-[var(--color-interactive-600,#2563eb)]"
                />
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
              onChange={(nome) => muda({ nome })}
              onEscolher={(o) => muda({ nome: o.nome, ...(o.tipo ? { tipo: o.tipo } : {}), ...(o.organizacao ? { organizacao: o.organizacao } : {}) })}
              onBlur={() => setTocado(true)}
            />
            {tocado && problemaNome && <p className="mt-1 text-xs text-danger-text">{problemaNome}</p>}
          </div>

          <div className={cn("grid gap-3", mostraOrg && "sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]")}>
            <div>
              <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-neutral-700">
                Tipo <Ajuda dica={AJUDA_REVISAO.tipo} />
              </p>
              <Select value={form.tipo || null} onValueChange={(v) => v && ehTipoRevisao(String(v)) && muda({ tipo: String(v) as TipoRevisao })}>
                <SelectTrigger aria-label={`Tipo de ${pessoa.nomeAtual}`} className={cn("h-9 w-full bg-white text-[13px]", tocado && problemaTipo && "border-danger-text")}>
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
                <label htmlFor={`${idBase}-org`} className="mb-1 flex items-center gap-1 text-xs font-semibold text-neutral-700">
                  {campoOrg?.rotulo ?? "Empresa"} {!form.soEmpresa && <span className="font-normal text-muted-foreground">(se souber)</span>}
                  <Ajuda dica={AJUDA_REVISAO.organizacao} />
                </label>
                <Input
                  id={`${idBase}-org`}
                  value={form.organizacao}
                  maxLength={120}
                  placeholder={campoOrg?.exemplo ?? "Nome da empresa"}
                  onChange={(e) => muda({ organizacao: mascaraOrganizacao(e.target.value) })}
                  aria-invalid={tocado && Boolean(problemaOrg)}
                  className="h-9 bg-white text-[13px]"
                />
                {tocado && problemaOrg && <p className="mt-1 text-xs text-danger-text">{problemaOrg}</p>}
              </div>
            )}
          </div>

          {erro && (
            <p role="alert" className="rounded-(--radius-v2-md) border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
              {erro}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {minha && salvo ? (
              <p className="flex items-center gap-1.5 text-xs text-success-text">
                <CircleCheck className="size-3.5" aria-hidden /> Salvo por você em {horaBr(minha.atualizadoEm)}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">{minha ? "Você mudou algo: salve de novo." : "Confira e salve, mesmo que esteja certo."}</p>
            )}
            <div className="flex items-center gap-1.5">
              {minha && (
                <Button type="button" variant="ghost" size="sm" onClick={desfazer} disabled={salvando || bloqueado}>
                  <Undo2 className="mr-1 size-3.5" aria-hidden /> Desfazer
                </Button>
              )}
              <Button type="submit" size="sm" disabled={salvando || bloqueado || (Boolean(minha) && salvo)}>
                {salvando ? <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden /> : <Check className="mr-1.5 size-3.5" aria-hidden />}
                {salvando ? "Salvando…" : minha ? "Salvar mudança" : "Salvar"}
              </Button>
            </div>
          </div>
        </form>

        {outras.length > 0 && (
          <div className="mt-3 border-t border-border pt-3">
            <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-neutral-700">
              {situacao === "divergente" ? "Os gestores escreveram diferente" : "Outros gestores salvaram"} <Ajuda dica={AJUDA_REVISAO.sugestoes} />
            </p>
            <ul className="space-y-1.5">
              {outras.map((r) => {
                const igual = r.nome === (form.soEmpresa ? null : form.nome.trim()) && r.tipo === form.tipo && (r.organizacao ?? "") === form.organizacao.trim();
                return (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius-v2-md) border border-border bg-white px-2.5 py-1.5">
                    <span className="min-w-0 text-[13px]">
                      <strong className="font-semibold text-foreground">{r.nome ?? r.organizacao}</strong>
                      <span className="text-muted-foreground">
                        {" "}· {r.tipo}
                        {r.nome && r.organizacao ? ` · ${r.organizacao}` : ""}
                      </span>
                      <span className="block text-[11px] text-muted-foreground">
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
      </div>
    </article>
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
        className={cn("h-9 bg-white text-[13px]", invalido && "border-danger-text")}
      />
      {lista.length > 0 && (
        <ul
          id={listaId}
          role="listbox"
          aria-label="Nomes já usados"
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-(--radius-v2-md) border border-border bg-white py-1 shadow-(--shadow-v2-md)"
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
              className={cn("cursor-pointer px-3 py-1.5 text-[13px]", i === ativo ? "bg-interactive-50" : "hover:bg-neutral-50")}
            >
              <span className="font-medium text-foreground">{o.nome}</span>
              {(o.tipo || o.organizacao) && (
                <span className="text-muted-foreground">
                  {" "}· {[o.tipo, o.organizacao].filter(Boolean).join(" · ")}
                </span>
              )}
              <span className="block text-[11px] text-muted-foreground">{o.origem}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
