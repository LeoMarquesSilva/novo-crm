/**
 * Chaves da API D4Sign: `D4SIGN_TOKEN`, `D4SIGN_TOKEN_2` e `D4SIGN_TOKEN_3`, cada uma com a
 * `D4SIGN_CRYPT_KEY` de mesmo sufixo (da mesma conta, com acesso ao mesmo cofre).
 *
 * Cada chave tem a própria cota por hora. Quando a D4Sign recusa uma (401 ou 429), a mesma
 * chamada vai com a seguinte. A recusa não executa nada, então repetir um POST é seguro;
 * qualquer outra resposta, e falha de rede, volta como veio.
 */
export type D4SignKey = { tokenApi: string; cryptKey: string | undefined };

const SUFIXOS = ["", "_2", "_3"];
const RECUSA = new Set([401, 429]);

export function getD4SignKeys(): D4SignKey[] {
  return SUFIXOS.flatMap((sufixo) => {
    const tokenApi = process.env[`D4SIGN_TOKEN${sufixo}`]?.trim();
    if (!tokenApi) return [];
    return [{ tokenApi, cryptKey: process.env[`D4SIGN_CRYPT_KEY${sufixo}`]?.trim() || undefined }];
  });
}

/** Última chave aceita: a próxima chamada começa por ela, sem bater de novo na esgotada. */
let ultimaAceita: string | null = null;

export async function fetchComChavesD4Sign(
  url: string,
  init: RequestInit,
  enviar: (url: string, init: RequestInit) => Promise<Response>,
): Promise<Response> {
  const chaves = getD4SignKeys();
  const destino = new URL(url);
  const original = destino.searchParams.get("tokenAPI");
  // Uma chave só, ou token que não veio do ambiente (teste, script): vai como está.
  if (chaves.length < 2 || !original || !chaves.some((c) => c.tokenApi === original)) {
    return enviar(url, init);
  }

  const inicio = Math.max(0, chaves.findIndex((c) => c.tokenApi === ultimaAceita));
  for (let tentativa = 0; ; tentativa++) {
    const posicao = (inicio + tentativa) % chaves.length;
    const chave = chaves[posicao]!;
    destino.searchParams.set("tokenAPI", chave.tokenApi);
    if (chave.cryptKey) destino.searchParams.set("cryptKey", chave.cryptKey);
    else destino.searchParams.delete("cryptKey");
    // O `sendtosigner` manda o token também no corpo.
    const body =
      typeof init.body === "string"
        ? init.body.replace(JSON.stringify(original), JSON.stringify(chave.tokenApi))
        : init.body;

    const resposta = await enviar(destino.toString(), { ...init, body });
    if (!RECUSA.has(resposta.status)) {
      ultimaAceita = chave.tokenApi;
      return resposta;
    }
    if (tentativa === chaves.length - 1) return resposta;
    console.warn(`[D4Sign] chave ${posicao + 1} recusada (${resposta.status}); tentando a próxima.`);
    await resposta.body?.cancel().catch(() => undefined);
  }
}
