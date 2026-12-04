/**
 * POST /api/admin/users/[id]/password-reset — botão "Redefinir senha" de Configurações →
 * Usuários, igual ao ORQESTRAI: grava a senha `ADMIN_RESET_PASSWORD` (123456) e marca
 * `app_metadata.must_change_password`. No próximo login o CRM leva a pessoa para
 * /trocar-senha antes de qualquer página, e a senha nova precisa ser forte.
 */
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { z } from "zod";

import { ADMIN_RESET_PASSWORD } from "@/lib/auth/admin-user-policy";
import { requireAdminApi } from "@/lib/auth/server";
import { logServerError } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

function isBanned(user: User, now = Date.now()): boolean {
  const until = (user as User & { banned_until?: string | null }).banned_until;
  return Boolean(until && new Date(until).getTime() > now);
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return fail(400, "Usuário inválido.");

  try {
    const admin = createSupabaseAdminClient();
    const { data: appUser, error: appUserError } = await admin
      .from("app_users")
      .select("auth_user_id")
      .eq("id", id)
      .maybeSingle();
    if (appUserError) throw appUserError;
    if (!appUser?.auth_user_id) return fail(404, "Usuário não encontrado.");

    const { data: authData, error: authError } = await admin.auth.admin.getUserById(appUser.auth_user_id);
    if (authError && authError.status !== 404) throw authError;
    const user = authData?.user;
    if (!user) return fail(404, "Este usuário não tem login no CRM.");
    if (isBanned(user)) return fail(409, "Este login está bloqueado. Desbloqueie antes de redefinir a senha.");

    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      password: ADMIN_RESET_PASSWORD,
      app_metadata: { ...user.app_metadata, must_change_password: true },
    });
    if (updateError?.code === "weak_password") {
      return fail(422, "O Supabase recusou a senha 123456 (proteção contra senha fraca ligada no projeto).");
    }
    if (updateError) throw updateError;

    console.info("[admin/users/password-reset] senha redefinida", { appUserId: id, adminId: auth.profile.id });
    return NextResponse.json({ ok: true, email: user.email ?? null });
  } catch (error) {
    const ref = logServerError("admin/users/password-reset", error, { appUserId: id, adminId: auth.profile.id });
    return NextResponse.json(
      { ok: false, error: "Não foi possível redefinir a senha agora. Tente de novo.", ref },
      { status: 500 },
    );
  }
}
