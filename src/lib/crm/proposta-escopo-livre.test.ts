import { describe, expect, it } from "vitest";
import type { PropostaEscopoDetalhe } from "@/data/proposta-tipos-catalog";
import { isEscopoAreaComplete } from "./proposta-escopo-entry";
import { normalizeEscopoEntry, parseEscopoJson, syncEscopoToAreas } from "./proposta-escopo-json";
import {
  applyTextoLivreToArea,
  areasTextoLivreDaProposta,
  catalogEntriesCount,
  textoLivreDaArea,
} from "./proposta-escopo-livre";

describe("escopo em texto livre (proposta por arquivo)", () => {
  it("a normalização guarda o texto livre e descarta texto vazio", () => {
    const entry = normalizeEscopoEntry({
      id: "a",
      tipoId: "",
      subtipoId: "",
      textoLivre: "Defesa em 1 processo trabalhista.",
      investimentoLivre: "   ",
    });
    expect(entry.textoLivre).toBe("Defesa em 1 processo trabalhista.");
    expect(entry).not.toHaveProperty("investimentoLivre");
  });

  it("área com texto livre conta como preenchida; sem texto, não", () => {
    const com = [{ id: "a", tipoId: "", subtipoId: "", textoLivre: "Escopo" }];
    const sem = [{ id: "a", tipoId: "", subtipoId: "" }];
    expect(isEscopoAreaComplete("Trabalhista", com, {}, [])).toBe(true);
    expect(isEscopoAreaComplete("Trabalhista", sem, {}, [])).toBe(false);
  });

  it("salvar o texto livre substitui os blocos do catálogo da área e mantém as outras áreas", () => {
    const escopo: PropostaEscopoDetalhe = {
      Trabalhista: [
        { id: "t1", tipoId: "contencioso", subtipoId: "" },
        { id: "t2", tipoId: "consultivo", subtipoId: "horas", placeholders: { HORAS_MES: "10" } },
      ],
      Cível: [{ id: "c1", tipoId: "", subtipoId: "", textoLivre: "Cível livre" }],
    };
    const next = applyTextoLivreToArea(escopo, "Trabalhista", {
      textoLivre: "Auditoria trabalhista",
      investimentoLivre: "R$ 10.000,00",
    });
    expect(next.Trabalhista).toEqual([
      {
        id: "t1",
        tipoId: "",
        subtipoId: "",
        textoLivre: "Auditoria trabalhista",
        investimentoLivre: "R$ 10.000,00",
      },
    ]);
    expect(next["Cível"]).toEqual(escopo["Cível"]);
    expect(isEscopoAreaComplete("Trabalhista", next.Trabalhista, {}, [])).toBe(true);
  });

  it("um bloco do catálogo incompleto deixa a área aberta até o texto livre substituí-lo", () => {
    const entries = [{ id: "t1", tipoId: "contencioso", subtipoId: "" }];
    expect(isEscopoAreaComplete("Trabalhista", entries, {}, [])).toBe(false);
    expect(catalogEntriesCount(entries)).toBe(1);
    expect(textoLivreDaArea(entries)).toEqual({ textoLivre: "", investimentoLivre: "" });
  });

  it("o texto livre sobrevive à sincronização com as áreas e ao JSON gravado", () => {
    const escopo = applyTextoLivreToArea({}, "Tributário", { textoLivre: "Planejamento", investimentoLivre: "" });
    const synced = syncEscopoToAreas(parseEscopoJson(JSON.stringify(escopo)), ["Tributário"]);
    expect(textoLivreDaArea(synced["Tributário"]!).textoLivre).toBe("Planejamento");
  });

  it("lista o escopo de cada área na ordem das áreas escolhidas", () => {
    const escopoJson = JSON.stringify({
      Cível: [{ id: "c", tipoId: "", subtipoId: "", textoLivre: "Ação de cobrança", investimentoLivre: "SPOT R$ 5 mil" }],
    });
    expect(areasTextoLivreDaProposta({ areasObjeto: "Trabalhista, Cível", escopoJson })).toEqual([
      { area: "Trabalhista", textoLivre: "", investimentoLivre: "", blocosCatalogo: 0 },
      { area: "Cível", textoLivre: "Ação de cobrança", investimentoLivre: "SPOT R$ 5 mil", blocosCatalogo: 0 },
    ]);
  });
});
