import { generatedDocumentObjectExists } from "@/lib/crm/generated-document-storage";
import { isDocumentUploadMode } from "@/lib/crm/documentos-por-arquivo";
import { stageActionHref } from "@/lib/crm/stage-actions";
import type { StageActionKind } from "@/modules/crm/domain/stage-transition-rules";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { OpportunityStage } from "@/modules/crm/domain/entities";
import { stageIndex } from "@/lib/crm/rd-migration/scope";
import { isMissingRdMigrationSchema } from "@/lib/crm/rd-migration/state";

type SupabaseAdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type WorkflowTransitionEvidence = {
  proposalArtifactStored: boolean;
  contractArtifactStored: boolean;
  contractReviewApproved: boolean;
  d4SignDocumentSent: boolean;
  d4SignDocumentFinalized: boolean;
};

export type WorkflowEvidenceBlocker = {
  code:
    | "proposal_artifact_required"
    | "contract_artifact_required"
    | "contract_review_required"
    | "d4sign_send_required"
    | "d4sign_finalization_required"
    | "use_dedicated_action"
    | "rd_migration_pending";
  message: string;
  actionHref: string;
  /** Ação da tela que substitui o arrasto (abre diálogo/aba em vez de só avisar). */
  actionKind?: StageActionKind;
};

/** Blocker de etapa que só muda pela ação própria (envio, cadastro, ativação). */
export function buildDedicatedActionBlocker(input: {
  opportunityId: string;
  message: string;
  actionKind?: StageActionKind;
}): WorkflowEvidenceBlocker {
  return {
    code: "use_dedicated_action",
    message: input.message,
    actionHref: input.actionKind
      ? stageActionHref(input.actionKind, input.opportunityId)
      : `/crm/leads/${encodeURIComponent(input.opportunityId)}`,
    ...(input.actionKind ? { actionKind: input.actionKind } : {}),
  };
}

const EMPTY_EVIDENCE: WorkflowTransitionEvidence = {
  proposalArtifactStored: false,
  contractArtifactStored: false,
  contractReviewApproved: false,
  d4SignDocumentSent: false,
  d4SignDocumentFinalized: false,
};

/** Versão gerada mais recente cujo arquivo ainda existe no storage (ou `null`). */
export async function findLatestStoredGeneratedDocumentVersion(
  supabase: SupabaseAdminClient,
  oportunidadeId: string,
  documentType: "proposta" | "contrato",
): Promise<{ id: string; generatedFilePath: string } | null> {
  const { data: templates, error: templatesError } = await supabase
    .from("document_templates")
    .select("id")
    .eq("document_type", documentType);
  if (templatesError) throw templatesError;

  const templateIds = (templates ?? []).map((row) => row.id);
  if (templateIds.length === 0) return null;

  const { data: instances, error: instancesError } = await supabase
    .from("document_instances")
    .select("id")
    .eq("oportunidade_id", oportunidadeId)
    .in("template_id", templateIds);
  if (instancesError) throw instancesError;

  const instanceIds = (instances ?? []).map((row) => row.id);
  if (instanceIds.length === 0) return null;

  const { data: versions, error: versionsError } = await supabase
    .from("document_versions")
    .select("id, generated_file_path, generated_at")
    .in("instance_id", instanceIds)
    .not("generated_file_path", "is", null)
    .order("generated_at", { ascending: false })
    .limit(25);
  if (versionsError) throw versionsError;

  for (const version of versions ?? []) {
    const path = version.generated_file_path?.trim();
    if (path && (await generatedDocumentObjectExists(supabase, path))) {
      return { id: version.id, generatedFilePath: path };
    }
  }

  return null;
}

export async function hasStoredGeneratedDocument(
  supabase: SupabaseAdminClient,
  oportunidadeId: string,
  documentType: "proposta" | "contrato",
): Promise<boolean> {
  return (await findLatestStoredGeneratedDocumentVersion(supabase, oportunidadeId, documentType)) !== null;
}

function isCanceledD4SignDocument(row: {
  d4sign_status: string | null;
  status_name: string | null;
  who_canceled: unknown;
}): boolean {
  if (row.who_canceled != null) return true;
  const status = `${row.d4sign_status ?? ""} ${row.status_name ?? ""}`.toLowerCase();
  return status.includes("cancel");
}

function allD4SignersSigned(signers: unknown): boolean {
  return (
    Array.isArray(signers) &&
    signers.length > 0 &&
    signers.every(
      (signer) =>
        signer != null &&
        typeof signer === "object" &&
        (signer as Record<string, unknown>).signed === true,
    )
  );
}

export function buildWorkflowEvidenceBlocker(
  currentStage: OpportunityStage,
  nextStage: OpportunityStage,
  evidence: WorkflowTransitionEvidence,
  oportunidadeId: string,
): WorkflowEvidenceBlocker | null {
  const leadHref = `/crm/leads/${encodeURIComponent(oportunidadeId)}`;
  const proposalHref = `${leadHref}?tab=proposal`;
  const contractHref = `${leadHref}?tab=contract`;
  const signatureHref = `${leadHref}?tab=signature`;

  if (
    currentStage === "confeccao_proposta" &&
    nextStage === "proposta_enviada" &&
    !evidence.proposalArtifactStored
  ) {
    return {
      code: "proposal_artifact_required",
      message: isDocumentUploadMode()
        ? "Anexe o arquivo da proposta (Word ou PDF) na aba Proposta antes de avançar para Proposta Enviada."
        : "Gere a proposta no editor do CRM antes de avançar para Proposta Enviada. O arquivo precisa estar salvo no Storage e vinculado a este lead.",
      actionHref: proposalHref,
    };
  }

  if (
    currentStage === "confeccao_contrato" &&
    nextStage === "contrato_elaborado" &&
    !evidence.contractArtifactStored
  ) {
    return {
      code: "contract_artifact_required",
      message: isDocumentUploadMode()
        ? "A equipe de contratos precisa anexar o arquivo do contrato na aba Contrato antes de avançar para Contrato Elaborado."
        : "Gere o contrato no builder antes de avançar para Contrato Elaborado. O arquivo precisa estar salvo no Storage e vinculado a este lead.",
      actionHref: contractHref,
    };
  }
  if (
    currentStage === "confeccao_contrato" &&
    nextStage === "contrato_elaborado" &&
    !evidence.contractReviewApproved
  ) {
    return {
      code: "contract_review_required",
      message:
        "A revisão da área Societário e Contratos precisa estar concluída antes de avançar para Contrato Elaborado.",
      actionHref: contractHref,
    };
  }

  if (currentStage === "contrato_elaborado" && nextStage === "contrato_enviado") {
    if (!evidence.contractReviewApproved) {
      return {
        code: "contract_review_required",
        message:
          "A revisão da área Societário e Contratos precisa estar concluída antes do envio.",
        actionHref: contractHref,
      };
    }
    if (!evidence.d4SignDocumentSent) {
      return {
        code: "d4sign_send_required",
        message:
          "Envie o contrato para assinatura: a etapa muda sozinha depois do envio.",
        actionHref: stageActionHref("open_send_dialog", oportunidadeId),
        actionKind: "open_send_dialog",
      };
    }
  }

  if (
    currentStage === "contrato_enviado" &&
    nextStage === "contrato_assinado" &&
    !evidence.d4SignDocumentFinalized
  ) {
    return {
      code: "d4sign_finalization_required",
      message:
        "O contrato só pode ser marcado como assinado após a D4Sign confirmar a assinatura de todos os signatários.",
      actionHref: signatureHref,
    };
  }

  return null;
}

/**
 * Lead do RD convertido na virada já em Contrato Elaborado ou depois: a revisão do Societário foi
 * feita no processo do RD (o link do contrato no SharePoint é a evidência, decisão de 19/10/2026).
 */
async function migratedWithRdContractReview(
  supabase: SupabaseAdminClient,
  oportunidadeId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("rd_migracoes")
    .select("etapa_destino")
    .eq("oportunidade_id", oportunidadeId)
    .maybeSingle();
  if (error) {
    if (isMissingRdMigrationSchema(error)) return false;
    throw error;
  }
  const stage = (data as { etapa_destino?: OpportunityStage | null } | null)?.etapa_destino;
  return Boolean(stage) && stageIndex(stage as OpportunityStage) >= stageIndex("contrato_elaborado");
}

export async function loadWorkflowEvidenceBlocker(params: {
  supabase: SupabaseAdminClient;
  oportunidadeId: string;
  currentStage: OpportunityStage;
  nextStage: OpportunityStage;
}): Promise<WorkflowEvidenceBlocker | null> {
  const { supabase, oportunidadeId, currentStage, nextStage } = params;
  const evidence = { ...EMPTY_EVIDENCE };

  if (currentStage === "confeccao_proposta" && nextStage === "proposta_enviada") {
    evidence.proposalArtifactStored = await hasStoredGeneratedDocument(
      supabase,
      oportunidadeId,
      "proposta",
    );
  }

  if (currentStage === "confeccao_contrato" && nextStage === "contrato_elaborado") {
    evidence.contractArtifactStored = await hasStoredGeneratedDocument(
      supabase,
      oportunidadeId,
      "contrato",
    );
  }

  if (
    (currentStage === "confeccao_contrato" && nextStage === "contrato_elaborado") ||
    (currentStage === "contrato_elaborado" && nextStage === "contrato_enviado")
  ) {
    const { data: reviewTask, error: reviewError } = await supabase
      .from("contract_review_tasks")
      .select("status, concluido_em")
      .eq("oportunidade_id", oportunidadeId)
      .maybeSingle();
    if (reviewError) throw reviewError;
    evidence.contractReviewApproved =
      (reviewTask?.status === "concluido" && Boolean(reviewTask.concluido_em)) ||
      (await migratedWithRdContractReview(supabase, oportunidadeId));
  }

  if (
    (currentStage === "contrato_elaborado" && nextStage === "contrato_enviado") ||
    (currentStage === "contrato_enviado" && nextStage === "contrato_assinado")
  ) {
    const { data: d4SignDocument, error: d4SignError } = await supabase
      .from("d4sign_documents")
      .select(
        "uuid_doc, d4sign_status, status_name, signers, finalized_at, created_at_d4sign, who_canceled",
      )
      .eq("oportunidade_id", oportunidadeId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (d4SignError) throw d4SignError;

    if (d4SignDocument && !isCanceledD4SignDocument(d4SignDocument)) {
      evidence.d4SignDocumentSent = Boolean(
        d4SignDocument.uuid_doc && d4SignDocument.created_at_d4sign,
      );
      evidence.d4SignDocumentFinalized =
        Boolean(d4SignDocument.finalized_at) &&
        allD4SignersSigned(d4SignDocument.signers);
    }
  }

  return buildWorkflowEvidenceBlocker(
    currentStage,
    nextStage,
    evidence,
    oportunidadeId,
  );
}
