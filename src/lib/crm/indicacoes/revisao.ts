/**
 * Revisão de quem indicou (aba "Revisar quem indica" de /crm/indicacoes): cada gestor de área
 * confere o nome, o tipo e a empresa de quem indicou os leads da área dele. Funções puras:
 * máscara e validação do nome, agrupamento dos leads por pessoa, situação de cada pessoa
 * (falta revisar, revisada, com divergência entre gestores) e sugestões de nome.
 */
import { z } from "zod";

import { normalizePracticeAreaKey } from "@/lib/crm/area-keys-alignment";
import { nomeDoCliente, partesDoServico, type IndicacaoRelatorio, type IndicacaoStatus, type PessoaTela, type ResponsavelLead } from "@/lib/crm/indicacoes/relatorio";

export const TIPOS_REVISAO = ["Colaborador", "Ex-colaborador", "Cliente", "Contador", "Consultor", "Fundo", "Outros parceiros"] as const;
export type TipoRevisao = (typeof TIPOS_REVISAO)[number];

export const ehTipoRevisao = (t: string): t is TipoRevisao => (TIPOS_REVISAO as readonly string[]).includes(t);

/** Nome que o gerador usa quando o RD não tem quem indicou: cada lead vira uma pessoa a revisar. */
export const SEM_NOME_NO_RD = "(sem nome no RD)";

export const normalizaTexto = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/* ------------------------------------------------------------------ nome e sobrenome */

/** Partículas que ficam minúsculas no meio do nome ("Rafael Denaro de Almeida Sampaio"). */
const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e", "di", "du", "del", "van", "von"]);
const ehParticula = (w: string) => PARTICULAS.has(w.toLocaleLowerCase("pt-BR"));

function capitaliza(palavra: string): string {
  return palavra
    .toLocaleLowerCase("pt-BR")
    .replace(/(^|[-'’])(\p{L})/gu, (_, sep: string, letra: string) => sep + letra.toLocaleUpperCase("pt-BR"));
}

/**
 * Máscara do campo nome: só letras (com acento), espaço, hífen e apóstrofo; cada palavra começa
 * com maiúscula e as partículas do meio ficam minúsculas. Guarda o espaço do fim enquanto se digita.
 */
export function mascaraNome(valor: string): string {
  const limpo = valor.replace(/[^\p{L}\s'’-]/gu, "").replace(/\s+/g, " ").replace(/^ /, "");
  return limpo
    .split(" ")
    .map((w, i) => (!w ? w : i > 0 && ehParticula(w) ? w.toLocaleLowerCase("pt-BR") : capitaliza(w)))
    .join(" ");
}

/** O que falta no nome para salvar; null quando está bom. */
export function problemaNoNome(nome: string): string | null {
  const n = nome.trim();
  if (!n) return "Escreva o nome e o sobrenome.";
  if (n.length > 80) return "Nome longo demais (até 80 letras).";
  const palavras = n.split(" ").filter((w) => !ehParticula(w));
  if (palavras.length < 2) return "Falta o sobrenome.";
  if (palavras.some((w) => w.replace(/['’-]/g, "").length < 2)) return "Escreva sem abreviar (ex.: Wagner Armani, e não Wagner J. Armani).";
  return null;
}

/** Empresa, escritório, consultoria ou fundo: sempre em maiúsculas, com espaços simples (pedido de 07/12/2026). */
export function mascaraOrganizacao(valor: string): string {
  return valor.replace(/\s+/g, " ").replace(/^ /, "").toLocaleUpperCase("pt-BR");
}

/** Rótulo do campo de empresa conforme o tipo; null quando não se aplica (gente do escritório). */
export function campoOrganizacao(tipo: string): { rotulo: string; exemplo: string } | null {
  switch (tipo) {
    case "Contador":
      return { rotulo: "Escritório de contabilidade", exemplo: "Ex.: CONTABILIDADE MOURA" };
    case "Fundo":
      return { rotulo: "Fundo ou gestora", exemplo: "Ex.: VINCI PARTNERS" };
    case "Consultor":
      return { rotulo: "Consultoria", exemplo: "Ex.: BESTEN CONSULTORIA" };
    case "Cliente":
      return { rotulo: "Empresa (cliente)", exemplo: "Ex.: GRUPO PAGUE MENOS" };
    case "Outros parceiros":
      return { rotulo: "Empresa ou escritório", exemplo: "Ex.: BANCO DAYCOVAL" };
    default:
      return null;
  }
}

const PALAVRAS_DE_EMPRESA =
  /\b(ltda|s\/?a|eireli|partners|consultoria|consultores|contabilidade|contabil|assessoria|capital|investimentos|gestora|gestao|advogados|advocacia|associados|holding|group|banco|fundo|asset|participacoes|empresarial|negocios|escritorio)\b/;

/** Tem cara de empresa: número ("B2Con", "X2W"), sigla em maiúsculas ("SAGG") ou palavra de empresa. */
const pareceEmpresa = (s: string) => /\d/.test(s) || /\b[A-Z]{2,}\b/.test(s) || PALAVRAS_DE_EMPRESA.test(normalizaTexto(s));

/**
 * Ponto de partida do formulário: o nome de hoje, separando a empresa quando dá para ver.
 * "Wilson - X2W" e "B2Con - Wesley" (a empresa é a parte com cara de empresa), "Marco Reis (W1 Consultoria)",
 * "Vinicius Sia (advogado)" (observação fica de fora) e nomes que são só empresa ("Vikn Partners").
 */
export function sugestaoInicial(nomeAtual: string): { nome: string; organizacao: string } {
  const atual = nomeAtual.trim();
  if (!atual || atual === SEM_NOME_NO_RD) return { nome: "", organizacao: "" };
  const separa = (a: string, b: string) => {
    const [pessoa, empresa] = pareceEmpresa(a) && !pareceEmpresa(b) ? [b, a] : [a, b];
    return { nome: mascaraNome(pessoa).trim(), organizacao: mascaraOrganizacao(empresa).trim() };
  };
  const [antes, depois] = atual.split(/\s+[-–]\s+/, 2);
  if (depois) return separa(antes, depois);
  const parenteses = /^(.+?)\s*\((.+)\)$/.exec(atual);
  // "(advogado)", "(colega Wagner Armani)": observação em minúscula, não é a empresa.
  if (parenteses) return /^\p{Ll}/u.test(parenteses[2]) ? { nome: mascaraNome(parenteses[1]).trim(), organizacao: "" } : separa(parenteses[1], parenteses[2]);
  if (PALAVRAS_DE_EMPRESA.test(normalizaTexto(atual))) return { nome: "", organizacao: mascaraOrganizacao(atual) };
  return { nome: mascaraNome(atual).trim(), organizacao: "" };
}

/** Corpo do PUT da revisão; o servidor aplica as mesmas máscaras e regras da tela. */
export const corpoRevisaoSchema = z
  .object({
    chave: z.string().trim().min(1).max(300),
    nomeAtual: z.string().max(200),
    tipoAtual: z.string().max(60),
    dealIds: z.array(z.string().min(1).max(64)).max(300),
    nome: z.string().max(200).nullable(),
    tipo: z.enum(TIPOS_REVISAO, { message: "Escolha o tipo." }),
    organizacao: z.string().max(200).nullable(),
  })
  .transform((v) => ({
    ...v,
    nome: v.nome == null ? null : mascaraNome(v.nome).trim() || null,
    organizacao: v.organizacao == null ? null : mascaraOrganizacao(v.organizacao).trim() || null,
  }))
  .superRefine((v, ctx) => {
    if (v.nome) {
      const problema = problemaNoNome(v.nome);
      if (problema) ctx.addIssue({ code: "custom", path: ["nome"], message: problema });
    } else if (!v.organizacao) {
      ctx.addIssue({ code: "custom", path: ["nome"], message: "Escreva o nome e o sobrenome, ou marque que só sabe a empresa e escreva a empresa." });
    }
    if (v.organizacao && (v.organizacao.length < 2 || v.organizacao.length > 120)) {
      ctx.addIssue({ code: "custom", path: ["organizacao"], message: "A empresa precisa ter de 2 a 120 letras." });
    }
  });
export type CorpoRevisao = z.output<typeof corpoRevisaoSchema>;

/* ------------------------------------------------------------------ pessoas e leads */

const AREA_DO_RD: Record<string, string> = { Reestruturação: "Reestruturação e Insolvência", Reestruturacao: "Reestruturação e Insolvência" };
export const areaCanonica = (a: string) => AREA_DO_RD[a.trim()] ?? normalizePracticeAreaKey(a);

/** Áreas do lead: as marcadas no RD e as do contrato assinado. */
export function areasDoLead(r: Pick<IndicacaoRelatorio, "areasAnaliseRd" | "servicos">): string[] {
  return [...new Set([...r.areasAnaliseRd.map(areaCanonica), ...r.servicos.map((s) => areaCanonica(partesDoServico(s).area))])];
}

export type LeadRevisao = {
  dealId: string;
  cliente: string;
  logoUrl: string | null;
  status: IndicacaoStatus;
  data: string;
  areas: string[];
  linkRd: string;
  /** Sócio de área que revisa este lead (null = sem responsável). */
  responsavel: ResponsavelLead | null;
};

/** Fila dos leads sem responsável (só os admins veem). */
export const SEM_RESPONSAVEL = "Sem responsável";
export const filaDoLead = (l: Pick<LeadRevisao, "responsavel">) => l.responsavel?.equipe ?? SEM_RESPONSAVEL;

export type PessoaRevisao = {
  chave: string;
  nomeAtual: string;
  tipoAtual: string;
  /** Grafia ou tipo do RD quando a tela já unificou ou reclassificou. */
  grafiaRd: string | null;
  tipoRd: string | null;
  /** Colaborador ou ex-colaborador reconhecido no quadro do RH: o nome já vem de lá. */
  doQuadro: boolean;
  leads: LeadRevisao[];
  dealIds: string[];
  areas: string[];
  /** Filas (equipes) dos leads desta pessoa; pode ter mais de uma. */
  filas: string[];
};

export function chaveDaPessoa(r: Pick<IndicacaoRelatorio, "dealId" | "indicador">): string {
  const nome = r.indicador.nome.trim();
  return !nome || nome === SEM_NOME_NO_RD ? `deal:${r.dealId}` : `${normalizaTexto(nome)}|${r.indicador.tipo}`;
}

const ORDEM_STATUS: Record<IndicacaoStatus, number> = { Ganho: 0, "Em andamento": 1, Perdido: 2 };

/** Uma pessoa por quem indicou (nome + tipo da tela); sem nome no RD, uma por lead. */
export function pessoasParaRevisao(rows: IndicacaoRelatorio[], pessoas: Record<string, PessoaTela>): PessoaRevisao[] {
  const mapa = new Map<string, PessoaRevisao>();
  for (const r of rows) {
    const chave = chaveDaPessoa(r);
    const nome = r.indicador.nome.trim() || SEM_NOME_NO_RD;
    const atual =
      mapa.get(chave) ??
      ({
        chave,
        nomeAtual: nome,
        tipoAtual: r.indicador.tipo,
        grafiaRd: null,
        tipoRd: null,
        doQuadro: Boolean(pessoas[nome]?.colaborador) && (r.indicador.tipo === "Colaborador" || r.indicador.tipo === "Ex-colaborador"),
        leads: [],
        dealIds: [],
        areas: [],
        filas: [],
      } satisfies PessoaRevisao);
    if (r.indicador.grafiaRd && r.indicador.grafiaRd !== nome) atual.grafiaRd ??= r.indicador.grafiaRd;
    if (r.indicador.tipoRd && r.indicador.tipoRd !== r.indicador.tipo) atual.tipoRd ??= r.indicador.tipoRd;
    const areas = areasDoLead(r);
    atual.leads.push({
      dealId: r.dealId,
      cliente: nomeDoCliente(r),
      logoUrl: r.logoUrl ?? null,
      status: r.status,
      data: r.dataIndicacao,
      areas,
      linkRd: r.linkRd,
      responsavel: r.responsavel ?? null,
    });
    const fila = r.responsavel?.equipe ?? SEM_RESPONSAVEL;
    if (!atual.filas.includes(fila)) atual.filas.push(fila);
    atual.dealIds.push(r.dealId);
    for (const a of areas) if (!atual.areas.includes(a)) atual.areas.push(a);
    mapa.set(chave, atual);
  }
  for (const p of mapa.values()) {
    p.leads.sort((a, b) => ORDEM_STATUS[a.status] - ORDEM_STATUS[b.status] || b.data.localeCompare(a.data));
    p.areas.sort((a, b) => a.localeCompare(b, "pt-BR"));
  }
  return [...mapa.values()].sort((a, b) => b.leads.length - a.leads.length || a.nomeAtual.localeCompare(b.nomeAtual, "pt-BR"));
}

/* ------------------------------------------------------------------ revisões */

export type RevisaoIndicador = {
  id: string;
  chave: string;
  nomeAtual: string;
  tipoAtual: string;
  dealIds: string[];
  nome: string | null;
  tipo: TipoRevisao;
  organizacao: string | null;
  autorId: string;
  autorNome: string;
  atualizadoEm: string;
};

export type SituacaoRevisao = "falta" | "divergente" | "revisado" | "quadro";

const assinatura = (r: Pick<RevisaoIndicador, "nome" | "tipo" | "organizacao">) =>
  `${normalizaTexto(r.nome ?? "")}|${r.tipo}|${r.nome ? "" : normalizaTexto(r.organizacao ?? "")}`;

/** Revisões ligadas a cada pessoa: pela chave e, se a pessoa mudou de chave numa carga nova, pelos leads. */
export function revisoesPorPessoa(pessoas: PessoaRevisao[], revisoes: RevisaoIndicador[]): Map<string, RevisaoIndicador[]> {
  const out = new Map<string, RevisaoIndicador[]>(pessoas.map((p) => [p.chave, []]));
  const porDeal = new Map<string, string>();
  for (const p of pessoas) for (const d of p.dealIds) porDeal.set(d, p.chave);
  for (const r of revisoes) {
    const chave = out.has(r.chave) ? r.chave : r.dealIds.map((d) => porDeal.get(d)).find((c): c is string => Boolean(c));
    if (chave) out.get(chave)!.push(r);
  }
  for (const lista of out.values()) lista.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
  return out;
}

/** Sem revisão: falta (ou já resolvida pelo quadro do RH). Com revisões: todas iguais ou com divergência. */
export function situacaoDaPessoa(p: Pick<PessoaRevisao, "doQuadro">, revisoes: RevisaoIndicador[]): SituacaoRevisao {
  if (revisoes.length === 0) return p.doQuadro ? "quadro" : "falta";
  return new Set(revisoes.map(assinatura)).size > 1 ? "divergente" : "revisado";
}

/**
 * "A fazer" de um gestor: as divergências e quem ele ainda não salvou, fora os do quadro do RH
 * (esses já têm o nome do RH e não pedem nada).
 */
export function ehAFazer(situacao: SituacaoRevisao, euSalvei: boolean, doQuadro: boolean): boolean {
  return situacao === "divergente" || (!euSalvei && !doQuadro);
}

/** Quantas pessoas estão "a fazer" para o gestor na fila dele (admin, sem fila: no escritório todo). */
export function aFazerDoGestor(pessoas: PessoaRevisao[], revisoes: RevisaoIndicador[], euId: string, fila: string | null): number {
  const por = revisoesPorPessoa(pessoas, revisoes);
  return pessoas.filter((p) => {
    if (fila && !p.filas.includes(fila)) return false;
    const minhas = por.get(p.chave) ?? [];
    return ehAFazer(situacaoDaPessoa(p, minhas), minhas.some((r) => r.autorId === euId), p.doQuadro);
  }).length;
}

/* ------------------------------------------------------------------ nomes parecidos e sugestões */

const PALAVRAS_FORA = new Set(["ltda", "dos", "das", "sem", "nome", "tipo", "indicacao", "grupo", "adv", "amigo", "diretora", "diretor", "socio"]);
const palavrasDoNome = (s: string) =>
  normalizaTexto(s)
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !PALAVRAS_FORA.has(t));

/** Mesma regra da planilha de revisão: mesmo nome com tipo diferente, um nome dentro do outro ou 2+ palavras em comum. */
export function saoParecidos(a: string, b: string): boolean {
  if (a === SEM_NOME_NO_RD || b === SEM_NOME_NO_RD) return false;
  if (normalizaTexto(a) === normalizaTexto(b)) return true;
  const pa = palavrasDoNome(a);
  const pb = palavrasDoNome(b);
  if (!pa.length || !pb.length) return false;
  const [menor, maior] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  const comuns = menor.filter((t) => maior.includes(t)).length;
  return (comuns === menor.length && (menor.length >= 2 || pa[0] === pb[0])) || (menor.length >= 2 && comuns >= 2);
}

/** Para cada pessoa, as outras que podem ser ela mesma escrita de outro jeito. */
export function parecidosPorPessoa(pessoas: PessoaRevisao[]): Map<string, PessoaRevisao[]> {
  const out = new Map<string, PessoaRevisao[]>();
  for (let i = 0; i < pessoas.length; i++) {
    for (let j = i + 1; j < pessoas.length; j++) {
      if (!saoParecidos(pessoas[i].nomeAtual, pessoas[j].nomeAtual)) continue;
      out.set(pessoas[i].chave, [...(out.get(pessoas[i].chave) ?? []), pessoas[j]]);
      out.set(pessoas[j].chave, [...(out.get(pessoas[j].chave) ?? []), pessoas[i]]);
    }
  }
  return out;
}

export type OpcaoNome = { nome: string; tipo: TipoRevisao | null; organizacao: string | null; origem: string };

/** Nome sem o que está entre parênteses ("Chiara (contato Daniel Pressatto)" → "Chiara"). */
const semObservacoes = (s: string) => s.replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();

/**
 * Sugestões prontas, sem digitar: nomes parecidos com o de hoje (`saoParecidos`) que já existem em
 * outro lugar. Primeiro o que um gestor escreveu para uma pessoa parecida (com tipo e empresa), depois o
 * nome completo no quadro do RH ("Henrique" → "Henrique Franco Nascimento") e, por fim, a grafia mais
 * completa da mesma pessoa no RD ("Rafael Sampaio" → "Rafael Denaro de Almeida Sampaio"). Só nomes que
 * passariam na validação (nome e sobrenome, sem abreviar); sem nome no RD, nada.
 */
export function sugestoesParecidas(input: {
  pessoa: Pick<PessoaRevisao, "chave" | "nomeAtual">;
  revisoes: RevisaoIndicador[];
  nomesDoQuadro: string[];
  pessoas: Pick<PessoaRevisao, "chave" | "nomeAtual">[];
  euId: string;
  limite?: number;
}): OpcaoNome[] {
  const { pessoa } = input;
  if (pessoa.chave.startsWith("deal:") || pessoa.nomeAtual === SEM_NOME_NO_RD) return [];
  // Compara sem as observações entre parênteses: "Chiara (contato Daniel Pressatto)" não é o Daniel.
  const base = semObservacoes(pessoa.nomeAtual);
  const palavrasBase = palavrasDoNome(base);
  const palavrasAtual = palavrasBase.length;
  // Com nome e sobrenome, só versão mais completa do mesmo nome (todas as palavras de hoje): "Wagner Sotello
  // Armani" não vira "Wagner José Penereiro Armani". Nome solto ("Henrique") casa pelo primeiro nome.
  const parecido = (c: string) => {
    const limpo = semObservacoes(c);
    if (palavrasAtual < 2) return saoParecidos(base, limpo);
    const outras = palavrasDoNome(limpo);
    return palavrasBase.every((w) => outras.includes(w));
  };
  const vistos = new Set<string>([normalizaTexto(mascaraNome(pessoa.nomeAtual).trim()), normalizaTexto(mascaraNome(base).trim())]);
  const out: OpcaoNome[] = [];
  const adiciona = (o: OpcaoNome, comparar: string[]) => {
    const nome = mascaraNome(o.nome).trim();
    const k = normalizaTexto(nome);
    if (!nome || vistos.has(k) || problemaNoNome(nome) || !comparar.some(parecido)) return;
    vistos.add(k);
    out.push({ ...o, nome });
  };
  // As revisões desta mesma pessoa já aparecem em "Outros gestores já salvaram".
  for (const r of input.revisoes) {
    if (r.nome && r.chave !== pessoa.chave) {
      const origem = r.autorId === input.euId ? "escrito por você" : `escrito por ${r.autorNome}`;
      adiciona({ nome: r.nome, tipo: r.tipo, organizacao: r.organizacao, origem }, [r.nome, r.nomeAtual]);
    }
  }
  for (const n of input.nomesDoQuadro) adiciona({ nome: n, tipo: null, organizacao: null, origem: "quadro do RH" }, [n]);
  // Do RD, só a parte que é nome de pessoa ("Vívian - Dona da Range" → "Vívian") e só grafias tão completas quanto a de hoje.
  const doRd = input.pessoas
    .filter((p) => p.chave !== pessoa.chave && palavrasDoNome(semObservacoes(p.nomeAtual)).length >= palavrasAtual)
    .sort((a, b) => palavrasDoNome(semObservacoes(b.nomeAtual)).length - palavrasDoNome(semObservacoes(a.nomeAtual)).length);
  for (const p of doRd) adiciona({ nome: sugestaoInicial(p.nomeAtual).nome, tipo: null, organizacao: null, origem: "outra grafia no RD" }, [p.nomeAtual]);
  return out.slice(0, input.limite ?? 4);
}

/**
 * Sugestões enquanto se digita o nome: o que os outros gestores já escreveram (com tipo e empresa),
 * os nomes do quadro do RH e os nomes de hoje. Cada palavra digitada precisa ser início de uma palavra da opção.
 */
export function opcoesDeNome(input: {
  texto: string;
  revisoes: RevisaoIndicador[];
  nomesDoQuadro: string[];
  nomesDeHoje: string[];
  euId: string;
  limite?: number;
}): OpcaoNome[] {
  const digitadas = normalizaTexto(input.texto).split(" ").filter(Boolean);
  if (digitadas.length === 0 || digitadas.join("").length < 2) return [];
  const casa = (nome: string) => {
    const palavras = normalizaTexto(nome).split(" ");
    return digitadas.every((d) => palavras.some((p) => p.startsWith(d)));
  };
  const vistos = new Set<string>([normalizaTexto(input.texto)]);
  const out: OpcaoNome[] = [];
  const adiciona = (o: OpcaoNome) => {
    const k = normalizaTexto(o.nome);
    if (vistos.has(k) || !casa(o.nome)) return;
    vistos.add(k);
    out.push(o);
  };
  for (const r of input.revisoes) {
    if (r.nome && r.autorId !== input.euId) adiciona({ nome: r.nome, tipo: r.tipo, organizacao: r.organizacao, origem: `Escrito por ${r.autorNome}` });
  }
  for (const r of input.revisoes) {
    if (r.nome && r.autorId === input.euId) adiciona({ nome: r.nome, tipo: r.tipo, organizacao: r.organizacao, origem: "Escrito por você" });
  }
  for (const n of input.nomesDoQuadro) adiciona({ nome: n, tipo: null, organizacao: null, origem: "Quadro do RH" });
  for (const n of input.nomesDeHoje) {
    const nome = mascaraNome(n).trim();
    if (nome && nome !== SEM_NOME_NO_RD && !problemaNoNome(nome)) adiciona({ nome, tipo: null, organizacao: null, origem: "Nome no RD" });
  }
  return out.slice(0, input.limite ?? 6);
}

/* ------------------------------------------------------------------ exportação */

const celula = (v: string | number | null | undefined) => {
  const s = v == null ? "" : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV (separador ;) com uma linha por revisão, para consolidar os nomes depois. */
export function csvDasRevisoes(pessoas: PessoaRevisao[], porPessoa: Map<string, RevisaoIndicador[]>): string {
  const linhas = [["Nome hoje", "Tipo hoje", "Leads", "Responsável", "Situação", "Nome revisado", "Tipo revisado", "Empresa", "Revisado por", "Em"]];
  const ROTULO: Record<SituacaoRevisao, string> = { falta: "Falta revisar", divergente: "Gestores divergem", revisado: "Revisado", quadro: "Do quadro do RH" };
  for (const p of pessoas) {
    const revisoes = porPessoa.get(p.chave) ?? [];
    const situacao = ROTULO[situacaoDaPessoa(p, revisoes)];
    const responsaveis = [...new Set(p.leads.map((l) => l.responsavel?.lider ?? SEM_RESPONSAVEL))].join(" / ");
    const base = [p.nomeAtual, p.tipoAtual, String(p.leads.length), responsaveis, situacao];
    if (revisoes.length === 0) linhas.push([...base, "", "", "", "", ""]);
    for (const r of revisoes) linhas.push([...base, r.nome ?? "", r.tipo, r.organizacao ?? "", r.autorNome, r.atualizadoEm]);
  }
  return `﻿${linhas.map((l) => l.map(celula).join(";")).join("\r\n")}`;
}
