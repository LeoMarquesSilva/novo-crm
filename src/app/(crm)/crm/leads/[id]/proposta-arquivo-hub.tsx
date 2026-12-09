"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, History, Info, ListChecks, Loader2, TriangleAlert, UserRoundCheck } from "lucide-react";

import { DocumentBuilderHubHeader, documentBuilderHubClass } from "@/components/crm/document-builder-chrome";
import { DocumentoArquivoUploader } from "@/components/crm/documento-arquivo-uploader";
import { DocumentoVersoesLista } from "@/components/crm/documento-versoes-lista";
import { CrmUserLabel } from "@/components/crm/crm-user-label";
import { Button } from "@/components/ui/button";
import { useCrmActor } from "@/components/crm/crm-session-context";
import { canPerformLeadAction } from "@/lib/auth/crm-access-policy";
import { isEscopoPelasAreasEnabled, PROPOSTA_ARQUIVO_DADOS_CODES } from "@/lib/crm/documentos-por-arquivo";
import {
  fetchDocumentoArquivoVersoes,
  type DocumentoArquivoVersaoView,
} from "@/lib/crm/upload-documento-arquivo";
import { formatDateTimeMinutesBr } from "@/lib/format-datetime";
import type { LeadDetailData, LeadDetailViewer } from "./page";
import { LeadDetailFieldEditor, pipelineFieldToEditorProps } from "./lead-detail-field-editor";
import { PropostaEscopoAreaCoordenacao } from "./proposta-escopo-area-coordenacao";
import { PropostaEscopoLivre } from "./proposta-escopo-livre";
import { PropostaLeituraIa, type PreenchimentoDaLeitura } from "./proposta-leitura-ia";
import { parseContratoLeituraIa, type ContratoLeituraIa } from "@/lib/crm/contrato-arquivo/leitura-ia-view";

/**
 * Aba Proposta com os montadores inativos (03/12/2026): escopo por área em texto livre (avisos
 * aos gestores continuam), dados da proposta que seguem para o contrato e o arquivo da
 * proposta montada no Word. Anexar o arquivo libera a passagem para Proposta Enviada.
 */
export function PropostaArquivoHub({
  lead,
  viewer,
  somenteLeitura = null,
}: {
  lead: LeadDetailData;
  viewer: LeadDetailViewer | null;
  /** Motivo de a aba ser só consulta (lead do RD sem conversão, lead perdido). */
  somenteLeitura?: string | null;
}) {
  const router = useRouter();
  const actor = useCrmActor();
  const bloqueada = Boolean(somenteLeitura);
  const isProposalStage = lead.etapa === "confeccao_proposta";
  /** Proposta ainda em negociação: dá para anexar nova versão e corrigir os dados. */
  const propostaAberta = !bloqueada && (isProposalStage || lead.etapa === "proposta_enviada");
  const canManage = actor ? canPerformLeadAction(actor, { action: "proposal.manage" }) : false;
  const dadosEditaveis = propostaAberta && canManage;
  /** Escopo e honorários escritos pelas áreas (desligado por padrão desde 09/12/2026). */
  const escopoPelasAreas = isEscopoPelasAreasEnabled();
  const [versions, setVersions] = useState<DocumentoArquivoVersaoView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [usandoDecisor, setUsandoDecisor] = useState(false);
  const [decisorErro, setDecisorErro] = useState<string | null>(null);
  /** Versão que a IA está lendo agora; erro da chamada; o que a última leitura preencheu. */
  const [lendoId, setLendoId] = useState<string | null>(null);
  const [leituraErro, setLeituraErro] = useState<string | null>(null);
  const [preenchimento, setPreenchimento] = useState<PreenchimentoDaLeitura | null>(null);

  // A IA lê a proposta anexada e preenche os campos vazios do lead (09/12/2026).
  const lerComIa = useCallback(
    async (versionId: string) => {
      setLendoId(versionId);
      setLeituraErro(null);
      setPreenchimento(null);
      try {
        const res = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}/proposta/leitura-ia`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ versionId }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          leitura?: ContratoLeituraIa;
          preenchidos?: string[];
          mantidos?: string[];
        };
        if (!res.ok || !json.ok || !json.leitura) throw new Error(json.error ?? "Não foi possível ler a proposta.");
        const leitura = json.leitura;
        setVersions((current) =>
          current
            ? current.map((v) => (v.id === versionId && v.upload ? { ...v, upload: { ...v.upload, aiReading: leitura } } : v))
            : current,
        );
        setPreenchimento({ preenchidos: json.preenchidos ?? [], mantidos: json.mantidos ?? [] });
        if (json.preenchidos?.length) router.refresh();
      } catch (e) {
        setLeituraErro(e instanceof Error ? e.message : "Não foi possível ler a proposta.");
      } finally {
        setLendoId(null);
      }
    },
    [lead.id, router],
  );

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setVersions(await fetchDocumentoArquivoVersoes(lead.id, "proposta"));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar os arquivos.");
    }
  }, [lead.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const areasField = lead.pipelineFields.find((f) => f.fieldCode === "cp_areas_objeto");
  const dadosFields = PROPOSTA_ARQUIVO_DADOS_CODES.map((code) =>
    lead.pipelineFields.find((f) => f.fieldCode === code),
  ).filter((f): f is LeadDetailData["pipelineFields"][number] => Boolean(f));
  // Só leitura e tudo vazio (ex.: lead do RD): a seção não acrescenta nada.
  const mostrarDados = dadosFields.length > 0 && (dadosEditaveis || dadosFields.some((f) => f.value.trim()));
  const latest = versions?.[0] ?? null;
  const latestUpload = latest?.upload ? latest : null;
  const leituraIa = latestUpload ? parseContratoLeituraIa(latestUpload.upload?.aiReading) : null;

  // Ponto focal vazio e decisor no cadastro: um clique copia nome, e-mail e telefone (teste de
  // usabilidade de 08/12/2026: o decisor tinha de ser digitado de novo).
  const doCadastro = (key: string) => lead.intakeFields.find((f) => f.key === key)?.value?.trim() ?? "";
  const decisor = { nome: doCadastro("decisor"), email: doCadastro("decisor_email"), telefone: doCadastro("decisor_telefone") };
  const focais = [
    { code: "cp_nome_focal", valor: decisor.nome },
    { code: "cp_email_focal", valor: decisor.email },
    { code: "cp_tel_focal", valor: decisor.telefone },
  ]
    .map((item) => ({ ...item, field: dadosFields.find((f) => f.fieldCode === item.code) }))
    .filter((item): item is typeof item & { field: NonNullable<typeof item.field> } => Boolean(item.field));
  const sugerirDecisor =
    dadosEditaveis && Boolean(decisor.nome) && focais.length > 0 && focais.every((item) => !item.field.value.trim());

  const usarDecisor = async () => {
    setUsandoDecisor(true);
    setDecisorErro(null);
    try {
      for (const item of focais) {
        if (!item.valor) continue;
        const res = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pipelineField: { fieldDefinitionId: item.field.definitionId, value: item.valor } }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) throw new Error(data.error ?? "Não foi possível copiar o decisor.");
      }
      router.refresh();
    } catch (e) {
      setDecisorErro(e instanceof Error ? e.message : "Não foi possível copiar o decisor.");
    } finally {
      setUsandoDecisor(false);
    }
  };

  return (
    <section className={documentBuilderHubClass}>
      <DocumentBuilderHubHeader
        title="Proposta"
        description={
          !escopoPelasAreas
            ? isProposalStage && !bloqueada
              ? "Combine o escopo com as áreas, monte a proposta no Word e anexe o arquivo aqui. A IA lê a proposta e preenche os dados do contrato; o arquivo libera a passagem para Proposta Enviada."
              : "Proposta anexada nesta negociação e os dados que a IA leu dela."
            : isProposalStage && !bloqueada
              ? "Cada área escreve aqui o escopo e os honorários. Com tudo pronto, monte a proposta no Word e anexe o arquivo: é ele que libera a passagem para Proposta Enviada."
              : "Escopo escrito pelas áreas e arquivos da proposta anexados nesta negociação."
        }
      />

      {somenteLeitura ? (
        <p
          role="status"
          className="flex items-start gap-2 border-b border-border bg-info-bg px-5 py-3 text-sm text-info-text sm:px-6"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {somenteLeitura}
        </p>
      ) : null}

      <div className="space-y-6 px-5 py-5 sm:px-6">
        {/* ── Escopo por área (só com o escopo pelas áreas ligado) ── */}
        {escopoPelasAreas ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <ListChecks className="size-4 text-muted-foreground" aria-hidden />
            <h3 className="text-sm font-semibold text-foreground">Escopo por área</h3>
          </div>
          {isProposalStage && !bloqueada && lead.escopoSolicitacoes ? (
            <PropostaEscopoAreaCoordenacao
              leadId={lead.id}
              solicitacoes={lead.escopoSolicitacoes}
              viewer={viewer ? { area: viewer.area } : null}
              modoLivre
            />
          ) : null}
          <PropostaEscopoLivre
            leadId={lead.id}
            fieldDefinitionId={lead.escopoDetalhe?.definitionId ?? null}
            value={lead.escopoDetalhe?.value ?? ""}
            areasDisplay={areasField?.value ?? ""}
            viewerRole={viewer?.role ?? null}
            viewerArea={viewer?.area ?? null}
            solicitacoes={lead.escopoSolicitacoes ?? []}
            readOnly={!isProposalStage || bloqueada}
          />
        </div>
        ) : null}

        {/* ── Arquivo da proposta ── */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="size-4 text-muted-foreground" aria-hidden />
            <h3 className="text-sm font-semibold text-foreground">Arquivo da proposta</h3>
          </div>

          {propostaAberta ? (
            <DocumentoArquivoUploader
              leadId={lead.id}
              tipo="proposta"
              title={latest ? "Anexar nova versão da proposta" : "Anexar a proposta"}
              description="Word (.docx) ou PDF, até 25 MB. A versão mais recente é a que vale."
              disabled={!canManage}
              disabledReason="Quem anexa a proposta é o comercial."
              onUploaded={(version) => {
                setVersions((current) => [version, ...(current ?? [])]);
                // Recarrega para vir a foto de quem anexou e manda a IA ler a proposta.
                void load().then(() => lerComIa(version.id));
                setNotice(
                  `Proposta v${version.version_number} anexada${
                    isProposalStage ? ". A IA está lendo; já dá para avançar o lead para Proposta Enviada." : "."
                  }`,
                );
                router.refresh();
              }}
            />
          ) : null}

          {notice ? (
            <p
              role="status"
              className="flex items-center gap-2 rounded-(--radius-v2-md) border border-success-border bg-success-bg px-3 py-2 text-sm font-medium text-success-text"
            >
              <CheckCircle2 className="size-4 shrink-0" aria-hidden />
              {notice}
            </p>
          ) : null}

          {loadError ? (
            <p className="flex items-center gap-2 text-sm text-danger-text">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              {loadError}
            </p>
          ) : versions === null ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Carregando os arquivos…
            </p>
          ) : versions.length > 0 ? (
            <div>
              <div className="mb-2 flex items-center gap-2">
                <History className="size-4 text-muted-foreground" aria-hidden />
                <p className="text-xs font-semibold text-muted-foreground">
                  Versões · última em {formatDateTimeMinutesBr(versions[0]!.generated_at)}
                </p>
              </div>
              <DocumentoVersoesLista leadId={lead.id} versions={versions} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {isProposalStage && !bloqueada
                ? "Nenhum arquivo anexado ainda. Sem a proposta anexada, o lead não avança para Proposta Enviada."
                : "Nenhuma proposta foi anexada no CRM nesta negociação."}
            </p>
          )}
        </div>

        {/* ── O que a IA leu da proposta ── */}
        {latestUpload ? (
          <PropostaLeituraIa
            leitura={leituraIa}
            lendo={lendoId === latestUpload.id}
            erro={leituraErro}
            preenchimento={preenchimento}
            podeLer={canManage && !bloqueada}
            onLer={() => void lerComIa(latestUpload.id)}
          />
        ) : null}

        {/* ── Dados que seguem para o contrato ── */}
        {mostrarDados ? (
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Dados da proposta</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {dadosEditaveis
                  ? "Ponto focal, tributação, primeiro vencimento e gestor do contrato seguem para a equipe de contratos no pedido do contrato."
                  : "Ponto focal, tributação, primeiro vencimento e gestor do contrato informados na proposta."}
              </p>
            </div>
            {sugerirDecisor ? (
              <div className="flex flex-col gap-3 rounded-(--radius-v2-lg) border border-interactive-200 bg-interactive-50 px-3 py-2.5 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <CrmUserLabel
                    name={decisor.nome}
                    avatarUrl={null}
                    size="sm"
                    variant="stacked"
                    prefix="Decisor no cadastro"
                    sublabel={[decisor.email, decisor.telefone].filter(Boolean).join(" · ") || undefined}
                    nameClassName="font-semibold"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 gap-1.5 bg-white"
                  disabled={usandoDecisor}
                  onClick={() => void usarDecisor()}
                >
                  {usandoDecisor ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <UserRoundCheck className="size-3.5" aria-hidden />
                  )}
                  Usar como ponto focal
                </Button>
              </div>
            ) : null}
            {decisorErro ? <p className="text-xs text-danger-text">{decisorErro}</p> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              {dadosFields.map((field) => {
                const editor = pipelineFieldToEditorProps(field);
                return (
                  <LeadDetailFieldEditor
                    key={field.definitionId}
                    leadId={lead.id}
                    scope="pipeline"
                    fieldDefinitionId={field.definitionId}
                    fieldKey={field.fieldCode}
                    label={field.label}
                    value={field.value}
                    kind={editor.kind}
                    selectOptions={editor.selectOptions}
                    resolvedUser={field.resolvedUser}
                    readOnly={!dadosEditaveis}
                    onAfterSave={() => router.refresh()}
                  />
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
