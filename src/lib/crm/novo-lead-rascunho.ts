/**
 * Rascunho do cadastro "Novo lead" (6 passos) no navegador (teste de usabilidade de 08/12/2026: recarregar a
 * página ou fechar sem querer perdia tudo). Fica no `localStorage`, por usuário do CRM, por até 7 dias, e
 * some ao salvar o lead ou ao descartar o cadastro. Só os campos digitados entram; o que o formulário
 * consulta sozinho (Receita, cliente do CRM) é consultado de novo ao continuar.
 */

export const RASCUNHO_VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;

export type NovoLeadRascunhoDados = {
  solicitanteUserId: string;
  dueDiligence: "Sim" | "Nao";
  prazoDue: string;
  horarioDue: string;
  empresas: Array<Record<string, string>>;
  areasAnalise: string[];
  areasAnaliseEditadas: boolean;
  aditivoClientId: string;
  localReuniao: string;
  dataReuniao: string;
  horarioReuniao: string;
  tipoLead: string;
  tipoIndicacao: string;
  plataforma: string;
  areasCrossSelling: string[];
  decisor: string;
  decisorTelefone: string;
  decisorEmail: string;
  nomeIndicacaoMode: "existing" | "new" | "colaborador";
  nomeIndicacaoExisting: string;
  nomeIndicacaoNew: string;
  nomeIndicacaoColaboradorId: string;
  relacaoContrato: string | null;
  contratoBaseId: string;
};

export type NovoLeadRascunho = {
  versao: 1;
  salvoEm: string;
  passo: number;
  dados: NovoLeadRascunhoDados;
};

type Armazenamento = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function chaveDoRascunho(userId: string): string {
  return `crm:novo-lead:rascunho:${userId}`;
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return Boolean(valor) && typeof valor === "object" && !Array.isArray(valor);
}

/** Rascunho válido e dentro da validade; o vencido ou estragado é apagado. */
export function lerRascunho(storage: Armazenamento, userId: string, agora: Date = new Date()): NovoLeadRascunho | null {
  const chave = chaveDoRascunho(userId);
  let bruto: string | null = null;
  try {
    bruto = storage.getItem(chave);
  } catch {
    return null;
  }
  if (!bruto) return null;
  try {
    const parsed = JSON.parse(bruto) as unknown;
    if (
      !ehObjeto(parsed) ||
      parsed.versao !== 1 ||
      typeof parsed.salvoEm !== "string" ||
      typeof parsed.passo !== "number" ||
      !ehObjeto(parsed.dados) ||
      !Array.isArray(parsed.dados.empresas)
    ) {
      throw new Error("formato");
    }
    const salvoEm = Date.parse(parsed.salvoEm);
    if (!Number.isFinite(salvoEm) || agora.getTime() - salvoEm > RASCUNHO_VALIDADE_MS) throw new Error("vencido");
    return parsed as unknown as NovoLeadRascunho;
  } catch {
    apagarRascunho(storage, userId);
    return null;
  }
}

export function gravarRascunho(
  storage: Armazenamento,
  userId: string,
  dados: NovoLeadRascunhoDados,
  passo: number,
  agora: Date = new Date(),
): void {
  const rascunho: NovoLeadRascunho = { versao: 1, salvoEm: agora.toISOString(), passo, dados };
  try {
    storage.setItem(chaveDoRascunho(userId), JSON.stringify(rascunho));
  } catch {
    // Navegador sem espaço ou em modo restrito: o cadastro segue sem rascunho.
  }
}

export function apagarRascunho(storage: Armazenamento, userId: string): void {
  try {
    storage.removeItem(chaveDoRascunho(userId));
  } catch {
    // idem
  }
}

/** "ACME Ltda · decisor Maria" — o que identifica o rascunho no aviso de continuar. */
export function resumoDoRascunho(dados: NovoLeadRascunhoDados): string {
  const empresa = dados.empresas.map((e) => (e.razao_social ?? "").trim()).find(Boolean);
  const partes = [empresa, dados.decisor.trim() ? `decisor ${dados.decisor.trim()}` : ""].filter(Boolean);
  return partes.join(" · ") || "sem empresa preenchida";
}
