"use client";

import { useCallback, useId, useMemo, useState } from "react";
import { Building2, Loader2, MapPin, Search, Target } from "lucide-react";
import {
  DynamicField,
  evaluateCondition,
  type FieldCondition,
  type FieldDefinition,
} from "@/components/crm/dynamic-form";
import { SectionCard, newLeadModalFieldClass } from "@/components/crm/new-lead-modal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DateInputBr } from "@/components/ui/date-input-br";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CrmSelectContent, CrmSelectItem } from "@/components/crm/crm-select";
import { EscopoDirecionamentoAreaPicker } from "@/components/crm/escopo-direcionamento-area-picker";
import { Select, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PropostaOutrosContratantes } from "@/components/crm/proposta-outros-contratantes";
import { maskCpfCnpj, maskDocument } from "@/lib/crm/br-document-mask";
import { isValidCpfOrCnpj } from "@/lib/crm/rd-migration/documents";
import { trocarPrincipal } from "@/lib/crm/proposta-contratantes";
import { PROPOSAL_SCOPE_OPTIONS } from "@/lib/crm/proposta-scope-options";
import { isEscopoPelasAreasEnabled } from "@/lib/crm/documentos-por-arquivo";
import {
  extractTiposByAreaFromEscopoJson,
  mergeEscopoJsonWithAreaTipos,
  type EscopoTiposByArea,
} from "@/lib/crm/proposta-escopo-direcionamento";
import {
  buildCpQualificacaoText,
  digitsOnly,
  formatCepDisplay,
  parsePropostaEmpresasJson,
  serializePropostaEmpresas,
  type EmpresaIntakeRow,
  type PropostaEmpresasPayload,
} from "@/lib/crm/proposta-empresas";
import { userFacingFieldLabel } from "@/lib/crm/user-facing-field-label";
import { cn } from "@/lib/utils";

export { PROPOSAL_SCOPE_OPTIONS };
export { buildCpQualificacaoText, parsePropostaEmpresasJson };
export type { EmpresaIntakeRow, PropostaEmpresasPayload };

function parseAreasValue(v: string | string[] | undefined): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string" && v.trim()) {
    try {
      const j = JSON.parse(v) as unknown;
      if (Array.isArray(j)) return j.map((x) => String(x).trim()).filter(Boolean);
    } catch {
      /* fallthrough */
    }
    return v
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

interface ConfeccaoReuniaoModalSectionProps {
  /** Primeiro campo do modal (Gestor do contrato — tipo `user` no CRM). */
  gestorField?: FieldDefinition | null;
  empresasIntake: EmpresaIntakeRow[];
  customValues: Record<string, string | string[] | undefined>;
  onFieldChange: (fieldCode: string, value: string | string[]) => void;
  disabled: boolean;
  /** Quem recebe o aviso de escopo em cada área (foto); sem a informação, nada aparece. */
  gestoresPorArea?: Record<string, { nome: string; avatarUrl: string | null }>;
}

export function ConfeccaoReuniaoModalSection({
  gestorField,
  empresasIntake,
  customValues,
  onFieldChange,
  disabled,
  gestoresPorArea,
}: ConfeccaoReuniaoModalSectionProps) {
  /** Escopo e honorários escritos pelas áreas (desligado por padrão desde 09/12/2026). */
  const escopoPelasAreas = isEscopoPelasAreasEnabled();
  const [cepLoading, setCepLoading] = useState(false);
  const [cepError, setCepError] = useState<string | null>(null);
  // Rótulos ligados aos campos (leitor de tela e clique no rótulo): antes o endereço não tinha.
  const enderecoId = useId();
  const idEndereco = (campo: string) => `${enderecoId}-${campo}`;

  const patchField = useCallback(
    (fieldCode: string, value: string | string[]) => {
      if (fieldCode === "cp_cliente_cep") {
        setCepError(null);
      }
      onFieldChange(fieldCode, value);
    },
    [onFieldChange],
  );

  const gestorVisible =
    gestorField != null &&
    evaluateCondition(
      gestorField.condition_json as FieldCondition | null,
      customValues,
    );

  const empresasPayload = useMemo(
    () => parsePropostaEmpresasJson(typeof customValues.cp_proposta_empresas_json === "string" ? customValues.cp_proposta_empresas_json : ""),
    [customValues.cp_proposta_empresas_json],
  );

  const setEmpresasPayload = useCallback(
    (next: PropostaEmpresasPayload) => {
      patchField("cp_proposta_empresas_json", serializePropostaEmpresas(next));
    },
    [patchField],
  );

  const primaryStr =
    empresasIntake.length === 0
      ? "0"
      : String(empresasPayload.primaryIndex > 0 ? empresasPayload.primaryIndex : empresasIntake[0]?.index ?? 1);

  const empresaSelectLabels = useMemo(() => {
    const m: Record<string, string> = {};
    for (const e of empresasIntake) {
      const doc = e.documento ? maskDocument(e.documento, e.tipo_documento) : "";
      m[String(e.index)] = `${e.razao_social || "—"} — ${e.tipo_documento}${doc ? ` ${doc}` : ""}`;
    }
    return m;
  }, [empresasIntake]);

  const empresaPrincipalLabel =
    primaryStr && primaryStr !== "0" ? empresaSelectLabels[primaryStr] ?? "" : "";

  const areasSelected = useMemo(
    () => parseAreasValue(customValues.cp_areas_objeto),
    [customValues.cp_areas_objeto],
  );

  const escopoJsonRaw =
    typeof customValues.cp_escopo_detalhe_json === "string"
      ? customValues.cp_escopo_detalhe_json
      : "";

  const tiposByArea = useMemo(
    () => extractTiposByAreaFromEscopoJson(escopoJsonRaw, areasSelected),
    [escopoJsonRaw, areasSelected],
  );

  const syncAreasAndEscopo = useCallback(
    (nextAreas: string[], nextTiposByArea: EscopoTiposByArea) => {
      const filteredTipos = Object.fromEntries(
        Object.entries(nextTiposByArea).filter(([a]) => nextAreas.includes(a)),
      );
      patchField("cp_areas_objeto", nextAreas);
      patchField(
        "cp_escopo_detalhe_json",
        mergeEscopoJsonWithAreaTipos(escopoJsonRaw, nextAreas, filteredTipos),
      );
    },
    [patchField, escopoJsonRaw],
  );

  const toggleArea = (label: string) => {
    const set = new Set(areasSelected);
    const nextTipos = { ...tiposByArea };
    if (set.has(label)) {
      set.delete(label);
      delete nextTipos[label];
    } else {
      set.add(label);
      if (!nextTipos[label]) nextTipos[label] = [];
    }
    syncAreasAndEscopo([...set], nextTipos);
  };

  const buscarCep = async () => {
    const cep = digitsOnly(
      typeof customValues.cp_cliente_cep === "string" ? customValues.cp_cliente_cep : "",
    );
    if (cep.length !== 8) {
      setCepError(
        "O CEP deve ter exatamente 8 números. Confira se digitou todos os dígitos (ex.: 01310100).",
      );
      return;
    }
    setCepError(null);
    setCepLoading(true);
    try {
      const res = await fetch(`/api/integrations/viacep?cep=${encodeURIComponent(cep)}`);
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: {
          logradouro: string;
          bairro: string;
          localidade: string;
          uf: string;
        };
      };
      if (!res.ok || !json.ok || !json.data) {
        setCepError(
          json.error ??
            "CEP inválido ou não encontrado. Verifique os números ou preencha o endereço manualmente abaixo.",
        );
        return;
      }
      const d = json.data;
      patchField("cp_cliente_logradouro", d.logradouro);
      patchField("cp_cliente_bairro", d.bairro);
      patchField("cp_cliente_cidade", d.localidade);
      patchField("cp_cliente_uf", d.uf);
      setCepError(null);
    } catch {
      setCepError(
        "Não foi possível consultar o CEP. Tente de novo ou preencha logradouro, bairro, cidade e UF manualmente.",
      );
    } finally {
      setCepLoading(false);
    }
  };

  const addExtraRow = () => {
    setEmpresasPayload({
      ...empresasPayload,
      extras: [...empresasPayload.extras, { razao_social: "", documento: "" }],
    });
  };

  const updateExtra = (i: number, key: "razao_social" | "documento", value: string) => {
    const next = empresasPayload.extras.map((row, j) =>
      j === i ? { ...row, [key]: value } : row,
    );
    setEmpresasPayload({ ...empresasPayload, extras: next });
  };

  const removeExtra = (i: number) => {
    setEmpresasPayload({
      ...empresasPayload,
      extras: empresasPayload.extras.filter((_, j) => j !== i),
    });
  };

  return (
    <div className="space-y-5">
      <SectionCard
        icon={Building2}
        title="Contrato e empresas na proposta"
        subtitle={
          gestorField
            ? "Gestor, empresa principal do cadastro e participantes adicionais, alinhados ao fluxo de abertura comercial."
            : "Empresa principal do cadastro e participantes adicionais, alinhados ao fluxo de abertura comercial."
        }
      >
        {gestorVisible && gestorField ? (
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#111827]">
              {userFacingFieldLabel(gestorField.label, gestorField.field_code)}
              {gestorField.is_required ? (
                <span className="text-danger-text" aria-hidden>
                  {" "}
                  *
                </span>
              ) : null}
            </Label>
            <DynamicField
              field={gestorField}
              value={customValues[gestorField.field_code]}
              onChange={patchField}
            />
          </div>
        ) : null}

        <div className="space-y-2">
          <Label className="text-xs font-medium text-[#111827]">Empresa principal na proposta (cadastro)</Label>
          {empresasIntake.length === 0 ? (
            <p className="text-sm leading-relaxed text-[#6b7280]">
              Nenhuma empresa no cadastro inicial. Use &quot;Razão social / CNPJ adicional&quot; abaixo.
            </p>
          ) : (
            <Select
              value={primaryStr}
              disabled={disabled}
              onValueChange={(v) => {
                setEmpresasPayload(trocarPrincipal(empresasPayload, empresasIntake, Number(v)));
              }}
            >
              <SelectTrigger
                className={cn(newLeadModalFieldClass, "!h-12 w-full justify-between font-normal whitespace-normal")}
              >
                <SelectValue placeholder="Selecione">
                  {empresaPrincipalLabel || "Selecione"}
                </SelectValue>
              </SelectTrigger>
              <CrmSelectContent inModal className="max-h-[min(280px,50dvh)]">
                {empresasIntake.map((e) => (
                  <CrmSelectItem key={e.index} value={String(e.index)}>
                    {e.razao_social || "—"} — {e.tipo_documento}{" "}
                    {e.documento ? maskDocument(e.documento, e.tipo_documento) : ""}
                  </CrmSelectItem>
                ))}
              </CrmSelectContent>
            </Select>
          )}
        </div>

        <PropostaOutrosContratantes
          empresas={empresasIntake}
          escolha={empresasPayload}
          onChange={setEmpresasPayload}
          disabled={disabled}
        />

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-medium text-[#111827]">Razão social ou CNPJ adicional</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full border-[#e5e7eb] bg-white text-[#111827]"
              disabled={disabled}
              onClick={addExtraRow}
            >
              Adicionar linha
            </Button>
          </div>
          {empresasPayload.extras.map((row, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="space-y-1">
                <Label className="text-xs text-[#6b7280]">Razão social</Label>
                <Input
                  value={row.razao_social}
                  disabled={disabled}
                  onChange={(e) => updateExtra(i, "razao_social", e.target.value)}
                  className={newLeadModalFieldClass}
                  placeholder="Razão social"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-[#6b7280]">CNPJ / CPF</Label>
                <Input
                  value={row.documento}
                  disabled={disabled}
                  inputMode="numeric"
                  aria-invalid={
                    ([11, 14].includes(row.documento.replace(/\D/g, "").length) && !isValidCpfOrCnpj(row.documento)) ||
                    undefined
                  }
                  onChange={(e) => updateExtra(i, "documento", maskCpfCnpj(e.target.value))}
                  className={newLeadModalFieldClass}
                  placeholder="CPF ou CNPJ"
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="justify-self-end text-[#6b7280]"
                disabled={disabled}
                onClick={() => removeExtra(i)}
              >
                Remover
              </Button>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon={MapPin}
        title="Endereço do cliente"
        subtitle="Vai na qualificação do cliente na proposta e no contrato. CEP e número são obrigatórios: o CEP preenche rua, bairro, cidade e UF."
      >
        <div className="space-y-2">
          <Label htmlFor={idEndereco("cep")} className="text-xs font-medium text-[#111827]">
            CEP do cliente *
          </Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id={idEndereco("cep")}
              required
              aria-required
              value={formatCepDisplay(
                typeof customValues.cp_cliente_cep === "string" ? customValues.cp_cliente_cep : "",
              )}
              disabled={disabled}
              onChange={(e) =>
                patchField("cp_cliente_cep", digitsOnly(e.target.value).slice(0, 8))
              }
              className={cn(newLeadModalFieldClass, "max-w-[11rem]")}
              inputMode="numeric"
              placeholder="00000-000"
              maxLength={9}
            />
            <Button
              type="button"
              variant="secondary"
              className="rounded-full"
              disabled={disabled || cepLoading}
              onClick={() => void buscarCep()}
            >
              {cepLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span className="ml-1.5">Buscar</span>
            </Button>
          </div>
          {cepError ? (
            <Alert variant="destructive" className="border-danger-border" role="alert">
              <AlertTitle className="text-sm">CEP</AlertTitle>
              <AlertDescription className="text-sm">{cepError}</AlertDescription>
            </Alert>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor={idEndereco("logradouro")} className="text-xs font-medium text-[#111827]">Logradouro</Label>
            <Input
              id={idEndereco("logradouro")}
              value={typeof customValues.cp_cliente_logradouro === "string" ? customValues.cp_cliente_logradouro : ""}
              disabled={disabled}
              onChange={(e) => patchField("cp_cliente_logradouro", e.target.value)}
              className={newLeadModalFieldClass}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={idEndereco("numero")} className="text-xs font-medium text-[#111827]">Número *</Label>
            <Input
              id={idEndereco("numero")}
              required
              aria-required
              value={typeof customValues.cp_cliente_numero === "string" ? customValues.cp_cliente_numero : ""}
              disabled={disabled}
              onChange={(e) => patchField("cp_cliente_numero", e.target.value)}
              className={newLeadModalFieldClass}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={idEndereco("complemento")} className="text-xs font-medium text-[#111827]">Complemento</Label>
            <Input
              id={idEndereco("complemento")}
              value={typeof customValues.cp_cliente_complemento === "string" ? customValues.cp_cliente_complemento : ""}
              disabled={disabled}
              onChange={(e) => patchField("cp_cliente_complemento", e.target.value)}
              className={newLeadModalFieldClass}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={idEndereco("bairro")} className="text-xs font-medium text-[#111827]">Bairro</Label>
            <Input
              id={idEndereco("bairro")}
              value={typeof customValues.cp_cliente_bairro === "string" ? customValues.cp_cliente_bairro : ""}
              disabled={disabled}
              onChange={(e) => patchField("cp_cliente_bairro", e.target.value)}
              className={newLeadModalFieldClass}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={idEndereco("cidade")} className="text-xs font-medium text-[#111827]">Cidade</Label>
            <Input
              id={idEndereco("cidade")}
              autoComplete="address-level2"
              value={typeof customValues.cp_cliente_cidade === "string" ? customValues.cp_cliente_cidade : ""}
              disabled={disabled}
              onChange={(e) => patchField("cp_cliente_cidade", e.target.value)}
              className={newLeadModalFieldClass}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={idEndereco("uf")} className="text-xs font-medium text-[#111827]">UF</Label>
            <Input
              id={idEndereco("uf")}
              autoComplete="address-level1"
              value={typeof customValues.cp_cliente_uf === "string" ? customValues.cp_cliente_uf : ""}
              disabled={disabled}
              onChange={(e) => patchField("cp_cliente_uf", e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 2))}
              className={newLeadModalFieldClass}
              maxLength={2}
            />
          </div>
        </div>
      </SectionCard>

      <SectionCard
        icon={Target}
        title={escopoPelasAreas ? "Áreas e prazo" : "Áreas da proposta"}
        subtitle={
          escopoPelasAreas
            ? "Marque as áreas que participam da proposta e a data limite para cada uma escrever a sua parte."
            : "Marque as áreas que entram na proposta."
        }
      >
        {/* Só as áreas (09/12/2026, a pedido do usuário): sem os tipos de escopo do catálogo, em nenhum
            modo. Com o escopo pelas áreas desligado (padrão), ninguém é avisado: o responsável combina o
            escopo com as áreas por fora, anexa a proposta e a IA lê os dados. */}
        <div className="space-y-2">
          <Label className="text-xs font-medium text-[#111827]">Áreas da proposta *</Label>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {escopoPelasAreas
              ? "O gestor de cada área marcada recebe o aviso e escreve o escopo e os honorários na aba Proposta."
              : "O escopo e os honorários vêm da proposta que você anexar na próxima etapa: a IA lê o arquivo e preenche os dados do contrato."}
          </p>
          <div className="space-y-3">
            {PROPOSAL_SCOPE_OPTIONS.map((opt) => (
              <EscopoDirecionamentoAreaPicker
                key={opt}
                area={opt}
                selected={areasSelected.includes(opt)}
                tipos={[]}
                tipoIds={[]}
                disabled={disabled}
                semTipos
                gestor={escopoPelasAreas && gestoresPorArea ? (gestoresPorArea[opt] ?? null) : undefined}
                onToggleArea={() => toggleArea(opt)}
                onTipoIdsChange={() => undefined}
              />
            ))}
          </div>
        </div>

        {escopoPelasAreas ? (
          <div className="space-y-1.5">
          <Label htmlFor={idEndereco("prazo-escopo")} className="text-xs font-medium text-[#111827]">
            Data limite de preenchimento *
          </Label>
          <DateInputBr
            id={idEndereco("prazo-escopo")}
            value={typeof customValues.cp_prazo_entrega === "string" ? customValues.cp_prazo_entrega : ""}
            onChange={(ymd) => patchField("cp_prazo_entrega", ymd)}
            disabled={disabled}
            className={newLeadModalFieldClass}
            aria-describedby={idEndereco("prazo-escopo-dica")}
          />
          <p id={idEndereco("prazo-escopo-dica")} className="text-xs text-muted-foreground">
            É o prazo que cada área recebe no aviso para escrever o escopo (até as 23:59 desse dia).
          </p>
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}
