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
import { getD4SignQuotaStatus } from "@/lib/d4sign/api-usage";
import { cancelD4SignDocument } from "@/lib/d4sign/cancel-document";
import { D4SignPinsError } from "@/lib/d4sign/pins-error";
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
vi.mock("@/lib/d4sign/api-usage", () => ({
  getD4SignQuotaStatus: vi.fn(async () => ({ remaining: 10, resetAt: null })),
  logD4SignApiCall: vi.fn(),
}));
vi.mock("@/lib/d4sign/resolve-client-folder", () => ({ resolveClientFolder: vi.fn(async () => null) }));
vi.mock("@/lib/d4sign/cancel-document", () => ({
  cancelD4SignDocument: vi.fn(async () => ({ ok: true, status: "6" })),
}));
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
const cancelDocument = vi.fn();

function setup({ pendente = false }: { pendente?: boolean } = {}) {
  const fake = createSupabaseFake({
    tables: {
      oportunidades: {
        maybeSingle: {
          data: {
            id: leadId,
            solicitante_nome: "ACME",
            etapa: "contrato_elaborado",
            d4sign_document_uuid: pendente ? "doc-antigo" : null,
            d4sign_status: pendente ? "3" : null,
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
  cancelDocument.mockResolvedValue({ statusId: "6", statusName: "Cancelado", whoCanceled: null });
  vi.mocked(D4SignConnector.fromEnv).mockReturnValue({ sendDocumentForSignature, cancelDocument } as never);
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

  const pdfConferido = { id: "v-conferida", versionNumber: 2, filePath: "documentos/contratos/x/v2-Contrato.pdf" };
  const posicao = {
    email: client.email,
    tipo: "rubrica",
    pagina: 2,
    x: 700,
    y: 1059,
    larguraPagina: 794,
    alturaPagina: 1123,
  };

  it("posições marcadas no PDF vão como pins, com a do sócio no e-mail escolhido", async () => {
    setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);

    const res = await send({
      signers: [client],
      firmSigners: [{ email: "assinaturadigital@bpplaw.com.br" }],
      posicoes: {
        versionId: "v-conferida",
        pins: [posicao, { ...posicao, email: "gustavo@bpplaw.com.br", tipo: "assinatura", pagina: 1 }],
      },
    });
    expect(res.status).toBe(200);
    const sent = sendDocumentForSignature.mock.calls[0]![0] as { pins: unknown[] };
    expect(sent.pins).toEqual([
      { email: client.email, page: 2, position_x: 700, position_y: 1059, page_width: 794, page_height: 1123, type: 1 },
      {
        email: "assinaturadigital@bpplaw.com.br",
        page: 1,
        position_x: 700,
        position_y: 1059,
        page_width: 794,
        page_height: 1123,
        type: 0,
      },
    ]);
  });

  it("posições de outra versão do arquivo interrompem o envio", async () => {
    setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);

    const res = await send({ signers: [client], posicoes: { versionId: "v-antiga", pins: [posicao] } });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("POSICOES_DESATUALIZADAS");
    expect(sendDocumentForSignature).not.toHaveBeenCalled();
  });

  it("sem cota de addpins, nem começa o envio", async () => {
    setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);
    vi.mocked(getD4SignQuotaStatus).mockResolvedValueOnce({ remaining: 0, resetAt: null } as never);

    const res = await send({ signers: [client], posicoes: { versionId: "v-conferida", pins: [posicao] } });
    expect(res.status).toBe(429);
    expect(sendDocumentForSignature).not.toHaveBeenCalled();
  });

  it("se a D4Sign não grava os pins, descarta o documento, libera o envio e mostra o erro", async () => {
    const fake = setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);
    sendDocumentForSignature.mockRejectedValue(new D4SignPinsError("doc-sem-pins", "D4Sign HTTP 400"));

    const res = await send({ signers: [client], posicoes: { versionId: "v-conferida", pins: [posicao] } });
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.code).toBe("PINS_FAILED");
    expect(body.error).toContain("não foi enviado a ninguém");
    expect(cancelDocument).toHaveBeenCalledWith("doc-sem-pins", expect.any(String), { source: "crm-send-pins" });
    // A trava volta ao status anterior e o lead não muda de etapa.
    expect(fake.calls).toContainEqual({ table: "document_instances", method: "update", args: [{ status: "generated" }] });
    expect(fake.calls.some((c) => c.table === "d4sign_documents" && c.method === "upsert")).toBe(false);
  });

  const reenvio = {
    signers: [client],
    resend: { confirmCancelPrevious: true },
    posicoes: { versionId: "v-conferida", pins: [posicao] },
  };
  type Envio = { beforeSend?: (uuid: string) => Promise<void> };

  it("no reenvio com pins, o anterior só é cancelado depois de o novo estar montado", async () => {
    setup({ pendente: true });
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);
    sendDocumentForSignature.mockImplementation(async (input: Envio) => {
      expect(cancelD4SignDocument).not.toHaveBeenCalled();
      await input.beforeSend!("doc-novo");
      expect(cancelD4SignDocument).toHaveBeenCalledWith(expect.objectContaining({ uuid: "doc-antigo" }));
      return { documentUuid: "doc-novo", primarySignatureLink: null, signatureLinks: [], signerKeys: [] };
    });

    expect((await send(reenvio)).status).toBe(200);
  });

  it("no reenvio, se os pins falham o documento anterior continua valendo", async () => {
    setup({ pendente: true });
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);
    sendDocumentForSignature.mockRejectedValue(new D4SignPinsError("doc-sem-pins", "D4Sign HTTP 400"));

    const res = await send(reenvio);
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("O envio anterior continua valendo");
    expect(cancelD4SignDocument).not.toHaveBeenCalled();
  });

  it("no reenvio, se o anterior não puder ser cancelado, o novo é descartado", async () => {
    setup({ pendente: true });
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);
    vi.mocked(cancelD4SignDocument).mockResolvedValueOnce({
      ok: false,
      reason: "quota_exhausted",
      message: "Limite de cancelamentos atingido.",
    });
    sendDocumentForSignature.mockImplementation(async (input: Envio) => {
      await input.beforeSend!("doc-novo");
      throw new Error("não deveria enviar");
    });

    const res = await send(reenvio);
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("PREVIOUS_CANCEL_FAILED");
    expect(cancelDocument).toHaveBeenCalledWith("doc-novo", expect.any(String), expect.anything());
  });

  it("posições alteradas depois que a tela abriu interrompem o envio, mesmo sem nenhuma na tela", async () => {
    setup();
    vi.mocked(resolveContratoAnexadoParaEnvio).mockResolvedValue(pdfConferido);

    const res = await send({
      signers: [client],
      posicoes: { versionId: "v-conferida", pins: [], vistasEm: "2026-12-11T13:00:00.000Z" },
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("POSICOES_MUDARAM");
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
