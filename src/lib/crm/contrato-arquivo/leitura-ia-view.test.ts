import { describe, expect, it } from "vitest";
import { parseContractImportExtraction } from "@/lib/contract-import/schemas";
import {
  conferirLeituraComLead,
  formatDocumentoLido,
  leituraIaStatusLabel,
  parseContratoLeituraIa,
  partesClienteDaLeitura,
  vigenciaDaLeitura,
} from "./leitura-ia-view";

function extraction(overrides: Record<string, unknown> = {}) {
  return parseContractImportExtraction({
    parties: [
      { razaoSocial: "Alfa Indústria Ltda", documento: "12.345.678/0001-90", documentoTipo: "cnpj", role: "contratante" },
    ],
    adjustmentIndex: "IPCA",
    extras: {},
    ...overrides,
  });
}

describe("leitura do contrato anexado pela IA", () => {
  it("confere a contratante do lead pelo CNPJ, ignorando a máscara", () => {
    const itens = conferirLeituraComLead({
      extraction: extraction(),
      contratantes: [
        { razaoSocial: "Alfa Indústria", documento: "12345678000190" },
        { razaoSocial: "Beta Serviços", documento: "98.765.432/0001-10" },
      ],
      reajuste: null,
    });
    expect(itens.map((i) => i.tone)).toEqual(["ok", "alerta"]);
    expect(itens[1]!.label).toBe("Beta Serviços");
  });

  it("aponta divergência de reajuste com o pedido", () => {
    const igual = conferirLeituraComLead({ extraction: extraction(), contratantes: [], reajuste: "IPCA" });
    expect(igual).toMatchObject([{ tone: "ok", label: "Reajuste", detail: "IPCA, como no pedido." }]);

    const diferente = conferirLeituraComLead({ extraction: extraction(), contratantes: [], reajuste: "IGP-M" });
    expect(diferente[0]!.tone).toBe("alerta");

    const semIndice = conferirLeituraComLead({
      extraction: extraction({ adjustmentIndex: null }),
      contratantes: [],
      reajuste: "INPC",
    });
    expect(semIndice[0]!.tone).toBe("alerta");

    const semReajuste = conferirLeituraComLead({
      extraction: extraction({ adjustmentIndex: null }),
      contratantes: [],
      reajuste: "Sem reajuste",
    });
    expect(semReajuste[0]!.tone).toBe("ok");
  });

  it("confere os valores do pedido com a cobrança lida (total, parcela ou unitário)", () => {
    const comCobranca = extraction({
      components: [
        {
          kind: "mensal_preco_fechado",
          description: "Honorários",
          amountCents: 1_200_000,
          installmentCount: 3,
          installmentAmountCents: 400_000,
        },
      ],
    });
    const pedido = (valores: string) => ({ valores, primeiroVencimento: "" });

    const ok = conferirLeituraComLead({
      extraction: comCobranca,
      contratantes: [],
      reajuste: null,
      pedido: pedido("R$ 12.000,00 em 3 parcelas mensais de R$ 4.000,00."),
    });
    expect(ok).toMatchObject([
      {
        tone: "ok",
        label: "Valores",
        pedido: "R$ 12.000,00 · R$ 4.000,00",
        contrato: "R$ 12.000,00 · R$ 4.000,00",
        detail: "R$ 12.000,00, R$ 4.000,00, como no pedido.",
      },
    ]);

    const diverge = conferirLeituraComLead({
      extraction: comCobranca,
      contratantes: [],
      reajuste: null,
      pedido: pedido("R$ 15.000,00 em 3x de R$ 4.000,00"),
    });
    expect(diverge[0]).toMatchObject({ tone: "alerta", detail: "R$ 15.000,00 do pedido não aparece na cobrança lida no contrato." });

    const semCobranca = conferirLeituraComLead({
      extraction: extraction(),
      contratantes: [],
      reajuste: null,
      pedido: pedido("R$ 5.000"),
    });
    expect(semCobranca[0]!.detail).toBe("A IA não achou valores de honorários no contrato (pedido: R$ 5.000,00).");

    // Texto sem "R$" ou sem pedido enviado: não compara.
    expect(conferirLeituraComLead({ extraction: comCobranca, contratantes: [], reajuste: null, pedido: pedido("a combinar") })).toEqual([]);
    expect(conferirLeituraComLead({ extraction: comCobranca, contratantes: [], reajuste: null, pedido: null })).toEqual([]);
  });

  it("confere o 1º vencimento do pedido com o do contrato", () => {
    const pedido = { valores: "", primeiroVencimento: "2027-01-10" };
    const igual = conferirLeituraComLead({
      extraction: extraction({ firstInvoiceAt: "2027-01-10" }),
      contratantes: [],
      reajuste: null,
      pedido,
    });
    expect(igual).toMatchObject([
      { tone: "ok", label: "1º vencimento", pedido: "10/01/2027", contrato: "10/01/2027", detail: "10/01/2027, como no pedido." },
    ]);

    const pelaCobranca = conferirLeituraComLead({
      extraction: extraction({ components: [{ kind: "mensal_fixo", description: "x", firstDueDate: "2027-02-10" }] }),
      contratantes: [],
      reajuste: null,
      pedido,
    });
    expect(pelaCobranca[0]).toMatchObject({ tone: "alerta", detail: "O pedido diz 10/01/2027; o contrato diz 10/02/2027." });

    const condicionado = conferirLeituraComLead({
      extraction: extraction({ firstInvoiceConditioned: true }),
      contratantes: [],
      reajuste: null,
      pedido,
    });
    expect(condicionado[0]!.tone).toBe("info");
  });

  it("mostra só as partes do cliente, com CPF/CNPJ formatado", () => {
    const partes = partesClienteDaLeitura(
      extraction({
        parties: [
          { razaoSocial: "Alfa Ltda", documento: "98438476000103", documentoTipo: "cnpj", role: "contratante" },
          { razaoSocial: "BISMARCHI | PIRES SOCIEDADE DE ADVOGADOS", documento: "00000000000100", role: "relacionada" },
          { razaoSocial: "João Sócio", documento: "52998224725", documentoTipo: "cpf", role: "relacionada" },
        ],
      }),
    );
    expect(partes).toEqual([
      { razaoSocial: "Alfa Ltda", documento: "98.438.476/0001-03", relacionada: false },
      { razaoSocial: "João Sócio", documento: "529.982.247-25", relacionada: true },
    ]);
    expect(formatDocumentoLido("123")).toBe("123");
  });

  it("resume a vigência com início e fim, ou prazo indeterminado", () => {
    expect(
      vigenciaDaLeitura(
        extraction({
          startsAt: "2026-12-03",
          indefinite: false,
          components: [{ kind: "mensal_fixo", description: "x", effectiveTo: "2027-12-02" }],
        }),
      ),
    ).toBe("Início 03/12/2026 · até 02/12/2027");
    expect(vigenciaDaLeitura(extraction({ startsAt: "2026-12-03" }))).toBe("Início 03/12/2026 · prazo indeterminado");
    expect(vigenciaDaLeitura(extraction({ indefinite: false }))).toBe("Não identificada");
  });

  it("lê a leitura gravada na versão e trata formatos inválidos", () => {
    expect(parseContratoLeituraIa(null)).toBeNull();
    expect(parseContratoLeituraIa({ status: "read", extraction: { parties: "x" } })).toBeNull();
    const falha = parseContratoLeituraIa({ status: "scanned", readAt: "2026-12-03T12:00:00Z", message: "PDF escaneado" });
    expect(falha).toEqual({ status: "scanned", readAt: "2026-12-03T12:00:00Z", message: "PDF escaneado" });
    expect(leituraIaStatusLabel(falha)).toBe("PDF escaneado");
    const lido = parseContratoLeituraIa({ status: "read", readAt: "x", extraction: { extras: {} } });
    expect(lido?.status).toBe("read");
    expect(leituraIaStatusLabel(lido)).toBe("Lido pela IA");
  });
});
