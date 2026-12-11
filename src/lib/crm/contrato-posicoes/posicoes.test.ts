import { describe, expect, it } from "vitest";

import {
  ajustarAsPaginas,
  cantoDaRubricaNoRodape,
  medidaEmPixels,
  paraPinsD4Sign,
  parsePosicoesGravadas,
  posicaoSchema,
  posicionarNoPonto,
  resumoDasPosicoes,
  TAMANHO_PIN,
  vagaLivreNoRodape,
  type PosicaoAssinatura,
} from "./posicoes";
import { resolverPosicoesDoEnvio } from "./posicoes-envio";

const A4 = { largura: 794, altura: 1123 };

const posicao = (extra: Partial<PosicaoAssinatura> = {}): PosicaoAssinatura => ({
  email: "diretor@cliente.com",
  tipo: "assinatura",
  pagina: 1,
  x: 100,
  y: 200,
  larguraPagina: A4.largura,
  alturaPagina: A4.altura,
  ...extra,
});

describe("medidas e posicionamento", () => {
  it("converte a página A4 em pontos para 794×1123", () => {
    expect(medidaEmPixels(595.28, 841.89)).toEqual(A4);
  });

  it("centraliza o pin no clique e não deixa sair da página", () => {
    const pin = TAMANHO_PIN.assinatura;
    expect(posicionarNoPonto("assinatura", { x: 400, y: 500 }, A4)).toEqual({
      x: 400 - pin.largura / 2,
      y: 500 - pin.altura / 2,
    });
    expect(posicionarNoPonto("assinatura", { x: 0, y: 0 }, A4)).toEqual({ x: 0, y: 0 });
    expect(posicionarNoPonto("assinatura", { x: 9999, y: 9999 }, A4)).toEqual({
      x: A4.largura - pin.largura,
      y: A4.altura - pin.altura,
    });
  });

  it("arquivo novo com outro papel: mantém o lugar relativo; página que sumiu fica para a tela apagar", () => {
    const carta = { largura: 816, altura: 1056 };
    const { posicoes, mudou } = ajustarAsPaginas([posicao({ x: 397, y: 561.5 }), posicao({ pagina: 3 })], [carta]);
    expect(mudou).toBe(true);
    expect(posicoes[0]).toMatchObject({ x: 408, y: 528, larguraPagina: 816, alturaPagina: 1056 });
    expect(posicoes[1]).toEqual(posicao({ pagina: 3 }));
    expect(ajustarAsPaginas([posicao()], [A4]).mudou).toBe(false);
  });

  it("a rubrica ocupa a primeira vaga livre do rodapé, a partir da direita", () => {
    const primeira = vagaLivreNoRodape([], A4);
    expect(primeira).toEqual(cantoDaRubricaNoRodape(0, A4));
    expect(primeira.y + TAMANHO_PIN.rubrica.altura).toBeLessThanOrEqual(A4.altura);
    expect(vagaLivreNoRodape([primeira], A4)).toEqual(cantoDaRubricaNoRodape(1, A4));
    // Um pin no meio da página não ocupa vaga nenhuma.
    expect(vagaLivreNoRodape([{ x: 300, y: 400 }], A4)).toEqual(primeira);
  });

  it("rubricas de signatários diferentes no rodapé não se sobrepõem", () => {
    const cantos = [0, 1, 2, 3].map((ordem) => cantoDaRubricaNoRodape(ordem, A4));
    for (let i = 1; i < cantos.length; i++) {
      expect(cantos[i - 1]!.x - cantos[i]!.x).toBeGreaterThanOrEqual(TAMANHO_PIN.rubrica.largura);
    }
    expect(cantos[0]!.x + TAMANHO_PIN.rubrica.largura).toBeLessThanOrEqual(A4.largura);
  });
});

describe("formato da D4Sign", () => {
  it("assinatura vira type 0 e rubrica type 1, com a página a partir de 1", () => {
    expect(paraPinsD4Sign([posicao(), posicao({ tipo: "rubrica", pagina: 3 })])).toEqual([
      { email: "diretor@cliente.com", page: 1, position_x: 100, position_y: 200, page_width: 794, page_height: 1123, type: 0 },
      { email: "diretor@cliente.com", page: 3, position_x: 100, position_y: 200, page_width: 794, page_height: 1123, type: 1 },
    ]);
  });

  it("recusa posição fora da página ou na página 0", () => {
    expect(posicaoSchema.safeParse(posicao({ x: 900 })).success).toBe(false);
    expect(posicaoSchema.safeParse(posicao({ pagina: 0 })).success).toBe(false);
  });

  it("lê o que está gravado no rascunho e ignora formato estranho", () => {
    const gravadas = { versionId: "v1", pins: [posicao()], gravadoEm: "2026-12-11T10:00:00Z", gravadoPorAppUserId: null };
    expect(parsePosicoesGravadas({ posicoes_assinatura: gravadas })).toEqual(gravadas);
    expect(parsePosicoesGravadas({ posicoes_assinatura: { pins: "x" } })).toBeNull();
    expect(parsePosicoesGravadas(null)).toBeNull();
  });

  it("resume em texto", () => {
    expect(resumoDasPosicoes([])).toBeNull();
    expect(resumoDasPosicoes([{ tipo: "assinatura" }, { tipo: "rubrica" }, { tipo: "rubrica" }])).toBe(
      "1 assinatura · 2 rubricas",
    );
  });
});

describe("resolverPosicoesDoEnvio", () => {
  const arquivo = { versionId: "v2", pdf: true };
  const gustavo = {
    key: "gustavo@bpplaw.com.br",
    email: "assinaturadigital@bpplaw.com.br",
    name: "Gustavo",
    foreign: "0" as const,
  };
  const base = { arquivo, socios: [gustavo], emails: [gustavo.email, "diretor@cliente.com"] };

  it("sem posições, envia sem pins", () => {
    expect(resolverPosicoesDoEnvio({ ...base, posicoes: null })).toEqual({ ok: true, pins: [] });
    // Lista vazia gravada numa versão antiga não atrapalha.
    expect(resolverPosicoesDoEnvio({ ...base, posicoes: { versionId: "antiga", pins: [] } })).toEqual({
      ok: true,
      pins: [],
    });
  });

  it("tela aberta num arquivo antigo não envia o novo sem posições", () => {
    const res = resolverPosicoesDoEnvio({ ...base, daTela: true, posicoes: { versionId: "v1", pins: [] } });
    expect(res).toMatchObject({ ok: false, code: "POSICOES_DESATUALIZADAS" });
  });

  it("a posição do sócio segue o e-mail escolhido no envio", () => {
    const res = resolverPosicoesDoEnvio({
      ...base,
      posicoes: { versionId: "v2", pins: [posicao({ email: "gustavo@bpplaw.com.br" }), posicao()] },
    });
    expect(res.ok && res.pins.map((p) => p.email)).toEqual([gustavo.email, "diretor@cliente.com"]);
  });

  it("interrompe: outra versão do arquivo, Word ou signatário que não vai assinar", () => {
    const outra = resolverPosicoesDoEnvio({ ...base, posicoes: { versionId: "v1", pins: [posicao()] } });
    expect(outra).toMatchObject({ ok: false, status: 409, code: "POSICOES_DESATUALIZADAS" });
    const word = resolverPosicoesDoEnvio({
      ...base,
      arquivo: { versionId: "v2", pdf: false },
      posicoes: { versionId: "v2", pins: [posicao()] },
    });
    expect(word).toMatchObject({ ok: false, code: "POSICOES_SEM_PDF" });
    const sobrando = resolverPosicoesDoEnvio({
      ...base,
      posicoes: { versionId: "v2", pins: [posicao({ email: "ricardo@bpplaw.com.br" })] },
    });
    expect(sobrando).toMatchObject({ ok: false, code: "POSICOES_SEM_SIGNATARIO" });
  });
});
