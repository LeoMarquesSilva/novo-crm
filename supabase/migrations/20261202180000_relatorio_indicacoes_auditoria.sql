-- Resultado da auditoria automática de cada carga do relatório de indicações
-- (relatorio-indicacoes/audita.cjs, roda no gerar-relatorio.ps1 antes de publicar).
-- A tela mostra na aba Conferência: checagens de cálculo (bloqueiam a publicação se falharem)
-- e checagens de dados a conferir nas fontes, com exemplos.
-- Formato: { "geradoEm": timestamptz, "checks": [{ "grupo", "nome", "ok", "critica", "detalhe", "exemplos": [] }] }.

alter table public.relatorio_indicacoes_cargas add column if not exists auditoria jsonb;

comment on column public.relatorio_indicacoes_cargas.auditoria is
  'Auditoria automática da carga (audita.cjs): checagens de cálculo e de dados a conferir, com exemplos.';
