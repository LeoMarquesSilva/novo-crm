import { describe, expect, it } from "vitest";
import {
  apagarRascunho,
  chaveDoRascunho,
  gravarRascunho,
  lerRascunho,
  resumoDoRascunho,
  type NovoLeadRascunhoDados,
} from "./novo-lead-rascunho";

function memoria() {
  const mapa = new Map<string, string>();
  return {
    mapa,
    getItem: (k: string) => mapa.get(k) ?? null,
    setItem: (k: string, v: string) => void mapa.set(k, v),
    removeItem: (k: string) => void mapa.delete(k),
  };
}

const dados: NovoLeadRascunhoDados = {
  solicitanteUserId: "u1",
  dueDiligence: "Nao",
  prazoDue: "",
  horarioDue: "",
  empresas: [{ razao_social: "ALFA COMERCIO FICTICIO LTDA", documento: "98.438.476/0001-03", tipo_documento: "CNPJ" }],
  areasAnalise: ["Cível"],
  areasAnaliseEditadas: true,
  aditivoClientId: "",
  localReuniao: "",
  dataReuniao: "",
  horarioReuniao: "",
  tipoLead: "Indicacao",
  tipoIndicacao: "",
  plataforma: "",
  areasCrossSelling: [],
  decisor: "Carla Teste",
  decisorTelefone: "",
  decisorEmail: "carla@cliente.com.br",
  nomeIndicacaoMode: "existing",
  nomeIndicacaoExisting: "",
  nomeIndicacaoNew: "",
  nomeIndicacaoColaboradorId: "",
  relacaoContrato: null,
  contratoBaseId: "",
};

describe("rascunho do novo lead", () => {
  it("grava, lê e apaga por usuário", () => {
    const storage = memoria();
    const agora = new Date("2026-12-08T12:00:00.000Z");
    gravarRascunho(storage, "u1", dados, 3, agora);

    expect(lerRascunho(storage, "u2", agora)).toBeNull();
    const lido = lerRascunho(storage, "u1", agora);
    expect(lido).toMatchObject({ versao: 1, passo: 3, dados: { decisor: "Carla Teste" } });

    apagarRascunho(storage, "u1");
    expect(lerRascunho(storage, "u1", agora)).toBeNull();
  });

  it("rascunho com mais de 7 dias ou estragado some", () => {
    const storage = memoria();
    gravarRascunho(storage, "u1", dados, 1, new Date("2026-12-01T11:00:00.000Z"));
    expect(lerRascunho(storage, "u1", new Date("2026-12-08T12:00:00.000Z"))).toBeNull();
    expect(storage.mapa.has(chaveDoRascunho("u1"))).toBe(false);

    storage.setItem(chaveDoRascunho("u1"), "{nao é json");
    expect(lerRascunho(storage, "u1")).toBeNull();
    expect(storage.mapa.has(chaveDoRascunho("u1"))).toBe(false);
  });

  it("resumo mostra a empresa e o decisor", () => {
    expect(resumoDoRascunho(dados)).toBe("ALFA COMERCIO FICTICIO LTDA · decisor Carla Teste");
    expect(resumoDoRascunho({ ...dados, empresas: [{ razao_social: "" }], decisor: "" })).toBe("sem empresa preenchida");
  });
});
