import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/crm/proposta-escopo-notify-channels", () => ({
  dispatchPropostaEscopoChannelNotifications: vi.fn(async () => undefined),
}));
vi.mock("@/lib/crm/proposal-catalog-db", () => ({ loadProposalCatalog: vi.fn() }));

const lerDataLimite = vi.fn<(supabase: unknown, id: string) => Promise<string | null>>();
vi.mock("@/lib/crm/prazo-pedido-escopo", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/crm/prazo-pedido-escopo")>();
  return { ...original, lerDataLimiteDoEscopo: (s: unknown, id: string) => lerDataLimite(s, id) };
});

import { syncPropostaEscopoSolicitacoesForOportunidade } from "./proposta-escopo-solicitacoes";

/** Supabase falso: lead em Elaboração da Proposta, sem pedidos antigos, gestor achado; guarda os upserts. */
function supabaseFalso() {
  const upserts: Array<Record<string, unknown>> = [];
  const client = {
    from: (tabela: string) => {
      if (tabela === "oportunidades") {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { etapa: "confeccao_proposta" } }) }) }) };
      }
      if (tabela === "app_users") {
        return { select: () => ({ in: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: "gestor-1" } }) }) }) }) };
      }
      return {
        select: () => ({ eq: async () => ({ data: [], error: null }) }),
        upsert: async (linha: Record<string, unknown>) => {
          upserts.push(linha);
          return { error: null };
        },
        delete: () => ({ eq: async () => ({ error: null }) }),
      };
    },
  };
  return { client: client as never, upserts };
}

describe("prazo do pedido de escopo ao entrar em Elaboração da Proposta", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T13:00:00.000Z"));
    lerDataLimite.mockReset();
  });

  it("usa a data limite informada na janela (fim do dia em Brasília)", async () => {
    const { client, upserts } = supabaseFalso();
    await syncPropostaEscopoSolicitacoesForOportunidade(client, "lead-1", "Cível, Trabalhista", { dataLimite: "2026-12-15" });
    expect(upserts.map((u) => [u.area_key, u.prazo_ate])).toEqual([
      ["Cível", "2026-12-16T02:59:59.000Z"],
      ["Trabalhista", "2026-12-16T02:59:59.000Z"],
    ]);
    expect(lerDataLimite).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("editando as áreas depois, lê a data limite gravada; sem ela, 72 h", async () => {
    const { client, upserts } = supabaseFalso();
    lerDataLimite.mockResolvedValueOnce("2026-12-20");
    await syncPropostaEscopoSolicitacoesForOportunidade(client, "lead-1", "Cível");
    expect(upserts[0]?.prazo_ate).toBe("2026-12-21T02:59:59.000Z");

    lerDataLimite.mockResolvedValueOnce(null);
    await syncPropostaEscopoSolicitacoesForOportunidade(client, "lead-1", "Cível");
    expect(upserts[1]?.prazo_ate).toBe("2026-12-12T13:00:00.000Z");
    vi.useRealTimers();
  });
});
