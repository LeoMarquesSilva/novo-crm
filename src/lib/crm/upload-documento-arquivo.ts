import { createSupabaseClient } from "@/lib/supabase/client";
import type { DocumentoArquivoSnapshot, DocumentoArquivoTipo } from "@/lib/crm/documentos-por-arquivo";

export type DocumentoArquivoVersaoView = {
  id: string;
  version_number: number;
  generated_file_path: string | null;
  generated_at: string;
  file_available: boolean;
  upload: DocumentoArquivoSnapshot | null;
  /** Quem anexou, com a foto (vem na lista do servidor). */
  autor?: { nome: string; avatarUrl: string | null } | null;
};

/**
 * Sobe a proposta ou o contrato direto do navegador para o Storage (URL assinada) e grava a
 * versão no lead. Mesmo caminho dos arquivos da DUE (`upload-due-ppt.ts`).
 */
export async function uploadDocumentoArquivo(
  leadId: string,
  tipo: DocumentoArquivoTipo,
  file: File,
): Promise<DocumentoArquivoVersaoView> {
  const base = `/api/crm/leads/${encodeURIComponent(leadId)}/documento-arquivo`;
  const urlRes = await fetch(base, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "create-upload-url", tipo, filename: file.name }),
  });
  const urlPayload = (await urlRes.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    token?: string;
    storagePath?: string;
    contentType?: string;
  };
  if (!urlRes.ok || !urlPayload.ok || !urlPayload.token || !urlPayload.storagePath) {
    throw new Error(urlPayload.error ?? "Não foi possível preparar o envio do arquivo.");
  }

  const supabase = createSupabaseClient();
  const { error: uploadError } = await supabase.storage
    .from("generated-documents")
    .uploadToSignedUrl(urlPayload.storagePath, urlPayload.token, file, {
      contentType: urlPayload.contentType || file.type || undefined,
    });
  if (uploadError) throw new Error(uploadError.message || "Falha ao enviar o arquivo.");

  const confirmRes = await fetch(base, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "confirm",
      tipo,
      storagePath: urlPayload.storagePath,
      originalFilename: file.name,
    }),
  });
  const confirmPayload = (await confirmRes.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    version?: DocumentoArquivoVersaoView;
  };
  if (!confirmRes.ok || !confirmPayload.ok || !confirmPayload.version) {
    throw new Error(confirmPayload.error ?? "Não foi possível anexar o arquivo.");
  }
  return confirmPayload.version;
}

export async function fetchDocumentoArquivoVersoes(
  leadId: string,
  tipo: DocumentoArquivoTipo,
): Promise<DocumentoArquivoVersaoView[]> {
  const res = await fetch(
    `/api/crm/leads/${encodeURIComponent(leadId)}/documento-arquivo?tipo=${tipo}`,
    { cache: "no-store" },
  );
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    versions?: DocumentoArquivoVersaoView[];
  };
  if (!res.ok || !json.ok) throw new Error(json.error ?? "Não foi possível carregar os arquivos.");
  return json.versions ?? [];
}
