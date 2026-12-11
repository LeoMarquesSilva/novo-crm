/**
 * Remetente dos documentos D4Sign pelo log do PDF (`pdf-log.ts`).
 *
 * Fila: `log_parsed_at` nulo; pendentes primeiro, cada grupo do mais recente
 * ao mais antigo. PDF já no bucket
 * `d4sign-contracts` é lido sem cota; os demais custam 1 `documents/download`
 * cada (e, se finalizados, ficam no bucket — substitui o antigo pré-cache).
 */
import { logD4SignApiCall } from "@/lib/d4sign/api-usage";
import { downloadD4SignDocumentPdf } from "@/lib/d4sign/download-document";
import { recentD4SignDownloadFailures, recordD4SignDownloadFailure } from "@/lib/d4sign/download-failures";
import { getD4SignEnv } from "@/lib/d4sign/env";
import { isPdfBytes } from "@/lib/d4sign/pdf-bytes";
import { readD4SignPdfLog, type D4SignLogActor } from "@/lib/d4sign/pdf-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const BUCKET = "d4sign-contracts";

/** Prazos de 1 download no sync (medido ~30s); somados dão o pior caso. */
const DOWNLOAD_API_TIMEOUT_MS = 15_000;
const DOWNLOAD_FILE_TIMEOUT_MS = 25_000;
const DOWNLOAD_WORST_CASE_MS = DOWNLOAD_API_TIMEOUT_MS + DOWNLOAD_FILE_TIMEOUT_MS;

/** Lê o log e grava remetente/data de envio. Nunca lança. */
export async function recordD4SignPdfLog(
  uuid: string,
  bytes: ArrayBuffer | Uint8Array,
): Promise<D4SignLogActor | null> {
  const supabase = createSupabaseAdminClient();
  let sender: D4SignLogActor | null = null;
  try {
    const log = await readD4SignPdfLog(bytes);
    sender = log.sentBy ?? log.createdBy;
  } catch (error) {
    console.warn("[D4Sign] log do PDF ilegível", uuid, error instanceof Error ? error.message : error);
  }
  const { error } = await supabase
    .from("d4sign_documents")
    .update({
      log_parsed_at: new Date().toISOString(),
      ...(sender
        ? { sent_by_name: sender.name, sent_by_email: sender.email, sent_at: sender.at }
        : {}),
    })
    .eq("uuid_doc", uuid);
  if (error) console.warn("[D4Sign] remetente não gravado", uuid, error.message);
  return sender;
}

export async function collectD4SignPdfLogs(options: {
  maxDownloads: number;
  maxFromCache?: number;
  /** Instante (ms) em que a rodada precisa ter terminado; novo download só se couber. */
  deadline?: number;
}): Promise<{ fromCache: number; downloaded: number; senders: number; error?: string }> {
  const supabase = createSupabaseAdminClient();
  const bucket = supabase.storage.from(BUCKET);
  const result = { fromCache: 0, downloaded: 0, senders: 0 } as {
    fromCache: number;
    downloaded: number;
    senders: number;
    error?: string;
  };

  // Pendentes primeiro (é o que a área dos sócios mostra), depois o resto;
  // em cada grupo, do mais recente ao mais antigo.
  const pendingIn = '("2","3","sent","processing")';
  const base = () =>
    supabase
      .from("d4sign_documents")
      .select("uuid_doc, d4sign_status")
      .is("log_parsed_at", null)
      .order("created_at_d4sign", { ascending: false, nullsFirst: false })
      .order("name_document", { ascending: false, nullsFirst: false })
      .limit(60);
  const [{ data: pending, error }, { data: rest, error: restError }] = await Promise.all([
    base().in("d4sign_status", ["2", "3", "sent", "processing"]),
    base().not("d4sign_status", "in", pendingIn),
  ]);
  if (error) throw error;
  if (restError) throw restError;
  const queue = [...(pending ?? []), ...(rest ?? [])];
  if (queue.length === 0) return result;

  const { data: files } = await bucket.list("", { limit: 1000 });
  const cachedNames = new Set(
    (files ?? [])
      .filter((f) => Number((f.metadata as { size?: unknown } | null)?.size ?? 0) > 0)
      .map((f) => f.name),
  );

  const maxFromCache = options.maxFromCache ?? 25;
  const env = getD4SignEnv();
  const failures = await recentD4SignDownloadFailures();
  let downloadsStopped = !env.tokenApi || failures.pause;
  for (const doc of queue) {
    const path = `${doc.uuid_doc}.pdf`;
    if (cachedNames.has(path)) {
      if (result.fromCache >= maxFromCache) continue;
      const { data } = await bucket.download(path);
      if (!data) continue;
      result.fromCache += 1;
      if (await recordD4SignPdfLog(doc.uuid_doc, await data.arrayBuffer())) result.senders += 1;
      continue;
    }

    if (downloadsStopped || result.downloaded >= options.maxDownloads) continue;
    if (failures.uuids.has(doc.uuid_doc)) continue;
    if (options.deadline && Date.now() + DOWNLOAD_WORST_CASE_MS > options.deadline) {
      downloadsStopped = true;
      continue;
    }
    result.downloaded += 1;
    const downloaded = await downloadD4SignDocumentPdf({
      uuid: doc.uuid_doc,
      apiBaseUrl: env.apiBaseUrl,
      tokenApi: env.tokenApi,
      cryptKey: env.cryptKey,
      timeoutMs: DOWNLOAD_API_TIMEOUT_MS,
      fileTimeoutMs: DOWNLOAD_FILE_TIMEOUT_MS,
    });
    if (downloaded.apiStatus !== null) {
      logD4SignApiCall({
        endpoint: "documents/download",
        method: "POST",
        source: "cron-log",
        httpStatus: downloaded.apiStatus,
      });
    }
    if (!downloaded.ok || !isPdfBytes(downloaded.bytes)) {
      result.error = downloaded.ok ? "D4Sign não retornou PDF." : downloaded.error;
      await recordD4SignDownloadFailure(doc.uuid_doc);
      // Cota ou indisponibilidade: para as baixas desta rodada; cache segue.
      downloadsStopped = true;
      continue;
    }
    if (await recordD4SignPdfLog(doc.uuid_doc, downloaded.bytes)) result.senders += 1;
    // Só finalizado vai para o bucket: o PDF de pendente muda a cada assinatura.
    if (doc.d4sign_status === "1") {
      const { error: uploadError } = await bucket.upload(path, downloaded.bytes, {
        contentType: "application/pdf",
        upsert: true,
      });
      if (uploadError) console.error("Falha ao armazenar PDF D4Sign em cache", uploadError);
    }
  }
  return result;
}
