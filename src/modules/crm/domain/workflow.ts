import { OpportunityStage } from "./entities";

/**
 * "Due Diligence Finalizada" saiu do funil (teste com a equipe, 09/12/2026): pedia de novo os dados
 * da reunião e só marcava o fim da due, que a Revisão já mostra. Com due, Revisão → Reunião; a trava
 * "todas as áreas aprovaram" fica nessa passagem. O valor continua no banco (histórico e leads do RD).
 */
const dueStages: OpportunityStage[] = ["levantamento_dados", "compilacao", "revisao"];

const commonStages: OpportunityStage[] = [
  "reuniao",
  "confeccao_proposta",
  "proposta_enviada",
  "confeccao_contrato",
  "contrato_elaborado",
  "contrato_enviado",
  "contrato_assinado",
];

const postSaleStages: OpportunityStage[] = [
  "aguardando_cadastro",
  "cadastro_novo_cliente",
  "inclusao_faturamento",
  "boas_vindas",
  "reuniao_kickoff",
];

/** Lead ainda gravado na etapa que saiu do funil (vindo do RD, até o import regravar) conta como Reunião. */
export function etapaAtualDoFunil(etapa: OpportunityStage): OpportunityStage {
  return etapa === "due_diligence_finalizada" ? "reuniao" : etapa;
}

export function getAllowedJourney(hasDueDiligence: boolean): OpportunityStage[] {
  if (hasDueDiligence) {
    return ["cadastro_lead", ...dueStages, ...commonStages, ...postSaleStages];
  }

  return ["cadastro_lead", ...commonStages, ...postSaleStages];
}

/**
 * Permite avançar **ou voltar** exatamente uma etapa na jornada permitida (sem pular).
 */
export function canMoveToStage(params: {
  currentStage: OpportunityStage;
  nextStage: OpportunityStage;
  hasDueDiligence: boolean;
}): boolean {
  const { currentStage, nextStage, hasDueDiligence } = params;
  const journey = getAllowedJourney(hasDueDiligence);
  const currentIndex = journey.indexOf(etapaAtualDoFunil(currentStage));
  const nextIndex = journey.indexOf(nextStage);

  if (currentIndex === -1 || nextIndex === -1) return false;
  return Math.abs(nextIndex - currentIndex) === 1;
}
