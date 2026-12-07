/**
 * Quem vê a tela Indicações e o que vê. Admin e quem tem o módulo ICP veem tudo. Sócio de área (o líder de
 * cada equipe em `responsaveis.ts`: Leonardo Loureiro, Giancarlo, Wagner, Daniel, Renato e Francisco) vê a
 * tela sem os repasses e revisa quem indicou os leads da equipe dele. A equipe (Ligia, Lavínia, Henrique…)
 * não entra (decisão de 07/12/2026). O servidor tira comissões, captadores e as checagens sobre elas antes
 * de mandar o relatório para o navegador de quem não vê repasses.
 */
import { categoriaDaPendencia, type RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";
import { liderDoUsuario } from "@/lib/crm/indicacoes/responsaveis";

export type AcessoIndicacoes = { ver: boolean; repasses: boolean };

export function acessoIndicacoes(input: { role: string | null | undefined; nome: string | null | undefined; temIcp: boolean }): AcessoIndicacoes {
  if (input.role === "admin" || input.temIcp) return { ver: true, repasses: true };
  if (liderDoUsuario(input.nome)) return { ver: true, repasses: false };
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
