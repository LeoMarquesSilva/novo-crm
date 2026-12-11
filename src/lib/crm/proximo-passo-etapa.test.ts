import { describe, expect, it } from "vitest";
import { proximoPassoDaEtapa, type ProximoPassoEtapaInput } from "./proximo-passo-etapa";

const base: ProximoPassoEtapaInput = {
  etapa: "reuniao",
  perdido: false,
  reuniao: { local: "", dataYmd: "", horario: "" },
  hojeYmd: "2026-12-08",
  tempoNaEtapa: "3 dias",
};

describe("próximo passo da etapa", () => {
  it("Reunião sem data: marcar a reunião", () => {
    expect(proximoPassoDaEtapa(base)).toMatchObject({ tom: "acao", titulo: "Marcar a reunião com o cliente" });
  });

  it("Reunião marcada: hoje, numa data futura ou já passada", () => {
    const hoje = proximoPassoDaEtapa({ ...base, reuniao: { local: "Sede", dataYmd: "2026-12-08", horario: "14:00" } });
    expect(hoje).toMatchObject({ tom: "espera", titulo: "Reunião hoje às 14:00" });

    const futura = proximoPassoDaEtapa({ ...base, reuniao: { local: "", dataYmd: "2026-12-15", horario: "" } });
    expect(futura?.titulo).toBe("Reunião em 15/12/2026");

    const passada = proximoPassoDaEtapa({ ...base, reuniao: { local: "", dataYmd: "2026-12-01", horario: "10:00" } });
    expect(passada).toMatchObject({ tom: "acao", titulo: "A reunião foi em 01/12/2026: hora de avançar para a proposta" });
  });

  it("Proposta Enviada: aguarda o cliente e diz o que fazer no aceite e na recusa", () => {
    const passo = proximoPassoDaEtapa({ ...base, etapa: "proposta_enviada" });
    expect(passo).toMatchObject({ tom: "espera", titulo: "Aguardando a resposta do cliente" });
    expect(passo?.texto).toContain("A proposta foi enviada há 3 dias.");
    expect(passo?.texto).toContain("Avançar para Elaboração do Contrato");
    expect(passo?.texto).toContain("pedido do contrato");
    expect(proximoPassoDaEtapa({ ...base, etapa: "proposta_enviada", tempoNaEtapa: "—" })?.texto).not.toContain("há");
    expect(proximoPassoDaEtapa({ ...base, etapa: "proposta_enviada", tempoNaEtapa: "< 1 min" })?.texto).toContain(
      "A proposta acabou de ser enviada.",
    );
  });

  it("lead perdido ou outra etapa: sem faixa", () => {
    expect(proximoPassoDaEtapa({ ...base, perdido: true })).toBeNull();
    expect(proximoPassoDaEtapa({ ...base, etapa: "confeccao_proposta" })).toBeNull();
  });
});
