// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { UserPasswordResetButton, passwordResetMessage } from "./user-password-reset-button";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

function renderButton() {
  render(<UserPasswordResetButton userId="user-1" fullName="Gustavo Bismarchi" email="gustavo@bp.com.br" />);
  return userEvent.setup();
}

test("mensagem pronta para o WhatsApp", () => {
  expect(passwordResetMessage({ appUrl: "https://crm.test", email: "gustavo@bp.com.br" })).toBe(
    [
      "Seu acesso ao CRM:",
      "https://crm.test",
      "E-mail: gustavo@bp.com.br",
      "Senha: 123456",
      "No primeiro acesso o CRM pede para você criar uma senha nova.",
    ].join("\n"),
  );
});

test("confirma antes, redefine e mostra a mensagem para copiar", async () => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true, email: "gustavo@bp.com.br" }), { status: 200 }));
  const user = renderButton();

  await user.click(screen.getByRole("button", { name: "Redefinir a senha de Gustavo Bismarchi" }));
  expect(screen.getByText("Redefinir a senha para 123456?")).toBeInTheDocument();
  expect(screen.getByRole("alertdialog")).toHaveTextContent("gustavo@bp.com.br");
  expect(fetchMock).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Redefinir senha" }));

  await waitFor(() => expect(screen.getByText("Senha redefinida")).toBeInTheDocument());
  expect(fetchMock).toHaveBeenCalledWith("/api/admin/users/user-1/password-reset", { method: "POST" });
  expect(screen.getByRole("alertdialog")).toHaveTextContent("Senha: 123456");

  await user.click(screen.getByRole("button", { name: "Copiar mensagem" }));
  expect(await navigator.clipboard.readText()).toContain("E-mail: gustavo@bp.com.br");
  expect(screen.getByRole("button", { name: "Copiado" })).toBeInTheDocument();
});

test("mostra o erro do servidor e deixa tentar de novo", async () => {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ ok: false, error: "Este login está bloqueado." }), { status: 409 }),
  );
  const user = renderButton();

  await user.click(screen.getByRole("button", { name: /Redefinir a senha de/ }));
  await user.click(screen.getByRole("button", { name: "Redefinir senha" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Este login está bloqueado.");
  expect(screen.getByRole("button", { name: "Redefinir senha" })).toBeEnabled();
});
