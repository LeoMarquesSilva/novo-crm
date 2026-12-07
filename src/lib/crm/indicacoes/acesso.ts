/**
 * Quem vê a tela Indicações e o que vê. Admin e quem tem o módulo ICP veem tudo. Gestor de
 * área (comercial com área de atuação, o "Gestor de proposta" de Configurações → Usuários)
 * vê a tela sem os repasses: o servidor tira comissões, captadores e as checagens sobre
 * elas antes de mandar o relatório para o navegador (decisão de 07/12/2026).
 */
import { normalizePracticeAreaKey } from "@/lib/crm/area-keys-alignment";
import { CRM_PRACTICE_AREAS } from "@/lib/crm/crm-areas";
import { categoriaDaPendencia, type RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";

export type AcessoIndicacoes = { ver: boolean; repasses: boolean };

const AREAS_DE_ATUACAO = new Set<string>(CRM_PRACTICE_AREAS);

export function ehGestorDeArea(p: { role: string | null | undefined; area: string | null | undefined }): boolean {
  return p.role === "comercial" && Boolean(p.area && AREAS_DE_ATUACAO.has(normalizePracticeAreaKey(p.area)));
}

export function acessoIndicacoes(input: { role: string | null | undefined; area: string | null | undefined; temIcp: boolean }): AcessoIndicacoes {
  if (input.role === "admin" || input.temIcp) return { ver: true, repasses: true };
  if (ehGestorDeArea(input)) return { ver: true, repasses: false };
  return { ver: false, repasses: false };
}

const FALA_DE_REPASSE = /repass|comiss|captador|tesouraria/i;

/** Relatório sem nada de repasse: comissões, captadores, pendências e checagens sobre elas. */
export function semRepasses(r: RelatorioIndicacoes): RelatorioIndicacoes {
  const indicacoes = r.indicacoes.map((x) => ({
    ...x,
    repasses: null,
    pendencias: x.pendencias.filter((p) => categoriaDaPendencia(p) !== "Comissão × pagamento"),
  }));
  // Só as pessoas que indicaram: quem recebeu comissão ou é captador sai junto com os repasses.
  const nomes = new Set(indicacoes.map((x) => x.indicador.nome.trim()));
  const pessoas = Object.fromEntries(Object.entries(r.pessoas).filter(([nome]) => nomes.has(nome.trim())));
  const auditoria = r.carga.auditoria
    ? { ...r.carga.auditoria, checks: r.carga.auditoria.checks.filter((c) => !FALA_DE_REPASSE.test(`${c.nome} ${c.detalhe}`)) }
    : null;
  return { ...r, indicacoes, pessoas, repasses: [], logosClientes: {}, carga: { ...r.carga, auditoria } };
}
