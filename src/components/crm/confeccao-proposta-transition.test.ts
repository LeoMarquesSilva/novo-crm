import { describe, expect, it } from "vitest";

import type { FieldDefinition } from "@/components/crm/dynamic-form";

import {
  buildTransitionFieldPayload,
  prepareConfeccaoFieldValues,
  visibleTransitionCustomFields,
  withConfeccaoQualificacao,
} from "./confeccao-proposta-transition";

function def(field_code: string, extra: Partial<FieldDefinition> = {}): FieldDefinition {
  return {
    id: field_code,
    field_code,
    label: `${field_code} [CP]`,
    field_type: "text",
    is_required: false,
    condition_json: null,
    field_options: [],
    sort_order: 0,
    stage_code: "confeccao_proposta",
    pipeline_code: "vendas",
    is_active: true,
    ...extra,
  } as FieldDefinition;
}

// Como estão no banco: o link da DUE só vale com "Realizou Due Diligence?" = Sim.
const defs = [
  def("cp_proposta_empresas_json", { field_type: "textarea", is_required: true }),
  def("cp_escopo_detalhe_json", { field_type: "textarea" }),
  def("cp_realizou_due", { field_type: "select" }),
  def("cp_link_arquivo_due", {
    field_type: "url",
    is_required: true,
    condition_json: { type: "field_equals", field: "cp_realizou_due", value: "Sim" },
  }),
  def("cp_campo_extra"),
  def("cp_inativo", { is_active: false }),
];

describe("campos do modal Reunião → Confecção de Proposta", () => {
  const codes = (values: Record<string, string>, reuniaoConfeccao = true) =>
    visibleTransitionCustomFields(defs, values, { nextStage: "confeccao_proposta", reuniaoConfeccao }).map(
      (f) => f.field_code,
    );

  it("sem DUE não mostra o link do arquivo DUE nem os JSON do bloco dedicado", () => {
    expect(codes({ cp_realizou_due: "Nao" })).toEqual(["cp_campo_extra"]);
  });

  it("com DUE realizada pede o link", () => {
    expect(codes({ cp_realizou_due: "Sim" })).toContain("cp_link_arquivo_due");
  });

  it("fora do passo Reunião → Confecção só respeita condição e campo ativo", () => {
    expect(codes({ cp_realizou_due: "Nao" }, false)).toEqual([
      "cp_proposta_empresas_json",
      "cp_escopo_detalhe_json",
      "cp_realizou_due",
      "cp_campo_extra",
    ]);
  });

  it("confecção de contrato não pede campos no modal", () => {
    expect(
      visibleTransitionCustomFields(defs, {}, { nextStage: "confeccao_contrato", reuniaoConfeccao: false }),
    ).toEqual([]);
  });

  it("grava os campos visíveis e os do bloco dedicado que têm valor", () => {
    const values = prepareConfeccaoFieldValues({
      fieldValues: { cp_campo_extra: " x ", cp_link_arquivo_due: "https://due", cp_areas_objeto: '["Cível"]' },
      empresasIntake: [{ index: 0, razao_social: "ACME", tipo_documento: "CNPJ", documento: "1" }],
    });
    const payload = buildTransitionFieldPayload({
      visibleFields: visibleTransitionCustomFields(defs, values, {
        nextStage: "confeccao_proposta",
        reuniaoConfeccao: true,
      }),
      values,
      reuniaoConfeccao: true,
    });
    expect(payload).toEqual({
      cp_campo_extra: "x",
      cp_areas_objeto: ["Cível"],
      cp_proposta_empresas_json: JSON.stringify({ primaryIndex: 0, extras: [] }),
    });
  });
});

describe("contratantes no avanço para a proposta", () => {
  const empresasIntake = [
    { index: 1, razao_social: "VINICIUS", tipo_documento: "CPF" as const, documento: "111.444.777-35" },
    { index: 2, razao_social: "ANDRE", tipo_documento: "CPF" as const, documento: "123.456.789-09" },
  ];

  it("sem escolha, grava as outras pessoas do cadastro como contratantes e as cita na qualificação", () => {
    const values = withConfeccaoQualificacao({
      customValues: { cp_proposta_empresas_json: JSON.stringify({ primaryIndex: 1, extras: [] }) },
      empresasIntake,
    });
    expect(JSON.parse(String(values.cp_proposta_empresas_json))).toEqual({
      primaryIndex: 1,
      extras: [],
      contratantes: [2],
    });
    expect(values.cp_qualificacao).toContain("— Contratante (cadastro): ANDRE (CPF 123.456.789-09)");
  });

  it("respeita quem foi desmarcado", () => {
    const values = withConfeccaoQualificacao({
      customValues: { cp_proposta_empresas_json: JSON.stringify({ primaryIndex: 1, extras: [], contratantes: [] }) },
      empresasIntake,
    });
    expect(JSON.parse(String(values.cp_proposta_empresas_json)).contratantes).toEqual([]);
    expect(values.cp_qualificacao).not.toContain("ANDRE");
  });
});

describe("escopo livre no avanço para a proposta (proposta por arquivo)", () => {
  it("com as áreas pré-marcadas e sem mexer nelas, grava o escopo com um bloco vazio por área", () => {
    const values = withConfeccaoQualificacao({
      customValues: { cp_areas_objeto: ["Cível", "Trabalhista"], cp_escopo_detalhe_json: "" },
      empresasIntake: [],
    });
    const escopo = JSON.parse(String(values.cp_escopo_detalhe_json)) as Record<string, Array<{ tipoId: string }>>;
    expect(Object.keys(escopo)).toEqual(["Cível", "Trabalhista"]);
    expect(escopo["Cível"]).toHaveLength(1);
    expect(escopo["Cível"]![0]!.tipoId).toBe("");
  });

  it("mantém o texto livre já escrito numa área", () => {
    const values = withConfeccaoQualificacao({
      customValues: {
        cp_areas_objeto: ["Cível"],
        cp_escopo_detalhe_json: JSON.stringify({ Cível: [{ id: "a", tipoId: "", subtipoId: "", textoLivre: "Cobrança" }] }),
      },
      empresasIntake: [],
    });
    const escopo = JSON.parse(String(values.cp_escopo_detalhe_json)) as Record<string, Array<{ textoLivre?: string }>>;
    expect(escopo["Cível"]![0]!.textoLivre).toBe("Cobrança");
  });
});

describe("Reunião → Elaboração da Proposta: só as áreas", () => {
  const valores = {
    cp_cliente_cep: "01001000",
    cp_cliente_numero: "100",
    cp_cliente_logradouro: "Praça da Sé",
    cp_areas_objeto: ["Cível", "Trabalhista"],
    cp_prazo_entrega: "2026-12-15",
    cp_escopo_detalhe_json: "",
  };
  const empresas = [{ index: 0, razao_social: "EMPRESA FICTICIA LTDA", tipo_documento: "CNPJ", documento: "98.438.476/0001-03" }];

  it("não pede tipo de escopo, nem com os montadores ligados", async () => {
    const { vi } = await import("vitest");
    const { validateReuniaoConfeccaoValues } = await import("./confeccao-proposta-transition");
    for (const modo of ["", "1"]) {
      vi.stubEnv("NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS", modo);
      expect(validateReuniaoConfeccaoValues({ customValues: valores, empresasIntake: empresas as never })).toBeNull();
    }
    vi.unstubAllEnvs();
  });

  it("sem área marcada pede uma área da proposta", async () => {
    const { validateReuniaoConfeccaoValues } = await import("./confeccao-proposta-transition");
    expect(
      validateReuniaoConfeccaoValues({ customValues: { ...valores, cp_areas_objeto: [] }, empresasIntake: empresas as never }),
    ).toBe("Selecione pelo menos uma área da proposta.");
  });
});
