import { describe, expect, it } from "vitest";
import { parseContractImportExtraction } from "@/lib/contract-import/schemas";
import { camposDaLeituraDaProposta } from "./dados-da-leitura";

const leitura = (dados: Record<string, unknown>) =>
  parseContractImportExtraction({ parties: [], areas: [], components: [], extras: {}, ...dados });

describe("campos a partir da leitura da proposta", () => {
  it("preenche objeto, tributação, 1º vencimento, honorários e áreas", () => {
    const campos = camposDaLeituraDaProposta(
      leitura({
        taxMode: "included",
        firstInvoiceAt: "2027-01-10",
        areas: [{ areaKey: "Cível" }, { areaKey: "trabalhista" }, { areaKey: "Marketing" }],
        components: [
          { kind: "mensal_fixo", description: "Mensalidade", amountCents: 350000 },
          { kind: "exito_percentual", description: "Êxito", percentageBasisPoints: 1000 },
        ],
        extras: { objectText: "Assessoria jurídica contínua nas áreas cível e trabalhista." },
      }),
    );
    expect(Object.fromEntries(campos.map((c) => [c.code, c.valor]))).toEqual({
      cp_objeto_proposta: "Assessoria jurídica contínua nas áreas cível e trabalhista.",
      cp_tributacao: "Valor Englobando Tributos",
      cp_primeiro_vencimento: "2027-01-10",
      cc_valores: "Mensalidade fixa: R$ 3.500,00\nÊxito percentual: 10%",
      cp_areas_objeto: "Cível, Trabalhista",
    });
  });

  it("honorários sem tributos e leitura vazia não inventam nada", () => {
    expect(camposDaLeituraDaProposta(leitura({ taxMode: "added" }))).toEqual([
      { code: "cp_tributacao", rotulo: "Tributação", valor: "Valor Líquido de Tributos" },
    ]);
    expect(camposDaLeituraDaProposta(leitura({ firstInvoiceAt: "10/01/2027" }))).toEqual([]);
  });
});

describe("objeto com os serviços (leitura própria da proposta)", () => {
  it("usa o objeto completo e as áreas dos serviços", () => {
    const campos = camposDaLeituraDaProposta(leitura({ extras: { objectText: "Assessoria jurídica." } }), {
      servicos: [
        { area: "Cível", descricao: "Acompanhamento de até 10 processos judiciais" },
        { area: "Tributário", descricao: "Revisão de créditos de PIS/COFINS" },
      ],
      objeto: "Prestação de serviços advocatícios de acompanhamento de até 10 processos cíveis e revisão de créditos tributários.",
      vigencia: "12 meses",
      tipoPagamento: "Mensal fixo",
    });
    const porCodigo = Object.fromEntries(campos.map((c) => [c.code, c.valor]));
    expect(porCodigo.cp_objeto_proposta).toContain("acompanhamento de até 10 processos");
    expect(porCodigo.cp_areas_objeto).toBe("Cível, Tributário");
  });
});
