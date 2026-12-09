"use client";

import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { OPPORTUNITY_STAGE_LABELS } from "@/lib/crm/stage-labels";
import { getDwellTrafficStatus, type DwellTrafficStatus } from "@/lib/crm/stage-dwell-traffic";
import type { Oportunidade } from "@/modules/crm/domain/entities";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const STATUS_COPY: Record<
  DwellTrafficStatus,
  { headline: string; badge: string }
> = {
  ok: { headline: "Dentro do prazo", badge: "No prazo" },
  warning: { headline: "Esgotando o tempo", badge: "Atenção" },
  critical: { headline: "Muito tempo parado", badge: "Crítico" },
  unknown: { headline: "Sem referência de data", badge: "Indefinido" },
};

const STATUS_BADGE: Record<DwellTrafficStatus, string> = {
  ok: "bg-success-bg text-success-text",
  warning: "bg-warning-bg text-warning-text",
  critical: "bg-danger-bg text-danger-text",
  unknown: "bg-neutral-100 text-muted-foreground",
};

/** Apenas o ponto semáforo — sem borda lateral colorida. */
const DOT_SOLID: Record<DwellTrafficStatus, string> = {
  ok: "bg-success-text",
  warning: "bg-warning-text",
  critical: "bg-danger-text",
  unknown: "bg-neutral-400",
};

function stageTitle(etapa: Oportunidade["etapa"]): string {
  return OPPORTUNITY_STAGE_LABELS[etapa] ?? etapa;
}

function dwellPrimaryLine(item: Oportunidade): string {
  const d = item.diasNaEtapa;
  if (d === null || d === undefined) {
    return "Não dá para calcular há quanto tempo está nesta etapa.";
  }
  if (d === 0) {
    return "Atualizado hoje nesta etapa.";
  }
  if (d === 1) {
    return "1 dia sem atualização nesta etapa.";
  }
  return `${d} dias sem atualização nesta etapa.`;
}

/** Relógio na cor do semáforo: diz que o número é tempo (antes era um ponto e "0", sem explicação). */
const CLOCK_COLOR: Record<DwellTrafficStatus, string> = {
  ok: "text-success-text",
  warning: "text-warning-text",
  critical: "text-danger-text",
  unknown: "text-neutral-400",
};

/** Texto mínimo ao lado do relógio: só o tempo (ex.: 6d, hoje, —). */
function daysCompactToken(item: Oportunidade): string {
  const d = item.diasNaEtapa;
  if (d === null || d === undefined) return "—";
  if (d === 0) return "hoje";
  if (d === 1) return "1d";
  return `${d}d`;
}

function shortAriaSummary(item: Oportunidade, status: DwellTrafficStatus): string {
  const copy = STATUS_COPY[status];
  return `${dwellPrimaryLine(item)} ${copy.badge}: ${copy.headline}.`;
}

function DwellStageTooltipBody({ item }: { item: Oportunidade }) {
  const status = getDwellTrafficStatus(item.diasNaEtapa, item.etapa);
  const copy = STATUS_COPY[status];

  return (
    <div className="px-3.5 py-3">
      <div className="flex items-start gap-2.5">
        <span
          className={cn("mt-1 size-2.5 shrink-0 rounded-full", DOT_SOLID[status])}
          aria-hidden
        />
        <div className="min-w-0">
          <p className="font-semibold leading-snug text-foreground">{stageTitle(item.etapa)}</p>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span
              className={cn(
                "inline-flex rounded-(--radius-v2-sm) px-2 py-0.5 text-xs font-semibold tracking-tight",
                STATUS_BADGE[status],
              )}
            >
              {copy.badge}
            </span>
            <span className="text-[12px] leading-snug text-muted-foreground">{copy.headline}</span>
          </div>
          <p className="mt-3 text-[13px] leading-snug text-foreground">{dwellPrimaryLine(item)}</p>
        </div>
      </div>
    </div>
  );
}

interface DaysInStagePanelProps {
  item: Oportunidade;
  className?: string;
  compact?: boolean;
}

export function DaysInStagePanel({ item, className, compact }: DaysInStagePanelProps) {
  const status = getDwellTrafficStatus(item.diasNaEtapa, item.etapa);
  const token = daysCompactToken(item);
  const aria = shortAriaSummary(item, status);

  const triggerClass = cn(
    "inline-flex cursor-default items-center gap-1.5 rounded-(--radius-v2-md) border border-neutral-300 bg-white px-2 py-1",
    "text-foreground outline-none transition-[background-color,border-color] hover:border-neutral-400 hover:bg-neutral-50",
    "focus-visible:border-interactive-600 focus-visible:ring-2 focus-visible:ring-interactive-500/30 focus-visible:ring-offset-1",
    compact ? "px-1.5 py-0.5" : "py-1",
    className,
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          tabIndex={0}
          className={triggerClass}
          aria-label={aria}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <Clock
            className={cn("shrink-0", compact ? "size-3" : "size-3.5", CLOCK_COLOR[status])}
            strokeWidth={2.25}
            aria-hidden
          />
          <span
            className={cn(
              "font-semibold tabular-nums tracking-tight text-muted-foreground",
              compact ? "text-xs" : "text-xs",
            )}
          >
            {token}
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="p-0">
        <DwellStageTooltipBody item={item} />
      </TooltipContent>
    </Tooltip>
  );
}
