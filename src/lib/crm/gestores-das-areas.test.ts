import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/official-photos/overlay", () => ({
  overlayOfficialAvatars: async <T,>(users: T[]) =>
    users.map((u) => ((u as { id: string }).id === "g-civel" ? { ...u, avatarUrl: "https://fotos/oficial.jpg" } : u)),
}));

import { gestoresDasAreas } from "./gestores-das-areas";

/** Supabase falso: `app_users` com área; responde à busca do gestor e à leitura dos nomes. */
function supabaseFalso(usuarios: Array<{ id: string; area: string; full_name: string; avatar_url: string | null }>) {
  return {
    from: () => ({
      select: (colunas: string) => ({
        in: (coluna: string, valores: string[]) => {
          const achados = usuarios.filter((u) => valores.includes(coluna === "area" ? u.area : u.id));
          if (colunas === "id") {
            return { limit: () => ({ maybeSingle: async () => ({ data: achados[0] ? { id: achados[0].id } : null, error: null }) }) };
          }
          return Promise.resolve({ data: achados, error: null });
        },
      }),
    }),
  } as never;
}

describe("gestores das áreas", () => {
  it("traz nome e foto (oficial quando há) de quem recebe o aviso; área sem gestor fica de fora", async () => {
    const supabase = supabaseFalso([
      { id: "g-civel", area: "Cível", full_name: "Gestora Cível Teste", avatar_url: null },
      { id: "g-trab", area: "Trabalhista", full_name: "Gestor Trabalhista Teste", avatar_url: "https://fotos/perfil.jpg" },
    ]);
    const gestores = await gestoresDasAreas(supabase, ["Cível", "Trabalhista", "Tributário"]);
    expect(gestores).toEqual({
      "Cível": { nome: "Gestora Cível Teste", avatarUrl: "https://fotos/oficial.jpg" },
      Trabalhista: { nome: "Gestor Trabalhista Teste", avatarUrl: "https://fotos/perfil.jpg" },
    });
  });

  it("falha na leitura não derruba a janela: volta vazio", async () => {
    const quebrado = { from: () => { throw new Error("fora do ar"); } } as never;
    await expect(gestoresDasAreas(quebrado, ["Cível"])).resolves.toEqual({});
  });
});
