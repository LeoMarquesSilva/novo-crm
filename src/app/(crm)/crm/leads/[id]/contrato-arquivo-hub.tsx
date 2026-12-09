"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSignature,
  FileText,
  History,
  Info,
  Loader2,
  PenLine,
  RefreshCw,
  Send,
  TriangleAlert,
} from "lucide-react";

import { Button } from "@/components/ui/button";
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
import { Select, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CrmSelectContent, CrmSelectItem, CrmSelectValue } from "@/components/crm/crm-select";
import { DocumentBuilderHubHeader, documentBuilderHubClass } from "@/components/crm/document-builder-chrome";
import { ArquivoTipoIcone, IaSelo } from "@/components/crm/crm-marcas";
import { CrmUserLabel } from "@/components/crm/crm-user-label";
import { DocumentoArquivoUploader } from "@/components/crm/documento-arquivo-uploader";
import { LeadDetailStageAdvance } from "@/components/crm/lead-detail-stage-advance";
import { autorDaVersao, DocumentoVersoesLista, nomeDoArquivo } from "@/components/crm/documento-versoes-lista";
import { AreaIconLabel } from "@/lib/crm/area-lucide-icon";
import type { ContractAdjustmentIndex } from "@/lib/crm/contract-engine/types";
import { caminhoDoContrato, prazoDoContrato, prazoRelativo, type PassoId } from "@/lib/crm/contrato-arquivo/caminho";
import {
  conferirLeituraComLead,
  placarConferencia,
  type ContratoLeituraIa,
} from "@/lib/crm/contrato-arquivo/leitura-ia-view";
import {
  PEDIDO_REAJUSTE_INDICES,
  PEDIDO_REAJUSTE_PERIODOS,
} from "@/lib/crm/contrato-arquivo/pedido";
import type { ContratoArquivoVersao, PedidoContratoView } from "@/lib/crm/contrato-arquivo/pedido-server";
import { formatDateTimeMinutesBr, formatDateYmdBr, parseDateOnlyInput, saoPauloDateYmd } from "@/lib/format-datetime";
import { dialogSelectOutsideHandlers } from "@/lib/ui/base-ui-select-dialog";
import { cn } from "@/lib/utils";
import type { DocumentoArquivoVersaoView } from "@/lib/crm/upload-documento-arquivo";
import {
  CaminhoDoContrato,
  Cartao,
  CartaoIcone,
  ConferenciaIa,
  PedidoResumo,
  PlacarConferencia,
  ProximoPassoFaixa,
  type PessoaFoto,
} from "./contrato-arquivo-paineis";
import { D4SignSendSection } from "./contrato-document-builder";
import type { LeadDetailData } from "./page";

type PedidoForm = PedidoContratoView["defaults"];

const UPLOAD_STAGES = new Set(["confeccao_contrato", "contrato_elaborado"]);
const SIGNATURE_STAGES = new Set(["contrato_elaborado", "contrato_enviado", "contrato_assinado"]);
/** Etapas antes do pedido: nelas "ainda não enviado" faz sentido. */
const PEDIDO_STAGE = "confeccao_contrato";

/**
 * Aba Contrato com o montador inativo (03/12/2026): o responsável confere os dados e manda o
 * pedido à equipe de contratos; a equipe monta o Word no computador, anexa aqui (a IA lê o
 * arquivo para conferência) e marca o contrato como pronto, o que leva o lead para Contrato
 * Elaborado. O envio à D4Sign usa o arquivo anexado.
 */
export function ContratoArquivoHub({
  lead,
  appUsersByEmail = {},
  somenteLeitura = null,
}: {
  lead: LeadDetailData;
  appUsersByEmail?: Record<string, { avatarUrl: string | null; fullName: string }>;
  /** Motivo de a aba ser só consulta (lead do RD sem conversão, lead perdido). */
  somenteLeitura?: string | null;
}) {
  const router = useRouter();
  const [view, setView] = useState<PedidoContratoView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pedidoOpen, setPedidoOpen] = useState(false);
  /** Rascunho do pedido: fechar o diálogo não perde o que foi digitado. */
  const [pedidoDraft, setPedidoDraft] = useState<PedidoForm | null>(null);
  const [readingVersionId, setReadingVersionId] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [taskUpdating, setTaskUpdating] = useState(false);
  const [taskMessage, setTaskMessage] = useState<string | null>(null);
  const autoOpenedRef = useRef(false);
  const rolouParaFaixaRef = useRef(false);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}/contrato/pedido`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; data?: PedidoContratoView };
      if (!res.ok || !json.ok || !json.data) throw new Error(json.error ?? "Não foi possível carregar o contrato.");
      setView(json.data);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar o contrato.");
    }
  }, [lead.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, lead.etapa]);

  // "Ver o que falta no contrato" (cabeçalho) abre a aba com #contrato-proximo-passo: quando a aba
  // carrega, rola até a faixa (no clique ela ainda não existia).
  useEffect(() => {
    if (!view || rolouParaFaixaRef.current || window.location.hash !== "#contrato-proximo-passo") return;
    rolouParaFaixaRef.current = true;
    const frame = window.requestAnimationFrame(() =>
      document.getElementById("contrato-proximo-passo")?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [view]);

  // Ao chegar em Elaboração do Contrato, o pedido abre sozinho (uma vez por visita).
  useEffect(() => {
    if (!view || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    if (
      view.stage === PEDIDO_STAGE &&
      !view.reviewTask &&
      view.permissions.canRequest &&
      !view.bloqueio &&
      !somenteLeitura
    ) {
      setPedidoOpen(true);
    }
  }, [view, somenteLeitura]);

  const lerComIa = useCallback(
    async (versionId: string) => {
      setReadingVersionId(versionId);
      setReadError(null);
      try {
        const res = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}/contrato/leitura-ia`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ versionId }),
        });
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; leitura?: ContratoLeituraIa };
        if (!res.ok || !json.ok || !json.leitura) throw new Error(json.error ?? "Não foi possível ler o contrato.");
        const leitura = json.leitura;
        setView((current) =>
          current
            ? { ...current, versions: current.versions.map((v) => (v.id === versionId ? { ...v, leitura } : v)) }
            : current,
        );
      } catch (e) {
        setReadError(e instanceof Error ? e.message : "Não foi possível ler o contrato.");
      } finally {
        setReadingVersionId(null);
      }
    },
    [lead.id],
  );

  async function updateTask(status: "em_revisao" | "concluido") {
    setTaskUpdating(true);
    setTaskMessage(null);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}/contrato/review-task`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; warning?: string };
      if (!res.ok) {
        setTaskMessage(json.error ?? "Não foi possível atualizar o contrato.");
        return;
      }
      if (json.warning) setTaskMessage(json.warning);
      await load();
      router.refresh();
    } finally {
      setTaskUpdating(false);
    }
  }

  if (!view) {
    return (
      <section className={documentBuilderHubClass}>
        <div className="flex min-h-24 items-center justify-center gap-2 px-5 py-6 text-sm text-muted-foreground">
          {loadError ? (
            <>
              <TriangleAlert className="size-4 text-danger-text" aria-hidden />
              <span className="text-danger-text">{loadError}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                Tentar novamente
              </Button>
            </>
          ) : (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Carregando o contrato…
            </>
          )}
        </div>
      </section>
    );
  }

  const task = view.reviewTask;
  const bloqueio = view.bloqueio ?? somenteLeitura;
  const latest = view.versions.find((v) => v.file_available) ?? null;
  const latestUpload = latest?.upload ? latest : null;
  const canEditPedido =
    !bloqueio && view.permissions.canRequest && view.stage === PEDIDO_STAGE && task?.status !== "concluido";
  // Em Contrato Elaborado dá para trocar o arquivo: o contrato volta para conferência.
  const canUploadHere = !bloqueio && view.permissions.canUpload && UPLOAD_STAGES.has(view.stage);
  const reabreAoAnexar = task?.status === "concluido";
  const mostrarAssinatura =
    !bloqueio && (SIGNATURE_STAGES.has(view.stage) || Boolean(lead.d4signDocumentUuid && view.stage !== PEDIDO_STAGE));

  const pessoas = new Map<string, PessoaFoto>(view.usuarios.map((u) => [u.id, { nome: u.nome, avatarUrl: u.avatarUrl }]));
  const leitura = latestUpload?.leitura ?? null;
  const extraction = leitura?.status === "read" ? leitura.extraction : null;
  const conferencia = extraction
    ? conferirLeituraComLead({
        extraction,
        contratantes: view.resumo.contratantes,
        reajuste: (view.defaults.reajusteIndice || null) as ContractAdjustmentIndex | null,
        pedido: view.pedido
          ? { valores: view.defaults.valores, primeiroVencimento: view.defaults.primeiroVencimento }
          : null,
      })
    : [];
  const placar = placarConferencia(conferencia);
  const lendo = Boolean(latestUpload && readingVersionId === latestUpload.id);
  const hoje = saoPauloDateYmd();
  const taskCaminho = task ? { status: task.status, prazoYmd: parseDateOnlyInput(task.prazo_revisao) } : null;
  const { passos, proximo } = caminhoDoContrato({
    stage: view.stage,
    bloqueio,
    task: taskCaminho,
    arquivo: latest ? { versao: latest.version_number } : null,
    divergencias: extraction ? placar.alerta : null,
    d4sign: { enviado: Boolean(lead.d4signDocumentUuid), assinado: lead.d4signStatus === "1" },
    permissoes: { pedir: canEditPedido, anexar: canUploadHere },
    hojeYmd: hoje,
  });
  const prazo = bloqueio ? null : prazoDoContrato({ task: taskCaminho, hojeYmd: hoje });

  const enviadoPor = view.pedido?.enviadoPorAppUserId ? pessoas.get(view.pedido.enviadoPorAppUserId) : null;
  const captador = lead.intakeFields.find((f) => f.key === "solicitante_nome")?.resolvedUser;
  const comercial: PessoaFoto | null =
    enviadoPor ?? (captador?.fullName ? { nome: captador.fullName, avatarUrl: captador.avatarUrl ?? null } : null);
  const autorAtual = latest ? autorDaVersao(latest, pessoas) : null;

  const detalhes: Partial<Record<PassoId, ReactNode>> = {
    pedido: view.pedido ? (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        {comercial ? <CrmUserLabel name={comercial.nome} avatarUrl={comercial.avatarUrl} size="xs" variant="inline" nameClassName="font-medium text-text-secondary-v2" /> : null}
        <span className="shrink-0 tabular-nums">{formatDateYmdBr(saoPauloDateYmd(new Date(view.pedido.enviadoEm)))}</span>
      </span>
    ) : task ? (
      <span className="tabular-nums">Pedido em {formatDateYmdBr(saoPauloDateYmd(new Date(task.created_at)))}</span>
    ) : undefined,
    arquivo: latest ? (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <span className="shrink-0 font-semibold text-text-secondary-v2">v{latest.version_number}</span>
        {autorAtual ? <CrmUserLabel name={autorAtual.nome} avatarUrl={autorAtual.avatarUrl} size="xs" variant="inline" nameClassName="font-medium text-text-secondary-v2" /> : null}
      </span>
    ) : prazo ? (
      <span className={cn("tabular-nums", prazo.atrasado && "font-semibold text-danger-text")}>
        Prazo {formatDateYmdBr(prazo.ymd)} · {prazoRelativo(prazo)}
      </span>
    ) : undefined,
    conferencia: lendo ? (
      <span className="inline-flex items-center gap-1 text-violet-text">
        <Loader2 className="size-3 animate-spin" aria-hidden /> IA lendo…
      </span>
    ) : task?.status === "concluido" ? (
      <span>Marcado como pronto{task.concluido_em ? ` em ${formatDateYmdBr(saoPauloDateYmd(new Date(task.concluido_em)))}` : ""}</span>
    ) : extraction ? (
      placar.alerta > 0 ? (
        <span className="font-semibold text-warning-text">
          IA: {placar.alerta} {placar.alerta === 1 ? "diferença" : "diferenças"}
        </span>
      ) : (
        <span className="font-semibold text-success-text">IA: tudo confere</span>
      )
    ) : leitura ? (
      <span className="text-warning-text">IA não conseguiu ler</span>
    ) : undefined,
    assinatura:
      lead.d4signStatus === "1"
        ? "Assinado por todos"
        : lead.d4signDocumentUuid
          ? "Enviado · aguardando assinaturas"
          : task?.status === "concluido"
            ? "Liberado para enviar"
            : undefined,
  };

  function irParaAssinatura() {
    document.getElementById("contrato-assinatura")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const acaoFaixa =
    proximo.acao === "pedir" ? (
      <Button type="button" variant="primary" className="gap-2" onClick={() => setPedidoOpen(true)}>
        <Send className="size-4" aria-hidden />
        Conferir e pedir o contrato
      </Button>
    ) : proximo.acao === "pronto" ? (
      <Button
        type="button"
        variant="primary"
        className="gap-2"
        disabled={taskUpdating || lendo}
        onClick={() => void updateTask("concluido")}
      >
        {taskUpdating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
        Marcar como pronto
      </Button>
    ) : proximo.acao === "anexar" && task?.status === "pendente" ? (
      <Button
        type="button"
        variant="outline"
        className="gap-2 bg-white"
        disabled={taskUpdating}
        title="Avisa o comercial que a equipe já está montando o contrato."
        onClick={() => void updateTask("em_revisao")}
      >
        {taskUpdating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <PenLine className="size-4" aria-hidden />}
        Comecei a montar
      </Button>
    ) : proximo.acao === "avancar" ? (
      <LeadDetailStageAdvance
        variant="faixa"
        leadId={lead.id}
        leadName={lead.solicitante}
        currentStage={lead.etapa}
        hasDueDiligence={lead.haveraDueDiligence}
        canAdvance
        linkProposta={lead.linkProposta ?? null}
        linkContrato={lead.linkContrato ?? null}
      />
    ) : proximo.acao === "assinatura" ? (
      <Button type="button" variant="primary" className="gap-2" onClick={irParaAssinatura}>
        <PenLine className="size-4" aria-hidden />
        Ir para a assinatura
      </Button>
    ) : null;

  const aoAnexar = (version: DocumentoArquivoVersaoView) => {
    const nova: ContratoArquivoVersao = { ...version, leitura: null };
    setView((current) => (current ? { ...current, versions: [nova, ...current.versions] } : current));
    // Recarrega a tarefa (uma nova versão reabre a conferência) e lê o arquivo com a IA.
    void load().then(() => lerComIa(version.id));
    router.refresh();
  };

  return (
    <section className={documentBuilderHubClass}>
      <DocumentBuilderHubHeader
        title="Contrato"
        description="Pedido à equipe de contratos, Word anexado, conferência pela IA e assinatura na D4Sign."
        actions={
          canEditPedido && task ? (
            <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => setPedidoOpen(true)}>
              <PenLine className="size-4" aria-hidden />
              Editar pedido
            </Button>
          ) : undefined
        }
      />

      <div className="space-y-5 px-5 py-5 sm:px-6">
        <CaminhoDoContrato passos={passos} detalhes={detalhes} />

        <ProximoPassoFaixa id="contrato-proximo-passo" proximo={proximo} prazo={prazo} comercial={comercial} acao={acaoFaixa}>
          {proximo.acao === "anexar" ? (
            <DocumentoArquivoUploader
              leadId={lead.id}
              tipo="contrato"
              title="Arraste o Word aqui ou escolha o arquivo"
              description="Word (.docx) ou PDF, até 25 MB. Logo depois de anexar, a IA lê e confere com o pedido."
              onUploaded={aoAnexar}
              className="[&>div]:bg-white"
            />
          ) : null}
          {taskMessage ? (
            <p className="mt-3 rounded-(--radius-v2-md) border border-warning-border bg-white px-3 py-2 text-xs text-warning-text">
              {taskMessage}
            </p>
          ) : null}
        </ProximoPassoFaixa>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          {/* Coluna principal: o contrato anexado e a conferência pela IA. */}
          <div className="min-w-0 space-y-5">
            <Cartao
              icone={latest ? <ArquivoTipoIcone nome={latest.upload?.originalFilename ?? latest.generated_file_path} tamanho="sm" /> : <CartaoIcone icon={FileText} />}
              titulo="Contrato anexado"
              aside={
                latest && canUploadHere ? (
                  <DocumentoArquivoUploader
                    leadId={lead.id}
                    tipo="contrato"
                    variant="botao"
                    buttonLabel="Anexar nova versão"
                    title="Anexar nova versão"
                    description={
                      reabreAoAnexar
                        ? "O contrato já está pronto: uma nova versão volta para conferência e bloqueia a assinatura até marcar como pronto de novo."
                        : "Word (.docx) ou PDF, até 25 MB."
                    }
                    onUploaded={aoAnexar}
                  />
                ) : null
              }
            >
              {latest ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-foreground" title={nomeDoArquivo(latest)}>
                      {nomeDoArquivo(latest)}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span className="rounded-(--radius-v2-full) bg-neutral-100 px-2 py-px font-semibold tabular-nums text-text-secondary-v2">
                        v{latest.version_number}
                      </span>
                      {autorAtual ? (
                        <CrmUserLabel name={autorAtual.nome} avatarUrl={autorAtual.avatarUrl} size="xs" variant="inline" prefix="anexado por" nameClassName="font-medium text-text-secondary-v2" />
                      ) : (
                        <span>Gerado pelo montador do CRM, antes do contrato por arquivo</span>
                      )}
                      <span className="tabular-nums">{formatDateTimeMinutesBr(latest.generated_at)}</span>
                    </div>
                  </div>
                  {task ? (
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 self-start rounded-(--radius-v2-full) px-2.5 py-1 text-xs font-semibold ring-1 sm:self-auto",
                        task.status === "concluido"
                          ? "bg-success-bg text-success-text ring-success-border"
                          : "bg-info-bg text-info-text ring-info-border",
                      )}
                    >
                      {task.status === "concluido" ? <CheckCircle2 className="size-3.5" aria-hidden /> : <Clock className="size-3.5" aria-hidden />}
                      {task.status === "concluido" ? "Pronto" : "Em conferência"}
                    </span>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-(--radius-v2-lg) border border-dashed border-border-strong bg-surface-subtle px-4 py-5">
                  <ArquivoTipoIcone nome="contrato.docx" className="opacity-50 grayscale" />
                  <div>
                    <p className="text-sm font-semibold text-foreground">Nenhum contrato anexado ainda</p>
                    <p className="text-xs text-muted-foreground">
                      {bloqueio
                        ? "Nenhum contrato anexado no CRM nesta negociação."
                        : task
                          ? "A equipe de contratos monta o Word com os dados do pedido e anexa aqui."
                          : "Depois do pedido, a equipe de contratos monta o Word e anexa aqui."}
                    </p>
                  </div>
                </div>
              )}
            </Cartao>

            {latestUpload ? (
              <Cartao
                icone={<IaSelo tamanho="sm" />}
                titulo="Conferência pela IA"
                aside={
                  <div className="flex flex-wrap items-center gap-2">
                    {extraction && !lendo ? <PlacarConferencia itens={conferencia} /> : null}
                    {extraction && !lendo && view.permissions.canUpload ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5 text-xs"
                        title={leitura?.readAt ? `Lido em ${formatDateTimeMinutesBr(leitura.readAt)}` : undefined}
                        onClick={() => void lerComIa(latestUpload.id)}
                      >
                        <RefreshCw className="size-3.5" aria-hidden />
                        Ler de novo
                      </Button>
                    ) : null}
                  </div>
                }
              >
                <ConferenciaIa
                  leitura={leitura}
                  itens={conferencia}
                  lendo={lendo}
                  erro={readError}
                  podeLer={view.permissions.canUpload}
                  onLer={() => void lerComIa(latestUpload.id)}
                />
                <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Info className="size-3.5 shrink-0" aria-hidden />
                  A IA só ajuda a conferir: quem decide é a equipe de contratos.
                  {leitura?.readAt ? <span className="tabular-nums"> Lido em {formatDateTimeMinutesBr(leitura.readAt)}.</span> : null}
                </p>
              </Cartao>
            ) : null}
          </div>

          {/* Coluna lateral: o pedido e o histórico de versões. */}
          <div className="min-w-0 space-y-5">
            <Cartao
              icone={<CartaoIcone icon={ClipboardList} className="bg-brand-cream text-brand-gold-text" />}
              titulo="Pedido à equipe de contratos"
            >
              {view.pedido || task ? (
                view.pedido ? (
                  <PedidoResumo view={view} pessoas={pessoas} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Revisão pedida em {formatDateTimeMinutesBr(task!.created_at)}, antes do pedido por arquivo.
                  </p>
                )
              ) : (
                <div className="space-y-3 text-sm">
                  <p className="text-muted-foreground">
                    {canEditPedido
                      ? "Ainda não enviado. O pedido leva à equipe de contratos os dados da proposta e o que ela precisa para montar o Word."
                      : view.stage === PEDIDO_STAGE && !bloqueio
                        ? "Aguardando o comercial enviar o pedido."
                        : "Nenhum pedido de contrato registrado no CRM nesta negociação."}
                  </p>
                </div>
              )}
            </Cartao>

            {view.versions.length > 0 ? (
              <Cartao icone={<CartaoIcone icon={History} />} titulo="Versões do contrato" contador={view.versions.length}>
                <DocumentoVersoesLista
                  leadId={lead.id}
                  versions={view.versions}
                  pessoas={pessoas}
                  marcas={
                    task?.status === "concluido" && task.document_version_id
                      ? { [task.document_version_id]: "conferida" }
                      : undefined
                  }
                />
              </Cartao>
            ) : null}
          </div>
        </div>

        {/* Assinatura na D4Sign. */}
        {mostrarAssinatura ? (
          <div id="contrato-assinatura" className="scroll-mt-24">
            <D4SignSendSection
              lead={lead}
              pending={[]}
              reviewTask={task}
              onRefresh={load}
              appUsersByEmail={appUsersByEmail}
            />
          </div>
        ) : null}
      </div>

      {pedidoOpen ? (
        <PedidoContratoDialog
          leadId={lead.id}
          view={view}
          open={pedidoOpen}
          form={pedidoDraft ?? view.defaults}
          onFormChange={setPedidoDraft}
          onOpenChange={setPedidoOpen}
          onSent={async () => {
            // Recarrega antes de fechar: senão a aba mostra "ainda não enviado" por um instante.
            await load();
            setPedidoDraft(null);
            setPedidoOpen(false);
            router.refresh();
          }}
        />
      ) : null}
    </section>
  );
}

function DataRow({ label, value, wide }: { label: string; value: ReactNode; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "sm:col-span-2")}>
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-foreground">{value || "—"}</dd>
    </div>
  );
}

function CampoSelect({
  id,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]));
  return (
    <Select modal={false} items={labels} value={value} disabled={disabled} onValueChange={(next) => onChange(next ?? "")}>
      <SelectTrigger id={id} className="h-10 w-full justify-between font-normal">
        <CrmSelectValue value={value} labels={labels} placeholder={placeholder} />
      </SelectTrigger>
      <CrmSelectContent inModal>
        {options.map((option) => (
          <CrmSelectItem key={option.value} value={option.value}>
            {option.label}
          </CrmSelectItem>
        ))}
      </CrmSelectContent>
    </Select>
  );
}

/** Seletor de pessoa do escritório: foto (ou iniciais) e nome, no botão e na lista. */
function PessoaSelect({
  id,
  value,
  pessoas,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  pessoas: Array<{ id: string; nome: string; avatarUrl: string | null }>;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const labels = Object.fromEntries(pessoas.map((p) => [p.id, p.nome]));
  const atual = pessoas.find((p) => p.id === value) ?? null;
  return (
    <Select modal={false} items={labels} value={value} disabled={disabled} onValueChange={(next) => onChange(next ?? "")}>
      <SelectTrigger id={id} className="h-10 w-full justify-between font-normal">
        {atual ? (
          <CrmUserLabel name={atual.nome} avatarUrl={atual.avatarUrl} size="xs" variant="inline" nameClassName="font-normal" />
        ) : (
          <span className="text-muted-foreground">Selecione</span>
        )}
      </SelectTrigger>
      <CrmSelectContent inModal>
        {pessoas.map((p) => (
          <CrmSelectItem key={p.id} value={p.id}>
            <CrmUserLabel name={p.nome} avatarUrl={p.avatarUrl} size="xs" variant="inline" nameClassName="font-normal" />
          </CrmSelectItem>
        ))}
      </CrmSelectContent>
    </Select>
  );
}

/**
 * Lista com as opções do campo no banco; sem opções (campo não configurado como lista), texto
 * livre — o pedido não pode ficar impossível de enviar por causa da configuração.
 */
function CampoSelectOuTexto({
  id,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  options: string[];
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  if (options.length === 0) {
    return (
      <Input
        id={id}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  // Valor gravado que não está mais na lista continua aparecendo e selecionado.
  const all = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <CampoSelect
      id={id}
      value={value}
      options={all.map((option) => ({ value: option, label: option }))}
      placeholder="Selecione"
      disabled={disabled}
      onChange={onChange}
    />
  );
}

function Campo({
  id,
  label,
  required,
  hint,
  children,
  wide,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={cn("space-y-1.5", wide && "sm:col-span-2")}>
      <Label htmlFor={id} className="text-xs font-semibold text-foreground">
        {label}
        {required ? " *" : ""}
      </Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Conferência dos dados + campos para a equipe de contratos. */
function PedidoContratoDialog({
  leadId,
  view,
  open,
  form,
  onFormChange,
  onOpenChange,
  onSent,
}: {
  leadId: string;
  view: PedidoContratoView;
  open: boolean;
  /** O rascunho fica na aba: fechar e reabrir o diálogo mantém o que foi digitado. */
  form: PedidoForm;
  onFormChange: (form: PedidoForm) => void;
  onOpenChange: (open: boolean) => void;
  onSent: () => Promise<void>;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (next: Partial<PedidoForm>) => onFormChange({ ...form, ...next });
  const r = view.resumo;
  const optionList = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

  async function submit() {
    setError(null);
    if (!form.tipoInstrumento || !form.tipoPagamento || !form.valores.trim() || !form.vigencia.trim() || !form.reajusteIndice || !form.prazo) {
      setError("Preencha os campos obrigatórios (*).");
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/contrato/pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          reajustePeriodicidade: form.reajusteIndice === "Sem reajuste" ? null : form.reajustePeriodicidade,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Não foi possível enviar o pedido.");
      await onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar o pedido.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog modal={false} open={open} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <DialogContent
        className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0"
        {...dialogSelectOutsideHandlers()}
        // Clique fora não fecha: o formulário é longo e fechava sem querer (Fechar e X continuam).
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-v2-heading-lg">
            <FileSignature className="size-5 text-interactive-700" aria-hidden />
            Pedido do contrato
          </DialogTitle>
          <DialogDescription>
            Confira os dados da proposta à esquerda e preencha o que a equipe de contratos precisa para montar o Word.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Dados já preenchidos */}
          <aside className="space-y-4 border-b border-border bg-surface-subtle px-6 py-5 lg:border-b-0 lg:border-r">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Confira os dados</p>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">Contratantes</p>
              {r.contratantes.length > 0 ? (
                <ul className="space-y-2">
                  {r.contratantes.map((c, index) => (
                    <li key={`${c.documento}-${index}`} className="rounded-(--radius-v2-md) border border-border bg-white px-3 py-2">
                      <p className="text-sm font-semibold text-foreground">
                        {c.razaoSocial || "—"}
                        {c.principal ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(principal)</span> : null}
                      </p>
                      {c.documento ? <p className="text-xs text-text-secondary-v2">{c.documento}</p> : null}
                      {c.endereco ? <p className="text-xs text-muted-foreground">{c.endereco}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-warning-text">Nenhuma contratante no cadastro do lead.</p>
              )}
            </div>
            <dl className="grid gap-3">
              <DataRow
                label="Ponto focal"
                value={[r.pontoFocal.nome, r.pontoFocal.email, r.pontoFocal.telefone].filter(Boolean).join(" · ")}
              />
              <DataRow label="Tributação" value={r.tributacao} />
              {r.objetoProposta ? <DataRow label="Objeto da proposta" value={r.objetoProposta} /> : null}
              <DataRow
                label="Proposta anexada"
                value={
                  r.proposta ? (
                    <span className="inline-flex min-w-0 items-start gap-2">
                      <ArquivoTipoIcone nome={r.proposta.filename} tamanho="sm" />
                      <span className="min-w-0 break-words">
                        v{r.proposta.versionNumber} · {r.proposta.filename}
                      </span>
                    </span>
                  ) : (
                    "Nenhuma"
                  )
                }
              />
            </dl>
            {r.leituraProposta ? (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <IaSelo tamanho="sm" />
                  Lido da proposta pela IA
                </p>
                <div className="space-y-1.5 rounded-(--radius-v2-md) border border-violet-border bg-white px-3 py-2 text-xs">
                  {r.leituraProposta.honorarios.length ? (
                    <div>
                      <p className="font-semibold text-foreground">Honorários</p>
                      {r.leituraProposta.honorarios.map((linha) => (
                        <p key={linha} className="text-text-secondary-v2">{linha}</p>
                      ))}
                    </div>
                  ) : null}
                  {r.leituraProposta.objeto ? (
                    <div>
                      <p className="font-semibold text-foreground">Objeto</p>
                      <p className="text-text-secondary-v2">{r.leituraProposta.objeto}</p>
                    </div>
                  ) : null}
                  {r.leituraProposta.reajuste ? (
                    <p className="text-text-secondary-v2">
                      <span className="font-semibold text-foreground">Reajuste:</span> {r.leituraProposta.reajuste}
                    </p>
                  ) : null}
                  {!r.leituraProposta.honorarios.length && !r.leituraProposta.objeto && !r.leituraProposta.reajuste ? (
                    <p className="text-muted-foreground">A IA não achou honorários nem objeto na proposta.</p>
                  ) : null}
                </div>
              </div>
            ) : null}
            {/* Escopo escrito pelas áreas: só quando alguma área escreveu (escopo pelas áreas ligado ou lead antigo). */}
            {r.areas.some((a) => a.textoLivre.trim() || a.investimentoLivre.trim() || a.blocosCatalogo > 0) ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">Escopo das áreas</p>
              {r.areas.map((a) => (
                <div key={a.area} className="rounded-(--radius-v2-md) border border-border bg-white px-3 py-2">
                  <AreaIconLabel area={a.area} size="sm" nameClassName="text-xs font-semibold text-foreground" />
                  <p className="mt-1 whitespace-pre-wrap text-xs text-text-secondary-v2">
                    {a.textoLivre.trim() ||
                      (a.blocosCatalogo > 0 ? "Preenchido pelo catálogo de escopos (veja a proposta anexada)." : "Sem escopo escrito.")}
                  </p>
                  {a.investimentoLivre.trim() ? (
                    <p className="mt-1 whitespace-pre-wrap text-xs font-medium text-foreground">{a.investimentoLivre}</p>
                  ) : null}
                </div>
              ))}
            </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Algo errado nas contratantes ou no endereço? Corrija no cadastro do lead (Visão geral) antes de enviar.
            </p>
          </aside>

          {/* Para a equipe de contratos */}
          <div className="space-y-4 px-6 py-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Para a equipe de contratos</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo id="pedido-instrumento" label="Tipo de instrumento" required>
                <CampoSelectOuTexto
                  id="pedido-instrumento"
                  value={form.tipoInstrumento}
                  options={view.campos.tipoInstrumento.options}
                  placeholder="Ex.: Contrato de Prestação de Serviços Advocatícios"
                  disabled={sending}
                  onChange={(v) => patch({ tipoInstrumento: v })}
                />
              </Campo>
              <Campo id="pedido-pagamento" label="Tipo de pagamento" required>
                <CampoSelectOuTexto
                  id="pedido-pagamento"
                  value={form.tipoPagamento}
                  options={view.campos.tipoPagamento.options}
                  placeholder="Ex.: Fixo mensal"
                  disabled={sending}
                  onChange={(v) => patch({ tipoPagamento: v })}
                />
              </Campo>
              <Campo
                id="pedido-valores"
                label="Honorários e vencimento"
                required
                wide
                hint="Veio dos honorários escritos pelas áreas; ajuste se a negociação mudou."
              >
                <Textarea
                  id="pedido-valores"
                  rows={4}
                  value={form.valores}
                  disabled={sending}
                  onChange={(e) => patch({ valores: e.target.value })}
                />
              </Campo>
              <Campo id="pedido-objeto" label="Objeto do contrato" wide>
                <Textarea
                  id="pedido-objeto"
                  rows={3}
                  value={form.objeto}
                  disabled={sending}
                  placeholder="Opcional: o objeto, se for diferente do escopo das áreas."
                  onChange={(e) => patch({ objeto: e.target.value })}
                />
              </Campo>
              <Campo id="pedido-vigencia" label="Vigência" required>
                <Input
                  id="pedido-vigencia"
                  value={form.vigencia}
                  disabled={sending}
                  placeholder="Ex.: 12 meses a partir da assinatura"
                  onChange={(e) => patch({ vigencia: e.target.value })}
                />
              </Campo>
              <Campo id="pedido-vencimento" label="Data do primeiro vencimento">
                <DateInputBr
                  id="pedido-vencimento"
                  value={form.primeiroVencimento}
                  disabled={sending}
                  onChange={(ymd) => patch({ primeiroVencimento: ymd })}
                />
              </Campo>
              <Campo id="pedido-reajuste" label="Índice de reajuste" required>
                <CampoSelect
                  id="pedido-reajuste"
                  value={form.reajusteIndice}
                  options={optionList(PEDIDO_REAJUSTE_INDICES)}
                  placeholder="Selecione"
                  disabled={sending}
                  onChange={(v) => patch({ reajusteIndice: v as ContractAdjustmentIndex })}
                />
              </Campo>
              <Campo id="pedido-periodicidade" label="Periodicidade do reajuste">
                <CampoSelect
                  id="pedido-periodicidade"
                  value={form.reajusteIndice === "Sem reajuste" ? "" : String(form.reajustePeriodicidade ?? 12)}
                  options={PEDIDO_REAJUSTE_PERIODOS.map((m) => ({ value: String(m), label: `A cada ${m} meses` }))}
                  placeholder="—"
                  disabled={sending || form.reajusteIndice === "Sem reajuste"}
                  onChange={(v) => patch({ reajustePeriodicidade: Number(v) || 12 })}
                />
              </Campo>
              <Campo id="pedido-gestor" label="Gestor do contrato">
                <PessoaSelect
                  id="pedido-gestor"
                  value={form.gestorContratoId ?? ""}
                  pessoas={view.usuarios}
                  disabled={sending}
                  onChange={(v) => patch({ gestorContratoId: v || null })}
                />
              </Campo>
              <Campo id="pedido-prazo" label="Prazo para a equipe de contratos" required>
                <DateInputBr
                  id="pedido-prazo"
                  value={form.prazo}
                  disabled={sending}
                  minYmd={saoPauloDateYmd()}
                  onChange={(ymd) => patch({ prazo: ymd })}
                />
              </Campo>
              <Campo id="pedido-signatario" label="Quem assina pelo cliente">
                <Input
                  id="pedido-signatario"
                  value={form.signatarioNome}
                  disabled={sending}
                  placeholder="Nome"
                  onChange={(e) => patch({ signatarioNome: e.target.value })}
                />
              </Campo>
              <Campo id="pedido-signatario-email" label="E-mail de quem assina">
                <Input
                  id="pedido-signatario-email"
                  type="email"
                  value={form.signatarioEmail}
                  disabled={sending}
                  placeholder="nome@empresa.com.br"
                  onChange={(e) => patch({ signatarioEmail: e.target.value })}
                />
              </Campo>
              <Campo id="pedido-observacoes" label="Observações para a equipe de contratos" wide>
                <Textarea
                  id="pedido-observacoes"
                  rows={3}
                  value={form.observacoes}
                  disabled={sending}
                  placeholder="Cláusulas especiais, condições negociadas, o que mudou desde a proposta…"
                  onChange={(e) => patch({ observacoes: e.target.value })}
                />
              </Campo>
            </div>
          </div>
        </div>

        {error ? (
          <p
            role="alert"
            className="flex items-center gap-2 border-t border-danger-border bg-danger-bg px-6 py-2 text-xs font-medium text-danger-text"
          >
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
            {error}
          </p>
        ) : null}
        <DialogFooter className="flex-col items-stretch gap-2 border-t border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            A equipe de Societário e Contratos recebe o aviso no CRM e por e-mail.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" disabled={sending} onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button type="button" variant="primary" className="gap-2" disabled={sending} onClick={() => void submit()}>
              {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
              {view.reviewTask ? "Atualizar pedido" : "Enviar para a equipe de contratos"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
