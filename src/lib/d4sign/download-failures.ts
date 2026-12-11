/**
 * Download que falhou nas rotinas automáticas do sync (PDF assinado e leitura do remetente).
 *
 * Cada tentativa gasta uma chamada da cota da D4Sign mesmo quando falha, e a falha não aparecia na
 * contagem de cota: a rodada voltava no mesmo arquivo a cada 5 minutos. Agora a falha fica anotada em
 * `d4sign_api_usage` (`cursor/download-failure`, `source` = uuid; `http_status` nulo, fora da cota, como
 * os cursores): o documento só é tentado de novo no dia seguinte, e as rotinas esperam uma hora antes de
 * baixar qualquer outro. Quem abre o PDF na tela não é afetado.
 */
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const DOWNLOAD_FAILURE_ENDPOINT = "cursor/download-failure";

const RETRY_DOCUMENT_AFTER_MS = 24 * 60 * 60 * 1000;
const PAUSE_AFTER_FAILURE_MS = 60 * 60 * 1000;

export async function recentD4SignDownloadFailures(): Promise<{ pause: boolean; uuids: Set<string> }> {
  const { data, error } = await createSupabaseAdminClient()
    .from("d4sign_api_usage")
    .select("source, created_at")
    .eq("endpoint", DOWNLOAD_FAILURE_ENDPOINT)
    .gte("created_at", new Date(Date.now() - RETRY_DOCUMENT_AFTER_MS).toISOString())
    .limit(1000);
  if (error) {
    console.warn("[D4Sign] falhas de download não lidas", error.message);
    return { pause: false, uuids: new Set() };
  }
  const rows = (data ?? []) as { source: string | null; created_at: string }[];
  return {
    pause: rows.some((r) => Date.parse(r.created_at) > Date.now() - PAUSE_AFTER_FAILURE_MS),
    uuids: new Set(rows.flatMap((r) => (r.source ? [r.source] : []))),
  };
}

export async function recordD4SignDownloadFailure(uuid: string): Promise<void> {
  const { error } = await createSupabaseAdminClient()
    .from("d4sign_api_usage")
    .insert({ endpoint: DOWNLOAD_FAILURE_ENDPOINT, method: "POST", source: uuid, http_status: null });
  if (error) console.warn("[D4Sign] falha de download não anotada", uuid, error.message);
}
