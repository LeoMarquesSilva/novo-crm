"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2, UploadCloud } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DOCUMENTO_ARQUIVO_ACCEPT,
  DOCUMENTO_ARQUIVO_FORMATO_ERRO,
  DOCUMENTO_ARQUIVO_MAX_BYTES,
  documentoArquivoExtensao,
  type DocumentoArquivoTipo,
} from "@/lib/crm/documentos-por-arquivo";
import { uploadDocumentoArquivo, type DocumentoArquivoVersaoView } from "@/lib/crm/upload-documento-arquivo";
import { cn } from "@/lib/utils";

/**
 * Área para anexar a proposta ou o contrato (Word ou PDF), clicando ou arrastando o arquivo.
 * `variant="botao"`: só o botão (quando já há arquivo e anexar é ação secundária).
 */
export function DocumentoArquivoUploader({
  leadId,
  tipo,
  title,
  description,
  disabled = false,
  disabledReason,
  onUploaded,
  className,
  variant = "area",
  buttonLabel = "Escolher arquivo",
}: {
  leadId: string;
  tipo: DocumentoArquivoTipo;
  title: string;
  description: string;
  disabled?: boolean;
  /** Mostrado no lugar do botão quando quem vê não pode anexar. */
  disabledReason?: string | null;
  onUploaded: (version: DocumentoArquivoVersaoView) => void;
  className?: string;
  variant?: "area" | "botao";
  buttonLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  async function send(file: File | null | undefined) {
    if (!file || disabled || uploading) return;
    setError(null);
    if (!documentoArquivoExtensao(file.name)) {
      setError(DOCUMENTO_ARQUIVO_FORMATO_ERRO);
      return;
    }
    if (file.size > DOCUMENTO_ARQUIVO_MAX_BYTES) {
      setError("Arquivo muito grande (máx. 25 MB).");
      return;
    }
    setUploading(true);
    try {
      const version = await uploadDocumentoArquivo(leadId, tipo, file);
      onUploaded(version);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível anexar o arquivo.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept={DOCUMENTO_ARQUIVO_ACCEPT}
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(event) => void send(event.target.files?.[0])}
    />
  );

  if (variant === "botao") {
    if (disabled) return null;
    return (
      <div className={cn("flex flex-col items-end gap-1", className)}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={uploading}
          title={description}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <FileUp className="size-3.5" aria-hidden />}
          {uploading ? "Enviando…" : buttonLabel}
        </Button>
        {input}
        {error ? (
          <p role="alert" className="max-w-xs text-right text-xs font-medium text-danger-text">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div
        className={cn(
          "flex flex-col items-start gap-3 rounded-(--radius-v2-lg) border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between",
          dragOver ? "border-interactive-400 bg-interactive-50" : "border-border-strong bg-surface-subtle",
          disabled && "opacity-80",
        )}
        onDragOver={(event) => {
          if (disabled) return;
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          void send(event.dataTransfer.files?.[0]);
        }}
      >
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-(--radius-v2-md) bg-white text-interactive-700 ring-1 ring-border">
            <UploadCloud className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
          </div>
        </div>
        {disabled ? (
          disabledReason ? (
            <p className="max-w-xs text-xs text-muted-foreground sm:text-right">{disabledReason}</p>
          ) : null
        ) : (
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="shrink-0 gap-2"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileUp className="size-4" aria-hidden />}
            {uploading ? "Enviando…" : buttonLabel}
          </Button>
        )}
        {input}
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
