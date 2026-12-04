"use client";

import { useState } from "react";
import { Check, CheckCircle2, Copy, KeyRound, Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ADMIN_RESET_PASSWORD } from "@/lib/auth/admin-user-policy";

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "done"; email: string | null }
  | { kind: "error"; message: string };

interface UserPasswordResetButtonProps {
  userId: string;
  fullName: string;
  email?: string;
}

/** Texto pronto para o admin mandar no WhatsApp depois de redefinir. */
export function passwordResetMessage(input: { appUrl: string; email: string | null }): string {
  return [
    "Seu acesso ao CRM:",
    input.appUrl,
    `E-mail: ${input.email ?? "(seu e-mail do escritório)"}`,
    `Senha: ${ADMIN_RESET_PASSWORD}`,
    "No primeiro acesso o CRM pede para você criar uma senha nova.",
  ].join("\n");
}

/**
 * Botão "Redefinir senha" de Configurações → Usuários, igual ao ORQESTRAI: grava 123456
 * e obriga a pessoa a criar uma senha nova no primeiro login.
 */
export function UserPasswordResetButton({ userId, fullName, email }: UserPasswordResetButtonProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [copied, setCopied] = useState(false);

  function handleOpenChange(next: boolean) {
    if (status.kind === "saving") return;
    setOpen(next);
    if (!next) {
      setStatus({ kind: "idle" });
      setCopied(false);
    }
  }

  async function reset() {
    setStatus({ kind: "saving" });
    try {
      const res = await fetch(`/api/admin/users/${userId}/password-reset`, { method: "POST" });
      const body = (await res.json().catch(() => null)) as
        | { ok?: boolean; email?: string | null; error?: string; ref?: string }
        | null;
      if (res.ok && body?.ok) {
        setStatus({ kind: "done", email: body.email ?? email ?? null });
        return;
      }
      const message = body?.error ?? "Não foi possível redefinir a senha.";
      setStatus({ kind: "error", message: body?.ref ? `${message} (ref. ${body.ref})` : message });
    } catch {
      setStatus({ kind: "error", message: "Erro de rede. Tente novamente." });
    }
  }

  const message =
    status.kind === "done" ? passwordResetMessage({ appUrl: window.location.origin, email: status.email }) : "";

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const saving = status.kind === "saving";

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:bg-neutral-100 hover:text-foreground"
          title={`Redefinir senha para ${ADMIN_RESET_PASSWORD}`}
          aria-label={`Redefinir a senha de ${fullName}`}
        >
          <KeyRound className="h-3.5 w-3.5" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        {status.kind === "done" ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-success-text" />
                Senha redefinida
              </AlertDialogTitle>
              <AlertDialogDescription>
                Mande para <strong>{fullName}</strong>. No primeiro acesso o CRM pede uma senha nova.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <pre className="whitespace-pre-wrap rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 font-sans text-sm text-foreground">
              {message}
            </pre>
            <AlertDialogFooter>
              <Button type="button" variant="outline" onClick={copyMessage}>
                {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
                {copied ? "Copiado" : "Copiar mensagem"}
              </Button>
              <AlertDialogCancel>Fechar</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Redefinir a senha para {ADMIN_RESET_PASSWORD}?</AlertDialogTitle>
              <AlertDialogDescription>
                A senha atual de <strong>{fullName}</strong> deixa de funcionar. Para entrar, use o
                e-mail <strong>{email ?? "de login"}</strong> e a senha <strong>{ADMIN_RESET_PASSWORD}</strong>;
                logo no primeiro acesso o CRM pede uma senha nova.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {status.kind === "error" ? (
              <p
                role="alert"
                className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-text"
              >
                {status.message}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
              <Button type="button" onClick={reset} disabled={saving}>
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                {saving ? "Redefinindo…" : "Redefinir senha"}
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
