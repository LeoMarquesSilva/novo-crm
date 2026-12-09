import { afterEach, describe, expect, it, vi } from "vitest";
import {
  documentoArquivoExtensao,
  documentoArquivoPasta,
  isDocumentBuildersEnabled,
  isDocumentUploadMode,
  isDocumentoArquivoSnapshot,
} from "./documentos-por-arquivo";

describe("proposta e contrato por arquivo", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("começa no modo por arquivo; a variável religa os montadores", () => {
    vi.stubEnv("NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS", "");
    expect(isDocumentUploadMode()).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS", "1");
    expect(isDocumentBuildersEnabled()).toBe(true);
    expect(isDocumentUploadMode()).toBe(false);
  });

  it("aceita só Word (.docx) e PDF", () => {
    expect(documentoArquivoExtensao("Contrato Final.DOCX")).toBe(".docx");
    expect(documentoArquivoExtensao("proposta.pdf")).toBe(".pdf");
    expect(documentoArquivoExtensao("antigo.doc")).toBeNull();
    expect(documentoArquivoExtensao("planilha.xlsx")).toBeNull();
  });

  it("guarda na mesma pasta das versões geradas (as travas de etapa acham o arquivo)", () => {
    expect(documentoArquivoPasta("proposta", "op-1")).toBe("documentos/propostas/op-1/");
    expect(documentoArquivoPasta("contrato", "op-1")).toBe("documentos/contratos/op-1/");
  });

  it("reconhece os metadados de uma versão anexada", () => {
    expect(isDocumentoArquivoSnapshot({ source: "upload", originalFilename: "a.pdf" })).toBe(true);
    expect(isDocumentoArquivoSnapshot({ templateId: "x", fields: {} })).toBe(false);
  });
});
