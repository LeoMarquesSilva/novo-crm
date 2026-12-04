"use client";

/**
 * Peças visuais da tela Indicações (Design System V2):
 * - tooltips (Radix, §24.5) com os textos de `indicacoes-ajuda.ts` — nada de `title` nativo;
 * - avatar padronizado de pessoa: foto do colaborador ou iniciais com a cor do tipo de indicação (§22);
 * - selos de situação, assinatura, instrumento e tipo de indicação, todos explicados no hover;
 * - serviços com o ícone oficial da área (docs/ICONES-DAS-AREAS.md).
 */
import { useState, type ComponentType, type ReactNode } from "react";
import { Banknote, BriefcaseBusiness, CircleQuestionMark, FolderOpen, Handshake, Landmark, PenLine, ReceiptText, Scale, Sheet, Store, UserRound, type LucideIcon } from "lucide-react";
import { ClientLogo } from "@/components/crm/client-logo";
import { focusRing } from "@/components/crm/icp/icp-primitives";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PracticeAreaIconBadge } from "@/lib/crm/area-lucide-icon";
import { partesDoServico, type IndicacaoStatus, type LeadDoIndicador, type PessoaTela } from "@/lib/crm/indicacoes/relatorio";
import { cn } from "@/lib/utils";
import {
  AJUDA,
  AJUDA_ASSINATURA,
  AJUDA_INSTRUMENTO,
  AJUDA_NATUREZA,
  AJUDA_STATUS,
  AJUDA_TIPO_INDICACAO,
  type ChaveAjuda,
  type Dica as DicaTexto,
} from "./indicacoes-ajuda";

/* ------------------------------------------------------------ formatadores */

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** "R$ 1,2 mi", "R$ 45 mil", "R$ 2,5 mil" ou "R$ 800" (mesmo critério do ICP). */
export function money(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `R$ ${(value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`;
  if (abs >= 10_000) return `R$ ${Math.round(value / 1_000).toLocaleString("pt-BR")} mil`;
  if (abs >= 1_000) return `R$ ${(value / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return brl.format(value);
}

export function moneyFull(value: number): string {
  return brl.format(value);
}

export function pct(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
}

/** "2025-03-24" → "24/03/2025" (data sem hora, sem conversão de fuso). */
export function dataBr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return d && m && a ? `${d}/${m}/${a}` : iso;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2025-03" → "mar/25". */
export function mesCurto(aaaaMm: string): string {
  const [a, m] = aaaaMm.split("-");
  return `${MESES[Number(m) - 1] ?? m}/${a.slice(2)}`;
}

export function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}

/* ------------------------------------------------------------------ tooltips */

function ConteudoDica({ dica, extra }: { dica: DicaTexto; extra?: ReactNode }) {
  return (
    <div className="px-3.5 py-3">
      <p className="text-[13px] font-semibold leading-snug text-foreground">{dica.titulo}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{dica.texto}</p>
      {extra && <div className="mt-2 border-t border-border pt-2 text-xs leading-relaxed text-neutral-700">{extra}</div>}
    </div>
  );
}

/** Ícone "?" com a explicação de um termo da tela. */
export function Ajuda({ chave, dica, side = "top", className }: { chave?: ChaveAjuda; dica?: DicaTexto; side?: "top" | "right" | "bottom" | "left"; className?: string }) {
  const d = dica ?? (chave ? AJUDA[chave] : null);
  if (!d) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`O que é ${d.titulo}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className={cn(
            "inline-flex size-[18px] shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700",
            focusRing,
            className,
          )}
        >
          <CircleQuestionMark className="size-3.5" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side}>
        <ConteudoDica dica={d} />
      </TooltipContent>
    </Tooltip>
  );
}

/** Envolve qualquer elemento com uma explicação no hover/foco (o elemento continua com seu rótulo visível). */
export function ComDica({
  dica,
  extra,
  children,
  side = "top",
  className,
}: {
  dica: DicaTexto | null | undefined;
  extra?: ReactNode;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
}) {
  if (!dica && !extra) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className={cn("inline-flex max-w-full cursor-default rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40", className)}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side}>{dica ? <ConteudoDica dica={dica} extra={extra} /> : <div className="px-3.5 py-3 text-xs leading-relaxed">{extra}</div>}</TooltipContent>
    </Tooltip>
  );
}

/** Rótulo com o "?" ao lado (cabeçalho de coluna, título de bloco, KPI). */
export function Rotulo({ texto, chave, className, alinhar = "start" }: { texto: string; chave: ChaveAjuda; className?: string; alinhar?: "start" | "end" }) {
  return (
    <span className={cn("inline-flex items-center gap-1", alinhar === "end" && "justify-end", className)}>
      {texto}
      <Ajuda chave={chave} />
    </span>
  );
}

/* ------------------------------------------------------------------- fontes */

/** `logoClass`: ícone de app (quadrado colorido) fica sem moldura; marca solta ganha fundo branco e respiro. */
export type FonteDados = { id: string; nome: string; papel: string; icone: LucideIcon; cor: string; logo: string | null; logoClass?: string };

const LOGO_APP = "rounded-[6px] p-0 ring-0";

/**
 * Sistemas de onde a tela tira os dados, com a logo oficial de cada um em `public/brand/fontes/`
 * (sites do RD Station, D4Sign e VIOS; Wikimedia Commons para SharePoint e Excel). SIOE = Fênix do escritório.
 * Se a imagem não carregar, aparece o ícone do papel do sistema na cor dele.
 */
export const FONTES: FonteDados[] = [
  { id: "rd", nome: "RD Station", papel: "Quem indicou", icone: Handshake, cor: "bg-info-bg text-info-text ring-info-border", logo: "/brand/fontes/rd-station.png", logoClass: LOGO_APP },
  { id: "sharepoint", nome: "SharePoint", papel: "Contratos", icone: FolderOpen, cor: "bg-info-bg text-info-text ring-info-border", logo: "/brand/fontes/sharepoint.svg" },
  { id: "d4sign", nome: "D4Sign", papel: "Assinatura", icone: PenLine, cor: "bg-success-bg text-success-text ring-success-border", logo: "/brand/fontes/d4sign.png", logoClass: LOGO_APP },
  { id: "sioe", nome: "SIOE", papel: "Honorários e comissões", icone: Banknote, cor: "bg-warning-bg text-warning-text ring-warning-border", logo: "/brand/fenix.png", logoClass: "rounded-[6px] bg-brand-navy p-[3px] ring-0" },
  { id: "vios", nome: "VIOS", papel: "Pastas", icone: Scale, cor: "bg-violet-bg text-violet-text ring-violet-border", logo: "/brand/fontes/vios.png" },
  { id: "tesouraria", nome: "Tesouraria", papel: "Captadores e %", icone: Sheet, cor: "bg-success-bg text-success-text ring-success-border", logo: "/brand/fontes/excel.svg" },
];

export function LogoFonte({ fonte, className }: { fonte: FonteDados; className?: string }) {
  const [falhou, setFalhou] = useState(false);
  if (!fonte.logo || falhou) {
    const Icone = fonte.icone;
    return (
      <span className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-full ring-1", fonte.cor, className)} aria-hidden>
        <Icone className="size-3.5" />
      </span>
    );
  }
  return (
    // Arquivo local em public/brand; ícone de 24px, sem otimização do next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={fonte.logo} alt="" className={cn("size-6 shrink-0 rounded-full bg-white object-contain p-[3px] ring-1 ring-border", fonte.logoClass, className)} onError={() => setFalhou(true)} />
  );
}

/** Pílulas das fontes com logo, nome e papel; o hover explica o que vem de cada sistema. */
export function FontesDados({ ajuda }: { ajuda: Record<string, DicaTexto> }) {
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Fontes dos dados">
      {FONTES.map((f) => (
        <li key={f.id}>
          <ComDica dica={ajuda[f.id]}>
            <span className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-white pl-1.5 pr-3 transition-colors hover:border-border-strong hover:bg-neutral-50">
              <LogoFonte fonte={f} />
              <span className="flex flex-col leading-none">
                <span className="text-xs font-semibold text-foreground">{f.nome}</span>
                <span className="mt-0.5 text-[10px] text-muted-foreground">{f.papel}</span>
              </span>
            </span>
          </ComDica>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ pessoas */

/** Cor das iniciais por tipo de indicação: sempre a mesma para o mesmo tipo (padrão visual da tela). */
const COR_TIPO: Record<string, string> = {
  Colaborador: "bg-brand-navy text-brand-gold",
  "Ex-colaborador": "bg-brand-navy/10 text-brand-navy ring-1 ring-brand-navy/25",
  Consultor: "bg-violet-bg text-violet-text ring-1 ring-violet-border",
  Contador: "bg-success-bg text-success-text ring-1 ring-success-border",
  "Outros parceiros": "bg-warning-bg text-warning-text ring-1 ring-warning-border",
  Cliente: "bg-info-bg text-info-text ring-1 ring-info-border",
  Fundo: "bg-neutral-100 text-neutral-700 ring-1 ring-neutral-300",
};

const TAMANHO = { 20: "size-5 text-[8px]", 24: "size-6 text-[9px]", 28: "size-7 text-[10px]", 32: "size-8 text-[11px]", 40: "size-10 text-xs", 48: "size-12 text-sm" } as const;
export type TamanhoAvatar = keyof typeof TAMANHO;

export function iniciais(nome: string): string {
  const partes = nome
    .replace(/\(.*?\)/g, " ")
    .split(/[^\p{L}\d]+/u)
    .filter((p) => p && !/^(de|da|do|das|dos|e|ltda|me|sa|s\/a)$/i.test(p));
  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

/** Avatar de pessoa: foto do colaborador quando houver; senão iniciais na cor do tipo de indicação. */
/** "Colaborador" / "Ex-colaborador" quando a pessoa está (ou esteve) no quadro do escritório; senão null. */
export function tipoDoQuadro(pessoa?: PessoaTela | null): "Colaborador" | "Ex-colaborador" | null {
  if (!pessoa?.colaborador) return null;
  return pessoa.ativo ? "Colaborador" : "Ex-colaborador";
}

export function PessoaAvatar({ nome, tipo, pessoa, tamanho = 32, className }: { nome: string; tipo?: string | null; pessoa?: PessoaTela | null; tamanho?: TamanhoAvatar; className?: string }) {
  const cor = COR_TIPO[tipoDoQuadro(pessoa) ?? tipo ?? ""] ?? "bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200";
  return (
    <Avatar className={cn("shrink-0 ring-2 ring-white", TAMANHO[tamanho], className)}>
      {pessoa?.foto && <AvatarImage src={pessoa.foto} alt="" className="object-cover" />}
      <AvatarFallback className={cn("font-semibold tracking-wide", cor)}>{iniciais(nome)}</AvatarFallback>
    </Avatar>
  );
}

const ICONE_TIPO: Record<string, LucideIcon> = {
  Colaborador: UserRound,
  Consultor: BriefcaseBusiness,
  Contador: ReceiptText,
  "Outros parceiros": Handshake,
  Cliente: Store,
  Fundo: Landmark,
};

/**
 * Ícone do tipo de indicação, na mesma cor das iniciais das pessoas daquele tipo.
 * Colaborador = Fênix do escritório; Ex-colaborador = a mesma Fênix, apagada.
 */
export function TipoIcone({ tipo, tamanho = 28 }: { tipo: string; tamanho?: TamanhoAvatar }) {
  if (tipo === "Colaborador" || tipo === "Ex-colaborador") {
    const ex = tipo === "Ex-colaborador";
    return (
      <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full", TAMANHO[tamanho], COR_TIPO[tipo])} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- ícone local de poucos pixels */}
        <img src="/brand/fenix.png" alt="" className={cn("size-[64%] object-contain", ex && "opacity-55 grayscale")} />
      </span>
    );
  }
  const Icone = ICONE_TIPO[tipo] ?? CircleQuestionMark;
  const cor = COR_TIPO[tipo] ?? "bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200";
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full", TAMANHO[tamanho], cor)} aria-hidden>
      <Icone className="size-[55%]" />
    </span>
  );
}

/** Avatar + nome + tipo, com tooltip contando quem é (nome completo do quadro e o que significa o tipo). */
export function Pessoa({
  nome,
  tipo,
  pessoa,
  tamanho = 32,
  sub,
  dica,
  className,
}: {
  nome: string;
  tipo?: string | null;
  pessoa?: PessoaTela | null;
  tamanho?: TamanhoAvatar;
  sub?: ReactNode;
  /** Explicação do papel desta pessoa no contexto (padrão: o que significa o tipo de indicação). */
  dica?: DicaTexto | null;
  className?: string;
}) {
  const explicacao = dica !== undefined ? dica : nome === "(sem nome no RD)" ? AJUDA.indicadorSemNome : tipo ? AJUDA_TIPO_INDICACAO[tipo] : null;
  // O nome completo sempre aparece no tooltip (a célula pode quebrar em 2 linhas e cortar o resto).
  const extra = (
    <span className="block">
      <span className="font-semibold text-foreground">{nome}</span>
      {pessoa?.colaborador && pessoa.nomeCompleto && pessoa.nomeCompleto !== nome && <span className="block text-muted-foreground">No quadro do escritório: {pessoa.nomeCompleto}</span>}
      {pessoa?.colaborador && !pessoa.ativo && <span className="block font-medium text-foreground">Desligado do escritório{pessoa.desligadoEm ? ` em ${dataBr(pessoa.desligadoEm)}` : " (sem data de saída no RH)"}</span>}
      {tipo === "Colaborador" && !pessoa?.colaborador && nome !== "(sem nome no RD)" && <span className="block text-warning-text">Marcado como colaborador no RD, mas não está no quadro do escritório: pode ser ex-colaborador antigo ou nome escrito diferente.</span>}
    </span>
  );
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <PessoaAvatar nome={nome} tipo={tipo} pessoa={pessoa} tamanho={tamanho} />
      <span className="flex min-w-0 flex-col">
        <ComDica dica={explicacao} extra={extra}>
          <span className="line-clamp-2 break-words text-sm font-semibold leading-snug text-foreground">{nome}</span>
        </ComDica>
        {sub ? <span className="block truncate text-xs text-muted-foreground">{sub}</span> : tipo ? <span className="block truncate text-xs text-muted-foreground">{tipo}</span> : null}
      </span>
    </span>
  );
}

/* -------------------------------------------------------------------- selos */

const STATUS_CLASS: Record<IndicacaoStatus, string> = {
  Ganho: "border-success-border bg-success-bg text-success-text",
  "Em andamento": "border-info-border bg-info-bg text-info-text",
  Perdido: "border-danger-border bg-danger-bg text-danger-text",
};

const pill = "inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs font-semibold";

export function StatusPill({ status }: { status: IndicacaoStatus }) {
  return (
    <ComDica dica={AJUDA_STATUS[status]}>
      <span className={cn(pill, STATUS_CLASS[status])}>{status}</span>
    </ComDica>
  );
}

export type SituacaoAssinatura = "Assinado" | "Não confirmado" | "Aguardando" | "Cancelado";

export function situacaoAssinatura(assinatura: string | null): SituacaoAssinatura | null {
  if (!assinatura) return null;
  if (/^Assinado|^Arquivo assinado/.test(assinatura)) return "Assinado";
  if (/^N[aã]o assinado/.test(assinatura)) return /cancelad/i.test(assinatura) ? "Cancelado" : "Aguardando";
  return "Não confirmado";
}

const ASSINATURA_CLASS: Record<SituacaoAssinatura, string> = {
  Assinado: "border-success-border bg-success-bg text-success-text",
  "Não confirmado": "border-warning-border bg-warning-bg text-warning-text",
  Aguardando: "border-danger-border bg-danger-bg text-danger-text",
  Cancelado: "border-danger-border bg-danger-bg text-danger-text",
};

export function AssinaturaPill({ assinatura }: { assinatura: string | null }) {
  const s = situacaoAssinatura(assinatura);
  if (!s) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <ComDica dica={AJUDA_ASSINATURA[s]} extra={assinatura}>
      <span className={cn(pill, ASSINATURA_CLASS[s])}>{s}</span>
    </ComDica>
  );
}

export function InstrumentoTag({ instrumento }: { instrumento: string | null }) {
  if (!instrumento) return null;
  const curto = instrumento.replace(" (cliente já tinha contrato)", " · já era cliente").replace(" (vale como contrato)", "").replace(" (serviço avulso)", "");
  return (
    <ComDica dica={AJUDA_INSTRUMENTO[instrumento]}>
      <span className="inline-flex h-[22px] items-center whitespace-nowrap rounded-full border border-border bg-white px-2 text-xs font-medium text-neutral-700">{curto}</span>
    </ComDica>
  );
}

export function TipoIndicacaoTag({ tipo }: { tipo: string }) {
  return (
    <ComDica dica={AJUDA_TIPO_INDICACAO[tipo]}>
      <span className="inline-flex h-5 items-center whitespace-nowrap rounded-(--radius-v2-sm) border border-border bg-neutral-50 px-1.5 text-[11px] font-medium text-neutral-600">
        {tipo}
      </span>
    </ComDica>
  );
}

/* ------------------------------------------------------------------ serviços */

/** Serviços como ícone da área + nome, e a natureza embaixo (explicada no hover). */
export function Servicos({ servicos }: { servicos: string[] }) {
  if (servicos.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <ul className="flex flex-col gap-2">
      {servicos.map((s) => {
        const { area, natureza } = partesDoServico(s);
        return (
          <li key={s} className="flex min-w-0 items-start gap-2">
            <PracticeAreaIconBadge area={area} size="xs" className="mt-px" />
            <span className="min-w-0 leading-tight">
              <span className="block text-[13px] font-medium text-foreground">{area}</span>
              {natureza && (
                <ComDica dica={AJUDA_NATUREZA[natureza]}>
                  <span className="block text-xs text-muted-foreground underline decoration-neutral-300 decoration-dotted underline-offset-2">{natureza}</span>
                </ComDica>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Só os ícones das áreas, cada um com tooltip "Área · natureza". */
export function AreasIcones({ servicos, areas }: { servicos?: string[]; areas?: string[] }) {
  const lista = areas
    ? areas.map((a) => ({ area: a, rotulo: a }))
    : [...new Map((servicos ?? []).map((s) => [partesDoServico(s).area, s])).entries()].map(([area, s]) => ({ area, rotulo: s }));
  if (lista.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {lista.map(({ area, rotulo }) => (
        <ComDica key={area} dica={{ titulo: area, texto: rotulo === area ? "Área contratada pelos clientes indicados." : rotulo.replace(`${area} · `, "Natureza: ") }}>
          <PracticeAreaIconBadge area={area} size="xs" />
        </ComDica>
      ))}
    </span>
  );
}

/** Honorários de uma indicação: valor, "sem cobrança no SIOE" (ganho sem cobrança) ou traço (não ganho). */
export function Honorarios({ status, valor, className }: { status: IndicacaoStatus; valor: number; className?: string }) {
  if (status !== "Ganho") return <span className={cn("text-muted-foreground", className)}>—</span>;
  if (valor > 0) return <span className={className}>{money(valor)}</span>;
  return (
    <ComDica dica={AJUDA.semCobrancaSioe}>
      <span className="text-xs font-normal text-muted-foreground underline decoration-neutral-300 decoration-dotted underline-offset-2">sem cobrança</span>
    </ComDica>
  );
}

/** Logos dos clientes, sobrepostas; o hover lista todos com o valor recebido. */
export function PilhaDeLogos({ clientes, max = 4 }: { clientes: { dealId: string; nome: string; logoUrl: string | null; recebido?: number }[]; max?: number }) {
  if (clientes.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  const visiveis = clientes.slice(0, max);
  const resto = clientes.length - visiveis.length;
  return (
    <ComDica
      dica={{ titulo: plural(clientes.length, "cliente ganho", "clientes ganhos"), texto: "Clientes que esta indicação trouxe e o que já foi recebido de cada contrato." }}
      extra={
        <ListaClientesDica clientes={clientes} />
      }
    >
      <span className="inline-flex items-center">
        {visiveis.map((c, i) => (
          <span key={c.dealId} className={cn("rounded-(--radius-v2-sm) bg-white ring-2 ring-white", i > 0 && "-ml-1.5")}>
            <ClientLogo name={c.nome} logoUrl={c.logoUrl} size={24} />
          </span>
        ))}
        {resto > 0 && <span className="ml-1.5 text-xs font-medium tabular-nums text-muted-foreground">+{resto}</span>}
      </span>
    </ComDica>
  );
}

const pillMini = "inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded-full border px-1.5 text-[10px] font-semibold";

/**
 * Indicações que não viraram cliente (perdidas e em andamento no RD). Sem cliente ganho, mostra os nomes com a
 * situação; com cliente ganho, só a contagem ao lado dos logos. O hover lista todas, com a data.
 */
export function LeadsDoIndicador({ leads, nomes }: { leads: LeadDoIndicador[]; nomes: boolean }) {
  if (leads.length === 0) return null;
  const perdidas = leads.filter((l) => l.status === "Perdido").length;
  const andamento = leads.length - perdidas;
  const resumo = [andamento > 0 && `${andamento} em andamento`, perdidas > 0 && `${perdidas} ${perdidas === 1 ? "perdida" : "perdidas"}`].filter(Boolean).join(" · ");
  const dica = { titulo: "Indicações que não viraram cliente", texto: `${resumo} no RD. Perdida: a venda foi marcada como perdida; em andamento: ainda está no funil.` };
  const lista = (
    <ul className="space-y-1.5">
      {leads.slice(0, 12).map((l) => (
        <li key={l.dealId} className="flex items-center gap-2">
          <ClientLogo name={l.nome} logoUrl={l.logoUrl} size={20} />
          <span className="min-w-0 flex-1 truncate font-medium text-foreground">{l.nome}</span>
          <span className={cn(pillMini, STATUS_CLASS[l.status])}>{l.status}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{dataBr(l.data)}</span>
        </li>
      ))}
      {leads.length > 12 && <li className="pl-7 text-muted-foreground">+{leads.length - 12} {leads.length - 12 === 1 ? "indicação" : "indicações"}</li>}
    </ul>
  );
  if (nomes) {
    const visiveis = leads.slice(0, 2);
    const resto = leads.length - visiveis.length;
    return (
      <ComDica dica={dica} extra={lista}>
        <span className="flex min-w-0 flex-col gap-1">
          {visiveis.map((l) => (
            <span key={l.dealId} className="inline-flex min-w-0 items-center gap-1.5 text-xs">
              <ClientLogo name={l.nome} logoUrl={l.logoUrl} size={20} />
              <span className="min-w-0 max-w-[190px] truncate text-neutral-700">{l.nome}</span>
              <span className={cn(pillMini, STATUS_CLASS[l.status])}>{l.status}</span>
            </span>
          ))}
          {resto > 0 && <span className="pl-6 text-xs text-muted-foreground">+{resto} {resto === 1 ? "indicação" : "indicações"}</span>}
        </span>
      </ComDica>
    );
  }
  return (
    <ComDica dica={dica} extra={lista}>
      <span className="inline-flex flex-wrap items-center gap-1">
        {andamento > 0 && <span className={cn(pillMini, STATUS_CLASS["Em andamento"])}>{andamento} em andamento</span>}
        {perdidas > 0 && <span className={cn(pillMini, STATUS_CLASS.Perdido)}>{perdidas} {perdidas === 1 ? "perdida" : "perdidas"}</span>}
      </span>
    </ComDica>
  );
}

/** Lista para dentro de tooltip: logo (ou iniciais) + nome + valor opcional. Nunca só texto corrido. */
export function ListaClientesDica({ clientes, max = 12 }: { clientes: { nome: string; logoUrl: string | null; recebido?: number; valor?: number }[]; max?: number }) {
  return (
    <ul className="space-y-1.5">
      {clientes.slice(0, max).map((c) => {
        const valor = c.valor ?? c.recebido;
        return (
          <li key={c.nome} className="flex items-center gap-2">
            <ClientLogo name={c.nome} logoUrl={c.logoUrl} size={20} />
            <span className="min-w-0 flex-1 truncate font-medium text-foreground">{c.nome}</span>
            {valor != null && <span className="shrink-0 pl-2 tabular-nums text-muted-foreground">{valor > 0 ? money(valor) : "—"}</span>}
          </li>
        );
      })}
      {clientes.length > max && <li className="pl-7 text-muted-foreground">+{clientes.length - max} {clientes.length - max === 1 ? "cliente" : "clientes"}</li>}
    </ul>
  );
}

/* ------------------------------------------------------------------- chips */

const CHIP = "inline-flex h-7 max-w-[240px] items-center gap-1.5 rounded-full border border-border bg-white pr-2.5 text-xs font-medium text-neutral-700";

export type ClienteChip = { nome: string; logoUrl: string | null; dealId: string | null };

/** Cliente em chip: logo (ou iniciais) + nome. Com indicação ligada, abre o detalhe do cliente. */
export function ChipCliente({ cliente, onAbrir, sufixo }: { cliente: ClienteChip; onAbrir?: (dealId: string) => void; sufixo?: ReactNode }) {
  const conteudo = (
    <>
      <ClientLogo name={cliente.nome} logoUrl={cliente.logoUrl} size={20} />
      <span className="min-w-0 truncate">{cliente.nome}</span>
      {sufixo}
    </>
  );
  if (cliente.dealId && onAbrir) {
    const dealId = cliente.dealId;
    return (
      <button type="button" onClick={() => onAbrir(dealId)} aria-label={`Abrir o detalhe de ${cliente.nome}`} className={cn(CHIP, "pl-1 transition-colors hover:border-interactive-300 hover:bg-interactive-50 hover:text-interactive-700", focusRing)}>
        {conteudo}
      </button>
    );
  }
  return <span className={cn(CHIP, "pl-1")}>{conteudo}</span>;
}

/** Pessoa em chip: foto (ou iniciais na cor do tipo) + nome; o hover diz quem é. */
export function ChipPessoa({ nome, tipo, pessoa }: { nome: string; tipo?: string | null; pessoa?: PessoaTela | null }) {
  const dica = tipo ? AJUDA_TIPO_INDICACAO[tipo] : null;
  return (
    <ComDica dica={dica} extra={<span className="font-semibold text-foreground">{nome}</span>}>
      <span className={cn(CHIP, "pl-0.5")}>
        <PessoaAvatar nome={nome} tipo={tipo} pessoa={pessoa} tamanho={24} className="ring-0" />
        <span className="min-w-0 truncate">{nome}</span>
      </span>
    </ComDica>
  );
}

/** Vários clientes em chips; passando de `max`, um "+N" abre o resto ali mesmo. */
export function ChipsClientes({ clientes, max = 6, onAbrir }: { clientes: ClienteChip[]; max?: number; onAbrir?: (dealId: string) => void }) {
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? clientes : clientes.slice(0, max);
  const resto = clientes.length - visiveis.length;
  return (
    <ul className="flex min-w-0 flex-wrap items-center gap-1.5">
      {visiveis.map((c) => (
        <li key={`${c.dealId ?? ""}-${c.nome}`} className="min-w-0">
          <ChipCliente cliente={c} onAbrir={onAbrir} />
        </li>
      ))}
      {(resto > 0 || (todos && clientes.length > max)) && (
        <li>
          <button
            type="button"
            onClick={() => setTodos((v) => !v)}
            className={cn("inline-flex h-7 items-center rounded-full border border-dashed border-border-strong px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-interactive-300 hover:text-interactive-700", focusRing)}
          >
            {todos ? "Mostrar menos" : `+${resto} ${resto === 1 ? "cliente" : "clientes"}`}
          </button>
        </li>
      )}
    </ul>
  );
}

/* ------------------------------------------------------------------ blocos */

/** Cartão de seção do drawer/tela: título com ícone e "?", conteúdo e rodapé opcional. */
export function Bloco({
  titulo,
  icone: Icone,
  chave,
  acao,
  children,
  className,
}: {
  titulo: string;
  icone?: ComponentType<{ className?: string }>;
  chave?: ChaveAjuda;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-(--radius-v2-xl) border border-border bg-white", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
          {Icone && <Icone className="size-4 shrink-0 text-muted-foreground" />}
          <span className="truncate">{titulo}</span>
          {chave && <Ajuda chave={chave} />}
        </h3>
        {acao}
      </header>
      <div className="px-4 py-3.5">{children}</div>
    </section>
  );
}

/** Par rótulo/valor com "?" opcional. */
export function Campo({ rotulo, chave, children, className }: { rotulo: string; chave?: ChaveAjuda; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {rotulo}
        {chave && <Ajuda chave={chave} />}
      </dt>
      <dd className="mt-0.5 text-sm text-foreground">{children}</dd>
    </div>
  );
}

/**
 * Cartão clicável que tem tooltips dentro: um botão invisível cobre o cartão (não pode haver botão
 * dentro de botão) e o conteúdo fica por cima, sem capturar clique — só os tooltips (`Interativo`) recebem.
 */
export function CartaoClicavel({
  onClick,
  rotulo,
  ativo,
  className,
  children,
}: {
  onClick: () => void;
  rotulo: string;
  ativo?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("group relative", className)}>
      <button type="button" onClick={onClick} aria-label={rotulo} aria-pressed={ativo} className={cn("absolute inset-0 rounded-[inherit]", focusRing)} />
      <div className="pointer-events-none relative">{children}</div>
    </div>
  );
}

/** Dentro de `CartaoClicavel`: devolve o mouse a um tooltip ou "?". */
export function Interativo({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("pointer-events-auto relative z-10 inline-flex max-w-full", className)}>{children}</span>;
}

/** Barra horizontal fina, proporcional a `max`. */
export function Barra({ valor, max, cor = "bg-chart-1", className }: { valor: number; max: number; cor?: string; className?: string }) {
  const largura = max > 0 ? Math.max(valor > 0 ? 2 : 0, (valor / max) * 100) : 0;
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-neutral-100", className)}>
      <div className={cn("h-full rounded-full", cor)} style={{ width: `${largura}%` }} />
    </div>
  );
}
