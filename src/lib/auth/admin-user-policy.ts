import { z } from "zod";

/**
 * Senha gravada pelo botão "Redefinir senha" de Configurações → Usuários, igual ao
 * ORQESTRAI (decisão do escritório em 04/12/2026). Vem sempre com
 * `must_change_password`: no primeiro login o CRM leva a pessoa a /trocar-senha, e a
 * nova senha segue `adminInitialPasswordSchema`. O cadastro de usuário continua
 * exigindo senha inicial forte.
 */
export const ADMIN_RESET_PASSWORD = "123456";

export const adminInitialPasswordSchema = z
  .string()
  .min(12, "A senha inicial deve ter pelo menos 12 caracteres.")
  .max(128)
  .regex(/[a-z]/, "A senha deve conter uma letra minúscula.")
  .regex(/[A-Z]/, "A senha deve conter uma letra maiúscula.")
  .regex(/[0-9]/, "A senha deve conter um número.");

type AdminUserMutationInput = {
  action: "delete" | "change-role";
  actorAppUserId: string;
  targetAppUserId: string;
  targetRole: string;
  nextRole: string | null;
  adminCount: number;
};

type AdminUserMutationDecision =
  | { allowed: true }
  | { allowed: false; reason: string };

export function evaluateAdminUserMutation(
  input: AdminUserMutationInput,
): AdminUserMutationDecision {
  if (
    input.action === "delete" &&
    input.actorAppUserId === input.targetAppUserId
  ) {
    return {
      allowed: false,
      reason: "Não é possível excluir a própria conta administrativa.",
    };
  }

  if (input.targetRole !== "admin" || input.adminCount > 1) {
    return { allowed: true };
  }

  if (input.action === "delete") {
    return {
      allowed: false,
      reason: "Não é possível excluir o último administrador.",
    };
  }

  if (input.nextRole !== "admin") {
    return {
      allowed: false,
      reason: "Não é possível remover o papel do último administrador.",
    };
  }

  return { allowed: true };
}
