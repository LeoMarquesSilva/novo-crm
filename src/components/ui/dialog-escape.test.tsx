// @vitest-environment jsdom
import * as React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { DateInputBr } from "@/components/ui/date-input-br";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dialogSelectOutsideHandlers } from "@/lib/ui/base-ui-select-dialog";

// Telas com Dialog, Select e calendário: na bateria completa, com a máquina carregada, passavam de 5 s.
vi.setConfig({ testTimeout: 20_000 });
const devagar = { timeout: 4_000 };

/**
 * Teste de usabilidade (08/12/2026): Esc para fechar a lista ou o calendário fechava a janela
 * inteira (Avançar etapa, pedido do contrato). O Esc com uma camada aberta dentro da janela
 * fecha só essa camada; o segundo Esc fecha a janela.
 */
test("Esc com a lista do Select aberta fecha só a lista", async () => {
  const user = userEvent.setup();

  render(
    <Dialog modal={false}>
      <DialogTrigger>Abrir</DialogTrigger>
      <DialogContent {...dialogSelectOutsideHandlers()}>
        <DialogTitle>Janela</DialogTitle>
        <Select modal={false} defaultValue="um">
          <SelectTrigger aria-label="Opção">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="um">Um</SelectItem>
            <SelectItem value="dois">Dois</SelectItem>
          </SelectContent>
        </Select>
      </DialogContent>
    </Dialog>,
  );

  await user.click(screen.getByRole("button", { name: "Abrir" }));
  await user.click(screen.getByRole("combobox", { name: "Opção" }));
  await screen.findByRole("option", { name: "Dois" }, devagar);

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("option", { name: "Dois" })).not.toBeInTheDocument(), devagar);
  expect(screen.getByRole("dialog", { name: "Janela" })).toBeInTheDocument();

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Janela" })).not.toBeInTheDocument(), devagar);
});

test("Esc com o calendário aberto fecha só o calendário", async () => {
  const user = userEvent.setup();

  function Campo() {
    const [value, setValue] = React.useState("");
    return <DateInputBr id="data" value={value} onChange={setValue} />;
  }

  render(
    <Dialog modal={false}>
      <DialogTrigger>Abrir</DialogTrigger>
      <DialogContent>
        <DialogTitle>Janela</DialogTitle>
        <Campo />
      </DialogContent>
    </Dialog>,
  );

  await user.click(screen.getByRole("button", { name: "Abrir" }));
  await user.click(screen.getByRole("button", { name: "Abrir calendário" }));
  await screen.findByRole("grid", {}, devagar);

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("grid")).not.toBeInTheDocument(), devagar);
  expect(screen.getByRole("dialog", { name: "Janela" })).toBeInTheDocument();
});
