import { beforeEach, describe, expect, it, vi } from "vitest";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument, StandardFonts } from "pdf-lib";

import { extractContractFromText } from "@/lib/contract-import/extract";
import { parseContractImportExtraction } from "@/lib/contract-import/schemas";
import { downloadDocumentoArquivo, mergeDocumentoArquivoSnapshot } from "@/lib/crm/documento-arquivo-server";
import { IntegrationError } from "@/lib/http/api-errors";
import { createSupabaseFake } from "@/test/supabase-fake";
import { lerContratoAnexado } from "./leitura-ia";

vi.mock("@/lib/crm/proposta-document-data", () => ({
  loadDefaultContratoTemplate: vi.fn(async () => ({ id: "tpl-contrato" })),
}));
vi.mock("@/lib/crm/documento-arquivo-server", () => ({
  downloadDocumentoArquivo: vi.fn(),
  mergeDocumentoArquivoSnapshot: vi.fn(async () => undefined),
}));
vi.mock("@/lib/contract-import/extract", () => ({ extractContractFromText: vi.fn() }));

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PDF = "application/pdf";

function supabaseCom(contentType: string, source = "upload") {
  return createSupabaseFake({
    tables: {
      document_instances: { maybeSingle: { data: { id: "inst-1" }, error: null } },
      document_versions: {
        maybeSingle: {
          data: {
            id: "v-1",
            generated_file_path: "documentos/contratos/lead/v1-Contrato.x",
            data_snapshot: {
              source,
              originalFilename: "Contrato.x",
              contentType,
              sizeBytes: 1000,
              uploadedAt: "2026-12-08T12:00:00.000Z",
              uploadedByAppUserId: "u1",
              uploadedByNome: "Ana",
            },
          },
          error: null,
        },
      },
    },
  }).client as never;
}

async function docxCom(paragrafos: string[]): Promise<Uint8Array> {
  const doc = new Document({
    sections: [{ children: paragrafos.map((t) => new Paragraph({ children: [new TextRun(t)] })) }],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

async function pdfCom(linhas: string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  if (linhas.length) {
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    linhas.forEach((t, i) => page.drawText(t, { x: 40, y: 800 - i * 14, size: 9, font }));
  }
  return pdf.save();
}

const CLAUSULA =
  "CLÁUSULA 2 – DOS HONORÁRIOS. A CONTRATANTE pagará honorários fixos de R$ 12.000,00 em 3 parcelas mensais de R$ 4.000,00, vencendo a primeira em 10/01/2027.";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(extractContractFromText).mockResolvedValue({
    data: parseContractImportExtraction({ adjustmentIndex: "IPCA", extras: {} }),
    model: "gpt-teste",
    clippedChars: 0,
    originalChars: 0,
  });
});

describe("lerContratoAnexado", () => {
  it("Word com texto vai para a IA e a leitura fica gravada na versão", async () => {
    vi.mocked(downloadDocumentoArquivo).mockResolvedValue(await docxCom(["CONTRATO", CLAUSULA]));
    const leitura = await lerContratoAnexado(supabaseCom(DOCX), { oportunidadeId: "lead", versionId: "v-1" });
    expect(leitura.status).toBe("read");
    expect(vi.mocked(extractContractFromText).mock.calls[0]![1]).toContain("R$ 12.000,00");
    expect(mergeDocumentoArquivoSnapshot).toHaveBeenCalledWith(expect.anything(), "v-1", { aiReading: leitura });
  });

  it("PDF com texto também vai para a IA", async () => {
    const linhas = Array.from({ length: 12 }, () => CLAUSULA.slice(0, 110));
    vi.mocked(downloadDocumentoArquivo).mockResolvedValue(await pdfCom(linhas));
    const leitura = await lerContratoAnexado(supabaseCom(PDF), { oportunidadeId: "lead", versionId: "v-1" });
    expect(leitura.status).toBe("read");
  });

  it("PDF escaneado (sem texto nenhum ou quase nada) avisa que é escaneado, sem chamar a IA", async () => {
    for (const linhas of [[], ["Página 1"]]) {
      vi.mocked(downloadDocumentoArquivo).mockResolvedValue(await pdfCom(linhas));
      const leitura = await lerContratoAnexado(supabaseCom(PDF), { oportunidadeId: "lead", versionId: "v-1" });
      expect(leitura.status).toBe("scanned");
      expect(leitura.message).toMatch(/escaneado/);
    }
    expect(extractContractFromText).not.toHaveBeenCalled();
  });

  it("Word vazio avisa que não há texto", async () => {
    vi.mocked(downloadDocumentoArquivo).mockResolvedValue(await docxCom([""]));
    const leitura = await lerContratoAnexado(supabaseCom(DOCX), { oportunidadeId: "lead", versionId: "v-1" });
    expect(leitura.status).toBe("empty");
    expect(extractContractFromText).not.toHaveBeenCalled();
  });

  it("arquivo corrompido ou IA fora do ar viram falha com mensagem, sem derrubar a tela", async () => {
    vi.mocked(downloadDocumentoArquivo).mockResolvedValue(new TextEncoder().encode("%PDF-1.7 lixo"));
    const corrompido = await lerContratoAnexado(supabaseCom(PDF), { oportunidadeId: "lead", versionId: "v-1" });
    expect(corrompido.status).toBe("failed");
    expect(corrompido.message).toBe("A IA não conseguiu ler o contrato. Tente de novo em instantes.");

    vi.mocked(downloadDocumentoArquivo).mockResolvedValue(await docxCom([CLAUSULA]));
    vi.mocked(extractContractFromText).mockRejectedValueOnce(
      new IntegrationError("openai", "Leitura por IA não configurada no servidor.", "OPENAI_API_KEY ausente"),
    );
    const semChave = await lerContratoAnexado(supabaseCom(DOCX), { oportunidadeId: "lead", versionId: "v-1" });
    expect(semChave).toMatchObject({ status: "failed", message: "Leitura por IA não configurada no servidor." });
    expect(mergeDocumentoArquivoSnapshot).toHaveBeenCalledTimes(2);
  });

  it("versão que não veio de upload (montador antigo) não é lida", async () => {
    const leitura = await lerContratoAnexado(supabaseCom(DOCX, "builder"), { oportunidadeId: "lead", versionId: "v-1" });
    expect(leitura).toMatchObject({ status: "failed", message: "Arquivo do contrato não encontrado." });
    expect(downloadDocumentoArquivo).not.toHaveBeenCalled();
  });
});
