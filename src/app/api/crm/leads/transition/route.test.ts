import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseFake } from "@/test/supabase-fake";
import { mockCrmSession } from "@/test/mock-crm-auth";
import { POST } from "./route";

vi.mock("@/lib/auth/server", () => ({ requireAuthApi: vi.fn() }));
vi.mock("@/lib/auth/module-access", () => ({ listUserModules: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));

const leadId = "00000000-0000-4000-8000-000000000001";

function setupLead(etapa: string) {
  const fake = createSupabaseFake({
    tables: {
      oportunidades: {
        maybeSingle: {
          data: { id: leadId, etapa, criado_por: "outro", solicitante_email: "x@bp.com.br" },
          error: null,
        },
      },
      rd_deal_reconciliacao: { maybeSingle: { data: null, error: null } },
    },
  });
  vi.mocked(createSupabaseAdminClient).mockReturnValue(fake.client as never);
  return fake;
}

const move = (nextStage: string) =>
  POST(
    new Request("http://localhost/api/crm/leads/transition", {
      method: "POST",
      body: JSON.stringify({ opportunityId: leadId, nextStage }),
    }),
  );

beforeEach(() => vi.clearAllMocks());

describe("POST /api/crm/leads/transition — permissão por etapa", () => {
  it("financeiro não move etapa de venda", async () => {
    mockCrmSession({ role: "financeiro" });
    const fake = setupLead("reuniao");
    const res = await move("confeccao_proposta");
    expect(res.status).toBe(403);
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("contrato elaborado → enviado aponta para o diálogo de envio", async () => {
    mockCrmSession({ role: "comercial" });
    setupLead("contrato_elaborado");
    const res = await move("contrato_enviado");
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.transitionBlocker).toMatchObject({ code: "use_dedicated_action", actionKind: "open_send_dialog" });
  });

  it("Cadastro de Novo Cliente → Inclusão: só pelos dados do faturamento (27/10/2026)", async () => {
    mockCrmSession({ role: "comercial" });
    setupLead("cadastro_novo_cliente");
    const res = await move("inclusao_faturamento");
    expect(res.status).toBe(422);
    expect((await res.json()).transitionBlocker).toMatchObject({ actionKind: "open_billing" });
  });
});

describe("POST /api/crm/leads/transition — leads do RD na virada", () => {
  function setupRdLead(input: { etapa: string; rdMigradoEm: string | null; migrationStatus: string | null }) {
    const fake = createSupabaseFake({
      tables: {
        oportunidades: {
          maybeSingle: {
            data: {
              id: leadId,
              etapa: input.etapa,
              criado_por: null,
              solicitante_email: "x@bp.com.br",
              rd_migrado_em: input.rdMigradoEm,
            },
            error: null,
          },
        },
        rd_deal_reconciliacao: {
          maybeSingle: { data: { detalhes: { deal: { deal_stage: { name: "Proposta Enviada" } } } }, error: null },
        },
        rd_migracoes: {
          maybeSingle: { data: input.migrationStatus ? { status: input.migrationStatus } : null, error: null },
        },
      },
    });
    vi.mocked(createSupabaseAdminClient).mockReturnValue(fake.client as never);
    return fake;
  }

  it("lead do RD ainda não convertido é só leitura", async () => {
    mockCrmSession({ role: "comercial" });
    setupRdLead({ etapa: "proposta_enviada", rdMigradoEm: null, migrationStatus: null });
    const res = await move("confeccao_contrato");
    expect(res.status).toBe(403);
  });

  it("convertido com pendências não avança e aponta para a migração", async () => {
    mockCrmSession({ role: "comercial" });
    const fake = setupRdLead({ etapa: "proposta_enviada", rdMigradoEm: "2026-10-25T12:00:00Z", migrationStatus: "convertida" });
    const res = await move("confeccao_contrato");
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.transitionBlocker).toMatchObject({
      code: "rd_migration_pending",
      actionHref: `/crm/migracao-rd/${leadId}`,
    });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("convertido com a migração concluída segue as regras do CRM", async () => {
    mockCrmSession({ role: "comercial" });
    setupRdLead({ etapa: "contrato_elaborado", rdMigradoEm: "2026-10-25T12:00:00Z", migrationStatus: "concluida" });
    const res = await move("contrato_enviado");
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.transitionBlocker).toMatchObject({ code: "use_dedicated_action", actionKind: "open_send_dialog" });
  });
});

describe("POST /api/crm/leads/transition — Revisão → Reunião encerra a due (09/12/2026)", () => {
  function setupDueEmRevisao(reviewTasks: Array<{ area_key: string; status: string; revision_cycle: number }>) {
    const fake = createSupabaseFake({
      tables: {
        oportunidades: {
          maybeSingle: {
            data: {
              id: leadId,
              etapa: "revisao",
              havera_due_diligence: true,
              due_revision_cycle: 1,
              criado_por: "outro",
              solicitante_email: "x@bp.com.br",
            },
            error: null,
          },
        },
        rd_deal_reconciliacao: { maybeSingle: { data: null, error: null } },
        lead_intakes: {
          maybeSingle: {
            data: { local_reuniao: "Escritório", data_reuniao: "2026-12-20", horario_reuniao: "10:00:00" },
            error: null,
          },
        },
        due_area_review_tasks: { awaited: { data: reviewTasks, error: null } },
        due_area_tasks: { awaited: { data: [], error: null } },
      },
    });
    vi.mocked(createSupabaseAdminClient).mockReturnValue(fake.client as never);
    return fake;
  }

  it("sem todas as áreas aprovadas, não vai para Reunião", async () => {
    mockCrmSession({ role: "admin" });
    const fake = setupDueEmRevisao([
      { area_key: "Cível", status: "aprovado", revision_cycle: 1 },
      { area_key: "Trabalhista", status: "pendente", revision_cycle: 1 },
    ]);
    const res = await move("reuniao");
    expect(res.status).toBe(422);
    expect((await res.json()).errors).toEqual(["Todas as áreas devem aprovar a revisão da DUE antes de ir para Reunião."]);
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("a etapa Due Diligence Finalizada não existe mais no funil", async () => {
    mockCrmSession({ role: "admin" });
    const fake = setupDueEmRevisao([{ area_key: "Cível", status: "aprovado", revision_cycle: 1 }]);
    const res = await move("due_diligence_finalizada");
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});
