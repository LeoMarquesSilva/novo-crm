import { describe, expect, it } from "vitest";

import { criarBuscaDeColaborador, liderDoUsuario, responsavelDoLead, type Colaborador } from "./responsaveis";

const quadro: Colaborador[] = [
  { nome: "Leonardo Loureiro Basso", email: "leonardo@bp.com.br", departamento: "Reestruturação", ativo: true },
  { nome: "Ligia Gilberti Lopes", email: "ligia@bp.com.br", departamento: "Reestruturação", ativo: true },
  { nome: "Lavinia Ferraz Crispim", email: "lavinia.ferraz@bp.com.br", departamento: "Reestruturação", ativo: true },
  { nome: "Jorge Pecht Souza", email: "jorge@bp.com.br", departamento: "Insolvência", ativo: false },
  { nome: "Michel Malaquias", email: "michel.malaquias@bp.com.br", departamento: "Distressed Deals", ativo: false },
  { nome: "Giancarlo Murta Zotini", email: "giancarlo@bp.com.br", departamento: "Cível", ativo: true },
  { nome: "Gabriela Nicolau Olmedo Consul", email: "gabriela.consul@bp.com.br", departamento: "Cível", ativo: false },
  { nome: "Wagner José Penereiro Armani", email: "wagner.armani@bp.com.br", departamento: "Contratos", ativo: true },
  { nome: "Jansonn Mendonça Batista", email: "jansonn@bp.com.br", departamento: "Contratos", ativo: false },
  { nome: "Renato Rossetti Vallim de Castro", email: "renato@bp.com.br", departamento: "Recuperação de Crédito", ativo: true },
  { nome: "Daniel Pressatto Fernandes", email: "daniel@bp.com.br", departamento: "Trabalhista", ativo: true },
  { nome: "Francisco de Assis Barbosa Campos Zanin", email: "francisco.zanin@bp.com.br", departamento: "Tributário", ativo: true },
  { nome: "Gustavo Bismarchi Motta", email: "gustavo@bp.com.br", departamento: "Sócio", ativo: true },
  { nome: "Ricardo Viscardi Pires", email: "ricardo@bp.com.br", departamento: "Sócio", ativo: true },
  { nome: "Rafael Denaro de Almeida Sampaio", email: "rafael@bp.com.br", departamento: "Operações Legais", ativo: true },
];
const achar = criarBuscaDeColaborador(quadro);
const lead = (over: { solicitanteRd?: string | null; cadastradoPorRd?: string | null; captadorRd?: string | null; servicos?: string[] }) => ({
  solicitanteRd: null,
  cadastradoPorRd: null,
  captadorRd: null,
  servicos: [],
  ...over,
});
const lider = (over: Parameters<typeof lead>[0]) => responsavelDoLead(lead(over), achar)?.lider ?? null;

describe("quem é quem no quadro do RH", () => {
  it("acha por e-mail (também fora do padrão) e por grafias do RD", () => {
    expect(achar("ligiagilberti.lopes@bp.com.br")?.nome).toBe("Ligia Gilberti Lopes");
    expect(achar("WAGNER J P ARMANI")?.nome).toBe("Wagner José Penereiro Armani");
    expect(achar("Wagner José PenereiroArmani")?.nome).toBe("Wagner José Penereiro Armani");
    expect(achar("Giancarlo Murta")?.nome).toBe("Giancarlo Murta Zotini");
    expect(achar("Renato Vallim")?.nome).toBe("Renato Rossetti Vallim de Castro");
    expect(achar("ONNO LOGÍSTICA LTDA")).toBeNull();
    expect(achar("Gustavo")).toBeNull();
  });

  it("sócio de área pelo nome do cadastro no CRM", () => {
    expect(liderDoUsuario("Leonardo Loureiro Basso")?.equipe).toBe("Insolvência");
    expect(liderDoUsuario("renato vallim")?.equipe).toBe("Recuperação de Crédito");
    expect(liderDoUsuario("Ligia Lopes")).toBeNull();
  });
});

describe("responsável do lead", () => {
  it("vale a equipe de quem solicitou: Insolvência e Distressed com o Leonardo Loureiro, a equipe do Gian com o Gian", () => {
    expect(lider({ solicitanteRd: "LIGIA GILBERTI LOPES" })).toBe("Leonardo Loureiro Basso");
    expect(lider({ solicitanteRd: "Jorge Pecht Souza", cadastradoPorRd: "jorge@bp.com.br" })).toBe("Leonardo Loureiro Basso");
    expect(lider({ solicitanteRd: "Michel Malaquias" })).toBe("Leonardo Loureiro Basso");
    expect(lider({ solicitanteRd: "Gabriela Consul" })).toBe("Giancarlo Zotini");
    expect(lider({ solicitanteRd: "Jansonn Mendonça Batista" })).toBe("Wagner Armani");
    expect(lider({ solicitanteRd: "Francisco Zanin" })).toBe("Francisco Zanin");
  });

  it("o solicitante manda mesmo quando outra pessoa cadastrou (o Gian pede, a equipe cadastra)", () => {
    expect(lider({ solicitanteRd: "Giancarlo Zotini", cadastradoPorRd: "gabriela.consul@bp.com.br" })).toBe("Giancarlo Zotini");
    expect(lider({ solicitanteRd: "Daniel Pressatto Fernandes", cadastradoPorRd: "renato@bp.com.br" })).toBe("Daniel Pressatto Fernandes");
  });

  it("quando o solicitante é sócio, empresa ou de Operações Legais, vale quem cadastrou", () => {
    expect(responsavelDoLead(lead({ solicitanteRd: "Gustavo Bismarchi", cadastradoPorRd: "lavinia.ferraz@bp.com.br" }), achar)).toEqual({
      equipe: "Insolvência",
      lider: "Leonardo Loureiro Basso",
      motivo: "Cadastrado por Lavinia Ferraz Crispim (Reestruturação)",
    });
    expect(lider({ solicitanteRd: "Ricardo Viscardi Pires", cadastradoPorRd: "renato@bp.com.br" })).toBe("Renato Vallim");
    expect(lider({ solicitanteRd: "ONNO LOGÍSTICA LTDA", cadastradoPorRd: "jansonn@bp.com.br" })).toBe("Wagner Armani");
    expect(lider({ solicitanteRd: "Rafael Denaro de Almeida Sampaio", cadastradoPorRd: "renato@bp.com.br" })).toBe("Renato Vallim");
  });

  it("depois o captador, depois a área do contrato; sem nada, sem responsável", () => {
    expect(lider({ solicitanteRd: "Gustavo Bismarchi", captadorRd: "Leonardo Loureiro" })).toBe("Leonardo Loureiro Basso");
    expect(responsavelDoLead(lead({ solicitanteRd: "Gustavo Bismarchi", servicos: ["Reestruturação e Insolvência · Contencioso + Consultivo"] }), achar)?.motivo).toBe(
      "Contrato de Reestruturação e Insolvência",
    );
    expect(lider({ solicitanteRd: "Ricardo Viscardi Pires", captadorRd: "Ricardo Viscardi Pires" })).toBeNull();
    expect(lider({})).toBeNull();
  });
});
