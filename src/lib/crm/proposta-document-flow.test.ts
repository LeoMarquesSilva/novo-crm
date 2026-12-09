import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as previewProposal } from "@/app/api/crm/leads/[id]/document/preview/route";
import { POST as generateProposal } from "@/app/api/crm/leads/[id]/document/generate-docx/route";
import { POST as generatePdf } from "@/app/api/crm/leads/[id]/document/generate-pdf/route";
import { generatePropostaFile } from "./generate-proposta-file";
import { requireAuthApi } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  PROPOSTA_INVESTIMENTO_TIPOS_CATALOG,
} from "@/data/proposta-investimento-catalog";
import { PROPOSTA_TIPOS_CATALOG } from "@/data/proposta-tipos-catalog";
import { buildPropostaDocumentSnapshot, loadDocumentTemplateById, type PropostaDocumentSnapshot, type PropostaDocumentTemplate } from "./proposta-document-data";
import { readModeloPropostaTemplateBuffer, renderCanonicalProposalDocx } from "./render-proposta-docx";
import { buildPropostaPdf } from "./proposta-pdf-builder";
import { PROPOSAL_DOCX_MIME } from "./proposta-render-request";

vi.mock("@/lib/crm/proposta-pdf-builder", () => ({ buildPropostaPdf: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ requireAuthApi: vi.fn() }));
vi.mock("@/lib/auth/module-access", () => ({ listUserModules: vi.fn(async () => []) }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/crm/proposta-document-data", () => ({
  buildPropostaDocumentSnapshot: vi.fn(),
  loadDocumentTemplateById: vi.fn(),
  loadDefaultDocumentTemplate: vi.fn(),
  buildGeneratedDocxFilePath: vi.fn(() => "documentos/propostas/lead/v3.docx"),
  sanitizeFilenamePart: vi.fn(() => "ACME"),
}));
vi.mock("@/lib/crm/render-proposta-docx", () => ({
  readModeloPropostaTemplateBuffer: vi.fn(),
  renderCanonicalProposalDocx: vi.fn(),
}));

const leadId = "00000000-0000-4000-8000-000000000001";
const templateId = "00000000-0000-4000-8000-000000000002";
const generatedAt = "2026-09-02T16:00:00.000Z";
const wordBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 12, 34, 56]);
const templateBytes = Buffer.from("official-template-fixture");
const template: PropostaDocumentTemplate = {
  id: templateId, name: "Proposta BP", documentType: "proposta", templatePath: "private/bp.docx",
  isActive: true, version: 1, metadata: {}, fields: [],
};
const canonical: PropostaDocumentSnapshot["canonical"] = {
  generatedAt, templateData: { EMPRESA: "ACME", RESPONSAVEL: "Maria Silva" }, escopoSections: [],
};

type FakeDatabaseResult = { data: unknown; error: null };
type FakeDatabaseQuery = {
  select: () => FakeDatabaseQuery;
  eq: () => FakeDatabaseQuery;
  maybeSingle: () => Promise<FakeDatabaseResult>;
  single: () => Promise<FakeDatabaseResult>;
  insert: (value: unknown) => FakeDatabaseQuery;
  update: (value: unknown) => FakeDatabaseQuery;
  then: Promise<FakeDatabaseResult>["then"];
};
const mutations = vi.fn<(operation: string, table: string, value: unknown) => void>();
const uploadGeneratedDocument = vi
  .fn<
    (
      path: string,
      bytes: Uint8Array,
      options: { contentType: string; upsert: boolean },
    ) => Promise<{ error: { message: string } | null }>
  >()
  .mockResolvedValue({ error: null });
const from = vi.fn((table: string) => {
  const data = table === "oportunidades"
    ? { id: leadId, solicitante_nome: "ACME" }
    : table === "document_instances" ? { id: "instance-1", current_version: 2 } : null;
  const result = Promise.resolve({ data, error: null });
  const query: FakeDatabaseQuery = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(() => result),
    single: vi.fn(() => result),
    insert: vi.fn((value: unknown) => { mutations("insert", table, value); return query; }),
    update: vi.fn((value: unknown) => { mutations("update", table, value); return query; }),
    then: result.then.bind(result),
  };
  return query;
});
const supabase = {
  from,
  storage: {
    from: vi.fn(() => ({
      upload: uploadGeneratedDocument,
    })),
  },
} as unknown as ReturnType<typeof createSupabaseAdminClient>;

function snapshot(pending: string[] = []): PropostaDocumentSnapshot {
  return {
    canonical,
    pending,
    responsavel: "Maria Silva",
    templateData: canonical.templateData,
    fieldByCode: { cp_cliente_cidade: "Curitiba" },
    areas: [],
    catalog: { scope: PROPOSTA_TIPOS_CATALOG, investment: PROPOSTA_INVESTIMENTO_TIPOS_CATALOG },
  };
}
function request(body: Record<string, unknown>) {
  return new NextRequest(`http://localhost/api/crm/leads/${leadId}/document`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
const context = () => ({ params: Promise.resolve({ id: leadId }) });

// Estes testes cobrem o editor da proposta (montador ativo). Com a proposta por arquivo
// (padrão desde 03/12/2026) as rotas de gerar respondem 409 — ver o último teste.
beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS", "1"));
afterEach(() => vi.unstubAllEnvs());

beforeEach(() => {
  vi.resetAllMocks();
  uploadGeneratedDocument.mockResolvedValue({ error: null });
  vi.mocked(buildPropostaPdf).mockResolvedValue(new Uint8Array(Buffer.from("%PDF-1.7 fixture")));
  vi.mocked(requireAuthApi).mockResolvedValue({
    ok: true,
    user: { id: "auth-1", email: "maria@bp.com.br" },
    profile: { id: "user-1", auth_user_id: "auth-1", role: "comercial", full_name: "Maria Silva", avatar_url: null, area: null },
  } as Awaited<ReturnType<typeof requireAuthApi>>);
  vi.mocked(createSupabaseAdminClient).mockReturnValue(supabase);
  vi.mocked(loadDocumentTemplateById).mockResolvedValue(template);
  vi.mocked(buildPropostaDocumentSnapshot).mockResolvedValue(snapshot());
  vi.mocked(readModeloPropostaTemplateBuffer).mockReturnValue(templateBytes);
  vi.mocked(renderCanonicalProposalDocx).mockReturnValue(Buffer.from(wordBytes));
});

describe("proposal document route and engine flow", () => {
  it("com a proposta por arquivo (montador inativo) não gera Word nem PDF", async () => {
    vi.stubEnv("NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS", "");
    const word = await generateProposal(request({ templateId, generatedAt, responsavel: "Ana" }), context());
    const pdf = await generatePdf(request({ templateId, generatedAt, responsavel: "Ana" }), context());
    expect(word.status).toBe(409);
    expect(pdf.status).toBe(409);
    expect(renderCanonicalProposalDocx).not.toHaveBeenCalled();
    expect(mutations).not.toHaveBeenCalled();
  });

  it("baixa a prévia com pendências, encaminha o draft ao snapshot e não persiste nada", async () => {
    vi.mocked(buildPropostaDocumentSnapshot).mockResolvedValue(snapshot(["Cidade"]));
    const draftValues = { cp_cliente_cidade: "Porto Alegre", cp_escopo_detalhe_json: "{}" };
    const response = await previewProposal(request({ templateId, generatedAt, responsavel: "Ana Souza", draftValues }), context());

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(PROPOSAL_DOCX_MIME);
    expect(response.headers.get("X-Document-Pending")).toBe("1");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(wordBytes);
    expect(buildPropostaDocumentSnapshot).toHaveBeenCalledWith({
      supabase, oportunidadeId: leadId, template, generatedAt: new Date(generatedAt), draftValues, responsavel: "Ana Souza",
    });
    expect(renderCanonicalProposalDocx).toHaveBeenCalledWith(canonical, templateBytes);
    expect(from.mock.calls.map(([table]) => table)).toEqual(["oportunidades"]);
    expect(mutations).not.toHaveBeenCalled();
  });

  it("gera oficialmente com o mesmo renderer, usando snapshot persistido e versionando só depois", async () => {
    const response = await generateProposal(request({ templateId, generatedAt, responsavel: "Nome do browser" }), context());

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(PROPOSAL_DOCX_MIME);
    expect(response.headers.get("X-Document-Version")).toBe("3");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(wordBytes);
    expect(buildPropostaDocumentSnapshot).toHaveBeenCalledWith({ supabase, oportunidadeId: leadId, template, generatedAt: new Date(generatedAt) });
    expect(readModeloPropostaTemplateBuffer).toHaveBeenCalledWith(undefined, template.templatePath);
    expect(renderCanonicalProposalDocx).toHaveBeenCalledWith(canonical, templateBytes);
    expect(mutations.mock.calls.map(([operation, table]) => [operation, table])).toEqual([
      ["insert", "document_versions"], ["update", "document_instances"],
    ]);
    expect(uploadGeneratedDocument).toHaveBeenCalledWith(
      "documentos/propostas/lead/v3.docx",
      Buffer.from(wordBytes),
      {
        contentType: PROPOSAL_DOCX_MIME,
        upsert: true,
      },
    );
    expect(uploadGeneratedDocument.mock.invocationCallOrder[0]).toBeLessThan(
      mutations.mock.invocationCallOrder[0],
    );
    expect(mutations.mock.calls[0][2]).toMatchObject({ version_number: 3, data_snapshot: { canonical, generatedAt } });
    expect(vi.mocked(renderCanonicalProposalDocx).mock.invocationCallOrder[0]).toBeLessThan(mutations.mock.invocationCallOrder[0]);
  });

  it("bloqueia geração oficial com pendências antes de renderizar ou gravar versão", async () => {
    vi.mocked(buildPropostaDocumentSnapshot).mockResolvedValue(snapshot(["Enviado por"]));
    const response = await generateProposal(request({ templateId, generatedAt }), context());

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ ok: false, pending: ["Enviado por"] });
    expect(renderCanonicalProposalDocx).not.toHaveBeenCalled();
    expect(from.mock.calls.map(([table]) => table)).toEqual(["oportunidades"]);
    expect(mutations).not.toHaveBeenCalled();
  });

  it("não cria nem altera instância ou versão quando o renderer falha", async () => {
    vi.mocked(renderCanonicalProposalDocx).mockImplementationOnce(() => { throw new Error("Template inválido"); });
    const response = await generateProposal(request({ templateId, generatedAt }), context());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, error: "Template inválido" });
    expect(from.mock.calls.map(([table]) => table)).toEqual(["oportunidades"]);
    expect(mutations).not.toHaveBeenCalled();
  });

  it("prévia PDF monta o arquivo direto dos dados canônicos, sem conversor nem mutações", async () => {
    const response = await previewProposal(request({ templateId, generatedAt, format: "pdf" }), context());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(await response.text()).toBe("%PDF-1.7 fixture");
    expect(buildPropostaPdf).toHaveBeenCalledWith(canonical);
    expect(renderCanonicalProposalDocx).not.toHaveBeenCalled();
    expect(mutations).not.toHaveBeenCalled();
  });

  it("gera PDF direto dos dados canônicos antes de criar versão e registra o formato correto", async () => {
    const response = await generatePdf(request({ templateId, generatedAt }), context());
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toContain(".pdf");
    expect(await response.text()).toBe("%PDF-1.7 fixture");
    expect(buildPropostaPdf).toHaveBeenCalledWith(canonical);
    expect(uploadGeneratedDocument).toHaveBeenCalledWith(
      "documentos/propostas/lead/v3.pdf",
      new Uint8Array(Buffer.from("%PDF-1.7 fixture")),
      { contentType: "application/pdf", upsert: true },
    );
    expect(mutations.mock.calls[0][2]).toMatchObject({ generated_file_path: "documentos/propostas/lead/v3.pdf", data_snapshot: { format: "pdf" } });
    expect(vi.mocked(buildPropostaPdf).mock.invocationCallOrder[0]).toBeLessThan(mutations.mock.invocationCallOrder[0]);
  });

  it("não cria versão quando o Storage recusa o arquivo oficial", async () => {
    uploadGeneratedDocument.mockResolvedValueOnce({
      error: { message: "bucket indisponível" },
    });

    const response = await generateProposal(
      request({ templateId, generatedAt }),
      context(),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      error: "Não foi possível armazenar o documento gerado: bucket indisponível",
    });
    expect(mutations).not.toHaveBeenCalled();
  });

  it("falha ao montar o PDF não grava arquivo nem cria versão", async () => {
    vi.mocked(buildPropostaPdf).mockRejectedValueOnce(new Error("Arquivo do modelo PDF ausente"));
    const response = await generatePdf(request({ templateId, generatedAt }), context());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, error: "Arquivo do modelo PDF ausente" });
    expect(uploadGeneratedDocument).not.toHaveBeenCalled();
    expect(mutations).not.toHaveBeenCalled();
  });

  it("PDF respeita o bloqueio de pendências antes de montar ou persistir", async () => {
    vi.mocked(buildPropostaDocumentSnapshot).mockResolvedValue(snapshot(["Enviado por"]));
    const result = await generatePropostaFile({ supabase, oportunidadeId: leadId, templateId, appUserId: "user-1", format: "pdf" });
    expect(result).toMatchObject({ ok: false, status: 422, pending: ["Enviado por"] });
    expect(buildPropostaPdf).not.toHaveBeenCalled();
    expect(mutations).not.toHaveBeenCalled();
  });
});
