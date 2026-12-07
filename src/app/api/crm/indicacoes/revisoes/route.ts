/**
 * Revisão de quem indicou (aba "Revisar quem indica" de /crm/indicacoes).
 * GET lista as revisões de todos os gestores; PUT grava a do usuário logado para uma pessoa
 * (uma por pessoa × gestor); DELETE ?chave= desfaz a dele. Mesmo acesso da tela Indicações
 * (admin, módulo ICP ou gestor de área). Grava pela service role; o navegador só lê a tabela
 * para o Realtime avisar quando alguém salvar.
 */
import { NextResponse } from "next/server";

import { hasModuleAccess } from "@/lib/auth/module-access";
import { requireAuthApi } from "@/lib/auth/server";
import { acessoIndicacoes } from "@/lib/crm/indicacoes/acesso";
import { corpoRevisaoSchema, ehTipoRevisao, type RevisaoIndicador } from "@/lib/crm/indicacoes/revisao";
import { logServerError } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const COLUNAS =
  "id, chave, nome_atual, tipo_atual, deal_ids, nome, tipo, organizacao, autor_id, atualizado_em, app_users!indicacao_revisoes_autor_id_fkey(full_name)";

const MIGRATION_PENDENTE = {
  ok: false,
  migrationPending: true,
  error: "A tabela das revisões ainda não foi criada no banco (migration 20261207120000_indicacao_revisoes).",
};

function tabelaFaltando(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /indicacao_revisoes.*(does not exist|schema cache)/i.test(error.message ?? "");
}

type Linha = {
  id: string;
  chave: string;
  nome_atual: string;
  tipo_atual: string;
  deal_ids: string[] | null;
  nome: string | null;
  tipo: string;
  organizacao: string | null;
  autor_id: string;
  atualizado_em: string;
  app_users: { full_name: string | null } | { full_name: string | null }[] | null;
};

function paraTela(l: Linha): RevisaoIndicador | null {
  if (!ehTipoRevisao(l.tipo)) return null;
  const autor = Array.isArray(l.app_users) ? l.app_users[0] : l.app_users;
  return {
    id: l.id,
    chave: l.chave,
    nomeAtual: l.nome_atual,
    tipoAtual: l.tipo_atual,
    dealIds: l.deal_ids ?? [],
    nome: l.nome,
    tipo: l.tipo,
    organizacao: l.organizacao,
    autorId: l.autor_id,
    autorNome: autor?.full_name?.trim() || "Gestor",
    atualizadoEm: l.atualizado_em,
  };
}

async function autorizar() {
  const auth = await requireAuthApi();
  if (!auth.ok) return auth;
  const temIcp = await hasModuleAccess(auth.profile, "icp");
  if (!acessoIndicacoes({ role: auth.profile.role, nome: auth.profile.full_name, temIcp }).ver) {
    return {
      ok: false as const,
      response: NextResponse.json({ ok: false, error: "Sem acesso a Indicações." }, { status: 403 }),
    };
  }
  return auth;
}

function erroInterno(scope: string, error: unknown, extra?: Record<string, unknown>) {
  const ref = logServerError(scope, error, extra);
  return NextResponse.json({ ok: false, error: "Não foi possível falar com o banco agora. Tente de novo.", ref }, { status: 500 });
}

export async function GET() {
  const auth = await autorizar();
  if (!auth.ok) return auth.response;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("indicacao_revisoes").select(COLUNAS).order("atualizado_em", { ascending: false });
    if (tabelaFaltando(error)) return NextResponse.json(MIGRATION_PENDENTE, { status: 409 });
    if (error) throw error;
    const revisoes = ((data ?? []) as Linha[]).map(paraTela).filter((r): r is RevisaoIndicador => r !== null);
    return NextResponse.json({ ok: true, eu: auth.profile.id, revisoes });
  } catch (error) {
    return erroInterno("crm/indicacoes/revisoes GET", error);
  }
}

export async function PUT(request: Request) {
  const auth = await autorizar();
  if (!auth.ok) return auth.response;

  const json = await request.json().catch(() => null);
  const parsed = corpoRevisaoSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos.", campo: parsed.error.issues[0]?.path?.[0] ?? null },
      { status: 400 },
    );
  }
  const v = parsed.data;

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("indicacao_revisoes")
      .upsert(
        {
          chave: v.chave,
          nome_atual: v.nomeAtual,
          tipo_atual: v.tipoAtual,
          deal_ids: [...new Set(v.dealIds)],
          nome: v.nome,
          tipo: v.tipo,
          organizacao: v.organizacao,
          autor_id: auth.profile.id,
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: "chave,autor_id" },
      )
      .select(COLUNAS)
      .single();
    if (tabelaFaltando(error)) return NextResponse.json(MIGRATION_PENDENTE, { status: 409 });
    if (error) throw error;
    return NextResponse.json({ ok: true, revisao: paraTela(data as Linha) });
  } catch (error) {
    return erroInterno("crm/indicacoes/revisoes PUT", error, { chave: v.chave, autorId: auth.profile.id });
  }
}

export async function DELETE(request: Request) {
  const auth = await autorizar();
  if (!auth.ok) return auth.response;

  const chave = new URL(request.url).searchParams.get("chave")?.trim();
  if (!chave || chave.length > 300) {
    return NextResponse.json({ ok: false, error: "Pessoa inválida." }, { status: 400 });
  }
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("indicacao_revisoes").delete().eq("chave", chave).eq("autor_id", auth.profile.id);
    if (tabelaFaltando(error)) return NextResponse.json(MIGRATION_PENDENTE, { status: 409 });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return erroInterno("crm/indicacoes/revisoes DELETE", error, { chave, autorId: auth.profile.id });
  }
}
