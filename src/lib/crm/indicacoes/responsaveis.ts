/**
 * Responsável de cada lead na revisão de quem indicou (decisão de 07/12/2026): o sócio da área da equipe
 * de quem cadastrou o negócio no RD, não as áreas marcadas no lead. Ordem:
 *   1. "Solicitante" do RD, se for de uma equipe de área (Ligia, Lavínia, Jorge Pecht → Leonardo Loureiro);
 *   2. senão (sócio patrimonial, empresa, Operações Legais), "Cadastro realizado por" do RD;
 *   3. senão, o captador do RD;
 *   4. senão, a área do contrato assinado;
 *   5. senão, sem responsável (os admins veem).
 * A equipe de cada pessoa vem do quadro do RH (ORQESTRAI, `orqestrai_colaboradores.department`).
 * Só os sócios de área (e os admins) entram na revisão.
 */
import { partesDoServico, type IndicacaoRelatorio, type ResponsavelLead } from "@/lib/crm/indicacoes/relatorio";

export type { ResponsavelLead };

const normalizaTexto = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export type Lider = {
  /** Nome da equipe na tela. */
  equipe: string;
  /** Nome do sócio de área como está em `app_users.full_name`. */
  nome: string;
  /** Departamentos do RH (sem acento, minúsculos) que respondem a ele. */
  departamentos: readonly string[];
  /** Áreas de contrato (serviço) que caem com ele quando nada mais decide. */
  areas: readonly string[];
};

export const LIDERES: readonly Lider[] = [
  {
    equipe: "Insolvência",
    nome: "Leonardo Loureiro Basso",
    departamentos: ["reestruturacao", "insolvencia", "distressed deals"],
    areas: ["Reestruturação e Insolvência", "Distressed Deals"],
  },
  { equipe: "Cível", nome: "Giancarlo Zotini", departamentos: ["civel"], areas: ["Cível"] },
  { equipe: "Contratos", nome: "Wagner Armani", departamentos: ["contratos", "societario", "societario e contratos"], areas: ["Societário e Contratos"] },
  { equipe: "Trabalhista", nome: "Daniel Pressatto Fernandes", departamentos: ["trabalhista"], areas: ["Trabalhista"] },
  { equipe: "Recuperação de Crédito", nome: "Renato Vallim", departamentos: ["recuperacao de credito", "recuperacao de creditos"], areas: ["Recuperação de Créditos"] },
  { equipe: "Tributário", nome: "Francisco Zanin", departamentos: ["tributario"], areas: ["Tributário"] },
];

/** Equipe que o usuário lidera, pelo nome do cadastro no CRM; null quando não é sócio de área. */
export function liderDoUsuario(nome: string | null | undefined): Lider | null {
  const n = normalizaTexto(nome ?? "");
  return (n && LIDERES.find((l) => normalizaTexto(l.nome) === n)) || null;
}

const liderDoDepartamento = (departamento: string | null | undefined) => {
  const d = normalizaTexto(departamento ?? "");
  return (d && LIDERES.find((l) => l.departamentos.includes(d))) || null;
};

const liderDaArea = (area: string) => LIDERES.find((l) => l.areas.includes(area)) ?? null;

export type Colaborador = { nome: string; email: string | null; departamento: string | null; ativo: boolean };

const palavras = (s: string) =>
  normalizaTexto(s)
    .replace(/[^a-z ]/g, " ")
    .split(" ")
    .filter((w) => w.length > 2);

/**
 * Acha a pessoa do quadro por e-mail ("renato@…", "ligiagilberti.lopes@…") ou por nome ("WAGNER J P ARMANI",
 * "Wagner José PenereiroArmani"): primeiro nome igual e o resto contido. Empresa ou nome solto sem dono: null.
 */
export function criarBuscaDeColaborador(quadro: Colaborador[]) {
  return (valor: string | null | undefined): Colaborador | null => {
    const v = (valor ?? "").trim();
    if (!v) return null;
    if (v.includes("@")) {
      const email = v.toLowerCase();
      const local = email.split("@")[0];
      const exato = quadro.find((c) => c.email?.toLowerCase() === email) ?? quadro.find((c) => c.email?.toLowerCase().split("@")[0] === local);
      if (exato) return exato;
      // e-mail fora do padrão: primeiro nome e último sobrenome dentro dele ("ligiagilberti.lopes")
      const letras = local.replace(/[^a-z]/g, "");
      return (
        quadro.find((c) => {
          const p = palavras(c.nome);
          return p.length >= 2 && letras.startsWith(p[0]) && letras.includes(p[p.length - 1]);
        }) ?? null
      );
    }
    const p = palavras(v);
    if (p.length === 0) return null;
    const casam = quadro.filter((c) => {
      const q = palavras(c.nome);
      if (q[0] !== p[0]) return false;
      if (p.length === 1) return false;
      return p.slice(1).every((w) => q.some((x) => x === w || x.startsWith(w) || w.startsWith(x) || w.endsWith(x)));
    });
    return casam.find((c) => c.ativo) ?? casam[0] ?? null;
  };
}

type LeadParaResponsavel = Pick<IndicacaoRelatorio, "solicitanteRd" | "captadorRd" | "servicos"> & { cadastradoPorRd?: string | null };

/** Responsável do lead pela regra acima; `motivo` explica de onde veio (aparece na tela). */
export function responsavelDoLead(lead: LeadParaResponsavel, acharColaborador: ReturnType<typeof criarBuscaDeColaborador>): ResponsavelLead | null {
  const passos: [string, string | null | undefined][] = [
    ["Solicitado por", lead.solicitanteRd],
    ["Cadastrado por", lead.cadastradoPorRd],
    ["Captador", lead.captadorRd],
  ];
  for (const [rotulo, valor] of passos) {
    const c = acharColaborador(valor);
    const lider = liderDoDepartamento(c?.departamento);
    if (c && lider) return { equipe: lider.equipe, lider: lider.nome, motivo: `${rotulo} ${c.nome} (${c.departamento})` };
  }
  for (const s of lead.servicos) {
    const lider = liderDaArea(partesDoServico(s).area);
    if (lider) return { equipe: lider.equipe, lider: lider.nome, motivo: `Contrato de ${partesDoServico(s).area}` };
  }
  return null;
}
