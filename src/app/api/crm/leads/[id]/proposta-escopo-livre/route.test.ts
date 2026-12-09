import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { documentoArquivoBloqueio } from "@/lib/crm/documento-arquivo-server";
import { patchLeadDetail } from "@/lib/crm/patch-lead-detail";
import { createSupabaseFake } from "@/test/supabase-fake";
import { mockCrmSession } from "@/test/mock-crm-auth";
import { POST } from "./route";

vi.mock("@/lib/auth/server", () => ({ requireAuthApi: vi.fn() }));
vi.mock("@/lib/auth/module-access", () => ({ listUserModules: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/crm/documento-arquivo-server", () => ({ documentoArquivoBloqueio: vi.fn(async () => null) }));
vi.mock("@/lib/crm/patch-lead-detail", () => ({ patchLeadDetail: vi.fn(async () => ({ ok: true })) }));

const leadId = "00000000-0000-4000-8000-000000000001";
const ctx = () => ({ params: Promise.resolve({ id: leadId }) });
const save = (body: unknown) =>
  POST(new NextRequest("http://localhost", { method: "POST", body: JSON.stringify(body) }), ctx());

/** Escopo gravado no banco: Trabalhista já escrito por outra pessoa, Cível ainda pelo catálogo. */
const gravado = {
  Trabalhista: [{ id: "t", tipoId: "", subtipoId: "", textoLivre: "Escrito pela área trabalhista" }],
  Cível: [{ id: "c", tipoId: "contencioso", subtipoId: "" }],
};

function setup(etapa = "confeccao_proposta") {
  const fake = createSupabaseFake({
    tables: {
      oportunidades: { maybeSingle: { data: { id: leadId, etapa }, error: null } },
      field_definitions: { maybeSingle: { data: { id: "def-escopo" }, error: null } },
      field_values: { maybeSingle: { data: { value_json: gravado }, error: null } },
    },
  });
  vi.mocked(createSupabaseAdminClient).mockReturnValue(fake.client as never);
  return fake;
}

const sentValue = () => {
  const call = vi.mocked(patchLeadDetail).mock.calls[0]!;
  return JSON.parse((call[2] as { pipelineField: { value: string } }).pipelineField.value) as Record<string, unknown>;
};

beforeEach(() => vi.clearAllMocks());

describe("POST proposta-escopo-livre", () => {
  it("admin troca só a área salva e mantém o que outra área já escreveu no banco", async () => {
    mockCrmSession({ role: "admin" });
    setup();
    const res = await save({ area: "Cível", textoLivre: "Ação de cobrança", investimentoLivre: "R$ 5 mil" });
    expect(res.status).toBe(200);
    const value = sentValue() as Record<string, Array<Record<string, string>>>;
    expect(value.Trabalhista![0]!.textoLivre).toBe("Escrito pela área trabalhista");
    expect(value["Cível"]).toEqual([
      { id: "c", tipoId: "", subtipoId: "", textoLivre: "Ação de cobrança", investimentoLivre: "R$ 5 mil" },
    ]);
  });

  it("gestor com área no perfil manda só a própria área (o PATCH junta com o resto)", async () => {
    mockCrmSession({ role: "comercial", area: "Cível" });
    setup();
    const res = await save({ area: "Cível", textoLivre: "Ação de cobrança", investimentoLivre: "" });
    expect(res.status).toBe(200);
    expect(Object.keys(sentValue())).toEqual(["Cível"]);
  });

  it("gestor não grava o escopo de outra área", async () => {
    mockCrmSession({ role: "comercial", area: "Cível" });
    setup();
    const res = await save({ area: "Trabalhista", textoLivre: "x", investimentoLivre: "" });
    expect(res.status).toBe(403);
    expect(patchLeadDetail).not.toHaveBeenCalled();
  });

  it("fora de Elaboração da Proposta não grava", async () => {
    mockCrmSession({ role: "admin" });
    setup("proposta_enviada");
    expect((await save({ area: "Cível", textoLivre: "x", investimentoLivre: "" })).status).toBe(422);
    expect(patchLeadDetail).not.toHaveBeenCalled();
  });

  it("lead do RD sem conversão é só consulta", async () => {
    mockCrmSession({ role: "admin" });
    setup();
    vi.mocked(documentoArquivoBloqueio).mockResolvedValueOnce("Negociação do RD ainda não convertida.");
    const res = await save({ area: "Cível", textoLivre: "x", investimentoLivre: "" });
    expect(res.status).toBe(422);
    expect(patchLeadDetail).not.toHaveBeenCalled();
  });
});
