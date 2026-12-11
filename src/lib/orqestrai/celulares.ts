import type { SupabaseClient } from "@supabase/supabase-js";

import { numeroWhatsappBr } from "@/lib/crm/whatsapp/mencoes";
import { createExternalServiceClient } from "@/lib/supabase/external-service-client";

/** Curto: roda no envio do WhatsApp; sem resposta, a mensagem sai com o nome, sem marcar. */
const CELULARES_TIMEOUT_MS = 2500;

type FichaRow = {
  employee_id: string | null;
  status: string | null;
  updated_at: string | null;
  invitee_phone: string | null;
  telefone: string | null;
};

function parteLocal(email: string | null | undefined): string {
  return String(email ?? "").trim().toLowerCase().split("@")[0] ?? "";
}

/**
 * Celular (WhatsApp) de cada usuário do CRM, para marcar a pessoa no grupo da DUE.
 *
 * Fonte: ficha cadastral do RH no ORQESTRAI (`hr_registration_forms`): o celular pessoal que a
 * pessoa informou (`answers.personalPhone`) ou, sem ele, o telefone do convite (`invitee_phone`).
 * Nunca o contato de emergência. O espelho do VIOS (`hr_vios_employees`) tem as colunas de
 * telefone vazias (09/12/2026).
 *
 * Lido na hora do envio e não guardado no CRM. O usuário do CRM é ligado ao colaborador pela parte
 * do e-mail antes do "@" (cobre @bpplaw.com.br × @bismarchipires.com.br). Nunca lança: sem
 * configuração, demora ou erro devolve o que achou (ou nada) e a mensagem sai com o nome.
 */
export async function celularesDosUsuarios(
  supabase: SupabaseClient,
  appUserIds: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const resultado = new Map<string, string>();
  const ids = [...new Set(appUserIds.filter((id): id is string => Boolean(id)))];
  const url = process.env.ORQESTRAI_SUPABASE_URL?.trim();
  const key = process.env.ORQESTRAI_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!ids.length || !url || !key) return resultado;

  try {
    const { data: users } = await supabase.from("app_users").select("id, auth_user_id").in("id", ids);
    const localDoUsuario = new Map<string, string>();
    await Promise.all(
      (users ?? []).map(async (user) => {
        if (!user.auth_user_id) return;
        const { data } = await supabase.auth.admin.getUserById(String(user.auth_user_id));
        const local = parteLocal(data.user?.email);
        if (local) localDoUsuario.set(String(user.id), local);
      }),
    );
    if (!localDoUsuario.size) return resultado;

    const orq = createExternalServiceClient(url, key, { timeoutMs: CELULARES_TIMEOUT_MS });
    const [colaboradores, fichas] = await Promise.all([
      orq.from("hr_employees").select("id, email"),
      orq
        .from("hr_registration_forms")
        .select("employee_id, status, updated_at, invitee_phone, telefone:answers->>personalPhone")
        .not("employee_id", "is", null)
        .neq("status", "cancelada")
        .order("updated_at", { ascending: false }),
    ]);
    if (colaboradores.error || fichas.error) return resultado;

    const localDoColaborador = new Map<string, string>();
    for (const row of colaboradores.data ?? []) {
      const local = parteLocal(row.email as string | null);
      if (local) localDoColaborador.set(String(row.id), local);
    }

    // Da ficha mais recente de cada colaborador: o celular que a pessoa informou, senão o do convite.
    const celularPorLocal = new Map<string, string>();
    for (const ficha of (fichas.data ?? []) as unknown as FichaRow[]) {
      const local = ficha.employee_id ? localDoColaborador.get(ficha.employee_id) : undefined;
      if (!local || celularPorLocal.has(local)) continue;
      const numero = numeroWhatsappBr(ficha.telefone) ?? numeroWhatsappBr(ficha.invitee_phone);
      if (numero) celularPorLocal.set(local, numero);
    }

    for (const [appUserId, local] of localDoUsuario) {
      const numero = celularPorLocal.get(local);
      if (numero) resultado.set(appUserId, numero);
    }
    return resultado;
  } catch {
    return resultado;
  }
}
