import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { documentoArquivoBloqueio, registrarVersaoArquivo } from "@/lib/crm/documento-arquivo-server";
import { createSupabaseFake } from "@/test/supabase-fake";
import { mockCrmSession } from "@/test/mock-crm-auth";
import { POST } from "./route";

vi.mock("@/lib/auth/server", () => ({ requireAuthApi: vi.fn() }));
vi.mock("@/lib/auth/module-access", () => ({ listUserModules: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/crm/record-lead-activity", () => ({ recordLeadActivityEvent: vi.fn() }));
vi.mock("@/lib/crm/notifications/crm-notify", () => ({ notifyAudience: vi.fn(async () => []) }));
vi.mock("@/lib/crm/documento-arquivo-server", () => ({
  documentoArquivoBloqueio: vi.fn(async () => null),
  limparEnviosAbandonados: vi.fn(async () => undefined),
  listDocumentoArquivoVersoes: vi.fn(async () => []),
  registrarVersaoArquivo: vi.fn(async () => ({
    versionId: "v-nova",
    versionNumber: 3,
    filePath: "documentos/contratos/x/v3-Contrato.docx",
    snapshot: { uploadedAt: "2026-12-08T12:00:00.000Z" },
  })),
}));

const leadId = "00000000-0000-4000-8000-000000000001";
const pasta = `documentos/contratos/${leadId}/`;
const ctx = () => ({ params: Promise.resolve({ id: leadId }) });
const post = (body: unknown) =>
  POST(new NextRequest("http://localhost", { method: "POST", body: JSON.stringify(body) }), ctx());

function setup(input: { etapa: string; taskStatus?: string | null }) {
  const fake = createSupabaseFake({
    tables: {
      oportunidades: { maybeSingle: { data: { id: leadId, etapa: input.etapa, solicitante_nome: "ACME" }, error: null } },
      contract_review_tasks: {
        maybeSingle: {
          data: input.taskStatus
            ? { id: "task-1", status: input.taskStatus, assigned_to: null, created_by: "u-pediu" }
            : null,
          error: null,
        },
      },
    },
  });
  const storage = {
    info: vi.fn(async () => ({ data: { size: 9000 }, error: null })),
    remove: vi.fn(async () => ({ data: null, error: null })),
    createSignedUploadUrl: vi.fn(async () => ({ data: { token: "tok", signedUrl: "https://x" }, error: null })),
  };
  (fake.client.storage as unknown as { from: unknown }).from = vi.fn(() => storage);
  vi.mocked(createSupabaseAdminClient).mockReturnValue(fake.client as never);
  return { fake, storage };
}

const confirmContrato = () =>
  post({ action: "confirm", tipo: "contrato", storagePath: `${pasta}envio-abc.docx`, originalFilename: "Contrato.docx" });

beforeEach(() => {
  vi.clearAllMocks();
  mockCrmSession({ role: "comercial" });
});

describe("POST documento-arquivo", () => {
  it("nova versão do contrato já pronto volta para conferência", async () => {
    const { fake } = setup({ etapa: "contrato_elaborado", taskStatus: "concluido" });
    const res = await confirmContrato();
    expect(res.status).toBe(200);
    const reopen = fake.calls.find((c) => c.table === "contract_review_tasks" && c.method === "update");
    expect(reopen?.args[0]).toEqual({ status: "em_revisao", concluido_em: null, approved_by: null, document_version_id: null });
  });

  it("contrato ainda em elaboração não mexe na tarefa", async () => {
    const { fake } = setup({ etapa: "confeccao_contrato", taskStatus: "em_revisao" });
    expect((await confirmContrato()).status).toBe(200);
    expect(fake.calls.some((c) => c.table === "contract_review_tasks" && c.method === "update")).toBe(false);
  });

  it("lead bloqueado (RD sem conversão ou perdido) não recebe arquivo", async () => {
    setup({ etapa: "confeccao_contrato", taskStatus: "pendente" });
    vi.mocked(documentoArquivoBloqueio).mockResolvedValueOnce("Negociação do RD ainda não convertida.");
    const res = await confirmContrato();
    expect(res.status).toBe(422);
    expect(registrarVersaoArquivo).not.toHaveBeenCalled();
  });

  it("caminho de outro lead ou fora do envio temporário é recusado", async () => {
    setup({ etapa: "confeccao_contrato", taskStatus: "pendente" });
    const res = await post({
      action: "confirm",
      tipo: "contrato",
      storagePath: "documentos/contratos/outro-lead/envio-abc.docx",
      originalFilename: "Contrato.docx",
    });
    expect(res.status).toBe(400);
    expect(registrarVersaoArquivo).not.toHaveBeenCalled();
  });

  it("falha ao gravar a versão apaga o arquivo enviado", async () => {
    const { storage } = setup({ etapa: "confeccao_contrato", taskStatus: "pendente" });
    vi.mocked(registrarVersaoArquivo).mockRejectedValueOnce(new Error("falhou"));
    const res = await confirmContrato();
    expect(res.status).toBe(500);
    expect(storage.remove).toHaveBeenCalledWith([`${pasta}envio-abc.docx`]);
  });

  it("proposta só em Elaboração da Proposta ou Proposta Enviada e só pelo comercial", async () => {
    setup({ etapa: "confeccao_contrato" });
    const fora = await post({ action: "create-upload-url", tipo: "proposta", filename: "Proposta.pdf" });
    expect(fora.status).toBe(422);

    mockCrmSession({ role: "financeiro" });
    setup({ etapa: "confeccao_proposta" });
    const semPermissao = await post({ action: "create-upload-url", tipo: "proposta", filename: "Proposta.pdf" });
    expect(semPermissao.status).toBe(403);
  });

  it("recusa Word antigo (.doc)", async () => {
    setup({ etapa: "confeccao_proposta" });
    const res = await post({ action: "create-upload-url", tipo: "proposta", filename: "Proposta.doc" });
    expect(res.status).toBe(422);
  });
});
