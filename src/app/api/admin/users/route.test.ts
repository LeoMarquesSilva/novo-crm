import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAdminApi } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { POST } from "./route";

vi.mock("@/lib/auth/server", () => ({ requireAdminApi: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/official-photos/overlay", () => ({ overlayOfficialAvatars: vi.fn(async (u: unknown) => u) }));

function fakeAdmin(input: { createError?: { code?: string; message: string } | null; profileError?: { message: string } | null } = {}) {
  const createUser = vi.fn(async () =>
    input.createError ? { data: { user: null }, error: input.createError } : { data: { user: { id: "auth-novo" } }, error: null },
  );
  const deleteUser = vi.fn(async () => ({ error: null }));
  const insert = vi.fn(() => ({
    select: () => ({
      single: async () =>
        input.profileError
          ? { data: null, error: input.profileError }
          : { data: { id: "app-novo", auth_user_id: "auth-novo", full_name: "Vinicius Schmockel Marques", role: "admin", area: null, avatar_url: null }, error: null },
    }),
  }));
  vi.mocked(createSupabaseAdminClient).mockReturnValue({ from: vi.fn(() => ({ insert })), auth: { admin: { createUser, deleteUser } } } as never);
  return { createUser, deleteUser, insert };
}

const call = (body: Record<string, unknown>) =>
  POST(new Request("http://localhost/api/admin/users", { method: "POST", body: JSON.stringify(body) }) as never);

const novo = { full_name: "Vinicius Schmockel Marques", email: "Vinicius.Marques@bp.com.br", role: "admin" };

beforeEach(() => {
  vi.mocked(requireAdminApi).mockResolvedValue({ ok: true, user: { id: "auth-admin" }, profile: { id: "admin-1", role: "admin" } } as never);
});

describe("POST /api/admin/users", () => {
  it("cria com a senha padrão 123456 e troca obrigatória, sem pedir senha ao admin", async () => {
    const { createUser } = fakeAdmin();
    const res = await call(novo);
    expect(res.status).toBe(201);
    expect(createUser).toHaveBeenCalledWith({
      email: "vinicius.marques@bp.com.br",
      password: "123456",
      email_confirm: true,
      user_metadata: { full_name: "Vinicius Schmockel Marques" },
      app_metadata: { must_change_password: true },
    });
    // a tela troca o cartão "sem acesso" pelo usuário criado
    expect((await res.json()).data).toMatchObject({ id: "app-novo", email: "vinicius.marques@bp.com.br", hasAccess: true, modules: [] });
  });

  it("ignora a senha que uma tela antiga ainda mande", async () => {
    const { createUser } = fakeAdmin();
    await call({ ...novo, password: "Aleatoria12345" });
    expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ password: "123456" }));
  });

  it("e-mail que já tem login: 409 com o caminho certo", async () => {
    fakeAdmin({ createError: { code: "email_exists", message: "A user with this email address has already been registered" } });
    const res = await call(novo);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Já existe um login com este e-mail/);
  });

  it("sem perfil gravado, desfaz o login criado", async () => {
    const { deleteUser } = fakeAdmin({ profileError: { message: "falhou" } });
    const res = await call(novo);
    expect(res.status).toBe(500);
    expect(deleteUser).toHaveBeenCalledWith("auth-novo");
  });

  it("só admin cria", async () => {
    vi.mocked(requireAdminApi).mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Proibido" }, { status: 403 }) } as never);
    const { createUser } = fakeAdmin();
    expect((await call(novo)).status).toBe(403);
    expect(createUser).not.toHaveBeenCalled();
  });
});
