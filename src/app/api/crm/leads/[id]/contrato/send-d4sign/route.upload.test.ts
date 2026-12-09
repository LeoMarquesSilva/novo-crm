import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  downloadDocumentoArquivo,
  findLatestDocumentoArquivo,
  mergeDocumentoArquivoSnapshot,
  resolveContratoAnexadoParaEnvio,
} from "@/lib/crm/documento-arquivo-server";
import { persistGeneratedDocumentVersion } from "@/lib/crm/persist-generated-document-version";
import { renderContratoDocx } from "@/lib/crm/render-contrato-docx";
import { createSupabaseFake } from "@/test/supabase-fake";
import { mockCrmSession } from "@/test/mock-crm-auth";
import { D4SignConnector } from "@/modules/crm/infrastructure/integrations/d4sign-client";
import { POST } from "./route";

// Contrato por arquivo (montador inativo — padrão sem NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS).

vi.mock("@/lib/auth/server", () => ({ requireAuthApi: vi.fn() }));
vi.mock("@/lib/auth/module-access", () => ({ listUserModules: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/crm/proposta-document-data", () => ({
  loadDefaultContratoTemplate: vi.fn(async () => ({ id: "tpl-1", name: "Contrato" })),
  loadDocumentTemplateById: vi.fn(),
  buildContratoDocumentSnapshot: vi.fn(async () => ({ fieldByCode: {}, empresasIntake: [] })),
  buildGeneratedContratoDocxFilePath: vi.fn(() => "documentos/contratos/x/v2.docx"),
  sanitizeFilenamePart: vi.fn((s: string) => s),
}));
vi.mock("@/lib/crm/documento-arquivo-server", () => ({
  downloadDocumentoArquivo: vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
  findLatestDocumentoArquivo: vi.fn(),
  mergeDocumentoArquivoSnapshot: vi.fn(async () => undefined),
  resolveContratoAnexadoParaEnvio: vi.fn(),
}));
vi.mock("@/lib/crm/render-contrato-docx", () => ({ renderContratoDocx: vi.fn(async () => Buffer.from("docx")) }));
vi.mock("@/lib/crm/persist-generated-document-version", () => ({
  persistGeneratedDocumentVersion: vi.fn(async () => ({ versionId: "gerada" })),
}));
vi.mock("@/lib/crm/record-lead-activity", () => ({ recordLeadActivityEvent: vi.fn() }));
vi.mock("@/lib/d4sign/env", () => ({ assertD4SignSendEnv: vi.fn(() => ({ safeUuid: "safe-1" })) }));
vi.mock("@/lib/d4sign/resolve-client-folder", () => ({ resolveClientFolder: vi.fn(async () => null) }));
vi.mock("@/lib/d4sign/webhook-registration", () => ({ ensureSafeWebhookV2: vi.fn(async () => undefined) }));
vi.mock("@/lib/d4sign/enrich-documents", () => ({
  PENDING_D4SIGN_STATUSES: new Set(["2", "3", "sent", "processing"]),
  pickDocumentsToEnrich: vi.fn(async () => []),
  enrichDocuments: vi.fn(),
}));
vi.mock("@/modules/crm/infrastructure/integrations/d4sign-client", () => ({
  D4SignConnector: { fromEnv: vi.fn() },
}));

const leadId = "00000000-0000-4000-8000-000000000001";
const ctx = () => ({ params: Promise.resolve({ id: leadId }) });
const send = (body: unknown) =>
  POST(new NextRequest("http://localhost", { method: "POST", body: JSON.stringify(body) }), ctx());
const client = { email: "diretor@cliente.com", role: "CONTRATANTE" };

const sendDocumentForSignature = vi.fn();

function setup() {
  const fake = createSupabaseFake({
    tables: {
      oportunidades: {
        maybeSingle: {
          data: {
            id: leadId,
            solicitante_nome: "ACME",
            etapa: "contrato_elaborado",
            d4sign_document_uuid: null,
            d4sign_status: null,
            d4sign_signers: [],
            cliente_id: null,
          },
          error: null,
        },
      },
      contract_review_tasks: {
        maybeSingle: {
          data: { status: "concluido", concluido_em: "2026-12-03T20:31:14Z", prazo_revisao: null, document_version_id: "v-conferida" },
          error: null,
        },
      },
      document_instances: {
        maybeSingle: {
          data: {
            id: "inst-1",
            current_version: 2,
            status: "generated",
            // Posições salvas pelo montador antigo: não valem para um arquivo anexado.
            data_json: {
              pins_signatarios: [
                { email: "__client__", page: 0, position_x: 411, position_y: 515, page_width: 794, page_height: 1123 },
              ],
            },
          },
          error: null,
        },
        awaited: { data: [{ id: "inst-1" }], error: null },
      },
    },
    rpc: { register_contract_sent_atomic: { data: { transition_id: "tr-1" }, error: null } },
  });
  vi.mocked(createSupabaseAdminClient).mockReturnValue(fake.client as never);
  return fake;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCrmSession({ role: "comercial" });
  sendDocumentForSignature.mockResolvedValue({
    documentUuid: "doc-novo",
    primarySignatureLink: null,
    signatureLinks: [],
    signerKeys: [],
  });
  vi.mocked(D4SignConnector.fromEnv).mockReturnValue({ sendDocumentForSignature } as never);
});

describe("POST send-d4sign — contrato por arquivo", () => {
  it("envia o PDF conferido como está, sem remontar o Word e sem as posições do montador", async () => {
    setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue({
      id: "v-conferida",
      versionNumber: 2,
      filePath: "documentos/contratos/x/v2-Contrato.pdf",
    });

    const res = await send({ signers: [client] });
    expect(res.status).toBe(200);

    expect(resolveContratoAnexadoParaEnvio).toHaveBeenCalledWith(expect.anything(), {
      instanceId: "inst-1",
      reviewedVersionId: "v-conferida",
    });
    expect(downloadDocumentoArquivo).toHaveBeenCalledWith(expect.anything(), "documentos/contratos/x/v2-Contrato.pdf");
    expect(renderContratoDocx).not.toHaveBeenCalled();
    expect(persistGeneratedDocumentVersion).not.toHaveBeenCalled();

    const sent = sendDocumentForSignature.mock.calls[0]![0] as { file: Blob; fileName: string; pins?: unknown };
    expect(sent.file.type).toBe("application/pdf");
    expect(sent.fileName).toMatch(/^Contrato-ACME-v2-.+\.pdf$/);
    expect(sent.pins).toBeUndefined();

    expect(mergeDocumentoArquivoSnapshot).toHaveBeenCalledWith(
      expect.anything(),
      "v-conferida",
      expect.objectContaining({ sentToD4Sign: true, d4signDocumentUuid: "doc-novo" }),
    );
  });

  it("contrato gerado pelo montador antes da mudança segue as checagens antigas", async () => {
    setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(null);
    vi.mocked(findLatestDocumentoArquivo).mockResolvedValue({
      id: "v-gerada",
      versionNumber: 1,
      filePath: "documentos/contratos/x/v1.docx",
      snapshot: { templateId: "tpl-1" },
    });

    const res = await send({ signers: [client] });
    // Campos do builder vazios neste teste: o envio antigo cobra as pendências.
    expect(res.status).toBe(422);
    expect((await res.json()).pending).toBeTruthy();
    expect(sendDocumentForSignature).not.toHaveBeenCalled();
  });

  it("sem arquivo anexado nem contrato gerado, pede o arquivo", async () => {
    setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(null);
    vi.mocked(findLatestDocumentoArquivo).mockResolvedValue(null);

    const res = await send({ signers: [client] });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toContain("Anexe o arquivo do contrato");
    expect(sendDocumentForSignature).not.toHaveBeenCalled();
  });
});
