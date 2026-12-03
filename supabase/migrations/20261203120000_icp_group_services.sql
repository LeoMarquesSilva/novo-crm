-- ICP: serviços contratados por cada grupo da carteira, lidos dos contratos no SharePoint
-- ("gestores › 3. CLIENTES"). A carga é feita na máquina local pelo pipeline icp-servicos
-- (acha a pasta do grupo, lê contratos, aditivos, alterações, distratos e propostas
-- assinadas) e grava uma linha por grupo. A área segue as áreas do ICP (Cível, Trabalhista,
-- Contratos, Tributário, Insolvência, Recuperação de Crédito, Distressed Deals, Operações
-- Legais); a natureza é Contencioso, Consultivo ou Contencioso + Consultivo.
create table if not exists public.icp_group_services (
  -- Mesmo `grupo` do ICP: grupo_cliente do VIOS ou o nome do cliente sem grupo.
  grupo text primary key,
  -- lido: contrato lido; sem_contrato: pasta achada, nenhum contrato legível;
  -- sem_pasta: pasta do cliente não achada no SharePoint.
  status text not null check (status in ('lido', 'sem_contrato', 'sem_pasta')),
  -- [{ area, natureza, descricao, desde, situacao ('vigente' | 'encerrado'), documento }]
  servicos jsonb not null default '[]'::jsonb,
  -- Documentos lidos: [{ nome, tipo, data, assinado, url }]
  contratos jsonb not null default '[]'::jsonb,
  -- Pastas do cliente no SharePoint: [{ nome, url }]
  pastas jsonb not null default '[]'::jsonb,
  resumo text,
  pendencia text,
  lido_em timestamptz,
  updated_at timestamptz not null default now()
);

comment on table public.icp_group_services is
  'ICP: serviços contratados por grupo, lidos dos contratos no SharePoint. Gravado pelo pipeline local icp-servicos; leitura server-side (service role).';

alter table public.icp_group_services enable row level security;
revoke all on public.icp_group_services from anon, authenticated;
grant select, insert, update, delete on public.icp_group_services to service_role;
