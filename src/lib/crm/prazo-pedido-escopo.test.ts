import { describe, expect, it } from "vitest";
import { prazoDoPedidoDeEscopo } from "./prazo-pedido-escopo";

// 09/12/2026, 10:00 em Brasília.
const agora = new Date("2026-12-09T13:00:00.000Z");

describe("prazo do pedido de escopo", () => {
  it("vale a data limite, até o fim do dia em Brasília", () => {
    expect(prazoDoPedidoDeEscopo("2026-12-15", agora)).toBe("2026-12-16T02:59:59.000Z");
    // A própria data de hoje ainda vale (até 23:59 de hoje).
    expect(prazoDoPedidoDeEscopo("2026-12-09", agora)).toBe("2026-12-10T02:59:59.000Z");
    // Valor gravado com hora (ISO) usa só a data.
    expect(prazoDoPedidoDeEscopo("2026-12-15T03:00:00.000Z", agora)).toBe("2026-12-16T02:59:59.000Z");
  });

  it("sem data, inválida ou já passada: 72 horas depois do envio", () => {
    const tresDias = "2026-12-12T13:00:00.000Z";
    expect(prazoDoPedidoDeEscopo(null, agora)).toBe(tresDias);
    expect(prazoDoPedidoDeEscopo("", agora)).toBe(tresDias);
    expect(prazoDoPedidoDeEscopo("15/12/2026", agora)).toBe(tresDias);
    expect(prazoDoPedidoDeEscopo("2026-12-08", agora)).toBe(tresDias);
  });
});
