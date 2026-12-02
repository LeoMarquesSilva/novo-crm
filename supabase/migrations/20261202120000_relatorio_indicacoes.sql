-- Tela Indicações (/crm/indicacoes): quem indicou cada cliente, o serviço contratado e os repasses.
--
-- Os dados não nascem no CRM: o script `relatorio-indicacoes/gerar-relatorio.ps1` (fora do app) cruza
-- RD (quem indicou), SharePoint (objeto do contrato assinado), D4Sign (assinatura), SIOE (rateio,
-- honorários e comissões pagas), VIOS (pastas) e a planilha "Controle de Comissões" da Tesouraria, e
-- publica aqui uma carga completa. Cada carga substitui a anterior; a tela lê só a carga mais recente.
--
-- Valores financeiros: só o servidor lê (service role). Sem policies de navegador.

create table public.relatorio_indicacoes_cargas (
  id uuid primary key default gen_random_uuid(),
  gerado_em timestamptz not null,
  periodo_inicio date not null,
  periodo_fim date not null,
  carregado_em timestamptz not null default now(),
  totais jsonb not null default '{}'::jsonb
);

comment on table public.relatorio_indicacoes_cargas is
  'Cada publicação do relatório de indicações (script relatorio-indicacoes). A tela usa a carga mais recente.';

create table public.relatorio_indicacoes (
  deal_id text primary key,
  carga_id uuid not null references public.relatorio_indicacoes_cargas(id) on delete cascade,
  data_indicacao date not null,
  status text not null check (status in ('Ganho', 'Perdido', 'Em andamento')),
  indicador_nome text not null,
  indicador_tipo text not null,
  cliente text not null,
  grupo text,
  dados jsonb not null
);

comment on table public.relatorio_indicacoes is
  'Uma linha por negócio indicado no RD dentro do período. dados = serviço (contrato no SharePoint), assinatura (D4Sign), rateio/honorários (SIOE), repasses, divergências e pendências.';

create index relatorio_indicacoes_carga_idx on public.relatorio_indicacoes (carga_id);
create index relatorio_indicacoes_indicador_idx on public.relatorio_indicacoes (indicador_nome);

create table public.relatorio_repasses (
  id bigint generated always as identity primary key,
  carga_id uuid not null references public.relatorio_indicacoes_cargas(id) on delete cascade,
  fonte text not null check (fonte in ('sioe', 'planilha_tesouraria')),
  favorecido text not null,
  tipo text,
  cliente text,
  deal_id text,
  valor numeric(14, 2) not null,
  data date,
  situacao text,
  dados jsonb not null default '{}'::jsonb
);

comment on table public.relatorio_repasses is
  'Comissões/repasses: pagamentos do SIOE (COMISSÕES PARCEIROS/INTERNAS; favorecido = quem recebeu) e linhas da planilha Controle de Comissões (favorecido = captador). deal_id liga à indicação quando o cliente casa.';

create index relatorio_repasses_carga_idx on public.relatorio_repasses (carga_id);

alter table public.relatorio_indicacoes_cargas enable row level security;
alter table public.relatorio_indicacoes enable row level security;
alter table public.relatorio_repasses enable row level security;

revoke all on table public.relatorio_indicacoes_cargas from anon, authenticated;
revoke all on table public.relatorio_indicacoes from anon, authenticated;
revoke all on table public.relatorio_repasses from anon, authenticated;
revoke all on sequence public.relatorio_repasses_id_seq from anon, authenticated;

grant select, insert, update, delete on table public.relatorio_indicacoes_cargas to service_role;
grant select, insert, update, delete on table public.relatorio_indicacoes to service_role;
grant select, insert, update, delete on table public.relatorio_repasses to service_role;
