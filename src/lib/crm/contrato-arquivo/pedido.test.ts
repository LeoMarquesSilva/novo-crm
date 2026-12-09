import { describe, expect, it } from "vitest";
import {
  buildPedidoContratoDefaults,
  indiceDeReajuste,
  parsePedidoContratoGravado,
  pedidoContratoSchema,
  pedidoObservacaoResumo,
} from "./pedido";

const valido = {
  tipoInstrumento: "Contrato de Prestação de Serviços Advocatícios",
  tipoPagamento: "Fixo mensal",
  valores: "R$ 3.500,00 por mês, vencimento dia 10",
  vigencia: "12 meses a partir da assinatura",
  reajusteIndice: "IPCA",
  reajustePeriodicidade: 12,
  prazo: "2026-12-10",
};

describe("pedido do contrato", () => {
  it("aceita o pedido com os obrigatórios e completa os opcionais", () => {
    const parsed = pedidoContratoSchema.parse(valido);
    expect(parsed.objeto).toBe("");
    expect(parsed.gestorContratoId).toBeNull();
    expect(parsed.signatarioEmail).toBe("");
  });

  it("recusa sem prazo, sem vigência ou com índice de reajuste fora da lista", () => {
    expect(pedidoContratoSchema.safeParse({ ...valido, prazo: "" }).success).toBe(false);
    expect(pedidoContratoSchema.safeParse({ ...valido, vigencia: " " }).success).toBe(false);
    expect(pedidoContratoSchema.safeParse({ ...valido, reajusteIndice: "IGPDI" }).success).toBe(false);
    expect(pedidoContratoSchema.safeParse({ ...valido, signatarioEmail: "não-é-email" }).success).toBe(false);
  });

  it("sugere os honorários das áreas e o ponto focal como quem assina", () => {
    const defaults = buildPedidoContratoDefaults({
      fieldByCode: { cp_nome_focal: "Maria", cp_email_focal: "maria@cliente.com.br", cp_objeto_proposta: "Assessoria" },
      gravado: null,
      adjustment: null,
      areasTexto: [
        { area: "Trabalhista", textoLivre: "x", investimentoLivre: "R$ 2.000,00/mês" },
        { area: "Cível", textoLivre: "y", investimentoLivre: "" },
      ],
    });
    expect(defaults.valores).toBe("Trabalhista: R$ 2.000,00/mês");
    expect(defaults.objeto).toBe("Assessoria");
    expect(defaults.signatarioNome).toBe("Maria");
    expect(defaults.signatarioEmail).toBe("maria@cliente.com.br");
    expect(defaults.reajusteIndice).toBe("");
  });

  it("sem ponto focal, quem assina vem do decisor do cadastro", () => {
    const base = { gravado: null, adjustment: null, areasTexto: [] };
    const decisor = { nome: "Carla Teste", email: "carla@cliente.com.br" };
    const semFocal = buildPedidoContratoDefaults({ ...base, fieldByCode: {}, decisor });
    expect(semFocal.signatarioNome).toBe("Carla Teste");
    expect(semFocal.signatarioEmail).toBe("carla@cliente.com.br");

    // Ponto focal é a mesma pessoa sem e-mail: o e-mail do decisor completa.
    const mesma = buildPedidoContratoDefaults({ ...base, fieldByCode: { cp_nome_focal: "carla teste" }, decisor });
    expect(mesma.signatarioEmail).toBe("carla@cliente.com.br");

    // Outra pessoa: não mistura o e-mail do decisor.
    const outra = buildPedidoContratoDefaults({ ...base, fieldByCode: { cp_nome_focal: "Maria" }, decisor });
    expect(outra).toMatchObject({ signatarioNome: "Maria", signatarioEmail: "" });
  });

  it("reajuste lido da proposta vale quando não há reajuste gravado", () => {
    const base = { fieldByCode: {}, gravado: null, areasTexto: [] };
    expect(buildPedidoContratoDefaults({ ...base, adjustment: null, reajusteDaProposta: "IGPM" }).reajusteIndice).toBe("IGP-M");
    expect(
      buildPedidoContratoDefaults({ ...base, adjustment: { index: "IPCA", periodMonths: 12 }, reajusteDaProposta: "INPC" })
        .reajusteIndice,
    ).toBe("IPCA");
    expect(buildPedidoContratoDefaults({ ...base, adjustment: null, reajusteDaProposta: "IPCA-E" }).reajusteIndice).toBe("");
    expect(indiceDeReajuste("igp-m")).toBe("IGP-M");
    expect(indiceDeReajuste("Sem reajuste")).toBe("Sem reajuste");
    expect(indiceDeReajuste("")).toBeNull();
  });

  it("o que já foi gravado prevalece sobre a sugestão", () => {
    const defaults = buildPedidoContratoDefaults({
      fieldByCode: {
        cc_valores: "R$ 9.000,00 à vista",
        cc_prazo_revisao: "2026-12-15T03:00:00.000Z",
        cp_primeiro_vencimento: "2027-01-10",
        cp_nome_focal: "Maria",
      },
      gravado: {
        vigencia: "Até a entrega do parecer",
        signatarioNome: "João",
        signatarioEmail: "joao@cliente.com.br",
        observacoes: "Cláusula de confidencialidade reforçada",
        enviadoEm: "2026-12-03T15:00:00.000Z",
        enviadoPorAppUserId: "u1",
        enviadoPorNome: "Ana",
      },
      adjustment: { index: "IGP-M", periodMonths: 24 },
      areasTexto: [{ area: "Cível", textoLivre: "", investimentoLivre: "outro valor" }],
    });
    expect(defaults.valores).toBe("R$ 9.000,00 à vista");
    expect(defaults.prazo).toBe("2026-12-15");
    expect(defaults.primeiroVencimento).toBe("2027-01-10");
    expect(defaults.signatarioNome).toBe("João");
    expect(defaults.vigencia).toBe("Até a entrega do parecer");
    expect(defaults.reajusteIndice).toBe("IGP-M");
    expect(defaults.reajustePeriodicidade).toBe(24);
  });

  it("sem o campo do funil gravado, usa a cópia guardada no pedido", () => {
    const gravado = parsePedidoContratoGravado({
      pedido_contrato: {
        vigencia: "12 meses",
        enviadoEm: "2026-12-03T15:00:00Z",
        campos: { tipoInstrumento: "Carta Acordo", valores: "R$ 1.000,00", lixo: "x" },
      },
    });
    expect(gravado?.campos).toEqual({ tipoInstrumento: "Carta Acordo", valores: "R$ 1.000,00" });
    const defaults = buildPedidoContratoDefaults({
      fieldByCode: { cc_valores: "R$ 2.000,00" },
      gravado,
      adjustment: null,
      areasTexto: [],
    });
    expect(defaults.tipoInstrumento).toBe("Carta Acordo");
    expect(defaults.valores).toBe("R$ 2.000,00");
  });

  it("lê o pedido gravado no rascunho do contrato e ignora rascunho sem envio", () => {
    expect(parsePedidoContratoGravado({ pedido_contrato: { vigencia: "12 meses" } })).toBeNull();
    expect(
      parsePedidoContratoGravado({ pedido_contrato: { vigencia: "12 meses", enviadoEm: "2026-12-03T15:00:00Z" } })
        ?.vigencia,
    ).toBe("12 meses");
  });

  it("resume o pedido na observação da tarefa", () => {
    expect(
      pedidoObservacaoResumo({ tipoInstrumento: "Carta Acordo", vigencia: "6 meses", observacoes: "Urgente" }),
    ).toBe("Carta Acordo · vigência: 6 meses\nUrgente");
  });
});
