import { PROPOSAL_SCOPE_OPTIONS } from "@/lib/crm/proposta-scope-options";

/** Mesmas labels que `cp_areas_objeto` / modal de proposta. */
export const PROPOSTA_AREA_OPTIONS = PROPOSAL_SCOPE_OPTIONS;

/** Chaves de área alinhadas a `cp_areas_objeto`. */
export type PropostaAreaKey = (typeof PROPOSTA_AREA_OPTIONS)[number];

export type SubtipoDef = {
  subtipoId: string;
  label: string;
  escopoTemplate: string;
  placeholderKeys?: string[];
};

export type TipoDef = {
  tipoId: string;
  label: string;
  subtipos: SubtipoDef[];
};

/** Área → tipos → subtipos com textos modelo ESCOPO / INVESTIMENTO. */
export type PropostaTiposCatalog = Partial<Record<PropostaAreaKey, TipoDef[]>>;

/** Bloco de investimento (honorários) por área; catálogo global em `proposta-investimento-catalog`. */
export type PropostaInvestimentoEntry = {
  tipoId: string;
  subtipoId: string;
  placeholders?: Record<string, string>;
};

/** Valor persistido em `cp_escopo_detalhe_json` (lista por área; legado: um único objeto por área). */
export type PropostaEscopoDetalheEntry = {
  /** Identificador estável no JSON (vários escopos na mesma área). */
  id: string;
  tipoId: string;
  subtipoId: string;
  placeholders?: Record<string, string>;
  investimento?: PropostaInvestimentoEntry;
  /**
   * Escopo escrito pela área em texto livre (proposta por arquivo, dez/2026: sem tipo/subtipo
   * do catálogo). Com texto e sem tipo, o bloco conta como preenchido.
   */
  textoLivre?: string;
  /** Honorários/investimento da área em texto livre (proposta por arquivo). */
  investimentoLivre?: string;
};

/** Área de atuação → um ou mais blocos de escopo + investimento. */
export type PropostaEscopoDetalhe = Record<string, PropostaEscopoDetalheEntry[]>;

/** Chave reservada em `cp_escopo_detalhe_json` (não é área de escopo). */
export const INVESTIMENTO_DOCUMENTO_KEY = "__investimentoDocumento__";

/** Uma forma de pagamento no investimento consolidado. */
export type PropostaInvestimentoDocumentoItem = {
  id: string;
  tipoId: string;
  subtipoId: string;
  placeholders: Record<string, string>;
  /** Default `true`: recalcula valor primário a partir da soma das áreas. */
  autoSum?: boolean;
};

/** Investimento consolidado exibido no Word (`[INVESTIMENTO]`). */
export type PropostaInvestimentoDocumento = {
  tipoId: string;
  subtipoId: string;
  placeholders: Record<string, string>;
  /** Default `true`: recalcula valor primário a partir da soma das áreas. */
  autoSum?: boolean;
  /** Várias formas de pagamento; o primeiro item espelha `tipoId`/`subtipoId`. */
  items?: PropostaInvestimentoDocumentoItem[];
};

/** Preenchido no CRM; no Word usa-se `[RESUMO]` (rótulo «Síntese da demanda:» fica só no modelo). */
export const PROPOSTA_PLACEHOLDER_RESUMO_PROCESSO = "RESUMO_DO_PROCESSO";

const ESCOPO_UM_PROCESSO = `Visando a atender as necessidades atuais, nossa proposta abrangerá serviços advocatícios especializados em Direito Civil, buscando a defesa da [NOME EMPRESA] nos autos da [TIPO DA AÇÃO] sob o n.º [NUM. DO PROCESSO], em trâmite perante [VARA/TRIBUNAL], movida por [PARTE_CONTRÁRIA], cujo valor da causa, segundo a parte autora, é [VALOR_CAUSA]`;

const ESCOPO_MAIS_PROCESSOS = `Prestação de serviços advocatícios em favor de [NOME EMPRESA], abrangendo [QTD DE PROCESSOS] processos judiciais, com escopo de representação processual, análise de riscos e acompanhamento estratégico conforme detalhamento a ser alinhado em ata.

(i) Fase inicial: protocolo e acompanhamento instrutório;
(ii) Fase recursal: quando aplicável;
(iii) Exclusões: honorários de sucumbência a terceiros, despesas não previstas expressamente.`;

export function extractPlaceholderKeysFromText(...texts: string[]): string[] {
  const set = new Set<string>();
  for (const t of texts) {
    const re = /\[([^\]]+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(t)) !== null) {
      set.add(m[1].trim());
    }
  }
  return [...set];
}

/** União das chaves declaradas com as encontradas no texto (`[CHAVE]`). */
export function mergePlaceholderKeys(
  explicit: string[] | undefined | null,
  ...texts: string[]
): string[] {
  const keys: string[] = [];
  for (const key of explicit ?? []) {
    const trimmed = String(key).trim();
    if (trimmed) keys.push(trimmed);
  }
  keys.push(...extractPlaceholderKeysFromText(...texts));
  return [...new Set(keys)];
}

function st(
  subtipoId: string,
  label: string,
  escopoTemplate: string,
  /** Chaves extra (ex.: resumo só para o Word, fora do texto de escopo). */
  extraPlaceholderKeys: string[] = [],
): SubtipoDef {
  const fromText = extractPlaceholderKeysFromText(escopoTemplate);
  const merged = [...new Set([...fromText, ...extraPlaceholderKeys])];
  return {
    subtipoId,
    label,
    escopoTemplate,
    ...(merged.length ? { placeholderKeys: merged } : {}),
  };
}

/**
 * Catálogo autoritativo (v1). Quando existir `public/tipos-propostas.xlsx`, pode ser
 * regenerado com `pnpm run import:tipos-propostas` no pacote `crm`.
 */
export const PROPOSTA_TIPOS_CATALOG: PropostaTiposCatalog = {
  Cível: [
    {
      tipoId: "contencioso",
      label: "Contencioso",
      subtipos: [
        st("um_processo", "1 processo", ESCOPO_UM_PROCESSO, [PROPOSTA_PLACEHOLDER_RESUMO_PROCESSO]),
        st("mais_um_processo", "+1 processo", ESCOPO_MAIS_PROCESSOS),
        // "Carteira de processos" saiu (03/11/2026): sem texto nem campos, contava como preenchido.
      ],
    },
    {
      tipoId: "familia",
      label: "Família",
      subtipos: [
        // Mesma chave do banco: com "divorcio_guarda_alimentos" o subtipo aparecia duas vezes.
        st("divorcio_guarda_e_alimentos", "Divórcio, guarda e alimentos", ""),
      ],
    },
    {
      tipoId: "ajuizamento_acoes",
      label: "Ajuizamento de ações",
      subtipos: [
        // Chave própria (não "padrao"): colidia com "Consultivo › Padrão" logo
        // abaixo — mesmo subtype_key para dois subtipos diferentes fazia o
        // motor de contratos tratar os dois como o mesmo perfil. Renomeado
        // também no banco (proposal_scope_subtypes) nesta mesma correção.
        st("ajuizamento_padrao", "Padrão", ""),
      ],
    },
    {
      tipoId: "consultivo",
      label: "Consultivo",
      subtipos: [st("consultivo_padrao", "Padrão", "")],
    },
  ],
  "Recuperação de Créditos": [
    {
      tipoId: "recuperacao_credito",
      label: "Recuperação de crédito",
      subtipos: [
        st(
          "ajuizamento_recuperacao",
          "Ajuizamento de ações de recuperação de crédito",
          "Prestação de serviços advocatícios em favor de [NOME EMPRESA] para ajuizamento e condução de ações de recuperação de crédito, observada a documentação disponível e a estratégia acordada.",
        ),
      ],
    },
  ],
  Trabalhista: [],
  "Societário e Contratos": [],
  Tributário: [],
  "Reestruturação e Insolvência": [],
};

export function getSubtipoDef(
  area: string,
  tipoId: string,
  subtipoId: string,
): SubtipoDef | undefined {
  const tipos = PROPOSTA_TIPOS_CATALOG[area as PropostaAreaKey];
  if (!tipos) return undefined;
  const tipo = tipos.find((t) => t.tipoId === tipoId);
  return tipo?.subtipos.find((s) => s.subtipoId === subtipoId);
}
