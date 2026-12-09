/**
 * Proposta e contrato por arquivo (03/12/2026, para a entrega de janeiro/2027).
 *
 * Com o modo ligado (padrão):
 * - o editor da proposta (catálogo de escopos, prévia e Gerar Word/PDF) e o montador do
 *   contrato ficam inativos — o código continua no projeto;
 * - em Elaboração da Proposta cada área escreve o escopo e os honorários em texto livre
 *   (os avisos aos gestores das áreas continuam) e a proposta pronta sobe como arquivo;
 * - em Elaboração do Contrato o responsável confere os dados e manda o pedido à equipe de
 *   contratos (Societário e Contratos), que monta o Word no computador e sobe o arquivo;
 *   a IA da importação de contratos lê o arquivo subido para conferência;
 * - a D4Sign recebe o arquivo subido (não um Word montado pelo CRM).
 *
 * `NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS=1` volta aos montadores. É `NEXT_PUBLIC_` porque a
 * ficha (navegador) e as rotas (servidor) precisam da mesma resposta; mudar exige novo build.
 */
export function isDocumentBuildersEnabled(): boolean {
  return process.env.NEXT_PUBLIC_CRM_MONTADORES_DOCUMENTOS === "1";
}

/** Proposta e contrato sobem como arquivo (montadores inativos). */
export function isDocumentUploadMode(): boolean {
  return !isDocumentBuildersEnabled();
}

/**
 * Escopo e honorários escritos pelas áreas na aba Proposta, com aviso aos gestores (09/12/2026:
 * desligado, como o montador do contrato — o código fica). Desligado, o responsável do lead combina o
 * escopo com as áreas por fora, como no CRM antigo, monta a proposta e a anexa; a IA lê a proposta e
 * preenche os dados das etapas seguintes. `NEXT_PUBLIC_CRM_ESCOPO_PELAS_AREAS=1` religa; com os
 * montadores ligados, o escopo pelas áreas volta junto (o editor da proposta depende dele).
 */
export function isEscopoPelasAreasEnabled(): boolean {
  return isDocumentBuildersEnabled() || process.env.NEXT_PUBLIC_CRM_ESCOPO_PELAS_AREAS === "1";
}

export type DocumentoArquivoTipo = "proposta" | "contrato";

/**
 * Dados da proposta editados na aba Proposta (sem o editor): o que a equipe de contratos
 * recebe depois no pedido do contrato. A ficha carrega estes campos mesmo vazios.
 */
export const PROPOSTA_ARQUIVO_DADOS_CODES = [
  "cp_objeto_proposta",
  "cp_nome_focal",
  "cp_email_focal",
  "cp_tel_focal",
  "cp_tributacao",
  "cp_primeiro_vencimento",
  "cp_gestor_contrato",
] as const;

/** Formatos aceitos (o bucket `generated-documents` só aceita DOCX e PDF). */
export const DOCUMENTO_ARQUIVO_TIPOS_MIME: Record<string, string> = {
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pdf": "application/pdf",
};

/** Limite do bucket `generated-documents` (25 MB). */
export const DOCUMENTO_ARQUIVO_MAX_BYTES = 25 * 1024 * 1024;

export const DOCUMENTO_ARQUIVO_ACCEPT = ".docx,.pdf";

export const DOCUMENTO_ARQUIVO_FORMATO_ERRO = "Envie o arquivo em Word (.docx) ou PDF.";

/** Extensão aceita do nome do arquivo (`.docx`/`.pdf`), ou `null`. Word antigo (`.doc`) não entra. */
export function documentoArquivoExtensao(filename: string): ".docx" | ".pdf" | null {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".docx")) return ".docx";
  if (lower.endsWith(".pdf")) return ".pdf";
  return null;
}

/** Pasta do arquivo no bucket: a mesma das versões geradas, para as travas de etapa acharem. */
export function documentoArquivoPasta(tipo: DocumentoArquivoTipo, oportunidadeId: string): string {
  return tipo === "proposta"
    ? `documentos/propostas/${oportunidadeId}/`
    : `documentos/contratos/${oportunidadeId}/`;
}

/** Metadados gravados em `document_versions.data_snapshot` de uma versão subida. */
export type DocumentoArquivoSnapshot = {
  source: "upload";
  originalFilename: string;
  contentType: string;
  byteSize: number;
  uploadedByAppUserId: string;
  uploadedByName: string | null;
  uploadedAt: string;
  /** Só no contrato: leitura da IA (mesmo motor da importação de contratos). */
  aiReading?: unknown;
  /** Preenchidos quando o arquivo é enviado à D4Sign. */
  sentToD4Sign?: boolean;
  d4signDocumentUuid?: string;
};

export function isDocumentoArquivoSnapshot(raw: unknown): raw is DocumentoArquivoSnapshot {
  return (
    Boolean(raw) &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    (raw as Record<string, unknown>).source === "upload" &&
    typeof (raw as Record<string, unknown>).originalFilename === "string"
  );
}
