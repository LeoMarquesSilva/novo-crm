"use client";

import { useState } from "react";
import { Download, Eye, FileWarning, Loader2 } from "lucide-react";

import { ArquivoTipoIcone } from "@/components/crm/crm-marcas";
import { CrmUserLabel } from "@/components/crm/crm-user-label";
import { GeneratedDocumentPreviewDialog } from "@/components/crm/generated-document-preview-dialog";
import { Button } from "@/components/ui/button";
import type { DocumentoArquivoSnapshot } from "@/lib/crm/documentos-por-arquivo";
import { formatDateTimeMinutesBr } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";

export type DocumentoVersaoItem = {
  id: string;
  version_number: number;
  generated_file_path: string | null;
  generated_at: string;
  file_available: boolean;
  upload: DocumentoArquivoSnapshot | null;
  /** Quem anexou, com a foto, quando o servidor já mandou. */
  autor?: { nome: string; avatarUrl: string | null } | null;
};

export type PessoaFoto = { nome: string; avatarUrl: string | null };

/** Nome do arquivo da versão: o original do upload ou o do Storage (versão gerada). */
export function nomeDoArquivo(version: DocumentoVersaoItem): string {
  return version.upload?.originalFilename ?? version.generated_file_path?.split("/").at(-1) ?? `v${version.version_number}`;
}

/** Quem anexou a versão, com a foto quando o usuário é conhecido. */
export function autorDaVersao(
  version: DocumentoVersaoItem,
  pessoas?: ReadonlyMap<string, PessoaFoto>,
): PessoaFoto | null {
  const upload = version.upload;
  if (!upload) return null;
  if (version.autor?.nome) return version.autor;
  const pessoa = pessoas?.get(upload.uploadedByAppUserId);
  const nome = pessoa?.nome ?? upload.uploadedByName?.trim() ?? "";
  return nome ? { nome, avatarUrl: pessoa?.avatarUrl ?? null } : null;
}

/**
 * Histórico de versões do documento do lead: tipo do arquivo, quem anexou (com foto), quando,
 * e Visualizar (PDF) / Baixar. A primeira é a atual; `destaque` marca outra (ex.: a conferida).
 */
export function DocumentoVersoesLista({
  leadId,
  versions,
  pessoas,
  marcas,
  limit = 6,
}: {
  leadId: string;
  versions: DocumentoVersaoItem[];
  pessoas?: ReadonlyMap<string, PessoaFoto>;
  /** Selos extras por versão (ex.: "conferida", "enviada à D4Sign"). */
  marcas?: Record<string, string>;
  limit?: number;
}) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [erro, setErro] = useState<{ id: string; message: string } | null>(null);
  const [previewing, setPreviewing] = useState<DocumentoVersaoItem | null>(null);
  const [mostrarTodas, setMostrarTodas] = useState(false);

  const visiveis = mostrarTodas ? versions : versions.slice(0, limit);
  const atualId = versions.find((v) => v.file_available)?.id ?? null;

  async function baixar(version: DocumentoVersaoItem) {
    setDownloadingId(version.id);
    setErro(null);
    try {
      const response = await fetch(
        `/api/crm/leads/${encodeURIComponent(leadId)}/documents/versions/${encodeURIComponent(version.id)}/download`,
        { cache: "no-store" },
      );
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; signedUrl?: string; error?: string };
      if (!response.ok || !payload.ok || !payload.signedUrl) {
        throw new Error(payload.error ?? "Não foi possível baixar esta versão.");
      }
      window.open(payload.signedUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setErro({ id: version.id, message: error instanceof Error ? error.message : "Não foi possível baixar esta versão." });
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div>
      <ol className="divide-y divide-border">
        {visiveis.map((version) => {
          const nome = nomeDoArquivo(version);
          const autor = autorDaVersao(version, pessoas);
          const pdf = nome.toLowerCase().endsWith(".pdf");
          const atual = version.id === atualId;
          const marca = marcas?.[version.id];
          return (
            <li key={version.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-start gap-3">
                <ArquivoTipoIcone nome={nome} tamanho="sm" className={cn("mt-0.5", !atual && "opacity-70")} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold tabular-nums text-foreground">v{version.version_number}</span>
                    {atual ? (
                      <span className="rounded-(--radius-v2-full) bg-interactive-50 px-1.5 py-px text-xs font-semibold text-interactive-700">
                        atual
                      </span>
                    ) : null}
                    {marca ? (
                      <span className="rounded-(--radius-v2-full) bg-success-bg px-1.5 py-px text-xs font-semibold text-success-text">
                        {marca}
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate text-xs text-text-secondary-v2" title={nome}>
                    {nome}
                  </p>
                  <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    {autor ? (
                      <CrmUserLabel name={autor.nome} avatarUrl={autor.avatarUrl} size="xs" variant="inline" nameClassName="font-medium text-text-secondary-v2" />
                    ) : (
                      <span>{version.upload ? "Anexado" : "Gerado pelo montador do CRM"}</span>
                    )}
                    <span className="tabular-nums">{formatDateTimeMinutesBr(version.generated_at)}</span>
                  </div>
                </div>
                {version.file_available ? (
                  <div className="flex shrink-0 items-center">
                    {pdf ? (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Visualizar v${version.version_number}`}
                        title="Visualizar"
                        onClick={() => setPreviewing(version)}
                      >
                        <Eye className="size-4" aria-hidden />
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Baixar v${version.version_number}`}
                      title={pdf ? "Baixar PDF" : "Baixar Word"}
                      disabled={downloadingId === version.id}
                      onClick={() => void baixar(version)}
                    >
                      {downloadingId === version.id ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Download className="size-4" aria-hidden />
                      )}
                    </Button>
                  </div>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-warning-text">
                    <FileWarning className="size-3.5" aria-hidden />
                    Indisponível
                  </span>
                )}
              </div>
              {erro?.id === version.id ? <p className="mt-1 text-xs text-danger-text">{erro.message}</p> : null}
            </li>
          );
        })}
      </ol>
      {versions.length > limit ? (
        <button
          type="button"
          className="mt-2 text-xs font-semibold text-interactive-700 hover:underline"
          onClick={() => setMostrarTodas((v) => !v)}
        >
          {mostrarTodas ? "Mostrar menos" : `Ver todas as ${versions.length} versões`}
        </button>
      ) : null}
      {previewing ? (
        <GeneratedDocumentPreviewDialog
          open
          onOpenChange={(open) => {
            if (!open) setPreviewing(null);
          }}
          leadId={leadId}
          versionId={previewing.id}
          versionNumber={previewing.version_number}
          filename={nomeDoArquivo(previewing)}
        />
      ) : null}
    </div>
  );
}
