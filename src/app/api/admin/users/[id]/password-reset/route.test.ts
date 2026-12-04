import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireAdminApi } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { POST } from "./route";

vi.mock("@/lib/auth/server", () => ({ requireAdminApi: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: vi.fn() }));

const APP_USER_ID = "3f2b8c1e-4a5d-4e6f-8a7b-9c0d1e2f3a4b";

type AuthUser = {
  id: string;
  email?: string;
  banned_until?: string | null;
  app_metadata?: Record<string, unknown>;
};

function fakeAdmin(input: {
  appUser?: { auth_user_id: string } | null;
  authUser?: AuthUser | null;
  updateError?: { code?: string; message: string } | null;
}) {
  const getUserById = vi.fn(async () =>
    input.authUser
      ? { data: { user: input.authUser }, error: null }
      : { data: { user: null }, error: { status: 404, message: "User not found" } },
  );
  const updateUserById = vi.fn(async () => ({ data: { user: input.authUser }, error: input.updateError ?? null }));
  const from = vi.fn(() => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({ data: input.appUser ?? null, error: null }),
    };
    return chain;
  });
  vi.mocked(createSupabaseAdminClient).mockReturnValue({ from, auth: { admin: { getUserById, updateUserById } } } as never);
  return { updateUserById };
}

function asAdmin() {
  vi.mocked(requireAdminApi).mockResolvedValue({
    ok: true,
    user: { id: "auth-admin" },
    profile: { id: "admin-1", role: "admin", full_name: "Admin", auth_user_id: "auth-admin", avatar_url: null, area: null },
  } as never);
}

function call(id = APP_USER_ID) {
  return POST(new Request(`http://localhost/api/admin/users/${id}/password-reset`, { method: "POST" }), {
    params: Promise.resolve({ id }),
  });
}

const gustavo = { auth_user_id: "auth-gustavo" };
const gustavoAuth = { id: "auth-gustavo", email: "gustavo@bp.com.br", app_metadata: { provider: "email", providers: ["email"] } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("POST /api/admin/users/[id]/password-reset", () => {
  it("só admin usa", async () => {
    vi.mocked(requireAdminApi).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ ok: false, error: "Apenas administradores" }, { status: 403 }),
    });
    const res = await call();
    expect(res.status).toBe(403);
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it("recusa id inválido", async () => {
    asAdmin();
    const res = await call("abc");
    expect(res.status).toBe(400);
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it("404 quando o usuário não existe", async () => {
    asAdmin();
    const { updateUserById } = fakeAdmin({ appUser: null });
    expect((await call()).status).toBe(404);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("404 quando o cadastro não tem login no Auth", async () => {
    asAdmin();
    const { updateUserById } = fakeAdmin({ appUser: gustavo, authUser: null });
    expect((await call()).status).toBe(404);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("grava 123456 e obriga a trocar no primeiro login, sem perder o resto do app_metadata", async () => {
    asAdmin();
    const { updateUserById } = fakeAdmin({ appUser: gustavo, authUser: gustavoAuth });

    const res = await call();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, email: "gustavo@bp.com.br" });
    expect(updateUserById).toHaveBeenCalledWith("auth-gustavo", {
      password: "123456",
      app_metadata: { provider: "email", providers: ["email"], must_change_password: true },
    });
  });

  it("não mexe em login bloqueado", async () => {
    asAdmin();
    const { updateUserById } = fakeAdmin({
      appUser: gustavo,
      authUser: { ...gustavoAuth, banned_until: "2099-01-01T00:00:00Z" },
    });
    expect((await call()).status).toBe(409);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("explica quando o Supabase recusa a senha fraca", async () => {
    asAdmin();
    fakeAdmin({ appUser: gustavo, authUser: gustavoAuth, updateError: { code: "weak_password", message: "weak" } });
    const res = await call();
    expect(res.status).toBe(422);
    expect((await res.json()).error).toContain("senha fraca");
  });

  it("outro erro do Supabase vira 500 com referência", async () => {
    asAdmin();
    fakeAdmin({ appUser: gustavo, authUser: gustavoAuth, updateError: { message: "boom" } });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await call();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.ok).toBe(false);
    expect(body.ref).toMatch(/^[0-9a-f]{8}$/);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
