"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, FileSignature, Loader2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import {
  buildTransitionFieldPayload,
  isReuniaoConfeccaoTransition,
  prepareConfeccaoFieldValues,
  REUNIAO_CONFECCAO_HIDDEN_FROM_GENERIC,
  REUNIAO_CONFECCAO_MANAGED_CODES,
  validateReuniaoConfeccaoValues,
  visibleTransitionCustomFields,
  withConfeccaoQualificacao,
} from "@/components/crm/confeccao-proposta-transition";
import {
  ConfeccaoReuniaoModalSection,
  type EmpresaIntakeRow,
} from "@/components/crm/confeccao-reuniao-modal-section";
import {
  DynamicField,
  type FieldDefinition,
} from "@/components/crm/dynamic-form";
import {
  ClientOnboardingSubmitDialog,
  type OnboardingDialogStep,
} from "@/components/crm/client-onboarding-submit-dialog";
import { SendContractSignatureDialog } from "@/components/crm/contracts/send-contract-signature-dialog";
import { PedidoContratoAvanco } from "@/components/crm/pedido-contrato-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { DateInputBr } from "@/components/ui/date-input-br";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TimeInputBr } from "@/components/ui/time-input-br";
import { listBlockingCustomFields } from "@/lib/crm/compute-transition-requirements";
import { isDocumentUploadMode } from "@/lib/crm/documentos-por-arquivo";
import { getNextLeadStage } from "@/lib/crm/lead-stage-duration-strip";
import { pipelineCodeForStage } from "@/lib/crm/pipeline-board-config";
import { STAGE_ACTION_LABELS } from "@/lib/crm/stage-actions";
import { OPPORTUNITY_STAGE_LABELS } from "@/lib/crm/stage-labels";
import { userFacingFieldLabel } from "@/lib/crm/user-facing-field-label";
import { isInteractionFromBaseUiSelectLayer } from "@/lib/ui/base-ui-select-dialog";
import { cn } from "@/lib/utils";
import type { OpportunityStage } from "@/modules/crm/domain/entities";
import type { StageActionKind } from "@/modules/crm/domain/stage-transition-rules";

type FieldValue = string | string[] | undefined;

type TransitionRequirements = {
  /** Etapa do lead quando o modal abriu: o rascunho só vale enquanto ela não mudar. */
  fromStage: OpportunityStage;
  nextStage: OpportunityStage;
  /** Reunião → Confecção de Proposta: bloco dedicado (empresas, endereço, áreas, escopo). */
  reuniaoConfeccao: boolean;
  empresasIntake: EmpresaIntakeRow[];
  customFields: FieldDefinition[];
  fieldValues: Record<string, FieldValue>;
  warnings: string[];
  leadIntakeNeeded: boolean;
  localReuniao: string;
  dataReuniao: string;
  horarioReuniao: string;
  missingLinkProposta: boolean;
  missingLinkContrato: boolean;
  linkProposta: string;
  linkContrato: string;
  /** Reunião → Elaboração da Proposta: quem recebe o aviso de escopo em cada área. */
  gestoresPorArea?: Record<string, { nome: string; avatarUrl: string | null }>;
};

type TransitionBlocker = {
  message: string;
  actionHref?: string;
  actionKind?: StageActionKind;
};

function actionLabel(href: string, kind?: StageActionKind): string {
  if (kind) return STAGE_ACTION_LABELS[kind];
  if (href.includes("tab=proposal")) return "Abrir proposta";
  if (href.includes("tab=signature")) return "Abrir assinatura";
  if (href.includes("tab=contract")) return "Abrir contrato";
  if (href.startsWith("/crm/migracao-rd")) return "Completar migração";
  return "Resolver pendência";
}

/**
 * Botão principal do cabeçalho da ficha (12/11/2026): "Avançar para {próxima etapa}" e os diálogos
 * da mudança de etapa. Antes era um texto de 10px dentro da faixa de etapas; a faixa agora só informa.
 * Sem permissão, lead do RD, lead perdido ou última etapa: não renderiza nada.
 */
export function LeadDetailStageAdvance({
  leadId,
  currentStage,
  hasDueDiligence,
  canAdvance,
  linkProposta,
  linkContrato,
  leadName,
  className,
  variant = "cabecalho",
}: {
  leadId: string;
  leadName?: string | null;
  /** Classes do botão (ex.: ordem dentro das ações do cabeçalho). */
  className?: string;
  /** `faixa`: o botão dentro da faixa "Próximo passo" de uma aba (sempre o avanço de verdade). */
  variant?: "cabecalho" | "faixa";
  currentStage: OpportunityStage;
  hasDueDiligence: boolean;
  canAdvance: boolean;
  linkProposta: string | null;
  linkContrato: string | null;
}) {
  const router = useRouter();
  const nextStage = canAdvance
    ? getNextLeadStage(currentStage, hasDueDiligence)
    : null;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [requirements, setRequirements] =
    useState<TransitionRequirements | null>(null);
  const [blocker, setBlocker] = useState<TransitionBlocker | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState<OnboardingDialogStep | null>(null);
  // Proposta Enviada → Elaboração do Contrato (modo por arquivo, 09/12/2026): o avanço é o pedido do
  // contrato, já preenchido pelo que a IA leu da proposta.
  const [pedidoOpen, setPedidoOpen] = useState(false);

  // Aviso do quadro ("Preencher o pedido do contrato") leva à ficha com ?pedido=1: abre o pedido.
  useEffect(() => {
    if (variant !== "cabecalho" || !canAdvance || currentStage !== "proposta_enviada" || !isDocumentUploadMode()) return;
    if (new URLSearchParams(window.location.search).get("pedido") !== "1") return;
    const timer = window.setTimeout(() => setPedidoOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [variant, canAdvance, currentStage]);
  // Depois de confirmar, a ficha leva alguns segundos para recarregar: o modal fica aberto dizendo
  // isso e fecha quando a etapa nova chega (teste de usabilidade de 08/12/2026: parecia travado).
  const [avancou, setAvancou] = useState<{ de: OpportunityStage; para: OpportunityStage } | null>(null);
  const [refreshing, startRefresh] = useTransition();

  useEffect(() => {
    if (!avancou) return;
    const fechar = () => {
      setOpen(false);
      setRequirements(null);
      setAvancou(null);
    };
    if (currentStage !== avancou.de) {
      fechar();
      return;
    }
    if (!refreshing) {
      // A recarga terminou e a etapa não veio (ex.: outra regra mexeu no lead): fecha mesmo assim.
      const timer = window.setTimeout(fechar, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [avancou, currentStage, refreshing]);

  const requestAdvance = async (
    targetStage: OpportunityStage,
    options: { discardDraft?: boolean } = {},
  ) => {
    // Contrato Elaborado → Enviado: a etapa muda pelo envio para assinatura.
    if (currentStage === "contrato_elaborado" && targetStage === "contrato_enviado") {
      setSendDialogOpen(true);
      return;
    }
    // Fechar o modal não descarta o que foi digitado: reabrir para a mesma etapa
    // devolve o rascunho em vez de buscar os requisitos de novo.
    if (
      !options.discardDraft &&
      requirements &&
      requirements.fromStage === currentStage &&
      requirements.nextStage === targetStage
    ) {
      setError(null);
      setBlocker(null);
      setOpen(true);
      return;
    }
    setOpen(true);
    setLoading(true);
    setRequirements(null);
    setBlocker(null);
    setError(null);
    try {
      const params = new URLSearchParams({
        opportunityId: leadId,
        nextStage: targetStage,
        pipeline: pipelineCodeForStage(targetStage),
      });
      const response = await fetch(
        `/api/crm/leads/transition-requirements?${params.toString()}`,
        { cache: "no-store" },
      );
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        leadIntakeBlockingReason?: string | null;
        missingLinkProposta?: boolean;
        missingLinkContrato?: boolean;
        leadIntake?: {
          needed?: boolean;
          showFields?: boolean;
          local_reuniao?: string;
          data_reuniao?: string;
          horario_reuniao?: string;
        } | null;
        empresasIntake?: EmpresaIntakeRow[];
        customFields?: FieldDefinition[];
        fieldValues?: Record<string, FieldValue>;
        warnings?: string[];
        transitionBlocker?: TransitionBlocker | null;
        gestoresPorArea?: Record<string, { nome: string; avatarUrl: string | null }>;
      };
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error ?? "Não foi possível validar a próxima etapa.");
      }
      if (payload.transitionBlocker) {
        if (payload.transitionBlocker.actionKind === "open_send_dialog") {
          setOpen(false);
          setSendDialogOpen(true);
          return;
        }
        // Pós-venda: cadastro do cliente (→ Cadastro de Novo Cliente) e dados do faturamento
        // (→ Inclusão no Faturamento) abrem num modal.
        if (payload.transitionBlocker.actionKind === "open_onboarding") {
          setOpen(false);
          setOnboardingStep("cadastro");
          return;
        }
        if (payload.transitionBlocker.actionKind === "open_billing") {
          setOpen(false);
          setOnboardingStep("faturamento");
          return;
        }
        if (payload.transitionBlocker.actionKind === "open_contract_request") {
          setOpen(false);
          setPedidoOpen(true);
          return;
        }
        setBlocker(payload.transitionBlocker);
        return;
      }
      if (payload.leadIntakeBlockingReason) {
        setBlocker({ message: payload.leadIntakeBlockingReason });
        return;
      }

      const empresasIntake = Array.isArray(payload.empresasIntake) ? payload.empresasIntake : [];
      const fieldValues = prepareConfeccaoFieldValues({
        fieldValues: payload.fieldValues ?? {},
        empresasIntake,
      });

      setRequirements({
        fromStage: currentStage,
        nextStage: targetStage,
        reuniaoConfeccao: isReuniaoConfeccaoTransition({
          sourceStage: currentStage,
          nextStage: targetStage,
          pipeline: pipelineCodeForStage(targetStage),
        }),
        empresasIntake,
        customFields: payload.customFields ?? [],
        fieldValues,
        warnings: payload.warnings ?? [],
        leadIntakeNeeded: Boolean(
          payload.leadIntake?.needed || payload.leadIntake?.showFields,
        ),
        localReuniao: payload.leadIntake?.local_reuniao ?? "",
        dataReuniao: payload.leadIntake?.data_reuniao ?? "",
        horarioReuniao: payload.leadIntake?.horario_reuniao ?? "",
        missingLinkProposta: Boolean(payload.missingLinkProposta),
        missingLinkContrato: Boolean(payload.missingLinkContrato),
        linkProposta: linkProposta ?? "",
        linkContrato: linkContrato ?? "",
        gestoresPorArea: payload.gestoresPorArea,
      });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Não foi possível validar a próxima etapa.",
      );
    } finally {
      setLoading(false);
    }
  };

  const updateFieldValue = (code: string, value: string | string[]) =>
    setRequirements((current) =>
      current
        ? { ...current, fieldValues: { ...current.fieldValues, [code]: value } }
        : current,
    );

  const visibleCustomFields = requirements
    ? visibleTransitionCustomFields(requirements.customFields, requirements.fieldValues, {
        nextStage: requirements.nextStage,
        reuniaoConfeccao: requirements.reuniaoConfeccao,
      })
    : [];

  const submit = async () => {
    if (!requirements || submitting) return;
    if (
      requirements.leadIntakeNeeded &&
      (!requirements.localReuniao.trim() ||
        !requirements.dataReuniao.trim() ||
        !requirements.horarioReuniao.trim())
    ) {
      setError("Preencha local, data e horário da reunião.");
      return;
    }
    if (
      requirements.missingLinkProposta &&
      !requirements.linkProposta.trim()
    ) {
      setError("Informe o link da proposta.");
      return;
    }
    if (
      requirements.missingLinkContrato &&
      !requirements.linkContrato.trim()
    ) {
      setError("Informe o link do contrato.");
      return;
    }

    let values = requirements.fieldValues;
    if (requirements.reuniaoConfeccao) {
      const sectionError = validateReuniaoConfeccaoValues({
        customValues: requirements.fieldValues,
        empresasIntake: requirements.empresasIntake,
      });
      if (sectionError) {
        setError(sectionError);
        return;
      }
      values = withConfeccaoQualificacao({
        customValues: requirements.fieldValues,
        empresasIntake: requirements.empresasIntake,
      });
    }

    let blocking =
      requirements.nextStage === "confeccao_contrato"
        ? []
        : listBlockingCustomFields(requirements.customFields, values);
    if (requirements.reuniaoConfeccao) {
      blocking = blocking.filter(
        (field) =>
          !REUNIAO_CONFECCAO_HIDDEN_FROM_GENERIC.has(field.field_code) &&
          !REUNIAO_CONFECCAO_MANAGED_CODES.has(field.field_code),
      );
    }
    if (blocking.length > 0) {
      setError(
        `Preencha os campos obrigatórios: ${blocking
          .map((field) => userFacingFieldLabel(field.label, field.field_code))
          .join(", ")}.`,
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const fieldValuesByCode = buildTransitionFieldPayload({
        visibleFields: visibleTransitionCustomFields(requirements.customFields, values, {
          nextStage: requirements.nextStage,
          reuniaoConfeccao: requirements.reuniaoConfeccao,
        }),
        values,
        reuniaoConfeccao: requirements.reuniaoConfeccao,
      });

      const response = await fetch("/api/crm/leads/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opportunityId: leadId,
          nextStage: requirements.nextStage,
          linkProposta: requirements.linkProposta.trim() || undefined,
          linkContrato: requirements.linkContrato.trim() || undefined,
          leadIntake: requirements.leadIntakeNeeded
            ? {
                local_reuniao: requirements.localReuniao.trim(),
                data_reuniao: requirements.dataReuniao.trim(),
                horario_reuniao: requirements.horarioReuniao.trim(),
              }
            : undefined,
          fieldValuesByCode:
            Object.keys(fieldValuesByCode).length > 0
              ? fieldValuesByCode
              : undefined,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        errors?: string[];
        transitionBlocker?: TransitionBlocker;
      };
      if (!response.ok || payload.ok === false) {
        if (payload.transitionBlocker) setBlocker(payload.transitionBlocker);
        throw new Error(
          payload.errors?.join("; ") ||
            payload.error ||
            "Não foi possível avançar a etapa.",
        );
      }

      setAvancou({ de: requirements.fromStage, para: requirements.nextStage });
      startRefresh(() => router.refresh());
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Não foi possível avançar a etapa.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Contrato Elaborado → Enviado acontece pelo envio para assinatura: o botão diz isso.
  // Proposta Enviada → Elaboração do Contrato: "Avançar" de sempre (09/12/2026: "Cliente aceitou a
  // proposta" e "Avançar" eram a mesma coisa); no modo por arquivo ele abre o pedido do contrato.
  const advanceLabel = nextStage
    ? currentStage === "contrato_elaborado"
      ? STAGE_ACTION_LABELS.open_send_dialog
      : `Avançar para ${OPPORTUNITY_STAGE_LABELS[nextStage]}`
    : null;

  // Contrato por arquivo: em Elaboração do Contrato quem leva o lead adiante é o "Marcar como pronto"
  // da aba Contrato. Um "Avançar" primário aqui competia com a faixa da aba e chamava antes da hora.
  const contratoPelaAba =
    variant === "cabecalho" && nextStage !== null && currentStage === "confeccao_contrato" && isDocumentUploadMode();

  const temCamposParaPreencher = Boolean(
    requirements &&
      (requirements.leadIntakeNeeded ||
        requirements.missingLinkProposta ||
        requirements.missingLinkContrato ||
        requirements.reuniaoConfeccao ||
        visibleCustomFields.length > 0),
  );

  return (
    <>
      {contratoPelaAba ? (
        <Link
          href={`/crm/leads/${encodeURIComponent(leadId)}?tab=contract#contrato-proximo-passo`}
          scroll={false}
          className={cn(buttonVariants({ variant: "outline", size: "control" }), "gap-2", className)}
          onClick={() =>
            window.requestAnimationFrame(() =>
              document
                .getElementById("contrato-proximo-passo")
                ?.scrollIntoView({ behavior: "smooth", block: "center" }),
            )
          }
        >
          <FileSignature className="size-4" aria-hidden />
          Ver o que falta no contrato
        </Link>
      ) : nextStage && advanceLabel ? (
        <Button
          type="button"
          size="control"
          className={className}
          disabled={loading}
          aria-busy={loading || undefined}
          onClick={() => void requestAdvance(nextStage)}
        >
          {loading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <ArrowRight className="size-4" aria-hidden />
          )}
          {advanceLabel}
        </Button>
      ) : null}

      <PedidoContratoAvanco
        leadId={leadId}
        open={pedidoOpen}
        onOpenChange={setPedidoOpen}
        onDone={() => startRefresh(() => router.refresh())}
      />

      <SendContractSignatureDialog
        open={sendDialogOpen}
        onOpenChange={setSendDialogOpen}
        leadId={leadId}
        leadName={leadName}
        onSent={() => router.refresh()}
      />

      {onboardingStep ? (
        <ClientOnboardingSubmitDialog
          open
          onOpenChange={(next) => {
            if (!next) setOnboardingStep(null);
          }}
          leadId={leadId}
          leadName={leadName}
          step={onboardingStep}
          onSubmitted={() => router.refresh()}
        />
      ) : null}

      <Dialog
        modal={false}
        open={open}
        onOpenChange={(nextOpen) => {
          if (!submitting) setOpen(nextOpen);
        }}
      >
        <DialogContent
          className={cn(
            "max-h-[min(90dvh,760px)] overflow-y-auto",
            requirements?.reuniaoConfeccao && !blocker
              ? "max-h-[min(90dvh,860px)] w-full max-w-[min(100vw-1.5rem,880px)] sm:max-w-[min(100vw-1.5rem,880px)]"
              : "max-w-xl",
          )}
          onPointerDownOutside={(event) => {
            if (isInteractionFromBaseUiSelectLayer(event)) event.preventDefault();
          }}
          onFocusOutside={(event) => {
            if (isInteractionFromBaseUiSelectLayer(event)) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>Avançar etapa</DialogTitle>
            <DialogDescription>
              {avancou
                ? `O lead passou de ${OPPORTUNITY_STAGE_LABELS[avancou.de]} para ${OPPORTUNITY_STAGE_LABELS[avancou.para]}.`
                : nextStage
                  ? `Confirme a mudança de ${OPPORTUNITY_STAGE_LABELS[currentStage]} para ${OPPORTUNITY_STAGE_LABELS[nextStage]}. Fechar guarda o que você preencheu até avançar.`
                  : "Não há uma próxima etapa disponível."}
            </DialogDescription>
          </DialogHeader>

          {avancou ? (
            <div
              role="status"
              className="flex items-center gap-3 rounded-(--radius-v2-xl) border border-success-border bg-success-bg p-4 text-sm text-success-text"
            >
              <CheckCircle2 className="size-5 shrink-0" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold">Etapa alterada para {OPPORTUNITY_STAGE_LABELS[avancou.para]}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  Atualizando a ficha…
                </p>
              </div>
            </div>
          ) : loading ? (
            <div
              role="status"
              className="flex items-center gap-3 rounded-(--radius-v2-xl) border border-border p-4 text-sm text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Conferindo o que a próxima etapa pede…
            </div>
          ) : blocker ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden />
              <AlertTitle>Existe uma pendência</AlertTitle>
              <AlertDescription>{blocker.message}</AlertDescription>
            </Alert>
          ) : requirements ? (
            <div className="space-y-4">
              {requirements.warnings.map((warning) => (
                <Alert key={warning}>
                  <AlertTitle>Atenção</AlertTitle>
                  <AlertDescription>{warning}</AlertDescription>
                </Alert>
              ))}

              {requirements.leadIntakeNeeded ? (
                <div className="space-y-3 rounded-(--radius-v2-xl) border border-border p-4">
                  <p className="text-sm font-semibold text-foreground">
                    Dados da reunião
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="detail-transition-location">Local *</Label>
                    <Input
                      id="detail-transition-location"
                      value={requirements.localReuniao}
                      disabled={submitting}
                      onChange={(event) =>
                        setRequirements((current) =>
                          current
                            ? { ...current, localReuniao: event.target.value }
                            : current,
                        )
                      }
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="detail-transition-date">Data *</Label>
                      <DateInputBr
                        id="detail-transition-date"
                        value={requirements.dataReuniao}
                        disabled={submitting}
                        onChange={(value) =>
                          setRequirements((current) =>
                            current ? { ...current, dataReuniao: value } : current,
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="detail-transition-time">Horário *</Label>
                      <TimeInputBr
                        id="detail-transition-time"
                        value={requirements.horarioReuniao}
                        disabled={submitting}
                        onChange={(value) =>
                          setRequirements((current) =>
                            current
                              ? { ...current, horarioReuniao: value }
                              : current,
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {requirements.missingLinkProposta ? (
                <div className="space-y-1.5">
                  <Label htmlFor="detail-transition-proposal-link">
                    Link da proposta *
                  </Label>
                  <Input
                    id="detail-transition-proposal-link"
                    type="url"
                    value={requirements.linkProposta}
                    disabled={submitting}
                    onChange={(event) =>
                      setRequirements((current) =>
                        current
                          ? { ...current, linkProposta: event.target.value }
                          : current,
                      )
                    }
                  />
                </div>
              ) : null}

              {requirements.missingLinkContrato ? (
                <div className="space-y-1.5">
                  <Label htmlFor="detail-transition-contract-link">
                    Link do contrato *
                  </Label>
                  <Input
                    id="detail-transition-contract-link"
                    type="url"
                    value={requirements.linkContrato}
                    disabled={submitting}
                    onChange={(event) =>
                      setRequirements((current) =>
                        current
                          ? { ...current, linkContrato: event.target.value }
                          : current,
                      )
                    }
                  />
                </div>
              ) : null}

              {requirements.reuniaoConfeccao ? (
                <ConfeccaoReuniaoModalSection
                  // Gestor do contrato não é pedido aqui: é escolhido na elaboração do contrato.
                  empresasIntake={requirements.empresasIntake}
                  customValues={requirements.fieldValues}
                  disabled={submitting}
                  gestoresPorArea={requirements.gestoresPorArea}
                  onFieldChange={updateFieldValue}
                />
              ) : null}

              {visibleCustomFields.length > 0 ? (
                <div className="space-y-3 rounded-(--radius-v2-xl) border border-border p-4">
                  <p className="text-sm font-semibold text-foreground">
                    {requirements.reuniaoConfeccao ? "Campos adicionais da etapa" : "Campos da próxima etapa"}
                  </p>
                  {visibleCustomFields.map((field) => (
                    <div key={field.field_code} className="space-y-1.5">
                      <Label htmlFor={field.field_code}>
                        {userFacingFieldLabel(field.label, field.field_code)}
                        {field.is_required ? " *" : ""}
                      </Label>
                      <DynamicField
                        field={field}
                        value={requirements.fieldValues[field.field_code]}
                        onChange={updateFieldValue}
                      />
                    </div>
                  ))}
                </div>
              ) : requirements.reuniaoConfeccao ? null : (
                <p className="rounded-(--radius-v2-xl) border border-success-border bg-success-bg p-4 text-sm text-success-text">
                  Todos os requisitos estão atendidos. Confirme para avançar.
                </p>
              )}
            </div>
          ) : null}

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter className="gap-2">
            {blocker?.actionHref ? (
              <Link
                href={blocker.actionHref}
                className={cn(buttonVariants({ variant: "cta" }), "mr-auto")}
                onClick={() => setOpen(false)}
              >
                {actionLabel(blocker.actionHref, blocker.actionKind)}
              </Link>
            ) : null}
            {/* "Recomeçar" só quando há campos preenchidos para descartar. */}
            {temCamposParaPreencher && !avancou && !blocker && !loading && nextStage ? (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto"
                disabled={submitting}
                onClick={() => void requestAdvance(nextStage, { discardDraft: true })}
              >
                Recomeçar
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setOpen(false)}
            >
              Fechar
            </Button>
            {requirements && !blocker && !avancou ? (
              <Button
                type="button"
                variant="cta"
                disabled={loading || submitting}
                aria-busy={submitting || undefined}
                onClick={() => void submit()}
              >
                {submitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <ArrowRight className="size-4" aria-hidden />
                )}
                {submitting ? "Avançando…" : "Confirmar etapa"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
