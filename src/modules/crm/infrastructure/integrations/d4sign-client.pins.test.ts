import { beforeEach, describe, expect, it, vi } from "vitest";

import { D4SignPinsError } from "@/lib/d4sign/pins-error";
import { fetchWithTimeout } from "@/lib/http/fetch-with-timeout";
import { D4SignConnector } from "./d4sign-client";

vi.mock("@/lib/http/fetch-with-timeout", () => ({ fetchWithTimeout: vi.fn() }));
vi.mock("@/lib/d4sign/api-usage", () => ({ logD4SignApiCall: vi.fn() }));

const pin = {
  email: "diretor@cliente.com",
  page: 2,
  position_x: 100,
  position_y: 200,
  page_width: 794,
  page_height: 1123,
  type: 1 as const,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Responde cada rota da D4Sign e anota a ordem das chamadas. */
function d4sign(addpins: () => Response) {
  const chamadas: string[] = [];
  let corpoDoAddpins: unknown = null;
  vi.mocked(fetchWithTimeout).mockImplementation(async (url, init) => {
    const rota = new URL(String(url)).pathname.split("/").filter(Boolean).at(-1)!;
    chamadas.push(rota);
    if (rota === "upload") return json({ uuid: "doc-1" });
    if (rota === "createlist") return json({ message: [{ email: pin.email, key_signer: "k1" }] });
    if (rota === "addpins") {
      corpoDoAddpins = JSON.parse(String(init?.body));
      return addpins();
    }
    if (rota === "sendtosigner") return json({ message: "success" });
    return json({ link: "https://assinar" });
  });
  return { chamadas, corpoDoAddpins: () => corpoDoAddpins };
}

const enviar = (beforeSend?: (uuid: string) => Promise<void>) =>
  new D4SignConnector("token", undefined, "https://d4.test/api/v1").sendDocumentForSignature({
    safeUuid: "safe",
    file: new Blob(["%PDF"]),
    fileName: "contrato.pdf",
    signers: [{ email: pin.email }],
    pins: [pin],
    beforeSend,
  });

beforeEach(() => vi.clearAllMocks());

describe("D4Sign — pins no envio", () => {
  it("grava os pins antes de enviar aos signatários, na página marcada", async () => {
    const { chamadas, corpoDoAddpins } = d4sign(() => json({ message: "success" }));
    await enviar();
    expect(chamadas.indexOf("addpins")).toBeGreaterThan(chamadas.indexOf("createlist"));
    expect(chamadas.indexOf("addpins")).toBeLessThan(chamadas.indexOf("sendtosigner"));
    expect(chamadas).not.toContain("dimensions");
    expect(corpoDoAddpins()).toEqual({ pins: [{ document: "doc-1", ...pin }] });
  });

  it.each([
    ["recusa HTTP", () => json({ message: "pin inválido" }, 400)],
    ["resposta 200 sem sucesso", () => json({ message: "documento ainda em processamento" })],
  ])("%s no addpins: não envia a ninguém", async (_nome, resposta) => {
    const { chamadas } = d4sign(resposta);
    const erro = await enviar().catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(D4SignPinsError);
    expect((erro as D4SignPinsError).documentUuid).toBe("doc-1");
    expect(chamadas).not.toContain("sendtosigner");
  });

  it("beforeSend roda depois dos pins e, se falhar, nada é enviado", async () => {
    const { chamadas } = d4sign(() => json({ message: "success" }));
    const beforeSend = vi.fn(async () => {
      expect(chamadas).toContain("addpins");
      expect(chamadas).not.toContain("sendtosigner");
      throw new Error("não deu para cancelar o anterior");
    });
    await expect(enviar(beforeSend)).rejects.toThrow("não deu para cancelar");
    expect(beforeSend).toHaveBeenCalledWith("doc-1");
    expect(chamadas).not.toContain("sendtosigner");
  });

  it("limite por hora estourado leva a explicação para a tela", async () => {
    d4sign(() => json({ message: "Esta chave da API já atingiu o tempo limite para este método" }, 401));
    const erro = (await enviar().catch((e: unknown) => e)) as D4SignPinsError;
    expect(erro.motivoParaTela).toContain("limite de chamadas por hora");
  });
});
