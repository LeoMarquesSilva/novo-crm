import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchOrqestraiPeopleIndex, getOrqestraiColaboradoresLocal } from "@/lib/orqestrai/client";
import { overlayOfficialAvatars } from "@/lib/official-photos/overlay";
import { resolveSignerAvatarUrl } from "@/lib/crm/signer-avatar-catalog";

/**
 * Foto de quem aparece na tela Indicações (quem indicou, captadores, quem recebeu comissão),
 * resolvida pelo NOME, que é o que o relatório tem. Ordem: foto oficial do ORQESTRAI de todo o quadro
 * (`official_system_photos`, pelo e-mail de login ou do RH, como na tela de Usuários), foto do usuário do CRM,
 * foto do site do escritório (catálogo por e-mail). Só colaboradores
 * (quadro do ORQESTRAI, ativos e desligados) ou usuários do CRM têm foto; parceiro externo fica sem.
 * Falha em qualquer fonte vira "sem foto" (a tela mostra as iniciais), nunca erro.
 */

/** `ativo` false = desligado do escritório (quadro do ORQESTRAI), com a data de saída quando o RH tem. */
export type PessoaEquipe = { nome: string; foto: string | null; colaborador: true; ativo: boolean; desligadoEm: string | null };

const norm = (s: string | null | undefined) =>
  String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e"]);
const tokens = (s: string) => norm(s).split(" ").filter((t) => t.length > 1 && !PARTICULAS.has(t));

type Registro = { nome: string; tokens: string[]; foto: string | null; ativo: boolean; desligadoEm: string | null };

export async function carregarEquipe(supabase: SupabaseClient): Promise<(nome: string | null | undefined) => PessoaEquipe | null> {
  try {
    const [colaboradores, usuarios, auth, fotosOrqestrai] = await Promise.all([
      getOrqestraiColaboradoresLocal(supabase),
      supabase.from("app_users").select("id, full_name, auth_user_id, avatar_url"),
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      // Fotos oficiais de TODO o quadro (view official_system_photos), inclusive de quem não tem login no CRM.
      fetchOrqestraiPeopleIndex(),
    ]);
    const local = (email: string | null | undefined) => (email ? email.trim().toLowerCase().split("@")[0] : "");
    const fotoOficial = (email: string | null | undefined) => {
      const e = email?.trim().toLowerCase();
      if (!e) return null;
      return fotosOrqestrai.photoByEmail.get(e) ?? fotosOrqestrai.photoByLocalPart.get(local(e)) ?? null;
    };
    const emailPorAuth = new Map<string, string>();
    for (const u of auth.data?.users ?? []) if (u.id && u.email) emailPorAuth.set(u.id, u.email.trim().toLowerCase());

    const linhas = (usuarios.data ?? []) as Array<{ id: string; full_name: string; auth_user_id: string | null; avatar_url: string | null }>;
    const comFotoOficial = await overlayOfficialAvatars(linhas.map((u) => ({ id: u.id, avatarUrl: u.avatar_url })));
    const fotoPorUsuario = new Map(comFotoOficial.map((u) => [u.id, u.avatarUrl]));
    const usuarioPorEmail = new Map<string, { nome: string; foto: string | null }>();
    const usuarioPorNome = new Map<string, { nome: string; foto: string | null }>();
    for (const u of linhas) {
      const foto = fotoPorUsuario.get(u.id) || u.avatar_url || null;
      const email = u.auth_user_id ? emailPorAuth.get(u.auth_user_id) : undefined;
      if (email) usuarioPorEmail.set(email, { nome: u.full_name, foto });
      usuarioPorNome.set(norm(u.full_name), { nome: u.full_name, foto });
    }

    const registros: Registro[] = [];
    const vistos = new Set<string>();
    const locaisDoQuadro = new Set<string>();
    for (const c of colaboradores) {
      const email = c.email?.trim().toLowerCase() ?? null;
      const login = fotosOrqestrai.loginEmailByCollaboratorId.get(c.id) ?? null;
      const doCrm = (email && usuarioPorEmail.get(email)) || (login && usuarioPorEmail.get(login)) || usuarioPorNome.get(norm(c.fullName));
      const foto = fotoOficial(login) || fotoOficial(email) || doCrm?.foto || resolveSignerAvatarUrl(email) || null;
      registros.push({ nome: c.fullName, tokens: tokens(c.fullName), foto, ativo: c.isActive, desligadoEm: c.isActive ? null : c.terminationDate });
      vistos.add(norm(c.fullName));
      for (const e of [email, login]) if (e) locaisDoQuadro.add(local(e));
    }
    for (const u of linhas) {
      if (vistos.has(norm(u.full_name))) continue;
      // Usuário do CRM com nome curto ("Rafael Sampaio") que é alguém do quadro ("Rafael Denaro de Almeida Sampaio"):
      // pelo e-mail é a mesma pessoa, então fica só o registro do quadro (com a foto oficial e a situação no RH).
      const email = u.auth_user_id ? emailPorAuth.get(u.auth_user_id) : undefined;
      if (email && locaisDoQuadro.has(local(email))) continue;
      registros.push({ nome: u.full_name, tokens: tokens(u.full_name), foto: fotoPorUsuario.get(u.id) || u.avatar_url || fotoOficial(email) || null, ativo: true, desligadoEm: null });
    }

    const cache = new Map<string, PessoaEquipe | null>();
    return (nome) => {
      const chave = norm(nome);
      if (!chave) return null;
      if (cache.has(chave)) return cache.get(chave)!;
      const t = tokens(nome ?? "");
      let achado: Registro | undefined = registros.find((r) => norm(r.nome) === chave);
      // "Wagner Armani" → "Wagner José Penereiro Armani": todas as palavras do nome curto no nome completo
      if (!achado && t.length >= 2) {
        const cands = registros.filter((r) => t.every((x) => r.tokens.includes(x)));
        if (cands.length === 1) achado = cands[0];
      }
      // O inverso: nome do quadro mais curto que o do SIOE ("Michel Malaquias" × "Michel Donizeti de Medeiros
      // Malaquias"): todas as palavras do quadro no nome maior, mesmo primeiro nome, um candidato só.
      if (!achado && t.length >= 3) {
        const cands = registros.filter((r) => r.tokens.length >= 2 && r.tokens[0] === t[0] && r.tokens.every((x) => t.includes(x)));
        if (cands.length === 1) achado = cands[0];
      }
      // Captador da planilha só com o primeiro nome ("Gian", "Jorge"): único colaborador que começa assim
      if (!achado && t.length === 1 && t[0].length >= 3) {
        const cands = registros.filter((r) => r.tokens[0]?.startsWith(t[0]));
        if (cands.length === 1) achado = cands[0];
      }
      const pessoa: PessoaEquipe | null = achado ? { nome: achado.nome, foto: achado.foto, colaborador: true, ativo: achado.ativo, desligadoEm: achado.desligadoEm } : null;
      cache.set(chave, pessoa);
      return pessoa;
    };
  } catch (error) {
    console.error("Falha ao carregar as fotos da equipe (tela Indicações)", error);
    return () => null;
  }
}
