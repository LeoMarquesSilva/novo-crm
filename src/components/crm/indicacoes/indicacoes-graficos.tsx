"use client";

/**
 * Gráficos da tela Indicações, em HTML/SVG (o CRM não usa biblioteca de gráficos).
 * DS §7.4: paleta categórica, sem gradiente, grade discreta (neutral-200), legenda e tooltip
 * sempre presentes, números tabulares. Ganhas = verde (chart-2), em andamento = azul (chart-1),
 * perdidas = vermelho suave (danger a 45%, para não dominar o gráfico: perdidas são a maior série) — a legenda e o
 * tooltip dizem o nome de cada série (não só a cor).
 */
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { PontoMensal } from "@/lib/crm/indicacoes/relatorio";
import { cn } from "@/lib/utils";
import { mesCurto, money, pct } from "./indicacoes-ui";

/** Cor das perdidas em todos os gráficos e legendas da tela (selo usa o danger cheio). */
export const COR_PERDIDA = "bg-danger-text/45";

const SERIES = [
  { chave: "ganhas", rotulo: "Ganhas", cor: "bg-chart-2" },
  { chave: "emAndamento", rotulo: "Em andamento", cor: "bg-chart-1" },
  { chave: "perdidas", rotulo: "Perdidas", cor: COR_PERDIDA },
] as const;

export function Legenda({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {SERIES.map((s) => (
        <li key={s.chave} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-[3px]", s.cor)} aria-hidden />
          {s.rotulo}
        </li>
      ))}
    </ul>
  );
}

/** Colunas empilhadas por mês de indicação, com tooltip do mês (contagens, conversão e honorários). */
export function EvolucaoMensal({ serie, altura = 180 }: { serie: PontoMensal[]; altura?: number }) {
  const max = Math.max(1, ...serie.map((p) => p.ganhas + p.emAndamento + p.perdidas));
  const passo = max <= 10 ? 2 : max <= 25 ? 5 : max <= 60 ? 10 : 20;
  const topo = Math.ceil(max / passo) * passo;
  const linhas = Array.from({ length: topo / passo + 1 }, (_, i) => i * passo);
  // Rótulo de mês a cada 1, 2 ou 3 colunas conforme o tamanho da série (sempre o primeiro e o último).
  const intervalo = serie.length <= 12 ? 1 : serie.length <= 18 ? 2 : 3;
  const mostrarRotulo = (i: number) => i % intervalo === 0 || i === serie.length - 1;

  return (
    <div className="flex gap-2">
      <div className="relative w-6 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground" style={{ height: altura }}>
        {linhas.map((v) => (
          <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (v / topo) * 100}%` }}>
            {v}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height: altura }}>
          {linhas.map((v) => (
            <div key={v} className="absolute inset-x-0 border-t border-neutral-200" style={{ top: `${100 - (v / topo) * 100}%` }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex items-end gap-[3px] sm:gap-1.5">
            {serie.map((p) => {
              const total = p.ganhas + p.emAndamento + p.perdidas;
              const encerradas = p.ganhas + p.perdidas;
              return (
                <Tooltip key={p.mes}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={`${mesCurto(p.mes)}: ${total} indicações, ${p.ganhas} ganhas`}
                      className="group relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      <span className="absolute inset-0 rounded-t-[3px] bg-neutral-100 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                      <span className="relative flex w-full flex-col-reverse overflow-hidden rounded-t-[3px]" style={{ height: `${(total / topo) * 100}%` }}>
                        {SERIES.map((s) => {
                          const v = p[s.chave];
                          return v > 0 ? <span key={s.chave} className={cn("w-full", s.cor)} style={{ height: `${(v / Math.max(1, total)) * 100}%` }} /> : null;
                        })}
                      </span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top">
                    <div className="px-3.5 py-3">
                      <p className="text-[13px] font-semibold">{mesCurto(p.mes)} · {total} {total === 1 ? "indicação" : "indicações"}</p>
                      <ul className="mt-2 space-y-1 text-xs">
                        {SERIES.map((s) => (
                          <li key={s.chave} className="flex items-center justify-between gap-6">
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                              <span className={cn("size-2 rounded-[2px]", s.cor)} aria-hidden />
                              {s.rotulo}
                            </span>
                            <span className="font-semibold tabular-nums">{p[s.chave]}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                        Conversão {pct(encerradas > 0 ? p.ganhas / encerradas : null)} · {p.recebido > 0 ? `${money(p.recebido)} recebidos` : "sem honorários ainda"}
                      </p>
                    </div>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </div>
        <div className="mt-1.5 flex gap-[3px] sm:gap-1.5" aria-hidden>
          {serie.map((p, i) => (
            <span key={p.mes} className="relative h-4 min-w-0 flex-1">
              {mostrarRotulo(i) && (
                <span className="absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap text-[11px] text-muted-foreground">{mesCurto(p.mes)}</span>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Barra única com a composição ganhas / em andamento / perdidas. */
export function BarraComposicao({ ganhas, emAndamento, perdidas }: { ganhas: number; emAndamento: number; perdidas: number }) {
  const total = Math.max(1, ganhas + emAndamento + perdidas);
  const valores = { ganhas, emAndamento, perdidas };
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={`${ganhas} ganhas, ${emAndamento} em andamento, ${perdidas} perdidas`}>
      {SERIES.map((s) => (valores[s.chave] > 0 ? <span key={s.chave} className={cn("h-full", s.cor)} style={{ width: `${(valores[s.chave] / total) * 100}%` }} /> : null))}
    </div>
  );
}

/** Anel de porcentagem (conversão). */
export function Anel({ valor, tamanho = 44 }: { valor: number | null; tamanho?: number }) {
  const r = (tamanho - 6) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, valor ?? 0));
  return (
    <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} role="img" aria-label={`Conversão ${pct(valor)}`} className="shrink-0 -rotate-90">
      <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" strokeWidth={5} className="stroke-neutral-100" />
      <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" strokeWidth={5} strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} className="stroke-chart-2" />
    </svg>
  );
}
