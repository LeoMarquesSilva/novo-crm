import type { SupabaseClient } from "@supabase/supabase-js";
import { findGestorAppUserIdForArea } from "@/lib/crm/proposta-escopo-solicitacoes";
import { overlayOfficialAvatars } from "@/lib/official-photos/overlay";

export type GestorDaArea = { nome: string; avatarUrl: string | null };

/**
 * Quem recebe o aviso de escopo em cada área, com a foto (teste de usabilidade de 08/12/2026: a janela
 * Reunião → Elaboração da Proposta não dizia quem seria avisado). Usa a mesma busca do aviso
 * (`findGestorAppUserIdForArea`), para a foto ser de quem de fato recebe. Área sem gestor fica de fora.
 * Falha na leitura devolve vazio: a janela segue sem as fotos.
 */
export async function gestoresDasAreas(
  supabase: SupabaseClient,
  areas: readonly string[],
): Promise<Record<string, GestorDaArea>> {
  try {
    const ids = await Promise.all(areas.map((area) => findGestorAppUserIdForArea(supabase, area)));
    const unicos = [...new Set(ids.filter((id): id is string => Boolean(id)))];
    if (unicos.length === 0) return {};
    const { data, error } = await supabase.from("app_users").select("id, full_name, avatar_url").in("id", unicos);
    if (error || !data) return {};
    const usuarios = await overlayOfficialAvatars(
      (data as Array<{ id: string; full_name: string | null; avatar_url: string | null }>)
        .filter((u) => u.full_name?.trim())
        .map((u) => ({ id: u.id, nome: u.full_name!.trim(), avatarUrl: u.avatar_url?.trim() || null })),
    );
    const porId = new Map(usuarios.map((u) => [u.id, u]));
    const resultado: Record<string, GestorDaArea> = {};
    areas.forEach((area, index) => {
      const usuario = ids[index] ? porId.get(ids[index]!) : undefined;
      if (usuario) resultado[area] = { nome: usuario.nome, avatarUrl: usuario.avatarUrl };
    });
    return resultado;
  } catch {
    return {};
  }
}
