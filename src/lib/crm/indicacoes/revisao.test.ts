import { describe, expect, it } from "vitest";

import type { IndicacaoRelatorio } from "@/lib/crm/indicacoes/relatorio";
import {
  SEM_NOME_NO_RD,
  aFazerDoGestor,
  areasDoLead,
  chaveDaPessoa,
  corpoRevisaoSchema,
  csvDasRevisoes,
  mascaraNome,
  mascaraOrganizacao,
  opcoesDeNome,
  parecidosPorPessoa,
  pessoasParaRevisao,
  problemaNoNome,
  revisoesPorPessoa,
  saoParecidos,
  situacaoDaPessoa,
  sugestaoInicial,
  sugestoesParecidas,
  type RevisaoIndicador,
} from "./revisao";

function indicacao(over: Partial<IndicacaoRelatorio>): IndicacaoRelatorio {
  return {
    dealId: "d1",
    indicador: { nome: "Antonio Pivato", tipo: "Consultor" },
    cliente: "METALCORE INDUSTRIA LTDA",
    grupo: "Grupo Metalcore",
    dataIndicacao: "2026-03-24",
    status: "Ganho",
    origemRd: "Tipo de Lead = Indicação",
    servicos: [],
    fonteServico: null,
    natureza: null,
    instrumento: null,
    resumoObjeto: null,
    assinatura: null,
    documento: null,
    mudancasDepois: null,
    aditivosDepois: [],
    contratosAnterioresPasta: [],
    contratosAnterioresSioe: null,
    rateioSioe: null,
    rateioRd: null,
    inicioCobranca: null,
    modalidade: null,
    recebido: 0,
    abertoVencido: 0,
    recebidoPorArea: [],
    pastasVios: [],
    repasses: null,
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

function revisao(over: Partial<RevisaoIndicador>): RevisaoIndicador {
  return {
    id: "r1",
    chave: "antonio pivato|Consultor",
    nomeAtual: "Antonio Pivato",
    tipoAtual: "Consultor",
    dealIds: ["d1"],
    nome: "Antônio Pivato",
    tipo: "Consultor",
    organizacao: "P2 Consultoria",
    autorId: "g1",
    autorNome: "Giancarlo Zotini",
    atualizadoEm: "2026-12-07T13:00:00Z",
    ...over,
  };
}

describe("máscara do nome", () => {
  it("põe maiúscula em cada palavra, deixa partículas minúsculas e tira números e símbolos", () => {
    expect(mascaraNome("RAFAEL denaro DE almeida sampaio")).toBe("Rafael Denaro de Almeida Sampaio");
    expect(mascaraNome("wagner j. p. armani 2")).toBe("Wagner J P Armani ");
    expect(mascaraNome("maria-clara d'ávila")).toBe("Maria-Clara D'Ávila");
    expect(mascaraNome("  joão   silva")).toBe("João Silva");
  });

  it("guarda o espaço do fim enquanto se digita", () => {
    expect(mascaraNome("joão ")).toBe("João ");
    expect(mascaraNome("Rafael De")).toBe("Rafael de");
    expect(mascaraNome("Rafael Den")).toBe("Rafael Den");
  });

  it("exige nome e sobrenome sem abreviar", () => {
    expect(problemaNoNome("")).toBe("Escreva o nome e o sobrenome.");
    expect(problemaNoNome("Henrique")).toBe("Falta o sobrenome.");
    expect(problemaNoNome("Ana de")).toBe("Falta o sobrenome.");
    expect(problemaNoNome("Wagner J Armani")).toMatch(/sem abreviar/);
    expect(problemaNoNome("Rafael Sampaio")).toBeNull();
    expect(problemaNoNome("Rafael Denaro de Almeida Sampaio")).toBeNull();
  });

  it("empresa: sempre em maiúsculas, com espaços simples", () => {
    expect(mascaraOrganizacao("  contabilidade   moura")).toBe("CONTABILIDADE MOURA");
    expect(mascaraOrganizacao("KPMG")).toBe("KPMG");
  });

  it("sugestão inicial separa a empresa quando dá para ver", () => {
    expect(sugestaoInicial("WAGNER ARMANI")).toEqual({ nome: "Wagner Armani", organizacao: "" });
    expect(sugestaoInicial("Wilson - X2W")).toEqual({ nome: "Wilson", organizacao: "X2W" });
    expect(sugestaoInicial("B2Con - Wesley")).toEqual({ nome: "Wesley", organizacao: "B2CON" });
    expect(sugestaoInicial("Rodrigo - Macro")).toEqual({ nome: "Rodrigo", organizacao: "MACRO" });
    expect(sugestaoInicial("Jader - SAGG (Sergio Almeida)")).toEqual({ nome: "Jader", organizacao: "SAGG (SERGIO ALMEIDA)" });
    expect(sugestaoInicial("Marco Reis (W1 Consultoria)")).toEqual({ nome: "Marco Reis", organizacao: "W1 CONSULTORIA" });
    expect(sugestaoInicial("Adgm Banco S.a.")).toEqual({ nome: "", organizacao: "ADGM BANCO S.A." });
    expect(sugestaoInicial("Vinicius Sia (advogado)")).toEqual({ nome: "Vinicius Sia", organizacao: "" });
    expect(sugestaoInicial("Luiz Guilherme Maziero (colega Wagner Armani)")).toEqual({ nome: "Luiz Guilherme Maziero", organizacao: "" });
    expect(sugestaoInicial("Paulo Polato (Favifer)")).toEqual({ nome: "Paulo Polato", organizacao: "FAVIFER" });
    expect(sugestaoInicial("Besten Consultoria Empresarial")).toEqual({ nome: "", organizacao: "BESTEN CONSULTORIA EMPRESARIAL" });
    expect(sugestaoInicial("Vikn Partners")).toEqual({ nome: "", organizacao: "VIKN PARTNERS" });
    expect(sugestaoInicial(SEM_NOME_NO_RD)).toEqual({ nome: "", organizacao: "" });
  });
});

describe("corpo do PUT", () => {
  const base = { chave: "x|Consultor", nomeAtual: "x", tipoAtual: "Consultor", dealIds: ["d1"], tipo: "Consultor" };

  it("aplica a máscara no servidor e aceita só a empresa", () => {
    const ok = corpoRevisaoSchema.parse({ ...base, nome: "antonio   PIVATO", organizacao: " p2 consultoria " });
    expect(ok.nome).toBe("Antonio Pivato");
    expect(ok.organizacao).toBe("P2 CONSULTORIA");
    expect(corpoRevisaoSchema.safeParse({ ...base, nome: null, organizacao: "Vikn Partners" }).success).toBe(true);
  });

  it("recusa nome sem sobrenome, sem nome e sem empresa, e tipo fora da lista", () => {
    expect(corpoRevisaoSchema.safeParse({ ...base, nome: "Henrique", organizacao: null }).error?.issues[0]?.message).toBe("Falta o sobrenome.");
    expect(corpoRevisaoSchema.safeParse({ ...base, nome: null, organizacao: null }).success).toBe(false);
    expect(corpoRevisaoSchema.safeParse({ ...base, nome: "Rafael Sampaio", organizacao: null, tipo: "Amigo" }).success).toBe(false);
  });
});

describe("pessoas para revisar", () => {
  const rows = [
    indicacao({ dealId: "d1", areasAnaliseRd: ["Reestruturação"], status: "Perdido", dataIndicacao: "2026-01-01" }),
    indicacao({ dealId: "d2", servicos: ["Cível · Contencioso"], status: "Ganho", dataIndicacao: "2025-06-01" }),
    indicacao({ dealId: "d3", indicador: { nome: SEM_NOME_NO_RD, tipo: "(sem tipo)" }, cliente: "ACME" }),
    indicacao({ dealId: "d4", indicador: { nome: SEM_NOME_NO_RD, tipo: "(sem tipo)" }, cliente: "BETA" }),
    indicacao({ dealId: "d5", indicador: { nome: "Felipe Camargo", tipo: "Colaborador" } }),
  ];
  const pessoas = pessoasParaRevisao(rows, { "Felipe Camargo": { foto: null, colaborador: true, nomeCompleto: "Felipe Camargo", ativo: true, desligadoEm: null } });

  it("junta os leads da mesma pessoa e separa cada lead sem nome no RD", () => {
    expect(pessoas.map((p) => p.chave)).toEqual(["antonio pivato|Consultor", "deal:d3", "deal:d4", "felipe camargo|Colaborador"]);
    expect(pessoas[0].leads.map((l) => l.dealId)).toEqual(["d2", "d1"]); // ganho antes de perdido
    expect(pessoas[0].areas).toEqual(["Cível", "Reestruturação e Insolvência"]);
    expect(chaveDaPessoa(rows[2])).toBe("deal:d3");
  });

  it("área do lead junta RD e contrato com o nome canônico", () => {
    expect(areasDoLead({ areasAnaliseRd: ["Reestruturação", "Tributário"], servicos: ["Reestruturação e Insolvência · Consultivo"] })).toEqual([
      "Reestruturação e Insolvência",
      "Tributário",
    ]);
  });

  it("colaborador do quadro do RH já conta como conferido; o resto falta, revisado ou divergente", () => {
    const felipe = pessoas.find((p) => p.chave.startsWith("felipe"))!;
    expect(situacaoDaPessoa(felipe, [])).toBe("quadro");
    expect(situacaoDaPessoa(pessoas[0], [])).toBe("falta");
    expect(situacaoDaPessoa(pessoas[0], [revisao({}), revisao({ id: "r2", autorId: "g2", nome: "antônio pivato", organizacao: "Outra grafia" })])).toBe("revisado");
    expect(situacaoDaPessoa(pessoas[0], [revisao({}), revisao({ id: "r2", autorId: "g2", tipo: "Outros parceiros" })])).toBe("divergente");
  });

  it("a fazer do gestor: quem ele não salvou (fora o RH) e as divergências, na fila dele", () => {
    expect(aFazerDoGestor(pessoas, [], "g1", null)).toBe(3); // Felipe vem do RH: não pede nada
    expect(aFazerDoGestor(pessoas, [revisao({})], "g1", null)).toBe(2);
    expect(aFazerDoGestor(pessoas, [revisao({})], "g2", null)).toBe(3); // outro gestor salvou: para o g2 ainda falta
    expect(aFazerDoGestor(pessoas, [revisao({}), revisao({ id: "r2", autorId: "g2", tipo: "Outros parceiros" })], "g1", null)).toBe(3); // divergente volta
    expect(aFazerDoGestor(pessoas, [], "g1", "Sem responsável")).toBe(3);
    expect(aFazerDoGestor(pessoas, [], "g1", "Cível")).toBe(0);
  });

  it("revisão de uma carga antiga volta para a pessoa pelos leads", () => {
    const porPessoa = revisoesPorPessoa(pessoas, [revisao({ chave: "chave-antiga", dealIds: ["d1"] }), revisao({ id: "r9", chave: "sumiu", dealIds: ["zz"] })]);
    expect(porPessoa.get("antonio pivato|Consultor")?.map((r) => r.id)).toEqual(["r1"]);
    expect([...porPessoa.values()].flat()).toHaveLength(1);
  });
});

describe("nomes parecidos e sugestões", () => {
  it("acha grafias da mesma pessoa e não junta nomes sem relação", () => {
    expect(saoParecidos("Wagner Armani", "WAGNER J P ARMANI")).toBe(true);
    expect(saoParecidos("Rafael Sampaio", "Rafael Denaro de Almeida Sampaio")).toBe(true);
    expect(saoParecidos("Antonio Pivato", "Antonio Pivato")).toBe(true);
    expect(saoParecidos("Gustavo Faria", "Danielle Rocha Reis")).toBe(false);
    expect(saoParecidos(SEM_NOME_NO_RD, SEM_NOME_NO_RD)).toBe(false);
    const p = pessoasParaRevisao(
      [indicacao({ dealId: "a", indicador: { nome: "Wagner Armani", tipo: "Colaborador" } }), indicacao({ dealId: "b", indicador: { nome: "Wagner Sotello Armani", tipo: "Outros parceiros" } })],
      {},
    );
    expect(parecidosPorPessoa(p).get(p[0].chave)?.map((x) => x.nomeAtual)).toEqual([p[1].nomeAtual]);
  });

  it("sugere primeiro o que outro gestor escreveu, depois quadro e RD, sem repetir", () => {
    const opcoes = opcoesDeNome({
      texto: "ant piv",
      revisoes: [revisao({}), revisao({ id: "r2", autorId: "eu", nome: "Antônio Pivato" })],
      nomesDoQuadro: ["Antonio Carlos Pivetta"],
      nomesDeHoje: ["ANTONIO PIVATO", "Henrique"],
      euId: "eu",
    });
    // a minha e a do RD têm a mesma grafia sem acento da do outro gestor: aparecem uma vez só
    expect(opcoes).toEqual([
      { nome: "Antônio Pivato", tipo: "Consultor", organizacao: "P2 Consultoria", origem: "Escrito por Giancarlo Zotini" },
      { nome: "Antonio Carlos Pivetta", tipo: null, organizacao: null, origem: "Quadro do RH" },
    ]);
    expect(opcoesDeNome({ texto: "a", revisoes: [], nomesDoQuadro: ["Ana Souza"], nomesDeHoje: [], euId: "eu" })).toEqual([]);
    expect(opcoesDeNome({ texto: "ana", revisoes: [], nomesDoQuadro: ["Ana Souza"], nomesDeHoje: [], euId: "eu" })[0]?.origem).toBe("Quadro do RH");
  });

  it("CSV com uma linha por revisão e as pessoas sem revisão", () => {
    const pessoas = pessoasParaRevisao([indicacao({}), indicacao({ dealId: "d2", indicador: { nome: "Henrique", tipo: "Outros parceiros" } })], {});
    const csv = csvDasRevisoes(pessoas, revisoesPorPessoa(pessoas, [revisao({})]));
    const linhas = csv.replace(/^﻿/, "").split("\r\n");
    expect(linhas[0]).toBe("Nome hoje;Tipo hoje;Leads;Responsável;Situação;Nome revisado;Tipo revisado;Empresa;Revisado por;Em");
    expect(linhas[1]).toBe("Antonio Pivato;Consultor;1;Sem responsável;Revisado;Antônio Pivato;Consultor;P2 Consultoria;Giancarlo Zotini;2026-12-07T13:00:00Z");
    expect(linhas[2]).toBe("Henrique;Outros parceiros;1;Sem responsável;Falta revisar;;;;;");
  });
});

describe("nomes parecidos sugeridos sem digitar", () => {
  const p = (chave: string, nomeAtual: string) => ({ chave, nomeAtual });
  const henrique = p("henrique|Outros parceiros", "Henrique");
  const rafael = p("rafael sampaio|Outros parceiros", "RAFAEL SAMPAIO");
  const todas = [henrique, rafael, p("rafael denaro de almeida sampaio|Consultor", "Rafael Denaro de Almeida Sampaio"), p("rafa|Cliente", "Rafa"), p("deal:x", SEM_NOME_NO_RD)];

  it("traz o que outro gestor escreveu para uma pessoa parecida, o quadro do RH e a grafia mais completa no RD", () => {
    const sugestoes = sugestoesParecidas({
      pessoa: rafael,
      revisoes: [
        revisao({ id: "a", chave: "rafael denaro de almeida sampaio|Consultor", nome: "Rafael Denaro Sampaio", tipo: "Consultor", organizacao: "DENARO", autorId: "g2", autorNome: "Ligia Lopes" }),
        // revisão desta mesma pessoa já aparece em "Outros gestores já salvaram"
        revisao({ id: "b", chave: "rafael sampaio|Outros parceiros", nome: "Rafael Sampaio Filho", autorId: "g3" }),
      ],
      nomesDoQuadro: ["Rafael Denaro de Almeida Sampaio", "Gustavo Bismarchi"],
      pessoas: todas,
      euId: "eu",
    });
    expect(sugestoes).toEqual([
      { nome: "Rafael Denaro Sampaio", tipo: "Consultor", organizacao: "DENARO", origem: "escrito por Ligia Lopes" },
      { nome: "Rafael Denaro de Almeida Sampaio", tipo: null, organizacao: null, origem: "quadro do RH" },
    ]);
  });

  it("primeiro nome sozinho ganha o nome completo do RH; nada de nome inválido nem do próprio nome", () => {
    expect(
      sugestoesParecidas({ pessoa: henrique, revisoes: [], nomesDoQuadro: ["Henrique Franco Nascimento", "Henrique"], pessoas: todas, euId: "eu" }),
    ).toEqual([{ nome: "Henrique Franco Nascimento", tipo: null, organizacao: null, origem: "quadro do RH" }]);
    expect(sugestoesParecidas({ pessoa: p("deal:x", SEM_NOME_NO_RD), revisoes: [], nomesDoQuadro: ["Henrique Franco Nascimento"], pessoas: todas, euId: "eu" })).toEqual([]);
  });

  it("grafia do RD só quando é pelo menos tão completa quanto a de hoje", () => {
    const longo = p("rafael denaro de almeida sampaio|Consultor", "Rafael Denaro de Almeida Sampaio");
    expect(sugestoesParecidas({ pessoa: rafael, revisoes: [], nomesDoQuadro: [], pessoas: todas, euId: "eu" }).map((s) => s.nome)).toEqual([
      "Rafael Denaro de Almeida Sampaio",
    ]);
    expect(sugestoesParecidas({ pessoa: longo, revisoes: [], nomesDoQuadro: [], pessoas: todas, euId: "eu" })).toEqual([]);
  });
});

describe("nomes parecidos: observações e grafias com traço", () => {
  const p = (chave: string, nomeAtual: string) => ({ chave, nomeAtual });
  it("ignora o que está entre parênteses e usa só o nome da pessoa", () => {
    const chiara = p("chiara|Outros parceiros", "Chiara (contato Daniel Pressatto)");
    expect(sugestoesParecidas({ pessoa: chiara, revisoes: [], nomesDoQuadro: ["Daniel Pressatto Fernandes"], pessoas: [chiara], euId: "eu" })).toEqual([]);
    const sotello = p("wagner sotello armani|Outros parceiros", "Wagner Sotello Armani");
    const maziero = p("luiz|Outros parceiros", "Luiz Guilherme Maziero (colega Wagner Armani)");
    expect(sugestoesParecidas({ pessoa: sotello, revisoes: [], nomesDoQuadro: [], pessoas: [sotello, maziero], euId: "eu" })).toEqual([]);
    const besten = p("besten - jackson|Consultor", "Besten - Jackson");
    const jackson = p("jackson da besten|Consultor", "Jackson da Besten");
    expect(sugestoesParecidas({ pessoa: besten, revisoes: [], nomesDoQuadro: [], pessoas: [besten, jackson], euId: "eu" }).map((s) => s.nome)).toEqual(["Jackson da Besten"]);
    const vivian = p("vivian|Cliente", "Vivian");
    const vivianTraco = p("vivian - dona|Cliente", "Vívian - Dona da Range e da Credvalue");
    expect(sugestoesParecidas({ pessoa: vivian, revisoes: [], nomesDoQuadro: [], pessoas: [vivian, vivianTraco], euId: "eu" })).toEqual([]);
  });
});

describe("nomes parecidos: com nome e sobrenome, só versão mais completa", () => {
  const p = (chave: string, nomeAtual: string) => ({ chave, nomeAtual });
  it("não troca uma pessoa por outra com sobrenome parecido", () => {
    const sotello = p("wagner sotello armani|Outros parceiros", "Wagner Sotello Armani");
    expect(sugestoesParecidas({ pessoa: sotello, revisoes: [], nomesDoQuadro: ["Wagner José Penereiro Armani"], pessoas: [sotello], euId: "eu" })).toEqual([]);
    const armani = p("wagner armani|Colaborador", "Wagner Armani");
    expect(sugestoesParecidas({ pessoa: armani, revisoes: [], nomesDoQuadro: ["Wagner José Penereiro Armani"], pessoas: [armani], euId: "eu" }).map((s) => s.nome)).toEqual([
      "Wagner José Penereiro Armani",
    ]);
  });
});
