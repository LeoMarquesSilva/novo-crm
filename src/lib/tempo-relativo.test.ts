import { describe, expect, it } from "vitest";
import { tempoRelativoBr } from "./tempo-relativo";

const agora = new Date("2026-12-08T20:00:00.000Z");

describe("tempoRelativoBr", () => {
  it("minutos, horas, ontem, dias, meses e anos", () => {
    expect(tempoRelativoBr("2026-12-08T19:59:40.000Z", agora)).toBe("agora");
    expect(tempoRelativoBr("2026-12-08T19:35:00.000Z", agora)).toBe("há 25 min");
    expect(tempoRelativoBr("2026-12-08T15:00:00.000Z", agora)).toBe("há 5 h");
    expect(tempoRelativoBr("2026-12-07T18:00:00.000Z", agora)).toBe("ontem");
    expect(tempoRelativoBr("2026-12-03T20:31:00.000Z", agora)).toBe("há 4 dias");
    expect(tempoRelativoBr("2026-09-08T20:00:00.000Z", agora)).toBe("há 3 meses");
    expect(tempoRelativoBr("2025-11-01T20:00:00.000Z", agora)).toBe("há 1 ano");
  });

  it("sem data ou data inválida vira travessão", () => {
    expect(tempoRelativoBr(null, agora)).toBe("—");
    expect(tempoRelativoBr("x", agora)).toBe("—");
  });
});
