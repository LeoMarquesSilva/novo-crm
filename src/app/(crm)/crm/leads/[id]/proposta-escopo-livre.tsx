"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleDashed, Loader2, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CrmUserLabel } from "@/components/crm/crm-user-label";
import { DocumentSaveStatus } from "@/components/crm/document-builder-chrome";
import { appUserAreaMatchesScopeKey, normalizePracticeAreaKey } from "@/lib/crm/area-keys-alignment";
import { AreaIconLabel } from "@/lib/crm/area-lucide-icon";
import { getEscopoEntriesForArea, isEscopoAreaComplete } from "@/lib/crm/proposta-escopo-entry";
import {
  parseAreasList,
  parseEscopoJsonWithMeta,
  stringifyEscopoJsonWithMeta,
  syncEscopoToAreas,
} from "@/lib/crm/proposta-escopo-json";
import {
  applyTextoLivreToArea,
  catalogEntriesCount,
  textoLivreDaArea,
  type AreaTextoLivre,
} from "@/lib/crm/proposta-escopo-livre";
import type { ResolvedAppUser } from "@/lib/crm/resolve-app-user-display";
import { formatDateTimeMinutesBr } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";

export type EscopoLivreSolicitacao = {
  areaKey: string;
  concluidoEm: string | null;
  notificadoEm: string | null;
  prazoAte: string | null;
  gestor?: ResolvedAppUser;
  preenchidoPor?: ResolvedAppUser;
  responsaveis: Array<ResolvedAppUser & { id: string }>;
};

type AreaTexto = AreaTextoLivre;

/**
 * Escopo da proposta em texto livre, um cartão por área (proposta por arquivo, 03/12/2026).
 * Grava em `cp_escopo_detalhe_json` (`textoLivre`/`investimentoLivre`) pelo mesmo PATCH do
 * editor antigo: a área com texto conta como preenchida e os avisos aos gestores seguem.
 * Quem tem área no perfil (exceto admin) edita só a própria área, como o servidor exige.
 */
export function PropostaEscopoLivre({
  leadId,
  fieldDefinitionId,
  value,
  areasDisplay,
  viewerRole,
  viewerArea,
  solicitacoes,
  readOnly = false,
}: {
  leadId: string;
  fieldDefinitionId: string | null;
  value: string;
  areasDisplay: string;
  viewerRole: string | null;
  viewerArea: string | null;
  solicitacoes: EscopoLivreSolicitacao[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const areas = useMemo(() => parseAreasList(areasDisplay), [areasDisplay]);
  const [savedJson, setSavedJson] = useState(value);
  const [drafts, setDrafts] = useState<Record<string, AreaTexto>>({});
  const [savingArea, setSavingArea] = useState<string | null>(null);
  const [errorByArea, setErrorByArea] = useState<Record<string, string>>({});
  const [savedAtByArea, setSavedAtByArea] = useState<Record<string, string>>({});

  // Valor novo do servidor (Realtime/refresh): vale para as áreas sem edição local.
  useEffect(() => {
    setSavedJson(value);
  }, [value]);

  const saved = useMemo(() => parseEscopoJsonWithMeta(savedJson), [savedJson]);
  const savedEscopo = useMemo(() => syncEscopoToAreas(saved.escopo, areas), [saved.escopo, areas]);

  const canEditArea = useCallback(
    (area: string) => {
      if (readOnly || !fieldDefinitionId) return false;
      if (viewerRole === "admin") return true;
      if (viewerArea?.trim()) return appUserAreaMatchesScopeKey(viewerArea, area);
      return viewerRole === "comercial";
    },
    [fieldDefinitionId, readOnly, viewerArea, viewerRole],
  );

  function textoAtual(area: string): AreaTexto {
    return drafts[area] ?? textoLivreDaArea(getEscopoEntriesForArea(savedEscopo, area));
  }

  function isDirty(area: string): boolean {
    const draft = drafts[area];
    if (!draft) return false;
    const base = textoLivreDaArea(getEscopoEntriesForArea(savedEscopo, area));
    return draft.textoLivre !== base.textoLivre || draft.investimentoLivre !== base.investimentoLivre;
  }

  function requestForArea(area: string) {
    const canonical = normalizePracticeAreaKey(area);
    return solicitacoes.find((s) => normalizePracticeAreaKey(s.areaKey) === canonical) ?? null;
  }

  async function saveArea(area: string) {
    if (!fieldDefinitionId || savingArea) return;
    const texto = textoAtual(area);
    setSavingArea(area);
    setErrorByArea((current) => ({ ...current, [area]: "" }));
    try {
      // O servidor lê o escopo atual e troca só esta área (não apaga o que outra área salvou).
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/proposta-escopo-livre`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area, textoLivre: texto.textoLivre, investimentoLivre: texto.investimentoLivre }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Não foi possível salvar o escopo da área.");
      const nextEscopo = applyTextoLivreToArea(savedEscopo, area, texto);
      setSavedJson(stringifyEscopoJsonWithMeta(nextEscopo, saved.investimentoDocumento));
      setDrafts((current) => {
        const next = { ...current };
        delete next[area];
        return next;
      });
      setSavedAtByArea((current) => ({ ...current, [area]: new Date().toISOString() }));
      router.refresh();
    } catch (e) {
      setErrorByArea((current) => ({
        ...current,
        [area]: e instanceof Error ? e.message : "Não foi possível salvar o escopo da área.",
      }));
    } finally {
      setSavingArea(null);
    }
  }

  if (areas.length === 0) {
    return (
      <p className="rounded-(--radius-v2-lg) border border-dashed border-border bg-surface-subtle p-4 text-sm text-muted-foreground">
        {readOnly
          ? "Nenhum escopo por área registrado no CRM nesta negociação."
          : "Nenhuma área de escopo foi escolhida para esta proposta. As áreas são marcadas na passagem de Reunião para Elaboração da Proposta."}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {areas.map((area) => {
        const entries = getEscopoEntriesForArea(savedEscopo, area);
        const texto = textoAtual(area);
        const editable = canEditArea(area);
        const dirty = isDirty(area);
        const request = requestForArea(area);
        // Fora de Elaboração da Proposta não há pedido por área carregado: vale o próprio escopo
        // (texto livre ou blocos completos do catálogo, nas propostas feitas antes).
        const filled = Boolean(request?.concluidoEm) || isEscopoAreaComplete(area, entries);
        const catalogCount = catalogEntriesCount(entries);
        const saving = savingArea === area;
        const fieldId = `escopo-livre-${normalizePracticeAreaKey(area).replace(/\W+/g, "-")}`;

        return (
          <section
            key={area}
            aria-labelledby={`${fieldId}-titulo`}
            className="rounded-(--radius-v2-lg) border border-border bg-white"
          >
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div id={`${fieldId}-titulo`} className="min-w-0">
                <AreaIconLabel area={area} size="md" nameClassName="font-semibold text-foreground" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {request?.responsaveis?.length ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {request.responsaveis.slice(0, 3).map((user) => (
                      <CrmUserLabel
                        key={user.id}
                        name={user.fullName}
                        avatarUrl={user.avatarUrl}
                        size="xs"
                        variant="inline"
                      />
                    ))}
                  </div>
                ) : null}
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-(--radius-v2-full) border px-2 py-0.5 text-xs font-semibold",
                    filled
                      ? "border-success-border bg-success-bg text-success-text"
                      : "border-border bg-surface-subtle text-text-secondary-v2",
                  )}
                >
                  {filled ? (
                    <CheckCircle2 className="size-3.5" aria-hidden />
                  ) : (
                    <CircleDashed className="size-3.5" aria-hidden />
                  )}
                  {filled ? "Preenchido" : "Aguardando a área"}
                </span>
              </div>
            </header>

            <div className="space-y-4 px-4 py-4">
              {catalogCount > 0 && editable ? (
                <p className="rounded-(--radius-v2-md) border border-info-border bg-info-bg px-3 py-2 text-xs text-info-text">
                  Esta área já tinha {catalogCount === 1 ? "um bloco" : `${catalogCount} blocos`} pelo catálogo de
                  escopos. Ao salvar, o texto abaixo passa a ser o escopo da área.
                </p>
              ) : null}

              {editable ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${fieldId}-escopo`} className="text-xs font-semibold text-foreground">
                      Escopo dos serviços
                    </Label>
                    <Textarea
                      id={`${fieldId}-escopo`}
                      value={texto.textoLivre}
                      rows={6}
                      disabled={saving}
                      placeholder="O que a área vai fazer: objeto, entregas, limites e o que fica de fora."
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [area]: { ...texto, textoLivre: event.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${fieldId}-honorarios`} className="text-xs font-semibold text-foreground">
                      Honorários / investimento
                    </Label>
                    <Textarea
                      id={`${fieldId}-honorarios`}
                      value={texto.investimentoLivre}
                      rows={3}
                      disabled={saving}
                      placeholder="Ex.: R$ 12.000,00 em 3 parcelas; mensal de R$ 3.500,00; êxito de 10% sobre o valor recuperado."
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [area]: { ...texto, investimentoLivre: event.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {dirty || saving ? (
                        <DocumentSaveStatus saving={saving} dirty={dirty} />
                      ) : request?.preenchidoPor && request.concluidoEm ? (
                        <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                          <CrmUserLabel
                            name={request.preenchidoPor.fullName}
                            avatarUrl={request.preenchidoPor.avatarUrl}
                            size="xs"
                            variant="inline"
                            prefix="Preenchido por"
                            nameClassName="font-medium text-text-secondary-v2"
                          />
                          <span className="tabular-nums">em {formatDateTimeMinutesBr(request.concluidoEm)}</span>
                        </span>
                      ) : savedAtByArea[area] ? (
                        <DocumentSaveStatus saving={false} dirty={false} />
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="gap-2"
                      disabled={!dirty || saving || Boolean(savingArea)}
                      onClick={() => void saveArea(area)}
                    >
                      {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
                      Salvar área
                    </Button>
                  </div>
                  {errorByArea[area] ? (
                    <p role="alert" className="text-xs font-medium text-danger-text">
                      {errorByArea[area]}
                    </p>
                  ) : null}
                </>
              ) : (
                <dl className="space-y-3">
                  <div>
                    <dt className="text-xs font-semibold text-muted-foreground">Escopo dos serviços</dt>
                    <dd className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                      {texto.textoLivre.trim() ||
                        (catalogCount > 0
                          ? `Preenchido pelo catálogo de escopos (${catalogCount} ${catalogCount === 1 ? "bloco" : "blocos"}).`
                          : "Ainda não preenchido.")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted-foreground">Honorários / investimento</dt>
                    <dd className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                      {texto.investimentoLivre.trim() || "—"}
                    </dd>
                  </div>
                  {!readOnly && !editable ? (
                    <p className="text-xs text-muted-foreground">Quem preenche esta área é o gestor dela.</p>
                  ) : null}
                </dl>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
