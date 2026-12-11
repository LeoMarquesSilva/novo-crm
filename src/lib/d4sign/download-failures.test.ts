import { beforeEach, describe, expect, it, vi } from "vitest";

import { downloadD4SignDocumentPdf } from "@/lib/d4sign/download-document";
import { DOWNLOAD_FAILURE_ENDPOINT } from "@/lib/d4sign/download-failures";
import { collectD4SignPdfLogs } from "@/lib/d4sign/pdf-log-sync";
import { cacheSignedOpportunityPdfs } from "@/lib/d4sign/signed-pdf-cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseFake } from "@/test/supabase-fake";

vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/d4sign/download-document", () => ({ downloadD4SignDocumentPdf: vi.fn() }));
vi.mock("@/lib/d4sign/api-usage", () => ({
  logD4SignApiCall: vi.fn(),
  getD4SignQuotaStatus: vi.fn(async () => ({ remaining: 10, resetAt: null })),
}));
vi.mock("@/lib/d4sign/env", () => ({
  getD4SignEnv: vi.fn(() => ({ tokenApi: "t", apiBaseUrl: "https://d4.test", cryptKey: undefined })),
}));

const minutosAtras = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

/** Dois contratos sem PDF guardado; `falhas` é o que já está anotado no banco. */
function banco(falhas: { source: string; created_at: string }[] = []) {
  const fake = createSupabaseFake({
    tables: {
      d4sign_documents: {
        awaited: {
          data: [
            { uuid_doc: "doc-a", d4sign_status: "1" },
            { uuid_doc: "doc-b", d4sign_status: "1" },
          ],
          error: null,
        },
        maybeSingle: { data: { d4sign_status: "1" }, error: null },
      },
      d4sign_api_usage: { awaited: { data: falhas, error: null } },
    },
  });
  const storage = {
    from: () => ({
      list: async () => ({ data: [], error: null }),
      download: async () => ({ data: null, error: { message: "não existe" } }),
      upload: async () => ({ error: null }),
      remove: async () => ({ error: null }),
    }),
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({ ...(fake.client as object), storage } as never);
  return fake;
}

const anotadas = (fake: ReturnType<typeof banco>) =>
  fake.calls
    .filter((c) => c.table === "d4sign_api_usage" && c.method === "insert")
    .map((c) => c.args[0] as { endpoint: string; source: string });

const baixados = () => vi.mocked(downloadD4SignDocumentPdf).mock.calls.map((c) => c[0].uuid);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(downloadD4SignDocumentPdf).mockResolvedValue({ ok: false, error: "falhou", apiStatus: 200 } as never);
});

describe.each([
  ["PDF assinado", () => cacheSignedOpportunityPdfs({ maxDownloads: 1 })],
  ["remetente pelo log", () => collectD4SignPdfLogs({ maxDownloads: 5 })],
])("rotina de %s e download que falha", (_nome, rodar) => {
  it("anota a falha e não tenta outro na mesma rodada", async () => {
    const fake = banco();
    await rodar();
    expect(baixados()).toEqual(["doc-a"]);
    expect(anotadas(fake)).toEqual([expect.objectContaining({ endpoint: DOWNLOAD_FAILURE_ENDPOINT, source: "doc-a" })]);
  });

  it("não volta no documento que já falhou hoje", async () => {
    banco([{ source: "doc-a", created_at: minutosAtras(120) }]);
    await rodar();
    expect(baixados()).toEqual(["doc-b"]);
  });

  it("depois de uma falha, espera uma hora para baixar qualquer um", async () => {
    banco([{ source: "doc-a", created_at: minutosAtras(10) }]);
    await rodar();
    expect(baixados()).toEqual([]);
  });
});
