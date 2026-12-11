"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Send, Signature, TriangleAlert, X } from "lucide-react";

import {
  avisarPosicoesGravadas,
  pinsDasPosicoes,
  PosicoesEditor,
  PosicoesResumo,
  posicoesDosPins,
  type PinNoEditor,
  type SignatarioNoEditor,
} from "@/components/crm/contracts/posicoes-editor";
import { CrmSelectContent, CrmSelectItem } from "@/components/crm/crm-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { Select, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { PosicoesView } from "@/lib/crm/contrato-posicoes/posicoes-server";
import { dialogSelectOutsideHandlers } from "@/lib/ui/base-ui-select-dialog";
import { cn } from "@/lib/utils";

type FirmSignerOption = {
  key: string;
  name: string;
  oab: string;
  defaultEmail: string;
  emailOptions: string[];
};

type ClientSuggestion = { name: string; email: string; foreign: "0" | "1"; source: string };

type SendReadiness = {
  stage: string;
  reviewApproved: boolean;
  pending: string[];
  canSend: boolean;
  blockReason: string | null;
  isResend: boolean;
};

type CurrentDocument = {
  uuid: string;
  pending: boolean;
  finalized: boolean;
  signed: number;
  total: number;
} | null;

type ClientRow = { id: string; name: string; email: string; foreign: "0" | "1" };
type FirmRow = { key: string; include: boolean; email: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function rowId(): string {
  return `c-${Math.random().toString(36).slice(2, 9)}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

async function buscarPosicoes(leadId: string): Promise<PosicoesView | null> {
  try {
    const res = await fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/contrato/posicoes`, { cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; data?: PosicoesView } | null;
    return res.ok && body?.ok ? (body.data ?? null) : null;
  } catch {
    return null;
  }
}

/** Posições gravadas ligadas aos signatários da tela: sócio pelo sócio, cliente pela linha. */
function pinsNaTela(view: PosicoesView, socios: FirmSignerOption[], linhas: ClientRow[]): PinNoEditor[] {
  return pinsDasPosicoes(view.gravadas?.pins ?? [], (email) => {
    const socio = socios.find((o) => o.key === email || o.emailOptions.includes(email));
    if (socio) return `socio:${socio.key}`;
    return linhas.find((r) => r.email.trim().toLowerCase() === email)?.id ?? `fora:${email}`;
  });
}

function saoDeOutraVersao(view: PosicoesView): boolean {
  return Boolean(view.gravadas?.pins.length && view.arquivo && view.gravadas.versionId !== view.arquivo.versionId);
}

/**
 * Envio do contrato para assinatura (D4Sign): sócios já preenchidos (com escolha do
 * e-mail), signatários do cliente sugeridos a partir do lead e o lugar de cada rubrica e
 * assinatura marcado sobre o PDF. Ao enviar, o lead vai para Contrato Enviado; quando todos
 * assinam, segue sozinho para Contrato Assinado.
 */
export function SendContractSignatureDialog({
  open,
  onOpenChange,
  leadId,
  leadName,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string;
  leadName?: string | null;
  onSent: (result: { documentUuid: string; linkContrato: string | null }) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<SendReadiness | null>(null);
  const [currentDocument, setCurrentDocument] = useState<CurrentDocument>(null);
  const [firmOptions, setFirmOptions] = useState<FirmSignerOption[]>([]);
  const [firmRows, setFirmRows] = useState<FirmRow[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [message, setMessage] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [posicoesView, setPosicoesView] = useState<PosicoesView | null>(null);
  const [posicoesError, setPosicoesError] = useState<string | null>(null);
  const [pins, setPins] = useState<PinNoEditor[]>([]);
  /** Posições gravadas em outra versão do arquivo: precisam ser conferidas antes de valer. */
  const [pinsDeOutraVersao, setPinsDeOutraVersao] = useState(false);
  /** Preenchido enquanto as páginas estão abertas: o estado anterior, para o Cancelar. */
  const [pinsAntes, setPinsAntes] = useState<PinNoEditor[] | null>(null);
  const [savingPins, setSavingPins] = useState(false);
  const [editorPronto, setEditorPronto] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setSendError(null);
    setConfirmCancel(false);
    setPosicoesView(null);
    setPosicoesError(null);
    setPins([]);
    setPinsDeOutraVersao(false);
    setPinsAntes(null);
    void (async () => {
      try {
        const [res, posicoes] = await Promise.all([
          fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/contrato/send-d4sign`, { cache: "no-store" }),
          buscarPosicoes(leadId),
        ]);
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          readiness?: SendReadiness;
          currentDocument?: CurrentDocument;
          firmSigners?: FirmSignerOption[];
          clientSuggestions?: ClientSuggestion[];
        } | null;
        if (!active) return;
        if (!res.ok || !json?.ok || !json.readiness) {
          setLoadError(json?.error ?? "Não foi possível preparar o envio.");
          return;
        }
        setReadiness(json.readiness);
        setCurrentDocument(json.currentDocument ?? null);
        const options = json.firmSigners ?? [];
        setFirmOptions(options);
        setFirmRows(options.map((o) => ({ key: o.key, include: true, email: o.defaultEmail })));
        const suggestions = json.clientSuggestions ?? [];
        const rows: ClientRow[] =
          suggestions.length > 0
            ? suggestions.map((s) => ({ id: rowId(), name: s.name, email: s.email, foreign: s.foreign }))
            : [{ id: rowId(), name: "", email: "", foreign: "0" }];
        setClients(rows);
        if (!posicoes) {
          setPosicoesError(
            "Não foi possível carregar as posições de assinatura. Se houver posições gravadas, elas vão no envio.",
          );
          return;
        }
        setPosicoesView(posicoes);
        setPins(pinsNaTela(posicoes, options, rows));
        setPinsDeOutraVersao(saoDeOutraVersao(posicoes));
      } catch {
        if (active) setLoadError("Não foi possível preparar o envio.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, leadId]);

  const needsCancelConfirmation = Boolean(currentDocument?.pending);

  function updateClient(id: string, patch: Partial<ClientRow>) {
    setClients((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  const arquivo = posicoesView?.arquivo ?? null;
  const signatarios: SignatarioNoEditor[] = [
    ...firmOptions.map((o, ordem) => ({
      id: `socio:${o.key}`,
      nome: o.name,
      legenda: "Contratada · sócio",
      avatarUrl: posicoesView?.signatarios.find((s) => s.email === o.key)?.avatarUrl ?? null,
      ordem,
    })),
    ...clients.map((c, i) => ({
      id: c.id,
      nome: c.name.trim() || c.email.trim(),
      legenda: "Contratante · cliente",
      avatarUrl: null,
      ordem: firmOptions.length + i,
    })),
  ].filter((s) =>
    s.id.startsWith("socio:")
      ? firmRows.find((r) => `socio:${r.key}` === s.id)?.include
      : EMAIL_RE.test(clients.find((c) => c.id === s.id)?.email.trim() ?? ""),
  );
  const idsQueAssinam = new Set(signatarios.map((s) => s.id));
  const pinsDoEnvio = pins.filter((p) => idsQueAssinam.has(p.signatarioId));
  /** Sócio desmarcado: as posições dele ficam de fora, com aviso na tela. */
  const sociosFora = firmOptions.filter(
    (o) => !idsQueAssinam.has(`socio:${o.key}`) && pins.some((p) => p.signatarioId === `socio:${o.key}`),
  );
  /** De alguém do cliente que não está na lista (removido, sem e-mail ou marcado para outro e-mail). */
  const pinsSemDono = pins.filter((p) => !p.signatarioId.startsWith("socio:") && !idsQueAssinam.has(p.signatarioId));
  const emailsSemDono = [
    ...new Set(pinsSemDono.filter((p) => p.signatarioId.startsWith("fora:")).map((p) => p.signatarioId.slice(5))),
  ];
  const semAssinatura = signatarios.filter(
    (s) => !pinsDoEnvio.some((p) => p.signatarioId === s.id && p.tipo === "assinatura"),
  );

  function emailDoSignatario(id: string): string | null {
    if (id.startsWith("socio:")) return id.slice(6);
    if (id.startsWith("fora:")) return id.slice(5);
    const email = clients.find((r) => r.id === id)?.email.trim().toLowerCase();
    return email && EMAIL_RE.test(email) ? email : null;
  }

  /** Pin de linha sem e-mail válido (ou removida) não tem como ser gravado: salvar o apagaria. */
  const temPinSemEmail = pins.some((p) => !emailDoSignatario(p.signatarioId));

  async function recarregarPosicoes() {
    const view = await buscarPosicoes(leadId);
    if (!view) return;
    setPosicoesView(view);
    setPins(pinsNaTela(view, firmOptions, clients));
    setPinsDeOutraVersao(saoDeOutraVersao(view));
  }

  async function gravarPins(next: PinNoEditor[]): Promise<boolean> {
    if (!arquivo) return false;
    setSavingPins(true);
    setSendError(null);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/contrato/posicoes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId: arquivo.versionId, pins: posicoesDosPins(next, emailDoSignatario) }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        code?: string;
        gravadas?: PosicoesView["gravadas"];
      } | null;
      if (!res.ok || !json?.ok) {
        // O arquivo mudou: carrega o novo, mantendo as posições da tela para conferir.
        if (json?.code === "POSICOES_DESATUALIZADAS") {
          const view = await buscarPosicoes(leadId);
          if (view) setPosicoesView(view);
          setSendError("O arquivo do contrato mudou. Confira as posições no arquivo novo e salve de novo.");
          return false;
        }
        setSendError(json?.error ?? "Não foi possível salvar as posições.");
        return false;
      }
      setPosicoesView((view) => (view ? { ...view, gravadas: json.gravadas ?? null } : view));
      avisarPosicoesGravadas(leadId);
      return true;
    } catch {
      setSendError("Erro de conexão ao salvar as posições. Tente de novo.");
      return false;
    } finally {
      setSavingPins(false);
    }
  }

  async function salvarPosicoes() {
    if (!(await gravarPins(pins))) return;
    setPinsDeOutraVersao(false);
    setPinsAntes(null);
  }

  async function descartarPosicoesAntigas() {
    if (!(await gravarPins([]))) return;
    setPins([]);
    setPinsDeOutraVersao(false);
  }

  /** Posições marcadas para um e-mail que não veio nas sugestões: entra na lista de quem assina. */
  function incluirComoSignatario(email: string) {
    const vazia = clients.find((r) => !r.email.trim());
    const id = vazia?.id ?? rowId();
    setClients((prev) =>
      vazia ? prev.map((r) => (r.id === id ? { ...r, email } : r)) : [...prev, { id, name: "", email, foreign: "0" }],
    );
    setPins((prev) => prev.map((p) => (p.signatarioId === `fora:${email}` ? { ...p, signatarioId: id } : p)));
  }

  function validate(): string | null {
    const filled = clients.filter((r) => r.email.trim());
    if (filled.length === 0) return "Informe pelo menos um e-mail de quem assina pelo cliente.";
    const invalid = filled.find((r) => !EMAIL_RE.test(r.email.trim()));
    if (invalid) return `E-mail inválido: ${invalid.email}`;
    const emails = filled.map((r) => r.email.trim().toLowerCase());
    if (new Set(emails).size !== emails.length) return "Há e-mails repetidos entre os signatários do cliente.";
    if (pinsDeOutraVersao) {
      return "As posições foram marcadas em outra versão do arquivo: confira ou descarte antes de enviar.";
    }
    if (pinsSemDono.length > 0) return "Há posições marcadas para quem não está na lista de signatários.";
    if (needsCancelConfirmation && !confirmCancel) return "Confirme o cancelamento do envio atual para reenviar.";
    return null;
  }

  async function handleSend() {
    const problem = validate();
    if (problem) {
      setSendError(problem);
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/contrato/send-d4sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signers: clients
            .filter((r) => r.email.trim())
            .map((r) => ({
              email: r.email.trim(),
              foreign: r.foreign,
              role: "CONTRATANTE",
              ...(r.name.trim() ? { name: r.name.trim() } : {}),
            })),
          firmSigners: firmRows.filter((r) => r.include).map((r) => ({ email: r.email })),
          expectedStage: readiness?.stage,
          ...(needsCancelConfirmation ? { resend: { confirmCancelPrevious: true } } : {}),
          message: message.trim() || undefined,
          // Sem isto (posições não carregadas), o servidor usa as gravadas.
          ...(arquivo
            ? {
                posicoes: {
                  versionId: arquivo.versionId,
                  pins: posicoesDosPins(pinsDoEnvio, emailDoSignatario),
                  vistasEm: posicoesView?.gravadas?.gravadoEm ?? null,
                },
              }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        code?: string;
        documentUuid?: string;
        linkContrato?: string | null;
      } | null;
      if (!res.ok || !json?.ok) {
        // Alguém mexeu nas posições ou no arquivo: mostra como estão agora antes de tentar de novo.
        if (json?.code === "POSICOES_MUDARAM" || json?.code === "POSICOES_DESATUALIZADAS") {
          await recarregarPosicoes();
        }
        setSendError(json?.error ?? `Erro ${res.status} ao enviar.`);
        return;
      }
      // As posições salvas passam a ser as que saíram: o e-mail de quem assina pode ter sido trocado
      // aqui, e um reenvio precisa achá-las na pessoa certa.
      if (arquivo && pins.length > 0) await gravarPins(pins);
      onSent({ documentUuid: json.documentUuid ?? "", linkContrato: json.linkContrato ?? null });
      onOpenChange(false);
    } catch {
      setSendError("Erro de conexão ao enviar. Tente novamente.");
    } finally {
      setSending(false);
    }
  }

  const blocked = readiness ? !readiness.canSend : true;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (sending || savingPins) return;
        // Com as páginas abertas, fechar volta ao envio; com alterações, só os botões do rodapé.
        if (!next && pinsAntes) {
          if (pins === pinsAntes) setPinsAntes(null);
          return;
        }
        onOpenChange(next);
      }}
      modal={false}
    >
      <DialogContent
        className={cn(
          pinsAntes
            ? "flex h-[92dvh] w-[calc(100%-1rem)] flex-col gap-3 p-4 sm:max-w-5xl sm:p-5"
            : "max-h-[90dvh] overflow-y-auto sm:max-w-2xl",
        )}
        {...dialogSelectOutsideHandlers()}
      >
        {pinsAntes && arquivo ? (
          <>
            <DialogHeader>
              <DialogTitle>Onde cada um assina</DialogTitle>
              <DialogDescription>
                {leadName ? `${leadName} · ` : ""}Versão {arquivo.versionNumber} do contrato. Nada é enviado agora.
              </DialogDescription>
            </DialogHeader>
            <PosicoesEditor
              leadId={leadId}
              versionId={arquivo.versionId}
              signatarios={signatarios}
              pins={pins}
              onChange={setPins}
              onProntoParaSalvar={setEditorPronto}
            />
            {sendError ? (
              <p className="text-v2-body-sm text-danger-text" role="alert">
                {sendError}
              </p>
            ) : null}
            <DialogFooter className="flex-row justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={savingPins}
                onClick={() => {
                  setPins(pinsAntes);
                  setPinsAntes(null);
                  setSendError(null);
                }}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                className="gap-2"
                disabled={savingPins || !editorPronto}
                onClick={() => void salvarPosicoes()}
              >
                {savingPins ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Salvar e voltar ao envio
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
        <DialogHeader>
          <DialogTitle>{readiness?.isResend ? "Reenviar contrato para assinatura" : "Enviar contrato para assinatura"}</DialogTitle>
          <DialogDescription>
            {leadName ? `${leadName} · ` : ""}O lead vai para Contrato Enviado. Quando todos assinarem, segue sozinho
            para Contrato Assinado e o pós-venda começa.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-v2-body-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Preparando o envio…
          </div>
        ) : loadError ? (
          <Alert variant="destructive">
            <AlertTitle>Não foi possível abrir o envio</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-5">
            {readiness?.blockReason ? (
              <Alert variant="destructive">
                <TriangleAlert className="size-4" aria-hidden />
                <AlertTitle>Envio bloqueado</AlertTitle>
                <AlertDescription>{readiness.blockReason}</AlertDescription>
              </Alert>
            ) : null}

            <section className="space-y-2.5">
              <div>
                <p className="text-v2-body-sm-medium text-foreground">Contratada · sócios</p>
                <p className="text-v2-caption text-muted-foreground">
                  Já preenchidos. Escolha o e-mail de cada sócio ou desmarque quem não assina.
                </p>
              </div>
              <ul className="space-y-2">
                {firmOptions.map((option) => {
                  const row = firmRows.find((r) => r.key === option.key);
                  if (!row) return null;
                  return (
                    <li
                      key={option.key}
                      className="flex flex-wrap items-center gap-3 rounded-(--radius-v2-md) border border-neutral-200 bg-white px-3 py-2.5"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-(--radius-v2-full) bg-interactive-50 text-v2-caption-medium text-interactive-700">
                        {initials(option.name)}
                      </span>
                      <div className="min-w-[160px] flex-1">
                        <p className="truncate text-v2-body-sm-medium text-foreground">{option.name}</p>
                        {option.oab ? <p className="text-v2-caption text-muted-foreground">{option.oab}</p> : null}
                      </div>
                      <Select
                        value={row.email}
                        onValueChange={(value) =>
                          setFirmRows((prev) =>
                            prev.map((r) => (r.key === option.key && value ? { ...r, email: String(value) } : r)),
                          )
                        }
                        disabled={!row.include || sending}
                      >
                        <SelectTrigger size="sm" className="w-full sm:w-[260px]">
                          <span className="truncate">{row.email}</span>
                        </SelectTrigger>
                        <CrmSelectContent inModal>
                          {option.emailOptions.map((email) => (
                            <CrmSelectItem key={email} value={email}>
                              {email}
                            </CrmSelectItem>
                          ))}
                        </CrmSelectContent>
                      </Select>
                      <label className="flex items-center gap-2 text-v2-caption text-muted-foreground">
                        <Switch
                          checked={row.include}
                          disabled={sending}
                          onCheckedChange={(checked) =>
                            setFirmRows((prev) =>
                              prev.map((r) => (r.key === option.key ? { ...r, include: Boolean(checked) } : r)),
                            )
                          }
                          aria-label={`Incluir ${option.name}`}
                        />
                        Incluir
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="space-y-2.5">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-v2-body-sm-medium text-foreground">Contratante · cliente</p>
                  <p className="text-v2-caption text-muted-foreground">
                    E-mails de quem assina pelo cliente. Sugeridos a partir do lead; confira antes de enviar.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sending}
                  onClick={() => setClients((prev) => [...prev, { id: rowId(), name: "", email: "", foreign: "0" }])}
                >
                  <Plus className="size-3.5" aria-hidden />
                  Adicionar
                </Button>
              </div>
              <div className="space-y-2">
                {clients.map((row, index) => (
                  <div
                    key={row.id}
                    className="grid gap-2 rounded-(--radius-v2-md) border border-neutral-200 bg-white p-3 sm:grid-cols-[1fr_1.2fr_120px_auto] sm:items-center"
                  >
                    <Input
                      value={row.name}
                      onChange={(e) => updateClient(row.id, { name: e.target.value })}
                      placeholder={`Nome do signatário ${index + 1}`}
                      disabled={sending}
                      aria-label={`Nome do signatário ${index + 1}`}
                    />
                    <Input
                      type="email"
                      value={row.email}
                      onChange={(e) => updateClient(row.id, { email: e.target.value })}
                      placeholder="email@cliente.com.br"
                      disabled={sending}
                      aria-label={`E-mail do signatário ${index + 1}`}
                    />
                    <Select
                      value={row.foreign}
                      onValueChange={(value) => {
                        if (value === "0" || value === "1") updateClient(row.id, { foreign: value });
                      }}
                      disabled={sending}
                    >
                      <SelectTrigger size="sm">
                        <span>{row.foreign === "0" ? "CPF BR" : "Sem CPF"}</span>
                      </SelectTrigger>
                      <CrmSelectContent inModal>
                        <CrmSelectItem value="0">CPF brasileiro</CrmSelectItem>
                        <CrmSelectItem value="1">Sem CPF / estrangeiro</CrmSelectItem>
                      </CrmSelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={sending || clients.length <= 1}
                      onClick={() => setClients((prev) => prev.filter((r) => r.id !== row.id))}
                      aria-label={`Remover signatário ${index + 1}`}
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  </div>
                ))}
              </div>
              {!arquivo && clients.filter((r) => r.email.trim()).length > 1 ? (
                <p className="text-v2-caption text-muted-foreground">
                  Com mais de um signatário do cliente, a posição de assinatura marcada no contrato vale só para o
                  primeiro; os demais assinam onde a D4Sign indicar.
                </p>
              ) : null}
            </section>

            {posicoesError ? (
              <p className="flex items-start gap-2 rounded-(--radius-v2-md) border border-warning-border bg-warning-bg px-3 py-2 text-v2-caption text-warning-text">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {posicoesError}
              </p>
            ) : null}

            {arquivo ? (
              <section className="space-y-2.5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-v2-body-sm-medium text-foreground">Onde cada um assina</p>
                    <p className="text-v2-caption text-muted-foreground">
                      Escolha nas páginas do contrato o lugar da rubrica e da assinatura.
                    </p>
                  </div>
                  {arquivo.pdf ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      disabled={sending || savingPins || signatarios.length === 0 || temPinSemEmail}
                      title={temPinSemEmail ? "Corrija o e-mail ou apague as posições de quem ficou sem ele." : undefined}
                      onClick={() => {
                        setSendError(null);
                        setEditorPronto(false);
                        setPinsAntes(pins);
                      }}
                    >
                      <Signature className="size-3.5" aria-hidden />
                      {pins.length > 0 ? "Ajustar posições" : "Marcar no contrato"}
                    </Button>
                  ) : null}
                </div>

                {pinsDeOutraVersao ? (
                  <div className="space-y-2 rounded-(--radius-v2-md) border border-warning-border bg-warning-bg px-3 py-2.5 text-v2-caption text-warning-text">
                    <p>
                      O arquivo mudou depois que as posições foram marcadas.{" "}
                      {arquivo.pdf ? "Confira no arquivo atual e salve, ou descarte." : "Descarte para enviar sem elas."}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={sending || savingPins}
                      onClick={() => void descartarPosicoesAntigas()}
                    >
                      Descartar posições
                    </Button>
                  </div>
                ) : !arquivo.pdf ? (
                  <p className="rounded-(--radius-v2-md) border border-info-border bg-info-bg px-3 py-2.5 text-v2-caption text-info-text">
                    O contrato anexado é um Word. Para escolher o lugar das assinaturas, anexe o PDF na aba Contrato. Se
                    enviar assim, a D4Sign reúne as assinaturas na folha que ela acrescenta no fim.
                  </p>
                ) : pins.length === 0 ? (
                  <p className="rounded-(--radius-v2-md) border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5 text-v2-caption text-muted-foreground">
                    Nada marcado. Se enviar assim, a D4Sign reúne as assinaturas na folha que ela acrescenta no fim.
                  </p>
                ) : (
                  <div className="rounded-(--radius-v2-md) border border-neutral-200 bg-white px-3 py-2.5">
                    <PosicoesResumo signatarios={signatarios} pins={pinsDoEnvio} />
                    {pinsDoEnvio.length > 0 && semAssinatura.length > 0 ? (
                      <p className="mt-2 text-v2-caption text-warning-text">
                        Sem lugar de assinatura marcado: {semAssinatura.map((s) => s.nome).join(", ")}.
                      </p>
                    ) : null}
                  </div>
                )}

                {sociosFora.length > 0 ? (
                  <p className="text-v2-caption text-warning-text">
                    Ficam de fora as posições de quem foi desmarcado: {sociosFora.map((s) => s.name).join(", ")}.
                  </p>
                ) : null}

                {!pinsDeOutraVersao && pinsSemDono.length > 0 ? (
                  <div className="space-y-2 rounded-(--radius-v2-md) border border-warning-border bg-warning-bg px-3 py-2.5 text-v2-caption text-warning-text">
                    <p>
                      Há {pinsSemDono.length === 1 ? "1 posição marcada" : `${pinsSemDono.length} posições marcadas`} para
                      quem não está na lista de signatários
                      {emailsSemDono.length > 0 ? `: ${emailsSemDono.join(", ")}` : ""}.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {emailsSemDono.map((email) => (
                        <Button
                          key={email}
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={sending}
                          onClick={() => incluirComoSignatario(email)}
                        >
                          Incluir {email}
                        </Button>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={sending}
                        onClick={() => setPins((prev) => prev.filter((p) => !pinsSemDono.some((s) => s.uid === p.uid)))}
                      >
                        Apagar essas posições
                      </Button>
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="send-contract-message">Mensagem no e-mail da D4Sign (opcional)</Label>
              <Input
                id="send-contract-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={500}
                disabled={sending}
              />
            </div>

            {needsCancelConfirmation && currentDocument ? (
              <Alert className="border-warning-border bg-warning-bg text-warning-text">
                <TriangleAlert className="size-4" aria-hidden />
                <AlertTitle>Já existe um envio em andamento</AlertTitle>
                <AlertDescription>
                  <p>
                    {currentDocument.signed} de {currentDocument.total} já assinaram. Reenviar cancela o documento atual
                    na D4Sign e as assinaturas feitas nele são perdidas.
                  </p>
                  <label className="mt-2 flex items-center gap-2 font-medium">
                    <Switch checked={confirmCancel} onCheckedChange={(c) => setConfirmCancel(Boolean(c))} />
                    Cancelar o envio atual e reenviar
                  </label>
                </AlertDescription>
              </Alert>
            ) : null}

            {sendError ? (
              <p className="text-v2-body-sm text-danger-text" role="alert">
                {sendError}
              </p>
            ) : null}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={sending} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={loading || Boolean(loadError) || blocked || sending || savingPins}
            onClick={() => void handleSend()}
            className={cn("gap-2")}
          >
            {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
            {sending ? "Gerando e enviando…" : readiness?.isResend ? "Reenviar para assinatura" : "Enviar para assinatura"}
          </Button>
        </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
