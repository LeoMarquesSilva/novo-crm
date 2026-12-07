import { describe, expect, it } from "vitest";

import type { RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";
import { acessoIndicacoes, semRepasses } from "./acesso";

describe("acesso a Indicações", () => {
  it("admin e módulo ICP veem tudo; sócio de área vê sem repasses; a equipe e os demais não entram", () => {
    expect(acessoIndicacoes({ role: "admin", nome: "Gustavo Bismarchi", temIcp: true })).toEqual({ ver: true, repasses: true });
    expect(acessoIndicacoes({ role: "financeiro", nome: "Alguém", temIcp: true })).toEqual({ ver: true, repasses: true });
    expect(acessoIndicacoes({ role: "comercial", nome: "Leonardo Loureiro Basso", temIcp: false })).toEqual({ ver: true, repasses: false });
    expect(acessoIndicacoes({ role: "comercial", nome: "GIANCARLO ZOTINI", temIcp: false })).toEqual({ ver: true, repasses: false });
    expect(acessoIndicacoes({ role: "comercial", nome: "Ligia Lopes", temIcp: false })).toEqual({ ver: false, repasses: false });
    expect(acessoIndicacoes({ role: "comercial", nome: "Lavinia Ferraz Crispim", temIcp: false })).toEqual({ ver: false, repasses: false });
    expect(acessoIndicacoes({ role: "comercial", nome: "Henrique Franco Nascimento", temIcp: false })).toEqual({ ver: false, repasses: false });
    expect(acessoIndicacoes({ role: "controladoria", nome: null, temIcp: false })).toEqual({ ver: false, repasses: false });
  });
});

describe("relatório sem repasses", () => {
  const completo = {
    carga: {
      geradoEm: "2026-12-02T18:05:38Z",
      carregadoEm: "2026-12-02T18:27:13Z",
      periodoInicio: "2024-12-02",
      periodoFim: "2026-12-02",
      auditoria: {
        geradoEm: "2026-12-02T18:05:38Z",
        checks: [
          { grupo: "Contagens", nome: "Cada negócio aparece uma vez só", ok: true, critica: true, detalhe: "298 indicações", exemplos: [] },
          { grupo: "Dinheiro", nome: "Divisão de comissões não cria nem some dinheiro", ok: true, critica: true, detalhe: "comissões do SIOE R$ 864.021", exemplos: [] },
          { grupo: "Dinheiro", nome: "Nenhum valor negativo ou inválido", ok: true, critica: true, detalhe: "0 indicações", exemplos: [] },
          { grupo: "Cruzamentos", nome: "Planilha da Tesouraria × SIOE por captador e mês", ok: false, critica: false, detalhe: "12 meses", exemplos: [] },
        ],
      },
    },
    indicacoes: [
      {
        dealId: "d1",
        indicador: { nome: "Antonio Pivato", tipo: "Consultor" },
        repasses: { pago: 100, aberto: 0, termoPendente: false, favorecidos: [{ nome: "P2 Mr Adm", tipo: "Parceiro", valor: 100 }], captadores: [] },
        pendencias: ["comissão paga acima de 30% do que o cliente pagou", "Sem assinatura confirmada"],
      },
    ],
    repasses: [{ fonte: "sioe", favorecido: "P2 Mr Adm", valor: 100 }],
    pessoas: {
      "Antonio Pivato": { foto: null, colaborador: false, nomeCompleto: null, ativo: false, desligadoEm: null },
      "P2 Mr Adm": { foto: null, colaborador: false, nomeCompleto: null, ativo: false, desligadoEm: null },
    },
    logosClientes: { METALCORE: "https://logo" },
  } as unknown as RelatorioIndicacoes;

  it("tira comissões, captadores, quem recebeu e as checagens sobre elas", () => {
    const r = semRepasses(completo);
    expect(r.repasses).toEqual([]);
    expect(r.logosClientes).toEqual({});
    expect(r.indicacoes[0].repasses).toBeNull();
    expect(r.indicacoes[0].pendencias).toEqual(["Sem assinatura confirmada"]);
    expect(Object.keys(r.pessoas)).toEqual(["Antonio Pivato"]);
    expect(r.carga.auditoria?.checks.map((c) => c.nome)).toEqual(["Cada negócio aparece uma vez só", "Nenhum valor negativo ou inválido"]);
    expect(JSON.stringify(r)).not.toMatch(/P2 Mr Adm|864\.021/);
  });
});
