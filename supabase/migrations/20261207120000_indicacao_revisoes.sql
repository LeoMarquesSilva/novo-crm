-- Indicações: revisão de quem indicou, feita pelos gestores de cada área na aba
-- "Revisar quem indica" (/crm/indicacoes). Cada gestor deixa a sua versão do nome
-- (nome e sobrenome), do tipo e da empresa/escritório/fundo de quem indicou os leads
-- da área dele. Uma linha por pessoa revisada × gestor; os outros veem as sugestões em
-- tempo real (Realtime). O RD continua só leitura: nada daqui volta para ele.
create table if not exists public.indicacao_revisoes (
  id uuid primary key default gen_random_uuid(),
  -- Pessoa como a tela mostra hoje: "nome normalizado|tipo", ou "deal:<id>" quando o RD
  -- não tem o nome de quem indicou (cada lead vira uma pessoa).
  chave text not null check (length(chave) between 1 and 300),
  nome_atual text not null,
  tipo_atual text not null,
  -- Leads (deal_id do RD) que o gestor via ao revisar.
  deal_ids text[] not null default '{}',
  -- Nome e sobrenome corrigidos; null quando o gestor só sabe a empresa.
  nome text check (nome is null or length(nome) between 3 and 80),
  tipo text not null check (
    tipo in ('Colaborador', 'Ex-colaborador', 'Cliente', 'Contador', 'Consultor', 'Fundo', 'Outros parceiros')
  ),
  -- Escritório de contabilidade, fundo, consultoria ou empresa de quem indicou.
  organizacao text check (organizacao is null or length(organizacao) between 2 and 120),
  autor_id uuid not null references public.app_users (id) on delete cascade,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint indicacao_revisoes_nome_ou_organizacao check (nome is not null or organizacao is not null),
  constraint indicacao_revisoes_chave_autor_key unique (chave, autor_id)
);

create index if not exists indicacao_revisoes_chave_idx on public.indicacao_revisoes (chave);

comment on table public.indicacao_revisoes is
  'Indicações: nome, tipo e empresa de quem indicou, revisados pelos gestores de área. Gravação só pelo servidor (service role); leitura por usuários logados para o Realtime.';

alter table public.indicacao_revisoes enable row level security;
revoke all on public.indicacao_revisoes from anon, authenticated;
grant select on public.indicacao_revisoes to authenticated;
grant select, insert, update, delete on public.indicacao_revisoes to service_role;

drop policy if exists "indicacao_revisoes: leitura usuarios do crm" on public.indicacao_revisoes;
create policy "indicacao_revisoes: leitura usuarios do crm"
  on public.indicacao_revisoes for select to authenticated
  using (exists (select 1 from public.app_users u where u.auth_user_id = (select auth.uid())));

alter table public.indicacao_revisoes replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'indicacao_revisoes'
  ) then
    alter publication supabase_realtime add table public.indicacao_revisoes;
  end if;
end $$;
