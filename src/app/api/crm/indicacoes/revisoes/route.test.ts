import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAuthApi } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { mockCrmSession } from "@/test/mock-crm-auth";
import { DELETE, GET, PUT } from "./route";

vi.mock("@/lib/auth/server", () => ({ requireAuthApi: vi.fn() }));
vi.mock("@/lib/auth/module-access", () => ({ listUserModules: vi.fn(), hasModuleAccess: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));

import { hasModuleAccess } from "@/lib/auth/module-access";

const linha = {
  id: "r1",
  chave: "antonio pivato|Consultor",
  nome_atual: "Antonio Pivato",
  tipo_atual: "Consultor",
  deal_ids: ["d1"],
  nome: "Antônio Pivato",
  tipo: "Consultor",
  organizacao: "P2 Consultoria",
  autor_id: "app-user-1",
  atualizado_em: "2026-12-07T13:00:00Z",
  app_users: { full_name: "Giancarlo Zotini" },
};

type Resposta = { data: unknown; error: { code?: string; message: string } | null };

function fakeBanco(resposta: Resposta) {
  const chamadas: { metodo: string; args: unknown[] }[] = [];
  const chain: Record<string, unknown> = {};
  for (const metodo of ["select", "order", "upsert", "delete", "eq", "single"]) {
    chain[metodo] = (...args: unknown[]) => {
      chamadas.push({ metodo, args });
      return chain;
    };
  }
  chain.then = (resolve: (v: Resposta) => unknown) => Promise.resolve(resposta).then(resolve);
  const from = vi.fn(() => chain);
  vi.mocked(createSupabaseAdminClient).mockReturnValue({ from } as never);
  return { from, chamadas };
}

/** Sócio de área (o acesso vem do nome no cadastro: `responsaveis.ts`). */
function gestor(nome = "Giancarlo Zotini") {
  mockCrmSession({ role: "comercial", area: "Cível", appUserId: "app-user-1" });
  vi.mocked(requireAuthApi).mockResolvedValue({
    ok: true,
    user: { id: "auth-1", email: "gian@bp.com.br" },
    profile: { id: "app-user-1", auth_user_id: "auth-1", role: "comercial", full_name: nome, avatar_url: null, area: "Cível" },
  } as never);
  vi.mocked(hasModuleAccess).mockResolvedValue(false);
}

const corpo = {
  chave: "antonio pivato|Consultor",
  nomeAtual: "Antonio Pivato",
  tipoAtual: "Consultor",
  dealIds: ["d1", "d1", "d2"],
  nome: "antônio   PIVATO",
  tipo: "Consultor",
  organizacao: "p2 Consultoria",
};

const put = (body: unknown) =>
  PUT(new Request("http://localhost/api/crm/indicacoes/revisoes", { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

beforeEach(() => vi.clearAllMocks());

describe("/api/crm/indicacoes/revisoes", () => {
  it("quem não vê Indicações não lê nem grava", async () => {
    mockCrmSession({ role: "controladoria", area: "Cível" });
    vi.mocked(hasModuleAccess).mockResolvedValue(false);
    expect((await GET()).status).toBe(403);
    expect((await put(corpo)).status).toBe(403);
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it("a equipe (quem não é sócio de área) não entra", async () => {
    gestor("Ligia Lopes");
    expect((await GET()).status).toBe(403);
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it("sem login: 401", async () => {
    vi.mocked(requireAuthApi).mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) } as never);
    expect((await GET()).status).toBe(401);
  });

  it("GET devolve as revisões com o nome de quem salvou", async () => {
    gestor();
    fakeBanco({ data: [linha], error: null });
    const body = await (await GET()).json();
    expect(body).toEqual({
      ok: true,
      eu: "app-user-1",
      revisoes: [
        {
          id: "r1",
          chave: "antonio pivato|Consultor",
          nomeAtual: "Antonio Pivato",
          tipoAtual: "Consultor",
          dealIds: ["d1"],
          nome: "Antônio Pivato",
          tipo: "Consultor",
          organizacao: "P2 Consultoria",
          autorId: "app-user-1",
          autorNome: "Giancarlo Zotini",
          atualizadoEm: "2026-12-07T13:00:00Z",
        },
      ],
    });
  });

  it("sem a tabela no banco avisa que falta a migration", async () => {
    gestor();
    fakeBanco({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.indicacao_revisoes' in the schema cache" } });
    const res = await GET();
    expect(res.status).toBe(409);
    expect((await res.json()).migrationPending).toBe(true);
  });

  it("PUT grava a revisão do usuário logado com a máscara aplicada", async () => {
    gestor();
    const { chamadas } = fakeBanco({ data: linha, error: null });
    const res = await put(corpo);
    expect(res.status).toBe(200);
    const upsert = chamadas.find((c) => c.metodo === "upsert")!;
    expect(upsert.args[0]).toMatchObject({
      chave: "antonio pivato|Consultor",
      deal_ids: ["d1", "d2"],
      nome: "Antônio Pivato",
      tipo: "Consultor",
      organizacao: "P2 CONSULTORIA",
      autor_id: "app-user-1",
    });
    expect(upsert.args[1]).toEqual({ onConflict: "chave,autor_id" });
  });

  it("PUT recusa nome sem sobrenome dizendo o que falta", async () => {
    gestor();
    fakeBanco({ data: linha, error: null });
    const res = await put({ ...corpo, nome: "Henrique" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Falta o sobrenome.", campo: "nome" });
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it("DELETE apaga só a revisão de quem pediu", async () => {
    gestor();
    const { chamadas } = fakeBanco({ data: null, error: null });
    const res = await DELETE(new Request("http://localhost/api/crm/indicacoes/revisoes?chave=antonio%20pivato%7CConsultor", { method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(chamadas.filter((c) => c.metodo === "eq").map((c) => c.args)).toEqual([
      ["chave", "antonio pivato|Consultor"],
      ["autor_id", "app-user-1"],
    ]);
  });

  it("erro do banco vira 500 com referência", async () => {
    gestor();
    fakeBanco({ data: null, error: { code: "XX000", message: "boom" } });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET();
    expect(res.status).toBe(500);
    expect((await res.json()).ref).toMatch(/^[0-9a-f]{8}$/);
    consoleError.mockRestore();
  });
});
