import { formatarDuracaoBr } from "@/lib/crm/due-diligence-timeline";
import {
  isPosVendaPipelineStage,
  POS_VENDA_PIPELINE_COLUMNS,
  SALES_PIPELINE_COLUMNS,
} from "@/lib/crm/pipeline-board-config";
import type { LeadLifecycleTimeline } from "@/lib/crm/lead-lifecycle-timeline";
import type { OpportunityStage } from "@/modules/crm/domain/entities";
import { getAllowedJourney } from "@/modules/crm/domain/workflow";

export type LeadStageDurationItem = {
  stage: OpportunityStage;
  title: string;
  durationLabel: string;
  isCurrent: boolean;
  isVisited: boolean;
};

export function getNextLeadStage(
  currentStage: OpportunityStage,
  hasDueDiligence: boolean,
): OpportunityStage | null {
  const journey = getAllowedJourney(hasDueDiligence);
  const currentIndex = journey.indexOf(currentStage);
  return currentIndex >= 0 ? (journey[currentIndex + 1] ?? null) : null;
}

/**
 * `hasDueDiligence = false`: as etapas da due (Levantamento, Compilação, Revisão, Due Finalizada)
 * saem da faixa, porque o lead não passa por elas (teste de usabilidade de 08/12/2026). Uma etapa
 * de due que o lead chegou a visitar (a due foi desligada depois) continua, com o tempo dela.
 */
export function buildLeadStageDurationItems(
  currentStage: OpportunityStage,
  timeline: LeadLifecycleTimeline,
  hasDueDiligence = true,
): LeadStageDurationItem[] {
  const journey = new Set(getAllowedJourney(hasDueDiligence));
  const visited = new Set(timeline.periods.map((period) => period.etapa));
  const columns = (
    isPosVendaPipelineStage(currentStage) ? POS_VENDA_PIPELINE_COLUMNS : SALES_PIPELINE_COLUMNS
  ).filter((column) => journey.has(column.stage) || visited.has(column.stage) || column.stage === currentStage);

  const durationByStage = new Map<OpportunityStage, number>();
  const visitedStages = new Set<OpportunityStage>();

  for (const period of timeline.periods) {
    visitedStages.add(period.etapa);
    if (period.durationMs == null) continue;
    durationByStage.set(
      period.etapa,
      (durationByStage.get(period.etapa) ?? 0) + period.durationMs,
    );
  }

  return columns.map((column) => {
    const durationMs = durationByStage.get(column.stage);
    const isCurrent = column.stage === currentStage;

    return {
      stage: column.stage,
      title: column.title,
      durationLabel:
        durationMs != null
          ? formatarDuracaoBr(durationMs)
          : isCurrent
            ? timeline.summary.currentEtapaDurationLabel
            : "—",
      isCurrent,
      isVisited: visitedStages.has(column.stage),
    };
  });
}
