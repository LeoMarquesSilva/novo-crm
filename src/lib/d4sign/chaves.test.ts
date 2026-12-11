import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchComChavesD4Sign, getD4SignKeys } from "./chaves";

const url = "https://d4sign.invalid/api/v1/documents/doc/sendtosigner?tokenAPI=um&cryptKey=c1";
const init = { method: "POST", body: JSON.stringify({ message: "", tokenAPI: "um" }) };

/** Responde conforme o token usado e anota o que foi enviado. */
function d4sign(statusPorToken: Record<string, number>) {
  const enviados: { token: string; cryptKey: string | null; body: string }[] = [];
  const enviar = vi.fn(async (alvo: string, opcoes: RequestInit) => {
    const params = new URL(alvo).searchParams;
    const token = params.get("tokenAPI")!;
    enviados.push({ token, cryptKey: params.get("cryptKey"), body: String(opcoes.body) });
    return new Response("{}", { status: statusPorToken[token] ?? 200 });
  });
  return { enviar, enviados };
}

describe("chaves da D4Sign", () => {
  beforeEach(() => {
    vi.stubEnv("D4SIGN_TOKEN", "um");
    vi.stubEnv("D4SIGN_CRYPT_KEY", "c1");
    vi.stubEnv("D4SIGN_TOKEN_2", "dois");
    vi.stubEnv("D4SIGN_CRYPT_KEY_2", "c2");
    vi.stubEnv("D4SIGN_TOKEN_3", "tres");
    vi.stubEnv("D4SIGN_CRYPT_KEY_3", "c3");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("lê as três chaves e ignora as que faltam", () => {
    expect(getD4SignKeys().map((c) => c.tokenApi)).toEqual(["um", "dois", "tres"]);
    vi.stubEnv("D4SIGN_TOKEN_3", "");
    expect(getD4SignKeys()).toHaveLength(2);
  });

  it("recusada a primeira, repete com a segunda, trocando URL e corpo", async () => {
    const { enviar, enviados } = d4sign({ um: 401 });
    const resposta = await fetchComChavesD4Sign(url, init, enviar);
    expect(resposta.status).toBe(200);
    expect(enviados.map((e) => e.token)).toEqual(["um", "dois"]);
    expect(enviados[1]).toMatchObject({ cryptKey: "c2" });
    expect(JSON.parse(enviados[1]!.body).tokenAPI).toBe("dois");
  });

  it("a chamada seguinte já começa pela chave que funcionou", async () => {
    await fetchComChavesD4Sign(url, init, d4sign({ um: 401 }).enviar);
    const { enviar, enviados } = d4sign({});
    await fetchComChavesD4Sign(url, init, enviar);
    expect(enviados.map((e) => e.token)).toEqual(["dois"]);
  });

  it("todas recusadas: tenta cada uma uma vez e devolve a recusa", async () => {
    const { enviar, enviados } = d4sign({ um: 401, dois: 429, tres: 401 });
    const resposta = await fetchComChavesD4Sign(url, init, enviar);
    expect([401, 429]).toContain(resposta.status);
    expect(new Set(enviados.map((e) => e.token)).size).toBe(3);
    expect(enviados).toHaveLength(3);
  });

  it("outro erro não troca de chave (o POST pode ter sido executado)", async () => {
    const { enviar, enviados } = d4sign({ um: 500, dois: 500, tres: 500 });
    expect((await fetchComChavesD4Sign(url, init, enviar)).status).toBe(500);
    expect(enviados).toHaveLength(1);
  });

  it("token que não está no ambiente vai como veio", async () => {
    const { enviar, enviados } = d4sign({ outro: 401 });
    await fetchComChavesD4Sign(url.replace("tokenAPI=um", "tokenAPI=outro"), init, enviar);
    expect(enviados.map((e) => e.token)).toEqual(["outro"]);
  });
});
