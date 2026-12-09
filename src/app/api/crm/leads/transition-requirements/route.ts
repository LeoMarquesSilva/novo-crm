import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { evaluateLeadAction } from "@/lib/auth/crm-access-policy";
import { requireCrmActorApi } from "@/lib/auth/crm-actor";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  applyConfeccaoPropostaDefaults,
  prefillAreasObjetoFromCadastro,
  buildTransitionWarnings,
  collectPriorMeetingValues,
  computeLeadIntakeRequirement,
  dedupeConfeccaoPropostaDefinitionsByNormalizedLabel,
  filterConfeccaoContratoTransitionDefinitions,
  filterConfeccaoPropostaTransitionDefinitions,
  filterPropostaEnviadaDuplicateLinkFields,
  filterReuniaoDuplicateMeetingFields,
  linkFieldsMissing,
  listBlockingCustomFields,
  mapDbFieldToDefinition,
  mergeFieldValuesFromDb,
  stageUsesTransitionFields,
  valueJsonToFormValue,
  type PipelineCode,
} from "@/lib/crm/compute-transition-requirements";
import { RD_KANBAN_VIEW_ONLY_MESSAGE } from "@/lib/crm/rd-kanban-view";
import { isDueReviewApprovedForCycle } from "@/lib/crm/due-area-task-status";
import { countDuePptDocuments, semRevisaoPorFaltaDeProcessos } from "@/lib/crm/due-area-tasks";
import { saoPauloDateYmd } from "@/lib/format-datetime";
import { gestoresDasAreas } from "@/lib/crm/gestores-das-areas";
import { PROPOSAL_SCOPE_OPTIONS } from "@/lib/crm/proposta-scope-options";
import { isEscopoPelasAreasEnabled } from "@/lib/crm/documentos-por-arquivo";
import {
  loadRdMigrationLeadState,
  rdMigrationBlocksAdvance,
  rdMigrationLeadHref,
  RD_MIGRATION_PENDING_MESSAGE,
} from "@/lib/crm/rd-migration/state";
import type { OpportunityStage } from "@/modules/crm/domain/entities";
import {
  buildContractTransitionBlocker,
  type ContractBillingTransitionState,
  type ContractTransitionBlocker,
} from "@/modules/crm/domain/workflow-rules";
import {
  buildDedicatedActionBlocker,
  loadWorkflowEvidenceBlocker,
  type WorkflowEvidenceBlocker,
} from "@/lib/crm/workflow-transition-evidence";

export type EmpresaIntakeForModal = {
  index: number;
  razao_social: string;
  tipo_documento: "CPF" | "CNPJ";
  documento: string;
};

function parseEmpresasJson(raw: unknown): EmpresaIntakeForModal[] {
  if (!Array.isArray(raw)) return [];
  const out: EmpresaIntakeForModal[] = [];
  raw.forEach((row, i) => {
    if (!row || typeof row !== "object") return;
    const e = row as Record<string, unknown>;
    const rs = typeof e.razao_social === "string" ? e.razao_social.trim() : "";
    const tipo =
      e.tipo_documento === "CPF" || e.tipo_documento === "CNPJ" ? e.tipo_documento : "CNPJ";
    const doc = typeof e.documento === "string" ? e.documento.trim() : "";
    out.push({
      index: i + 1,
      razao_social: rs,
      tipo_documento: tipo,
      documento: doc,
    });
  });
  return out;
}

function normalizeToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function isEmptyFormValue(value: string | string[] | undefined): boolean {
  if (value === undefined) return true;
  if (Array.isArray(value)) return value.length < 1;
  return String(value).trim() === "";
}

const stageSchema = z.enum([
  "cadastro_lead",
  "levantamento_dados",
  "compilacao",
  "revisao",
  "due_diligence_finalizada",
  "reuniao",
  "confeccao_proposta",
  "proposta_enviada",
  "confeccao_contrato",
  "contrato_elaborado",
  "contrato_enviado",
  "contrato_assinado",
  "aguardando_cadastro",
  "cadastro_novo_cliente",
  "inclusao_faturamento",
  "boas_vindas",
  "reuniao_kickoff",
]);

const querySchema = z.object({
  opportunityId: z.string().uuid(),
  nextStage: stageSchema,
  pipeline: z.enum(["vendas", "pos_venda"]),
});

export async function GET(request: NextRequest) {
  const auth = await requireCrmActorApi();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const parsed = querySchema.safeParse({
    opportunityId: sp.get("opportunityId") ?? "",
    nextStage: sp.get("nextStage") ?? "",
    pipeline: sp.get("pipeline") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Parâmetros inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { opportunityId, nextStage, pipeline } = parsed.data;

  try {
    const supabase = createSupabaseAdminClient();
    const loadMeetingDefs = pipeline === "vendas" && nextStage === "reuniao";
    const loadIntake = pipeline === "vendas";
    const loadReviewTasks = pipeline === "vendas" && nextStage === "due_diligence_finalizada";

    const [
      { data: row, error: fetchError },
      { data: reconRow },
      intakeResult,
      { data: defRows, error: defError },
      { data: valueRows },
      meetingDefsResult,
      reviewTasksResult,
    ] = await Promise.all([
      supabase
        .from("oportunidades")
        .select("id, etapa, link_proposta, link_contrato, havera_due_diligence, due_revision_cycle, criado_por, solicitante_email, d4sign_document_uuid")
        .eq("id", opportunityId)
        .maybeSingle(),
      supabase
        .from("rd_deal_reconciliacao")
        .select("oportunidade_id")
        .eq("oportunidade_id", opportunityId)
        .limit(1)
        .maybeSingle(),
      loadIntake
        ? supabase
            .from("lead_intakes")
            .select("local_reuniao, data_reuniao, horario_reuniao, empresas_json, areas_analise")
            .eq("oportunidade_id", opportunityId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      !stageUsesTransitionFields(pipeline as PipelineCode, nextStage)
        ? Promise.resolve({ data: [], error: null })
        : supabase
            .from("field_definitions")
            .select("*")
            .eq("pipeline_code", pipeline as PipelineCode)
            .eq("stage_code", nextStage)
            .eq("is_active", true)
            .order("sort_order", { ascending: true }),
      supabase
        .from("field_values")
        .select("field_definition_id, value_json")
        .eq("entity_name", "oportunidade")
        .eq("entity_record_id", opportunityId),
      loadMeetingDefs
        ? supabase
            .from("field_definitions")
            .select("id, field_code, label, stage_code")
            .eq("pipeline_code", "vendas")
            .eq("is_active", true)
        : Promise.resolve({ data: null, error: null }),
      loadReviewTasks
        ? supabase
            .from("due_area_review_tasks")
            .select("area_key, status, revision_cycle")
            .eq("oportunidade_id", opportunityId)
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (fetchError) {
      console.error("Falha ao ler a oportunidade (requisitos de transição)", fetchError);
      return NextResponse.json({ ok: false, error: "Não foi possível ler a oportunidade." }, { status: 500 });
    }
    if (!row) {
      return NextResponse.json({ ok: false, error: "Oportunidade não encontrada" }, { status: 404 });
    }

    if (reconRow) {
      // Convertido na virada: anda no CRM, desde que a migração esteja completa.
      const migrationState = await loadRdMigrationLeadState(supabase, opportunityId);
      if (!migrationState.migradoEm) {
        return NextResponse.json(
          { ok: false, error: RD_KANBAN_VIEW_ONLY_MESSAGE },
          { status: 403 },
        );
      }
      if (rdMigrationBlocksAdvance(migrationState)) {
        return NextResponse.json(
          {
            ok: false,
            error: RD_MIGRATION_PENDING_MESSAGE,
            transitionBlocker: {
              code: "rd_migration_pending",
              message: RD_MIGRATION_PENDING_MESSAGE,
              actionHref: rdMigrationLeadHref(opportunityId),
            },
          },
          { status: 422 },
        );
      }
    }

    const stageDecision = evaluateLeadAction(auth.actor, {
      action: "stage.advance",
      from: row.etapa as OpportunityStage,
      to: nextStage as OpportunityStage,
      lead: {
        createdByAppUserId: (row.criado_por as string | null) ?? null,
        requesterEmail: (row.solicitante_email as string | null) ?? null,
      },
      channel: "manual",
    });
    if (!stageDecision.allowed) {
      if (stageDecision.code === "forbidden") {
        return NextResponse.json({ ok: false, error: stageDecision.reason }, { status: 403 });
      }
      return NextResponse.json({
        ok: true,
        needsModal: false,
        transitionBlocker: buildDedicatedActionBlocker({
          opportunityId,
          message: stageDecision.reason,
          actionKind: stageDecision.actionKind,
        }),
      });
    }

    let transitionBlocker:
      | ContractTransitionBlocker
      | WorkflowEvidenceBlocker
      | null = null;
    if (row.etapa === "inclusao_faturamento" && nextStage === "boas_vindas") {
      const dateParts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        })
          .formatToParts(new Date())
          .map((part) => [part.type, part.value]),
      );
      const { data: stateRow, error: stateError } = await supabase
        .rpc("get_contract_billing_transition_state", {
          p_opportunity_id: opportunityId,
          p_on_date: `${dateParts.year}-${dateParts.month}-${dateParts.day}`,
        })
        .single();
      if (stateError) {
        return NextResponse.json({ ok: false, error: stateError.message }, { status: 500 });
      }
      transitionBlocker = buildContractTransitionBlocker(
        {
          contractId: stateRow.contract_id,
          isValid: stateRow.is_valid,
          code: stateRow.code,
          reason: stateRow.reason,
        } satisfies ContractBillingTransitionState,
        opportunityId,
      );
    }

    const workflowEvidenceBlocker = await loadWorkflowEvidenceBlocker({
      supabase,
      oportunidadeId: opportunityId,
      currentStage: row.etapa as OpportunityStage,
      nextStage: nextStage as OpportunityStage,
    });
    transitionBlocker = workflowEvidenceBlocker ?? transitionBlocker;

    const links = linkFieldsMissing({
      nextStage: nextStage as OpportunityStage,
      linkProposta: row.link_proposta as string | null,
      linkContrato: row.link_contrato as string | null,
    });

    let leadIntake: ReturnType<typeof computeLeadIntakeRequirement>["snapshot"] = null;
    let leadIntakeBlockingReason: string | null = null;

    let empresasIntake: EmpresaIntakeForModal[] = [];
    const intakeRow = intakeResult.data;

    if (pipeline === "vendas") {
      if (nextStage === "confeccao_proposta" && intakeRow) {
        empresasIntake = parseEmpresasJson(intakeRow.empresas_json);
      }

      const li = computeLeadIntakeRequirement({
        nextStage: nextStage as OpportunityStage,
        intakeRow: intakeRow
          ? {
              local_reuniao: intakeRow.local_reuniao as string | null,
              data_reuniao: intakeRow.data_reuniao as string | null,
              horario_reuniao: intakeRow.horario_reuniao as string | null,
            }
          : null,
      });
      leadIntake = li.snapshot;
      leadIntakeBlockingReason = li.blockingReason;

      if (
        nextStage === "due_diligence_finalizada" &&
        row.havera_due_diligence &&
        leadIntakeBlockingReason == null
      ) {
        const cycle = Number(row.due_revision_cycle) || 0;
        if (cycle < 1) {
          leadIntakeBlockingReason =
            "A negociação precisa ter passado por Revisão antes de finalizar a DUE.";
        } else if (
          !isDueReviewApprovedForCycle(reviewTasksResult.data ?? [], cycle) &&
          !(await semRevisaoPorFaltaDeProcessos(supabase, opportunityId, reviewTasksResult.data ?? []))
        ) {
          leadIntakeBlockingReason =
            "Todas as áreas devem aprovar a revisão da DUE antes de mover para Due Diligence Finalizada.";
        }
      }

      // Mesma regra da transição: sem o PPT da compilação o modal não pode dizer que está tudo certo.
      if (nextStage === "revisao" && row.havera_due_diligence && leadIntakeBlockingReason == null) {
        if ((await countDuePptDocuments(supabase, opportunityId)) < 1) {
          leadIntakeBlockingReason =
            "Antes de mover para Revisão, envie pelo menos um arquivo PPT da compilação (Due Diligence).";
        }
      }
    }

    if (defError) {
      return NextResponse.json({ ok: false, error: defError.message }, { status: 500 });
    }

    const defs = filterConfeccaoContratoTransitionDefinitions(
      filterReuniaoDuplicateMeetingFields(
        dedupeConfeccaoPropostaDefinitionsByNormalizedLabel(
          filterPropostaEnviadaDuplicateLinkFields(
            filterConfeccaoPropostaTransitionDefinitions(
              (defRows ?? []).map((r) => mapDbFieldToDefinition(r as Record<string, unknown>)),
              { pipeline: pipeline as PipelineCode, nextStage },
            ),
            { pipeline: pipeline as PipelineCode, nextStage },
          ),
          { pipeline: pipeline as PipelineCode, nextStage },
        ),
        { pipeline: pipeline as PipelineCode, nextStage },
      ),
      { pipeline: pipeline as PipelineCode, nextStage },
    );

    const meetingDefs = meetingDefsResult.data;

    if (pipeline === "vendas" && nextStage === "reuniao" && leadIntake) {
      const valueByDefId = new Map(
        (valueRows ?? []).map((row) => [String(row.field_definition_id), row.value_json]),
      );
      const prior = collectPriorMeetingValues({
        intake: {
          local_reuniao: leadIntake.local_reuniao,
          data_reuniao: leadIntake.data_reuniao,
          horario_reuniao: leadIntake.horario_reuniao,
        },
        fields: (meetingDefs ?? []).map((row) => ({
          field_code: String(row.field_code),
          label: String(row.label),
          stage_code: row.stage_code != null ? String(row.stage_code) : null,
          value: valueJsonToFormValue(valueByDefId.get(String(row.id))),
        })),
      });
      leadIntake = {
        ...leadIntake,
        needed: true,
        showFields: true,
        local_reuniao: prior.local_reuniao,
        data_reuniao: prior.data_reuniao,
        horario_reuniao: prior.horario_reuniao,
      };
    }

    let fieldValues = mergeFieldValuesFromDb(defs, valueRows ?? []);
    // A reunião já informada no cadastro do lead preenche os campos da etapa (Reunião e, com DUE,
    // Due Diligence Finalizada, que pedia de novo data, horário e local).
    const meetingSource =
      nextStage === "reuniao"
        ? leadIntake
        : nextStage === "due_diligence_finalizada"
          ? (intakeRow as { local_reuniao?: unknown; data_reuniao?: unknown; horario_reuniao?: unknown } | null)
          : null;
    if (pipeline === "vendas" && meetingSource) {
      const localFromLeadIntake = String(meetingSource.local_reuniao ?? "").trim();
      const dataFromLeadIntake = String(meetingSource.data_reuniao ?? "").trim();
      const horarioFromLeadIntake = String(meetingSource.horario_reuniao ?? "").trim().replace(/^(\d{2}:\d{2}):\d{2}$/, "$1");
      const nextValues = { ...fieldValues };
      for (const def of defs) {
        if (!isEmptyFormValue(nextValues[def.field_code])) continue;
        const codeNorm = normalizeToken(def.field_code);
        const labelNorm = normalizeToken(def.label);
        const isMeetingLocation =
          codeNorm.includes("local_reuniao") ||
          (labelNorm.includes("local") && labelNorm.includes("reuniao"));
        const isMeetingDate =
          codeNorm.includes("data_reuniao") ||
          (labelNorm.includes("data") && labelNorm.includes("reuniao"));
        const isMeetingTime =
          codeNorm.includes("horario_reuniao") ||
          (labelNorm.includes("horario") && labelNorm.includes("reuniao"));

        if (isMeetingLocation && localFromLeadIntake) {
          nextValues[def.field_code] = localFromLeadIntake;
          continue;
        }
        if (isMeetingDate && dataFromLeadIntake) {
          nextValues[def.field_code] = dataFromLeadIntake;
          continue;
        }
        if (isMeetingTime && horarioFromLeadIntake) {
          nextValues[def.field_code] = horarioFromLeadIntake;
        }
      }
      fieldValues = nextValues;
    }
    if (pipeline === "vendas" && nextStage === "contrato_assinado" && isEmptyFormValue(fieldValues.data_assinatura_ca)) {
      // Override do admin: a data em que a D4Sign finalizou o documento atual já vem preenchida.
      const documentUuid = (row as { d4sign_document_uuid?: string | null }).d4sign_document_uuid;
      if (documentUuid) {
        const { data: d4 } = await supabase
          .from("d4sign_documents")
          .select("finalized_at")
          .eq("uuid_doc", documentUuid)
          .maybeSingle();
        const finalizedAt = (d4?.finalized_at as string | null | undefined) ?? null;
        if (finalizedAt) fieldValues = { ...fieldValues, data_assinatura_ca: saoPauloDateYmd(new Date(finalizedAt)) };
      }
    }
    if (pipeline === "vendas" && nextStage === "confeccao_proposta") {
      fieldValues = applyConfeccaoPropostaDefaults(fieldValues, {
        haveraDueDiligence: row.havera_due_diligence as boolean | null | undefined,
      });
      fieldValues = prefillAreasObjetoFromCadastro(
        fieldValues,
        (intakeRow as { areas_analise?: unknown } | null)?.areas_analise,
      );
    }
    // Data limite é o prazo das áreas: sem o escopo pelas áreas (09/12/2026), não barra a etapa.
    const blockingCustom = listBlockingCustomFields(defs, fieldValues).filter(
      (field) => isEscopoPelasAreasEnabled() || field.field_code !== "cp_prazo_entrega",
    );
    const warnings = buildTransitionWarnings({
      pipeline: pipeline as PipelineCode,
      nextStage,
      fieldValues,
    });

    // Due Diligence Finalizada confirma data, horário e local da reunião mesmo quando o cadastro já os
    // preencheu (09/11/2026): pelo kanban o lead passava direto, sem o modal que a ficha mostra.
    const confirmaReuniao =
      pipeline === "vendas" && nextStage === "due_diligence_finalizada" && defs.length > 0 && leadIntakeBlockingReason === null;
    const needsModal =
      links.linkProposta ||
      links.linkContrato ||
      (leadIntake?.needed === true && leadIntakeBlockingReason === null) ||
      blockingCustom.length > 0 ||
      confirmaReuniao;

    // Reunião → Elaboração da Proposta: quem recebe o aviso de escopo em cada área (foto na janela).
    const gestoresPorArea =
      pipeline === "vendas" && row.etapa === "reuniao" && nextStage === "confeccao_proposta" && isEscopoPelasAreasEnabled()
        ? await gestoresDasAreas(supabase, PROPOSAL_SCOPE_OPTIONS)
        : undefined;

    return NextResponse.json({
      ok: true,
      needsModal,
      gestoresPorArea,
      missingLinkProposta: links.linkProposta,
      missingLinkContrato: links.linkContrato,
      leadIntake,
      leadIntakeBlockingReason,
      empresasIntake,
      customFields: defs,
      fieldValues,
      blockingCustomFieldCodes: blockingCustom.map((f) => f.field_code),
      warnings,
      transitionBlocker,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Erro ao calcular requisitos.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
