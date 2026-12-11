import { afterEach, describe, expect, it, vi } from "vitest";

import { publicErrorMessage } from "@/lib/http/api-errors";
import { D4SignConnector } from "./d4sign-client";

vi.mock("@/lib/d4sign/api-usage", () => ({ logD4SignApiCall: vi.fn() }));

function recusa(status: number, message: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ message }), { status })),
  );
}

async function erroDoCadastroDeSignatarios(): Promise<unknown> {
  const connector = new D4SignConnector("token", "crypt", "https://d4sign.invalid/api/v1");
  return connector.createSignersList("doc", [{ email: "a@example.com" }]).catch((error) => error);
}

describe("recusa da D4Sign", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("cota estourada (401) diz na tela para aguardar", async () => {
    recusa(401, "Esta chave da API já atingiu o tempo limite para este método");
    const error = await erroDoCadastroDeSignatarios();
    expect(publicErrorMessage(error, "genérica")).toBe(
      "A D4Sign atingiu o limite de chamadas por hora. Aguarde cerca de 1 hora e tente de novo.",
    );
    // O texto da D4Sign continua no erro: o log e a detecção de cota dependem dele.
    expect((error as Error).message).toContain("D4Sign HTTP 401: Esta chave da API");
  });

  it("401 sem o texto da cota avisa o código", async () => {
    recusa(401, "Unauthorized");
    expect(publicErrorMessage(await erroDoCadastroDeSignatarios(), "genérica")).toContain("erro 401");
  });

  it("outra recusa mostra o código, sem o texto do provedor", async () => {
    recusa(400, "detalhe interno");
    const mensagem = publicErrorMessage(await erroDoCadastroDeSignatarios(), "genérica");
    expect(mensagem).toBe("A D4Sign recusou o pedido (erro 400). Tente de novo em alguns minutos.");
  });
});
