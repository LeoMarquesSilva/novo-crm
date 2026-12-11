import { describe, expect, it } from "vitest";

import { mencionadosNoTexto, numeroWhatsappBr, pessoaNoWhatsapp } from "./mencoes";

describe("numeroWhatsappBr", () => {
  it("põe o 55 e tira máscara e zero da operadora", () => {
    expect(numeroWhatsappBr("(19) 99999-0001")).toBe("5519999990001");
    expect(numeroWhatsappBr("019 99999-0001")).toBe("5519999990001");
    expect(numeroWhatsappBr("+55 11 98888-0002")).toBe("5511988880002");
    expect(numeroWhatsappBr("5511988880002")).toBe("5511988880002");
  });

  it("DDD 31 em diante com 7, 8 ou 9 depois do nono dígito: sem o 9, como a Evolution", () => {
    expect(numeroWhatsappBr("(31) 99876-5432")).toBe("553198765432");
    expect(numeroWhatsappBr("(31) 96123-4567")).toBe("5531961234567");
    expect(numeroWhatsappBr("(19) 99876-5432")).toBe("5519998765432");
  });

  it("vazio ou curto demais não vira número", () => {
    expect(numeroWhatsappBr(null)).toBeNull();
    expect(numeroWhatsappBr("")).toBeNull();
    expect(numeroWhatsappBr("99999-0001")).toBeNull();
  });
});

describe("pessoaNoWhatsapp e mencionadosNoTexto", () => {
  it("com celular marca; sem celular vai o nome; sem pessoa, sem responsável", () => {
    expect(pessoaNoWhatsapp("Ana", "5519999990001")).toBe("@5519999990001");
    expect(pessoaNoWhatsapp("Ana", null)).toBe("Ana");
    expect(pessoaNoWhatsapp(null, null)).toBe("sem responsável");
  });

  it("só marca quem está no texto, sem repetir e sem casar número maior", () => {
    const texto = "- Cível: @5519999990001\n- Trabalhista: @55199999900012";
    expect(mencionadosNoTexto(texto, ["5519999990001", "5519999990001", "5511988880002", null])).toEqual([
      "5519999990001",
    ]);
  });
});
