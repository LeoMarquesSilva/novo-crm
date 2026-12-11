"use client";

import { useMemo, useState, useTransition } from "react";
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Plus,
  Settings2,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CrmSelectContent, CrmSelectItem } from "@/components/crm/crm-select";
import { Switch } from "@/components/ui/switch";
import { ConditionBuilder } from "./condition-builder";
import type { FieldDefinition, FieldCondition } from "./dynamic-form";
import {
  nextAvailableFieldCode,
  normalizeLabelKey,
  slugifyFieldCodeFromLabel,
} from "@/lib/crm/field-code";
import { isInteractionFromBaseUiSelectLayer } from "@/lib/ui/base-ui-select-dialog";
import { userFacingFieldLabel } from "@/lib/crm/user-facing-field-label";

const STAGE_LABELS: Record<string, string> = {
  cadastro_lead: "Cadastro do Lead",
  levantamento_dados: "Levantamento de Dados",
  compilacao: "Compilação",
  revisao: "Revisão",
  due_diligence_finalizada: "Due Diligence Finalizada",
  reuniao: "Reunião",
  confeccao_proposta: "Elaboração da Proposta",
  proposta_enviada: "Proposta Enviada",
  confeccao_contrato: "Elaboração do Contrato",
  contrato_elaborado: "Contrato Elaborado",
  contrato_enviado: "Contrato Enviado",
  contrato_assinado: "Contrato Assinado",
  aguardando_cadastro: "Aguardando Cadastro",
  cadastro_novo_cliente: "Cadastro de Novo Cliente",
  inclusao_faturamento: "Inclusão no Fluxo de Faturamento",
  boas_vindas: "Boas-vindas",
  reuniao_kickoff: "Reunião Kick-off",
};

/** Etapas para um campo novo: "Due Diligence Finalizada" saiu do funil (09/12/2026) e fica só no rótulo. */
const STAGE_OPTIONS: Record<string, string> = Object.fromEntries(
  Object.entries(STAGE_LABELS).filter(([stage]) => stage !== "due_diligence_finalizada"),
);

const NEW_FIELD_FORM_DEFAULTS = {
  label: "",
  field_type: "text",
  /** Alinhado a seeds e `field_values.entity_name` nas APIs de transição. */
  entity_name: "oportunidade",
  stage_code: "",
  is_required: false,
  field_options_raw: "",
  condition: null as FieldCondition,
};

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: "Texto",
  email: "E-mail",
  phone: "Telefone",
  url: "URL",
  number: "Número",
  percent: "Percentual",
  date: "Data",
  date_br: "Data (dd/mm/aaaa)",
  time: "Horário (HH:mm)",
  user: "Utilizador (CRM)",
  select: "Seleção única",
  multiselect: "Múltipla escolha",
  textarea: "Texto longo",
};

/** Labels for Select trigger (Base UI `items`); values stored are keys. */
const ENTITY_NAME_LABELS: Record<string, string> = {
  oportunidade: "Oportunidade",
  clientes: "Clientes",
  contratos: "Contratos",
};

// ─── Field Row ────────────────────────────────────────────────────────────────

interface FieldRowProps {
  field: FieldDefinition;
  onToggle: (id: string, active: boolean) => void;
  onUpdateRequired: (id: string, required: boolean) => void;
  onDelete: (id: string) => void;
}

function FieldRow({
  field,
  onToggle,
  onUpdateRequired,
  onDelete,
}: FieldRowProps) {
  const [isPending, startTransition] = useTransition();

  return (
    <div
      className={`flex items-center gap-3 rounded-(--radius-v2-md) border px-3 py-2.5 transition-all ${
        field.is_active
          ? "border-neutral-200 bg-white"
          : "border-neutral-200 bg-neutral-50 opacity-70"
      }`}
    >
      <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {/* Mostra o rótulo como o usuário vê; o texto gravado (com as siglas do RD) fica no título e na edição. */}
          <span className="truncate text-sm font-medium text-foreground" title={field.label}>
            {userFacingFieldLabel(field.label, field.field_code)}
          </span>
          {field.is_required && (
            <span className="text-xs text-danger-text" title="Obrigatório">
              *
            </span>
          )}
          {field.condition_json && (
            <Badge variant="secondary" className="text-xs">
              condicional
            </Badge>
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <code className="text-xs text-muted-foreground">
            {field.field_code}
          </code>
          <span className="inline-flex rounded-full bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700">
            {FIELD_TYPE_LABELS[field.field_type] ?? field.field_type}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Switch
          checked={field.is_required}
          onCheckedChange={(v) =>
            startTransition(() => onUpdateRequired(field.id, v))
          }
          disabled={isPending}
          title="Obrigatório"
        />

        <button
          type="button"
          onClick={() => startTransition(() => onToggle(field.id, !field.is_active))}
          disabled={isPending}
          title={field.is_active ? "Desativar" : "Ativar"}
          className="text-muted-foreground hover:text-foreground"
        >
          {field.is_active ? (
            <ToggleRight className="h-5 w-5 text-success-text" />
          ) : (
            <ToggleLeft className="h-5 w-5" />
          )}
        </button>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              disabled={isPending}
              title="Excluir"
              className="text-muted-foreground hover:text-danger-text"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir campo?</AlertDialogTitle>
              <AlertDialogDescription>
                O campo <strong className="text-foreground">{userFacingFieldLabel(field.label, field.field_code)}</strong> (
                <code className="text-xs">{field.field_code}</code>) será removido deste funil.
                Esta ação não pode ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() => startTransition(() => onDelete(field.id))}
              >
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

// ─── Stage Section ─────────────────────────────────────────────────────────────

interface StageSectionProps {
  stageCode: string;
  fields: FieldDefinition[];
  onToggle: (id: string, active: boolean) => void;
  onUpdateRequired: (id: string, required: boolean) => void;
  onDelete: (id: string) => void;
}

function StageSection({
  stageCode,
  fields,
  onToggle,
  onUpdateRequired,
  onDelete,
}: StageSectionProps) {
  const [open, setOpen] = useState(true);
  const activeCount = fields.filter((f) => f.is_active).length;

  return (
    <div className="overflow-hidden rounded-(--radius-v2-xl) border border-neutral-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-neutral-50"
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-foreground">
            {STAGE_LABELS[stageCode] ?? stageCode}
          </span>
          <Badge variant="secondary" className="text-xs">
            {activeCount}/{fields.length}
          </Badge>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        )}
      </button>

      {open && (
        <div className="space-y-2 px-4 pb-4">
          {fields.map((f) => (
            <FieldRow
              key={f.id}
              field={f}
              onToggle={onToggle}
              onUpdateRequired={onUpdateRequired}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── New Field Dialog ─────────────────────────────────────────────────────────

interface NewFieldDialogProps {
  pipelineCode: string;
  allFields: FieldDefinition[];
  onCreated: (field: FieldDefinition) => void;
}

function NewFieldDialog({ pipelineCode, allFields, onCreated }: NewFieldDialogProps) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => ({ ...NEW_FIELD_FORM_DEFAULTS }));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setForm({ ...NEW_FIELD_FORM_DEFAULTS });
    setError(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) resetForm();
  }

  const previewFieldCode = useMemo(() => {
    const base = slugifyFieldCodeFromLabel(form.label);
    const codes = allFields
      .filter((f) => (f.entity_name ?? "") === form.entity_name)
      .map((f) => f.field_code);
    return nextAvailableFieldCode(base, codes);
  }, [form.label, form.entity_name, allFields]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const trimmedLabel = form.label.trim();
    if (!trimmedLabel) {
      setError("Informe o nome de exibição do campo.");
      setLoading(false);
      return;
    }

    if (
      allFields.some(
        (f) => normalizeLabelKey(f.label) === normalizeLabelKey(trimmedLabel),
      )
    ) {
      setError("Já existe um campo com este nome de exibição neste funil.");
      setLoading(false);
      return;
    }

    const field_options = form.field_options_raw
      ? form.field_options_raw.split(",").map((s) => s.trim()).filter(Boolean)
      : null;

    const res = await fetch("/api/admin/fields", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: trimmedLabel,
        field_type: form.field_type,
        entity_name: form.entity_name,
        pipeline_code: pipelineCode,
        stage_code: form.stage_code || null,
        is_required: form.is_required,
        field_options,
        condition_json: form.condition,
      }),
    });

    setLoading(false);

    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Erro ao criar campo");
      return;
    }

    const { data } = await res.json();
    onCreated(data);
    setOpen(false);
    resetForm();
  }

  const availableFields = allFields.map((f) => ({
    code: f.field_code,
    label: userFacingFieldLabel(f.label, f.field_code),
  }));

  return (
    <Dialog modal={false} open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="mr-1.5 h-4 w-4" />
          Novo Campo
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[min(90vh,720px)] max-w-lg gap-0 overflow-y-auto p-0"
        onPointerDownOutside={(event) => {
          if (isInteractionFromBaseUiSelectLayer(event)) event.preventDefault();
        }}
      >
        <div className="border-b border-neutral-200 px-6 py-4">
          <DialogHeader className="space-y-1 text-left sm:text-left">
            <DialogTitle>Novo Campo</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              O código técnico é gerado automaticamente a partir do nome de exibição. Não pode
              repetir o mesmo nome neste funil.
            </DialogDescription>
          </DialogHeader>
        </div>

        <form
          id="new-field-form"
          onSubmit={handleSubmit}
          className="space-y-4 px-6 py-4"
        >
          <div className="space-y-3 rounded-(--radius-v2-lg) border border-neutral-200 bg-neutral-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
              Identificação
            </p>
            <div className="space-y-1">
              <Label className="text-xs">Nome de exibição *</Label>
              <Input
                value={form.label}
                onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                placeholder="Ex.: Data da reunião comercial"
                className="text-sm"
                required
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                Código técnico (automático, único por entidade):{" "}
                <code className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-foreground">
                  {form.label.trim() ? previewFieldCode : "—"}
                </code>
              </p>
            </div>
          </div>

          <div className="space-y-3 rounded-(--radius-v2-lg) border border-neutral-200 bg-neutral-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
              Tipo e contexto
            </p>
            <div className="grid gap-3 sm:grid-cols-1 md:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Tipo</Label>
                <Select
                  modal={false}
                  items={FIELD_TYPE_LABELS}
                  value={form.field_type}
                  onValueChange={(v) => setForm((p) => ({ ...p, field_type: v ?? "" }))}
                >
                  <SelectTrigger className="h-9 w-full min-w-0 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <CrmSelectContent>
                    {Object.entries(FIELD_TYPE_LABELS).map(([k, v]) => (
                      <CrmSelectItem key={k} value={k} className="text-xs">
                        {v}
                      </CrmSelectItem>
                    ))}
                  </CrmSelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Entidade</Label>
                <Select
                  modal={false}
                  items={ENTITY_NAME_LABELS}
                  value={form.entity_name}
                  onValueChange={(v) => setForm((p) => ({ ...p, entity_name: v ?? "" }))}
                >
                  <SelectTrigger className="h-9 w-full min-w-0 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <CrmSelectContent>
                    <CrmSelectItem value="oportunidade">Oportunidade</CrmSelectItem>
                    <CrmSelectItem value="clientes">Clientes</CrmSelectItem>
                    <CrmSelectItem value="contratos">Contratos</CrmSelectItem>
                  </CrmSelectContent>
                </Select>
              </div>
              <div className="space-y-1 md:col-span-1">
                <Label className="text-xs">Etapa</Label>
                <Select
                  modal={false}
                  items={STAGE_OPTIONS}
                  value={form.stage_code}
                  onValueChange={(v) => setForm((p) => ({ ...p, stage_code: v ?? "" }))}
                >
                  <SelectTrigger className="h-9 w-full min-w-0 text-sm">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <CrmSelectContent className="max-h-[min(320px,60dvh)]">
                    {Object.entries(STAGE_OPTIONS).map(([k, v]) => (
                      <CrmSelectItem key={k} value={k} className="text-xs">
                        {v}
                      </CrmSelectItem>
                    ))}
                  </CrmSelectContent>
                </Select>
              </div>
            </div>
          </div>

          {(form.field_type === "select" || form.field_type === "multiselect") && (
            <div className="space-y-3 rounded-(--radius-v2-lg) border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
                Opções da lista
              </p>
              <div className="space-y-1">
                <Label className="text-xs">Opções (separadas por vírgula)</Label>
                <Input
                  value={form.field_options_raw}
                  onChange={(e) => setForm((p) => ({ ...p, field_options_raw: e.target.value }))}
                  placeholder="Opção 1, Opção 2, Opção 3"
                  className="text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-(--radius-v2-lg) border border-neutral-200 bg-neutral-50 px-3 py-2.5">
            <Switch
              id="required"
              checked={form.is_required}
              onCheckedChange={(v) => setForm((p) => ({ ...p, is_required: v }))}
            />
            <Label htmlFor="required" className="text-xs">
              Campo obrigatório
            </Label>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Condição de exibição</Label>
            <ConditionBuilder
              value={form.condition}
              onChange={(c) => setForm((p) => ({ ...p, condition: c }))}
              availableFields={availableFields}
            />
          </div>

          {error ? (
            <p className="rounded-(--radius-v2-md) border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </form>

        <DialogFooter className="flex-col gap-2 border-t border-neutral-200 px-6 py-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="new-field-form" disabled={loading}>
            {loading ? "Criando..." : "Criar Campo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── FieldConfigPanel (main) ──────────────────────────────────────────────────

interface FieldConfigPanelProps {
  initialFields: FieldDefinition[];
  pipelineCode: string;
}

export function FieldConfigPanel({ initialFields, pipelineCode }: FieldConfigPanelProps) {
  const [fields, setFields] = useState<FieldDefinition[]>(initialFields);
  const [isPending, startTransition] = useTransition();

  async function patchField(id: string, patch: Partial<FieldDefinition>) {
    const res = await fetch(`/api/admin/fields/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const { data } = await res.json();
      setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...data } : f)));
    }
  }

  function handleToggle(id: string, active: boolean) {
    startTransition(() => { patchField(id, { is_active: active }); });
  }

  function handleUpdateRequired(id: string, required: boolean) {
    startTransition(() => { patchField(id, { is_required: required }); });
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/admin/fields/${id}`, { method: "DELETE" });
    if (res.ok) {
      setFields((prev) => prev.filter((f) => f.id !== id));
    }
  }

  function handleCreated(field: FieldDefinition) {
    setFields((prev) => [...prev, field]);
  }

  // Agrupar por stage
  const byStage = fields.reduce<Record<string, FieldDefinition[]>>((acc, f) => {
    const key = f.stage_code ?? "__transversal";
    if (!acc[key]) acc[key] = [];
    acc[key].push(f);
    return acc;
  }, {});

  const stageOrder = Object.keys(STAGE_LABELS);
  const sortedStages = Object.keys(byStage).sort((a, b) => {
    const ai = stageOrder.indexOf(a);
    const bi = stageOrder.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Settings2 className="h-5 w-5 text-muted-foreground" />
          <span className="text-sm font-semibold text-foreground">
            {fields.length} campos configurados
            {isPending && (
              <span className="ml-2 text-xs text-muted-foreground">Salvando...</span>
            )}
          </span>
        </div>
        <NewFieldDialog
          pipelineCode={pipelineCode}
          allFields={fields}
          onCreated={handleCreated}
        />
      </div>

      <div className="space-y-3">
        {sortedStages.map((stage) => (
          <StageSection
            key={stage}
            stageCode={stage}
            fields={(byStage[stage] ?? []).sort((a, b) => a.sort_order - b.sort_order)}
            onToggle={handleToggle}
            onUpdateRequired={handleUpdateRequired}
            onDelete={handleDelete}
          />
        ))}
      </div>
    </div>
  );
}
