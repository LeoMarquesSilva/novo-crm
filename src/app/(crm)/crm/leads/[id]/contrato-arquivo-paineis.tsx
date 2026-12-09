"use client";

import { useMemo, type ReactNode } from "react";
import {
  Banknote,
  BriefcaseBusiness,
  CalendarClock,
  CalendarRange,
  Check,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Clock,
  FileSignature,
  Info,
  Loader2,
  MessageSquareText,
  PenLine,
  RefreshCw,
  TrendingUp,
  TriangleAlert,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { ArquivoTipoIcone, D4SignLogo, IaSelo } from "@/components/crm/crm-marcas";
import { CrmUserLabel } from "@/components/crm/crm-user-label";
import { PROVENANCE_FIELD_LABELS } from "@/components/crm/contracts/contract-ai-review";
import { Button } from "@/components/ui/button";
import { summarizeImportedComponents } from "@/lib/contract-import/summarize-extraction";
import { AreaIconLabel, PracticeAreaIconBadge } from "@/lib/crm/area-lucide-icon";
import { describeAdjustment } from "@/lib/crm/contract-engine/adjustment";
import {
  prazoRelativo,
  type Passo,
  type PassoId,
  type PrazoContrato,
  type ProximoPasso,
} from "@/lib/crm/contrato-arquivo/caminho";
import {
  placarConferencia,
  partesClienteDaLeitura,
  vigenciaDaLeitura,
  type ConferenciaItem,
  type ContratoLeituraIa,
} from "@/lib/crm/contrato-arquivo/leitura-ia-view";
import type { PedidoContratoView } from "@/lib/crm/contrato-arquivo/pedido-server";
import { formatDateTimeMinutesBr, formatDateYmdBr } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";

export type PessoaFoto = { nome: string; avatarUrl: string | null };

/** Área da equipe que monta os contratos (mesmo nome e ícone das áreas do CRM). */
export const AREA_CONTRATOS = "Societário e Contratos";

/* ───────────────────────────── caminho do contrato ───────────────────────────── */

function PassoIcone({ id, status }: { id: PassoId; status: Passo["status"] }) {
  const apagado = status === "depois" && "opacity-50 grayscale";
  const icone =
    id === "pedido" ? (
      <span className="inline-flex size-8 items-center justify-center rounded-(--radius-v2-md) bg-brand-cream text-brand-gold-text ring-1 ring-brand-gold/40">
        <ClipboardList className="size-4" aria-hidden />
      </span>
    ) : id === "arquivo" ? (
      <ArquivoTipoIcone nome="contrato.docx" />
    ) : id === "conferencia" ? (
      <IaSelo />
    ) : (
      <D4SignLogo />
    );
  return (
    <span className={cn("relative inline-flex shrink-0", apagado)}>
      {icone}
      {status === "feito" ? (
        <span className="absolute -bottom-1 -right-1 inline-flex size-4 items-center justify-center rounded-(--radius-v2-full) bg-success-text text-white ring-2 ring-white">
          <Check className="size-2.5" strokeWidth={3} aria-hidden />
        </span>
      ) : null}
    </span>
  );
}

const STATUS_PASSO: Record<Passo["status"], string> = { feito: "Feito", agora: "Agora", depois: "Depois" };

/**
 * As quatro etapas do contrato lado a lado: o que já foi feito (com quem e quando), onde está agora
 * e o que falta. `detalhes` traz a linha de baixo de cada etapa (avatar, versão, placar da IA…).
 */
export function CaminhoDoContrato({ passos, detalhes }: { passos: Passo[]; detalhes: Partial<Record<PassoId, ReactNode>> }) {
  return (
    <ol
      aria-label="Caminho do contrato"
      className="grid grid-cols-1 overflow-hidden rounded-(--radius-v2-xl) border border-border bg-border sm:grid-cols-2 xl:grid-cols-4 [&>li]:bg-white"
      style={{ gap: 1 }}
    >
      {passos.map((passo, index) => (
        <li
          key={passo.id}
          aria-current={passo.status === "agora" ? "step" : undefined}
          className={cn(
            "relative flex min-w-0 items-start gap-3 px-4 py-3.5",
            passo.status === "agora" && "bg-interactive-50/70!",
          )}
        >
          {passo.status === "agora" ? <span className="absolute inset-x-0 top-0 h-0.5 bg-interactive-600" aria-hidden /> : null}
          <PassoIcone id={passo.id} status={passo.status} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className={cn("truncate text-sm font-semibold", passo.status === "depois" ? "text-muted-foreground" : "text-foreground")}>
                <span className="mr-1 tabular-nums text-muted-foreground">{index + 1}.</span>
                {passo.titulo}
              </p>
              <span
                className={cn(
                  "shrink-0 rounded-(--radius-v2-full) px-1.5 py-px text-xs font-semibold",
                  passo.status === "feito" && "bg-success-bg text-success-text",
                  passo.status === "agora" && "bg-interactive-600 text-white",
                  passo.status === "depois" && "bg-neutral-100 text-muted-foreground",
                )}
              >
                {STATUS_PASSO[passo.status]}
              </span>
            </div>
            <div className="mt-1 min-w-0 text-xs text-muted-foreground">{detalhes[passo.id] ?? passo.quem}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ───────────────────────────── próximo passo ───────────────────────────── */

const TOM_FAIXA: Record<ProximoPasso["tom"], { caixa: string; titulo: string }> = {
  acao: { caixa: "border-interactive-300 bg-interactive-50", titulo: "text-interactive-800" },
  alerta: { caixa: "border-warning-border bg-warning-bg", titulo: "text-warning-text" },
  espera: { caixa: "border-border bg-surface-subtle", titulo: "text-foreground" },
  feito: { caixa: "border-success-border bg-success-bg", titulo: "text-success-text" },
  info: { caixa: "border-info-border bg-info-bg", titulo: "text-info-text" },
};

function QuemAgeSelo({ proximo, comercial }: { proximo: ProximoPasso; comercial: PessoaFoto | null }) {
  if (proximo.quem === "contratos") return <PracticeAreaIconBadge area={AREA_CONTRATOS} size="md" />;
  if (proximo.quem === "assinantes") return <D4SignLogo tamanho="lg" />;
  if (proximo.quem === "comercial") {
    return comercial ? (
      <CrmUserLabel name={comercial.nome} avatarUrl={comercial.avatarUrl} size="md" variant="inline" nameClassName="sr-only" />
    ) : (
      <span className="inline-flex size-10 items-center justify-center rounded-(--radius-v2-lg) bg-white text-interactive-700 ring-1 ring-border">
        <BriefcaseBusiness className="size-5" aria-hidden />
      </span>
    );
  }
  const Icone = proximo.tom === "feito" ? CheckCircle2 : Info;
  return (
    <span className="inline-flex size-10 items-center justify-center rounded-(--radius-v2-lg) bg-white ring-1 ring-border">
      <Icone className={cn("size-5", proximo.tom === "feito" ? "text-success-text" : "text-info-text")} aria-hidden />
    </span>
  );
}

const QUEM_ROTULO: Record<ProximoPasso["quem"], string | null> = {
  comercial: "Comercial",
  contratos: "Equipe de contratos",
  assinantes: "Cliente e sócios",
  ninguem: null,
};

/** Faixa do topo: o que fazer agora, quem faz, o prazo e o botão (ou a área de anexar). */
export function ProximoPassoFaixa({
  proximo,
  prazo,
  comercial,
  acao,
  children,
  id,
}: {
  /** Âncora da faixa (o cabeçalho da ficha aponta para ela). */
  id?: string;
  proximo: ProximoPasso;
  prazo: PrazoContrato | null;
  /** Quem cuida do lead (foto na faixa quando o passo é do comercial). */
  comercial: PessoaFoto | null;
  acao?: ReactNode;
  children?: ReactNode;
}) {
  const tom = TOM_FAIXA[proximo.tom];
  const quem = proximo.quem === "comercial" && comercial ? comercial.nome : QUEM_ROTULO[proximo.quem];
  return (
    <section id={id} aria-label="Próximo passo" className={cn("scroll-mt-24 rounded-(--radius-v2-xl) border px-4 py-4 sm:px-5", tom.caixa)}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <QuemAgeSelo proximo={proximo} comercial={comercial} />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {proximo.tom === "feito" ? "Concluído" : proximo.tom === "info" ? "Situação" : "Próximo passo"}
              {quem ? <span className="normal-case"> · {quem}</span> : null}
            </p>
            <h3 className={cn("mt-0.5 text-base font-bold leading-snug", tom.titulo)}>{proximo.titulo}</h3>
            <p className="mt-1 text-sm leading-relaxed text-text-secondary-v2">{proximo.texto}</p>
            {prazo ? (
              <p
                className={cn(
                  "mt-2 inline-flex items-center gap-1.5 rounded-(--radius-v2-full) px-2.5 py-1 text-xs font-semibold",
                  prazo.atrasado
                    ? "bg-danger-bg text-danger-text ring-1 ring-danger-border"
                    : prazo.dias <= 1
                      ? "bg-warning-bg text-warning-text ring-1 ring-warning-border"
                      : "bg-white text-text-secondary-v2 ring-1 ring-border",
                )}
              >
                <Clock className="size-3.5" aria-hidden />
                Prazo da equipe de contratos: {formatDateYmdBr(prazo.ymd)} · {prazoRelativo(prazo)}
              </p>
            ) : null}
          </div>
        </div>
        {acao ? <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">{acao}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}

/* ───────────────────────────── cartões ───────────────────────────── */

/** Cartão de seção da aba: título com ícone, ação à direita e corpo. */
export function Cartao({
  icone,
  titulo,
  contador,
  aside,
  children,
  className,
}: {
  icone: ReactNode;
  titulo: string;
  contador?: number;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-(--radius-v2-xl) border border-border bg-white", className)}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {icone}
          <h3 className="truncate text-sm font-semibold text-foreground">{titulo}</h3>
          {contador ? (
            <span className="rounded-(--radius-v2-full) bg-neutral-100 px-2 py-px text-xs font-semibold tabular-nums text-text-secondary-v2">
              {contador}
            </span>
          ) : null}
        </div>
        {aside}
      </header>
      <div className="px-4 py-4">{children}</div>
    </section>
  );
}

export function CartaoIcone({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-(--radius-v2-md) bg-neutral-100 text-text-secondary-v2", className)}>
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

/** Linha "ícone · rótulo · valor" das listas de dados. */
function Dado({ icon: Icon, rotulo, children }: { icon: LucideIcon; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 py-2 first:pt-0 last:pb-0">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{rotulo}</dt>
        <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-foreground">{children}</dd>
      </div>
    </div>
  );
}

/* ───────────────────────────── pedido ───────────────────────────── */

/** O que o comercial pediu à equipe de contratos (base para montar e conferir o Word). */
export function PedidoResumo({
  view,
  pessoas,
}: {
  view: PedidoContratoView;
  pessoas: ReadonlyMap<string, PessoaFoto>;
}) {
  const d = view.defaults;
  const gestor = d.gestorContratoId ? pessoas.get(d.gestorContratoId) : null;
  const enviadoPor = view.pedido?.enviadoPorAppUserId ? pessoas.get(view.pedido.enviadoPorAppUserId) : null;
  const enviadoNome = enviadoPor?.nome ?? view.pedido?.enviadoPorNome ?? null;
  const reajuste = d.reajusteIndice ? describeAdjustment({ index: d.reajusteIndice, periodMonths: d.reajustePeriodicidade }) : "";
  return (
    <div className="space-y-3">
      {view.pedido ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-(--radius-v2-md) bg-surface-subtle px-3 py-2 text-xs text-muted-foreground">
          {enviadoNome ? (
            <CrmUserLabel name={enviadoNome} avatarUrl={enviadoPor?.avatarUrl} size="sm" variant="inline" prefix="Pedido por" />
          ) : (
            <span>Pedido enviado</span>
          )}
          <span className="tabular-nums">em {formatDateTimeMinutesBr(view.pedido.enviadoEm)}</span>
        </div>
      ) : null}
      <dl className="divide-y divide-border">
        <Dado icon={FileSignature} rotulo="Instrumento">{d.tipoInstrumento || "—"}</Dado>
        <Dado icon={Wallet} rotulo="Tipo de pagamento">{d.tipoPagamento || "—"}</Dado>
        <Dado icon={Banknote} rotulo="Honorários e vencimento">{d.valores || "—"}</Dado>
        {d.objeto ? <Dado icon={ClipboardList} rotulo="Objeto">{d.objeto}</Dado> : null}
        <Dado icon={CalendarRange} rotulo="Vigência">{d.vigencia || "—"}</Dado>
        <Dado icon={TrendingUp} rotulo="Reajuste">{reajuste || "—"}</Dado>
        <Dado icon={CalendarClock} rotulo="1º vencimento">
          <span className="tabular-nums">{d.primeiroVencimento ? formatDateYmdBr(d.primeiroVencimento) : "—"}</span>
        </Dado>
        <Dado icon={UserRound} rotulo="Gestor do contrato">
          {gestor || view.gestorNome ? (
            <CrmUserLabel name={gestor?.nome ?? view.gestorNome ?? ""} avatarUrl={gestor?.avatarUrl} size="xs" variant="inline" nameClassName="font-medium" />
          ) : (
            "—"
          )}
        </Dado>
        <Dado icon={PenLine} rotulo="Quem assina pelo cliente">
          {d.signatarioNome || d.signatarioEmail ? (
            <>
              {d.signatarioNome || "—"}
              {d.signatarioEmail ? <span className="block text-xs text-muted-foreground">{d.signatarioEmail}</span> : null}
            </>
          ) : (
            "—"
          )}
        </Dado>
        {d.observacoes ? <Dado icon={MessageSquareText} rotulo="Observações">{d.observacoes}</Dado> : null}
      </dl>
    </div>
  );
}

/* ───────────────────────────── conferência pela IA ───────────────────────────── */

function ConferenciaIcone({ tone }: { tone: ConferenciaItem["tone"] }) {
  if (tone === "ok") return <CheckCircle2 className="size-4 shrink-0 text-success-text" aria-label="Confere" />;
  if (tone === "alerta") return <TriangleAlert className="size-4 shrink-0 text-warning-text" aria-label="Diferente" />;
  return <Info className="size-4 shrink-0 text-muted-foreground" aria-label="Sem como conferir" />;
}

/** "R$ 12.000,00 · R$ 4.000,00": quebra entre os valores, nunca no meio de um. */
function ValoresSemQuebra({ texto }: { texto: string }) {
  const partes = texto.split(" · ");
  return (
    <>
      {partes.map((parte, i) => (
        <span key={i}>
          {i > 0 ? " · " : null}
          <span className="whitespace-nowrap tabular-nums">{parte}</span>
        </span>
      ))}
    </>
  );
}

/** Placar da conferência em uma pílula: "Tudo confere" ou "3 diferenças". */
export function PlacarConferencia({ itens }: { itens: ConferenciaItem[] }) {
  const placar = placarConferencia(itens);
  if (itens.length === 0) return null;
  const tudoCerto = placar.alerta === 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-(--radius-v2-full) px-2.5 py-1 text-xs font-semibold ring-1",
        tudoCerto ? "bg-success-bg text-success-text ring-success-border" : "bg-warning-bg text-warning-text ring-warning-border",
      )}
    >
      {tudoCerto ? <CheckCircle2 className="size-3.5" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
      {tudoCerto
        ? `Tudo confere (${placar.ok})`
        : `${placar.alerta} ${placar.alerta === 1 ? "diferença" : "diferenças"} · ${placar.ok} ${placar.ok === 1 ? "confere" : "conferem"}`}
    </span>
  );
}

/**
 * Leitura do contrato anexado pela IA: a conferência com o pedido em tabela (pedido × contrato),
 * os outros dados lidos e os trechos que a IA usou.
 */
export function ConferenciaIa({
  leitura,
  itens,
  lendo,
  erro,
  podeLer,
  onLer,
}: {
  leitura: ContratoLeituraIa | null;
  itens: ConferenciaItem[];
  lendo: boolean;
  erro: string | null;
  podeLer: boolean;
  onLer: () => void;
}) {
  const extraction = leitura?.status === "read" ? leitura.extraction : null;
  const partes = useMemo(() => (extraction ? partesClienteDaLeitura(extraction) : []), [extraction]);

  if (lendo) {
    return (
      <div className="flex items-center gap-3 rounded-(--radius-v2-lg) border border-violet-border bg-violet-bg/60 px-4 py-4" role="status">
        <Loader2 className="size-5 shrink-0 animate-spin text-violet-text" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-violet-text">A IA está lendo o contrato…</p>
          <p className="text-xs text-text-secondary-v2">Leva até 1 minuto e meio. Pode continuar usando a tela.</p>
        </div>
      </div>
    );
  }

  if (!leitura || leitura.status !== "read") {
    return (
      <div
        className={cn(
          "flex flex-col gap-3 rounded-(--radius-v2-lg) border px-4 py-4 sm:flex-row sm:items-center sm:justify-between",
          leitura ? "border-warning-border bg-warning-bg" : "border-dashed border-border-strong bg-surface-subtle",
        )}
      >
        <div className="flex items-start gap-2.5">
          {leitura ? <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden /> : null}
          <div>
            <p className={cn("text-sm font-semibold", leitura ? "text-warning-text" : "text-foreground")}>
              {leitura
                ? leitura.status === "scanned"
                  ? "PDF escaneado: a IA não consegue ler"
                  : leitura.status === "empty"
                    ? "O arquivo não tem texto"
                    : "A leitura pela IA falhou"
                : "Ainda não lido pela IA"}
            </p>
            <p className="mt-0.5 text-xs text-text-secondary-v2">
              {leitura?.message ?? "A IA confere contratantes, valores, reajuste e 1º vencimento com o pedido."}
            </p>
            {erro ? <p className="mt-1 text-xs font-medium text-danger-text">{erro}</p> : null}
          </div>
        </div>
        {podeLer ? (
          <Button type="button" size="sm" variant="outline" className="shrink-0 gap-1.5" onClick={onLer}>
            <RefreshCw className="size-3.5" aria-hidden />
            {leitura ? "Ler de novo" : "Ler com a IA"}
          </Button>
        ) : null}
      </div>
    );
  }

  const ex = leitura.extraction;
  return (
    <div className="space-y-4">
      {itens.length > 0 ? (
        <div className="overflow-hidden rounded-(--radius-v2-lg) border border-border">
          <div className="hidden grid-cols-[1.25rem_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 border-b border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-muted-foreground sm:grid">
            <span />
            <span>Item</span>
            <span>No pedido</span>
            <span className="inline-flex items-center gap-1.5">
              No contrato <IaSelo tamanho="sm" className="size-4 rounded-(--radius-v2-sm) [&_svg]:size-2.5" />
            </span>
          </div>
          <ul className="divide-y divide-border">
            {itens.map((item, index) => (
              <li
                key={`${item.label}-${index}`}
                title={item.detail}
                className={cn(
                  "grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[1.25rem_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)]",
                  item.tone === "alerta" && "bg-warning-bg/50",
                )}
              >
                <span className="pt-0.5">
                  <ConferenciaIcone tone={item.tone} />
                </span>
                <span className="min-w-0 truncate font-semibold text-foreground">{item.label}</span>
                <span className="col-start-2 min-w-0 break-words text-text-secondary-v2 sm:col-start-auto">
                  <span className="text-xs text-muted-foreground sm:hidden">Pedido: </span>
                  <ValoresSemQuebra texto={item.pedido} />
                </span>
                <span
                  className={cn(
                    "col-start-2 min-w-0 break-words sm:col-start-auto",
                    item.tone === "alerta" ? "font-semibold text-warning-text" : "text-foreground",
                  )}
                >
                  <span className="text-xs font-normal text-muted-foreground sm:hidden">Contrato: </span>
                  <ValoresSemQuebra texto={item.contrato} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Sem pedido enviado para comparar; veja abaixo o que a IA leu.</p>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">O que a IA leu no contrato</p>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Contratantes</dt>
            <dd className="mt-0.5 space-y-0.5 text-sm text-foreground">
              {partes.length ? (
                partes.map((p, i) => (
                  <p key={`${p.documento}-${i}`} className="min-w-0 break-words">
                    <span className="font-medium">{p.razaoSocial}</span>
                    {p.documento ? <span className="tabular-nums text-text-secondary-v2"> · {p.documento}</span> : null}
                    {p.relacionada ? <span className="text-xs text-muted-foreground"> · parte relacionada</span> : null}
                  </p>
                ))
              ) : (
                <span className="text-muted-foreground">Nenhuma contratante identificada</span>
              )}
            </dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Cobrança</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-sm tabular-nums text-foreground">
              {summarizeImportedComponents(ex).join("\n") || "Não identificada"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Vigência</dt>
            <dd className="mt-0.5 text-sm tabular-nums text-foreground">{vigenciaDaLeitura(ex)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Áreas</dt>
            <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1.5">
              {ex.areas.length ? (
                ex.areas.map((a) => (
                  <span key={a.areaKey} className="inline-flex items-center gap-1.5">
                    <AreaIconLabel area={a.areaKey} size="sm" nameClassName="text-sm text-foreground" />
                    {a.includedProcesses != null ? (
                      <span className="text-xs text-muted-foreground">
                        {a.includedProcesses} {a.includedProcesses === 1 ? "pasta" : "pastas"}
                      </span>
                    ) : null}
                  </span>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">Nenhuma área explícita</span>
              )}
            </dd>
          </div>
          {ex.extras.objectText ? (
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Objeto</dt>
              <dd className="mt-0.5 text-sm text-foreground">{ex.extras.objectText}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      {ex.evidence.length > 0 ? (
        <details className="group rounded-(--radius-v2-md) border border-border bg-surface-subtle px-3 py-2">
          <summary className="cursor-pointer text-xs font-semibold text-text-secondary-v2">
            Trechos do contrato que a IA usou ({ex.evidence.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {ex.evidence.map((item, index) => (
              <li key={`${item.field}-${index}`} className="text-xs">
                <span className="font-semibold text-foreground">
                  {PROVENANCE_FIELD_LABELS[item.field] ?? item.field}
                  {item.clause ? ` · cláusula ${item.clause}` : ""}
                </span>
                <p className="mt-0.5 border-l-2 border-violet-border pl-2 italic text-text-secondary-v2">“{item.quote}”</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
