import { describe, expect, it } from "vitest";
import {
  categoriaDaPendencia,
  clientesDaDescricao,
  clientesParaTela,
  comissoesPorCaptador,
  composicaoDosRepasses,
  criarResolverDeClientes,
  mesmaPessoa,
  conversao,
  nomeDeClienteLegivel,
  grupoDoCliente,
  nomeDoCliente,
  partesDoServico,
  repassesPorFavorecido,
  resumoGeral,
  resumoPorArea,
  resumoPorIndicador,
  resumoPorTipo,
  serieMensal,
  type IndicacaoRelatorio,
  type RepasseRelatorio,
} from "./relatorio";

function indicacao(over: Partial<IndicacaoRelatorio> = {}): IndicacaoRelatorio {
  return {
    dealId: "d1",
    indicador: { nome: "Antonio Pivato", tipo: "Consultor" },
    cliente: "METALCORE INDUSTRIA LTDA",
    grupo: "Grupo Metalcore",
    dataIndicacao: "2025-03-24",
    status: "Ganho",
    origemRd: "Tipo de Lead = Indicação",
    servicos: ["Reestruturação e Insolvência · Contencioso + Consultivo"],
    fonteServico: "Contrato no SharePoint",
    natureza: "Contencioso + Consultivo",
    instrumento: "Contrato novo",
    resumoObjeto: null,
    assinatura: "Assinado no D4Sign em 01/04/2025",
    documento: null,
    mudancasDepois: null,
    aditivosDepois: [],
    contratosAnterioresPasta: [],
    contratosAnterioresSioe: null,
    rateioSioe: "Reestruturação e Insolvência 100%",
    rateioRd: null,
    inicioCobranca: "2025-04-10",
    modalidade: "mensais",
    recebido: 1000,
    abertoVencido: 100,
    recebidoPorArea: [{ area: "Reestruturação e Insolvência", valor: 1000 }],
    pastasVios: [],
    repasses: { pago: 50, aberto: 0, termoPendente: false, favorecidos: [], captadores: [] },
    divergencias: null,
    pendencias: [],
    areasAnaliseRd: [],
    captadorRd: null,
    solicitanteRd: null,
    linkRd: "https://crm.rdstation.com/app/deals/d1",
    pastasSharepoint: [],
    ...over,
  };
}

describe("relatório de indicações", () => {
  it("mostra o grupo sem o prefixo e cai no nome do negócio sem grupo", () => {
    expect(nomeDoCliente({ grupo: "Grupo Metalcore", cliente: "X" })).toBe("Metalcore");
    expect(nomeDoCliente({ grupo: null, cliente: " ONNO LOGÍSTICA " })).toBe("ONNO LOGÍSTICA");
  });

  it("separa área e natureza do serviço", () => {
    expect(partesDoServico("Cível · Contencioso + Consultivo")).toEqual({ area: "Cível", natureza: "Contencioso + Consultivo" });
    expect(partesDoServico("Societário e Contratos")).toEqual({ area: "Societário e Contratos", natureza: null });
  });

  it("calcula a conversão só sobre as encerradas", () => {
    expect(conversao(1, 3)).toBe(0.25);
    expect(conversao(0, 0)).toBeNull();
  });

  it("soma o resumo geral só com as ganhas para receita e repasses", () => {
    const rows = [
      indicacao(),
      indicacao({ dealId: "d2", status: "Perdido", recebido: 999, repasses: null }),
      indicacao({ dealId: "d3", status: "Em andamento", recebido: 0, repasses: null, pendencias: ["x"] }),
      indicacao({ dealId: "d4", indicador: { nome: "Wagner", tipo: "Colaborador" }, pendencias: ["objeto RD × contrato diverge"] }),
    ];
    const g = resumoGeral(rows);
    expect(g).toMatchObject({ indicacoes: 4, ganhas: 2, perdidas: 1, emAndamento: 1, indicadores: 2, recebido: 2000, repassesPagos: 100, clientesComPendencia: 1 });
    expect(g.conversao).toBeCloseTo(2 / 3);
  });

  it("agrupa por indicador com os clientes ganhos e as áreas", () => {
    const rows = [
      indicacao(),
      indicacao({ dealId: "d2", grupo: "Grupo DMP", recebido: 3000, servicos: ["Cível · Contencioso", "Reestruturação e Insolvência · Contencioso"] }),
      indicacao({ dealId: "d3", status: "Perdido" }),
    ];
    const [pivato] = resumoPorIndicador(rows);
    expect(pivato).toMatchObject({ nome: "Antonio Pivato", indicacoes: 3, ganhas: 2, perdidas: 1, recebido: 4000 });
    expect(pivato.clientes.map((c) => c.nome)).toEqual(["DMP", "Metalcore"]);
    expect(pivato.areas[0]).toBe("Reestruturação e Insolvência");
  });

  it("guarda as indicações que não viraram cliente: em andamento primeiro, depois as perdidas, mais recentes antes", () => {
    const rows = [
      indicacao({ dealId: "p1", status: "Perdido", cliente: "Anobril", grupo: null, dataIndicacao: "2026-08-13" }),
      indicacao({ dealId: "p2", status: "Perdido", cliente: "DMD Engenharia", grupo: null, dataIndicacao: "2026-09-01" }),
      indicacao({ dealId: "a1", status: "Em andamento", cliente: "Pro Colchões", grupo: null, dataIndicacao: "2026-07-03" }),
    ];
    const [r] = resumoPorIndicador(rows);
    expect(r.clientes).toEqual([]);
    expect(r.leads.map((l) => [l.nome, l.status])).toEqual([
      ["Pro Colchões", "Em andamento"],
      ["DMD Engenharia", "Perdido"],
      ["Anobril", "Perdido"],
    ]);
  });

  it("resume por tipo de indicação", () => {
    const rows = [indicacao(), indicacao({ dealId: "d2", indicador: { nome: "Outro", tipo: "Consultor" }, status: "Perdido" })];
    expect(resumoPorTipo(rows)).toEqual([
      { tipo: "Consultor", indicadores: 2, indicacoes: 2, ganhas: 1, perdidas: 1, conversao: 0.5, recebido: 1000, repassesPagos: 50 },
    ]);
  });

  it("conta cada área uma vez por contrato e soma a receita do rateio", () => {
    const rows = [
      indicacao({ servicos: ["Cível · Contencioso", "Cível · Consultivo"], recebidoPorArea: [{ area: "Cível", valor: 500 }] }),
      indicacao({ dealId: "d2", status: "Perdido", servicos: ["Cível · Contencioso"] }),
    ];
    const [civel] = resumoPorArea(rows);
    expect(civel).toMatchObject({ area: "Cível", contratos: 1, recebido: 500 });
    expect(civel.naturezas).toHaveLength(2);
  });

  it("resume repasses do SIOE por favorecido e a planilha por captador", () => {
    const base: RepasseRelatorio = { fonte: "sioe", favorecido: "P2 Mr Adm (Pivato)", tipo: "Parceiro (externo)", cliente: "METALCORE", dealId: "d1", valor: 100, data: "2025-09-24", situacao: "PAGO", indicador: "Antonio Pivato", grupo: "Grupo Metalcore", percentual: null, observacao: null, conta: "COMISSÕES PARCEIROS", possivelDobro: false, motivo: "ligado" };
    const fav = repassesPorFavorecido([base, { ...base, valor: 40, situacao: "ABERTO" }, { ...base, fonte: "planilha_tesouraria" }]);
    expect(fav).toMatchObject([
      { favorecido: "P2 Mr Adm (Pivato)", colaborador: false, pago: 100, aberto: 40, lancamentos: 2, clientes: ["Metalcore"], indicadores: ["Antonio Pivato"], porConta: [{ conta: "Comissão de parceiro", pago: 100 }], dobro: { lancamentos: 0, valor: 0 } },
    ]);
    // A empresa do Pivato recebe pela indicação do próprio Pivato: cliente na origem "indicou".
    expect(fav[0].origem).toEqual({
      proprias: { pago: 100, clientes: [{ nome: "Metalcore", dealId: "d1", indicador: "Antonio Pivato", pago: 100 }] },
      deOutros: { pago: 0, clientes: [] },
      semIndicacao: { pago: 0, clientes: [], semClientePago: 0 },
    });
    // Parceiro com pagamento lançado na conta interna continua parceiro (quem decide é o quadro do escritório);
    // a conta do SIOE só aparece no detalhe. Nomes repetidos do cliente somem.
    const misto = repassesPorFavorecido(
      [
        { ...base, grupo: null, cliente: "CRISTAL & CORES" },
        { ...base, grupo: null, cliente: "Cristal & Cores (parcela)" },
        { ...base, tipo: "Interno (colaborador)", valor: 7 },
        { ...base, favorecido: "Jorge Pecht Souza", tipo: "Interno (colaborador)", valor: 3 },
      ],
      (nome) => nome === "Jorge Pecht Souza",
    );
    expect(misto.map((f) => [f.favorecido, f.colaborador, f.pago, f.porConta.map((c) => c.conta), f.clientes])).toEqual([
      ["P2 Mr Adm (Pivato)", false, 207, ["Comissão de parceiro", "Comissão interna"], ["Cristal & Cores", "Metalcore"]],
      ["Jorge Pecht Souza", true, 3, ["Comissão interna"], ["Metalcore"]],
    ]);
    const capt = comissoesPorCaptador([
      { ...base, fonte: "planilha_tesouraria", favorecido: "Daniel", grupo: null, cliente: "MMP", valor: 10, percentual: 0.1, observacao: "TERMO PENDENTE" },
      { ...base, fonte: "planilha_tesouraria", favorecido: "Daniel", grupo: null, cliente: "MMP", valor: 5, percentual: 0.1, observacao: null },
    ]);
    expect(capt).toEqual([{ captador: "Daniel", comissao: 15, clientes: [{ cliente: "MMP", percentual: 0.1, comissao: 15, termoPendente: true }] }]);
  });

  it("marca comissão em outra conta e possível lançamento em dobro", () => {
    const base: RepasseRelatorio = { fonte: "sioe", favorecido: "Jorge Pecht Souza", tipo: "Interno (colaborador)", cliente: "MMP", dealId: null, valor: 50, data: "2025-04-17", situacao: "PAGO", indicador: null, grupo: null, percentual: null, observacao: null, conta: "COMISSÕES INTERNAS", possivelDobro: false, motivo: "cliente-sem-indicacao" };
    const [jorge] = repassesPorFavorecido([base, { ...base, possivelDobro: true }, { ...base, tipo: "Outra conta (BÔNUS)", conta: "BÔNUS", valor: 20 }], () => true);
    expect(jorge.pago).toBe(120);
    expect(jorge.dobro).toEqual({ lancamentos: 1, valor: 50 });
    expect(jorge.porConta).toEqual([
      { conta: "Comissão interna", pago: 100 },
      { conta: "Lançada em outra conta (BÔNUS)", pago: 20 },
    ]);
  });

  it("separa a origem dos clientes das comissões e compõe o total", () => {
    const base: RepasseRelatorio = { fonte: "sioe", favorecido: "Giancarlo Murta Zotini", tipo: "Interno (colaborador)", cliente: "GVW", dealId: "g1", valor: 10, data: "2026-01-10", situacao: "PAGO", indicador: "Giancarlo Murta Zotini", grupo: "Grupo GVW", percentual: null, observacao: null, conta: "COMISSÕES INTERNAS", possivelDobro: false, motivo: "ligado" };
    const lista: RepasseRelatorio[] = [
      base,
      { ...base, dealId: "g2", cliente: "PEREIRA GARCIA", grupo: "Grupo Pereira Garcia", indicador: "Henrique Gomes da Fonseca", valor: 20 },
      { ...base, dealId: null, grupo: null, indicador: null, cliente: "GOLD LAND - SUGUITA", valor: 30, motivo: "cliente-sem-indicacao" },
      { ...base, dealId: null, grupo: null, indicador: null, cliente: "", valor: 5, motivo: "sem-cliente" },
    ];
    const [gian] = repassesPorFavorecido(lista, () => true);
    expect(gian.origem.proprias).toEqual({ pago: 10, clientes: [{ nome: "GVW", dealId: "g1", indicador: "Giancarlo Murta Zotini", pago: 10 }] });
    expect(gian.origem.deOutros).toEqual({ pago: 20, clientes: [{ nome: "Pereira Garcia", dealId: "g2", indicador: "Henrique Gomes da Fonseca", pago: 20 }] });
    expect(gian.origem.semIndicacao).toEqual({ pago: 35, clientes: ["GOLD LAND - SUGUITA"], semClientePago: 5 });
    expect(composicaoDosRepasses(lista)).toEqual([
      { motivo: "ligado", pago: 30, lancamentos: 2 },
      { motivo: "cliente-sem-indicacao", pago: 30, lancamentos: 1 },
      { motivo: "sem-cliente", pago: 5, lancamentos: 1 },
    ]);
    expect(mesmaPessoa("Wagner Armani", "Wagner José Penereiro Armani")).toBe(true);
    expect(mesmaPessoa("P2 Mr Adm (Pivato)", "Antonio Pivato")).toBe(true);
    expect(mesmaPessoa("Giancarlo Murta Zotini", "Henrique Gomes da Fonseca")).toBe(false);
  });

  it("separa os clientes citados na descrição da comissão", () => {
    expect(clientesDaDescricao("FAVIFER, LATASA")).toEqual(["FAVIFER", "LATASA"]);
    expect(clientesDaDescricao("YHOSEF E MMP")).toEqual(["YHOSEF E MMP"]);
    expect(clientesDaDescricao("METALCORE IND. E COM. DE METAIS")).toEqual(["METALCORE IND. E COM. DE METAIS"]);
    expect(clientesDaDescricao("Referente - Favifer Setembro/24")).toEqual(["Favifer"]);
    expect(clientesDaDescricao("CRISTAL & CORES (VALOR ACORDO), SELETIVA, BIOETANOL")).toEqual(["BIOETANOL", "CRISTAL & CORES", "SELETIVA"]);
    expect(clientesDaDescricao("FLEET ACORDO REC CRED  JUL/25")).toEqual(["FLEET ACORDO REC CRED"]);
    expect(clientesDaDescricao(null)).toEqual([]);
    expect(nomeDeClienteLegivel("VERDECO INDUSTRIA COM IMPORT")).toBe("Verdeco Industria Com Import");
    expect(nomeDeClienteLegivel("MMP")).toBe("MMP");
    expect(nomeDeClienteLegivel("Grupo Favifer")).toBe("Grupo Favifer");
    const resolve = criarResolverDeClientes([indicacao({ logoUrl: "metalcore.png" }), indicacao({ dealId: "d9", grupo: "Grupo Favifer", cliente: "FAVIFER IND LTDA", status: "Perdido" })], { KREMILIN: "kremilin.png" });
    expect(resolve("METALCORE IND. E COM. DE METAIS")).toEqual({ nome: "Metalcore", logoUrl: "metalcore.png", dealId: "d1", exato: false });
    expect(resolve("FAVIFER")).toEqual({ nome: "Favifer", logoUrl: null, dealId: "d9", exato: true });
    expect(resolve("KREMILIN")).toEqual({ nome: "Kremilin", logoUrl: "kremilin.png", dealId: null, exato: false });
    // "CRISTAL E CORES" é um cliente só; "FAVIFER E MMP" são dois
    const resolve2 = criarResolverDeClientes([indicacao({ dealId: "c1", grupo: "Grupo Cristal & Cores", cliente: "CRISTAL & CORES LTDA" }), indicacao({ dealId: "d9", grupo: "Grupo Favifer", cliente: "FAVIFER" })]);
    expect(clientesParaTela(["CRISTAL E CORES"], resolve2).map((c) => c.nome)).toEqual(["Cristal & Cores"]);
    expect(clientesParaTela(["FAVIFER E MMP", "Favifer"], resolve2).map((c) => c.nome)).toEqual(["Favifer", "MMP"]);
  });

  it("monta a série mensal sem buracos", () => {
    const serie = serieMensal([
      indicacao({ dataIndicacao: "2025-11-03" }),
      indicacao({ dealId: "d2", dataIndicacao: "2026-01-20", status: "Perdido", recebido: 0 }),
      indicacao({ dealId: "d3", dataIndicacao: "2025-11-30", status: "Em andamento", recebido: 0 }),
    ]);
    expect(serie).toEqual([
      { mes: "2025-11", ganhas: 1, emAndamento: 1, perdidas: 0, recebido: 1000 },
      { mes: "2025-12", ganhas: 0, emAndamento: 0, perdidas: 0, recebido: 0 },
      { mes: "2026-01", ganhas: 0, emAndamento: 0, perdidas: 1, recebido: 0 },
    ]);
    expect(serieMensal([])).toEqual([]);
  });

  it("classifica as pendências", () => {
    expect(categoriaDaPendencia("Sem assinatura confirmada")).toBe("Assinatura");
    expect(categoriaDaPendencia("sem cobrança no SIOE com o pós-venda já em Inclusão no fluxo de faturamento")).toBe("Sem cobrança no SIOE");
    expect(categoriaDaPendencia("no RD a venda está perdida, mas já foi para o pós-venda (Inclusão no fluxo de faturamento): contada como ganha")).toBe("Pós-venda");
    expect(categoriaDaPendencia("pós-venda encerrado como perdido no RD (Boas-Vindas ao Cliente): venda desfeita?")).toBe("Pós-venda");
    expect(categoriaDaPendencia("comissão paga sem pagamento do cliente: R$ 774 em comissões e nenhum pagamento do cliente no período")).toBe("Comissão × pagamento");
    expect(categoriaDaPendencia("comissão paga acima de 30% do que o cliente pagou: R$ 6.680 para R$ 2.250 pagos no período")).toBe("Comissão × pagamento");
    expect(categoriaDaPendencia("contrato não lido")).toBe("Contrato não achado");
    expect(categoriaDaPendencia("documento escaneado sem texto, conferir à mão: x.pdf")).toBe("Documento escaneado");
    // citam "assinad" mas não são problema de assinatura
    expect(categoriaDaPendencia("nenhum contrato, aditivo, proposta assinada ou recibo achado na pasta")).toBe("Contrato não achado");
    expect(categoriaDaPendencia("documento escaneado sem texto, conferir à mão: CONTRATO_ALEXANDRE_ASSINADO.pdf")).toBe("Documento escaneado");
    expect(categoriaDaPendencia("RD sem link do contrato")).toBe("Link do RD");
    expect(categoriaDaPendencia("Não assinado — D4Sign: Aguardando Assinaturas: x.pdf")).toBe("Assinatura");
  });
});

describe("nome do cliente com grupo genérico", () => {
  it("\"Grupo prospect\" não vira o nome do cliente; grupo de verdade continua", () => {
    expect(nomeDoCliente({ grupo: "Grupo prospect", cliente: "ACREFORT INDUSTRIA E COMERCIO DE RACOES LTDA " })).toBe("ACREFORT INDUSTRIA E COMERCIO DE RACOES LTDA");
    expect(nomeDoCliente({ grupo: "Grupo Prospect", cliente: "HOPE LTDA" })).toBe("HOPE LTDA");
    expect(nomeDoCliente({ grupo: "Grupo Metalcore", cliente: "METALCORE INDUSTRIA LTDA" })).toBe("Metalcore");
    expect(grupoDoCliente("Grupo prospect")).toBeNull();
    expect(grupoDoCliente(null)).toBeNull();
  });
});
