import { describe, expect, it, vi } from "vitest";

const patchLeadDetail = vi.fn(async () => ({ ok: true as const }));
vi.mock("@/lib/crm/patch-lead-detail", () => ({ patchLeadDetail: (...args: unknown[]) => patchLeadDetail(...(args as [])) }));

import { parseContractImportExtraction } from "@/lib/contract-import/schemas";
import { preencherComLeituraDaProposta } from "./preencher-server";

/** Supabase falso: definições dos campos e valores já gravados no lead. */
function supabaseFalso(valoresAtuais: Record<string, unknown>) {
  const defs = ["cp_objeto_proposta", "cp_tributacao", "cp_primeiro_vencimento", "cc_valores", "cp_areas_objeto"].map(
    (code) => ({ id: `def-${code}`, field_code: code }),
  );
  return {
    from: (tabela: string) => {
      if (tabela === "field_definitions") {
        return { select: () => ({ eq: () => ({ in: async () => ({ data: defs, error: null }) }) }) };
      }
      const linhas = Object.entries(valoresAtuais).map(([code, value]) => ({
        field_definition_id: `def-${code}`,
        value_json: value,
        updated_at: "2026-12-09T10:00:00.000Z",
      }));
      return {
        select: () => ({
          eq: () => ({ eq: () => ({ in: () => ({ order: async () => ({ data: linhas, error: null }) }) }) }),
        }),
      };
    },
  } as never;
}

const viewer = { authUserId: "auth-1", appUserId: "user-1", role: "comercial" as const, appArea: null };

describe("preenchimento pela leitura da proposta", () => {
  it("grava só os campos vazios e conta o que ficou como estava", async () => {
    patchLeadDetail.mockClear();
    const extraction = parseContractImportExtraction({
      parties: [],
      areas: [{ areaKey: "Cível" }],
      components: [{ kind: "mensal_fixo", description: "Mensalidade", amountCents: 350000 }],
      taxMode: "included",
      firstInvoiceAt: "2027-01-10",
      extras: { objectText: "Assessoria cível." },
    });
    const resultado = await preencherComLeituraDaProposta(supabaseFalso({ cp_objeto_proposta: "Objeto digitado" }), {
      oportunidadeId: "lead-1",
      extraction,
      viewer,
    });

    expect(resultado.mantidos).toEqual(["Objeto da proposta"]);
    expect(resultado.preenchidos).toEqual([
      "Tributação",
      "1º vencimento",
      "Honorários e vencimentos",
      "Áreas da proposta",
    ]);
    const gravados = patchLeadDetail.mock.calls.map((call) => (call as unknown[])[2]);
    expect(gravados).toContainEqual({ pipelineField: { fieldDefinitionId: "def-cc_valores", value: "Mensalidade fixa: R$ 3.500,00" } });
    expect(gravados).not.toContainEqual(expect.objectContaining({ pipelineField: expect.objectContaining({ fieldDefinitionId: "def-cp_objeto_proposta" }) }));
  });
});
