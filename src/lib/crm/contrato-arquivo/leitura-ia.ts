import { CONTRACT_IMPORT_MIN_CHARS_PER_PAGE } from "@/lib/contract-import/constants";
import { stripD4SignCertificate } from "@/lib/contract-import/document-text";
import { extractContractFromText } from "@/lib/contract-import/extract";
import type { ContractImportExtraction } from "@/lib/contract-import/schemas";
import { downloadDocumentoArquivo, mergeDocumentoArquivoSnapshot } from "@/lib/crm/documento-arquivo-server";
import { isDocumentoArquivoSnapshot, type DocumentoArquivoTipo } from "@/lib/crm/documentos-por-arquivo";
import { loadDefaultContratoTemplate, loadDefaultDocumentTemplate } from "@/lib/crm/proposta-document-data";
import { logServerError, publicErrorMessage } from "@/lib/http/api-errors";
import { extractDocumentText } from "@/lib/scope-import/text-extraction";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ContratoLeituraIa } from "./leitura-ia-view";
import { extrairDetalhesDaProposta } from "@/lib/crm/proposta-arquivo/detalhes-ia";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Prazo da IA na leitura do contrato anexado (o mesmo da inclusão no faturamento). */
const LEITURA_IA_TIMEOUT_MS = 90_000;

const NOME_DO_DOCUMENTO: Record<DocumentoArquivoTipo, { o: string; artigo: string }> = {
  contrato: { o: "contrato", artigo: "o" },
  proposta: { o: "proposta", artigo: "a" },
};

/**
 * Lê o contrato anexado (Word ou PDF) com a IA da importação de contratos e grava o resultado
 * na própria versão (`data_snapshot.aiReading`). Nunca lança: falha vira `status: "failed"`
 * com a mensagem que a tela mostra.
 */
export async function lerContratoAnexado(
  supabase: AdminClient,
  params: { oportunidadeId: string; versionId: string },
): Promise<ContratoLeituraIa> {
  return lerDocumentoAnexado(supabase, { ...params, tipo: "contrato" });
}

/**
 * Lê a proposta anexada com o mesmo motor (09/12/2026): partes, áreas, honorários, objeto,
 * tributação, reajuste e 1º vencimento saem da proposta para preencher as etapas seguintes.
 */
export async function lerPropostaAnexada(
  supabase: AdminClient,
  params: { oportunidadeId: string; versionId: string },
): Promise<ContratoLeituraIa> {
  return lerDocumentoAnexado(supabase, { ...params, tipo: "proposta" });
}

async function lerDocumentoAnexado(
  supabase: AdminClient,
  params: { oportunidadeId: string; versionId: string; tipo: DocumentoArquivoTipo },
): Promise<ContratoLeituraIa> {
  const nome = NOME_DO_DOCUMENTO[params.tipo];
  const version = await loadUploadVersion(supabase, params);
  if (!version) {
    return {
      status: "failed",
      readAt: new Date().toISOString(),
      message: `Arquivo d${nome.artigo} ${nome.o} não encontrado.`,
    };
  }

  let reading: ContratoLeituraIa;
  try {
    const bytes = await downloadDocumentoArquivo(supabase, version.filePath);
    const extracted = await extractDocumentText(Buffer.from(bytes), version.contentType);
    // PDF escaneado costuma vir sem texto nenhum: o aviso certo é o de escaneado, não "sem texto".
    if (version.contentType.includes("pdf") && extracted.charsPerPage < CONTRACT_IMPORT_MIN_CHARS_PER_PAGE) {
      reading = {
        status: "scanned",
        readAt: new Date().toISOString(),
        message: "O PDF parece escaneado (imagem): a IA não consegue ler. Anexe o Word ou um PDF com texto.",
      };
    } else if (!extracted.text.trim()) {
      reading = {
        status: "empty",
        readAt: new Date().toISOString(),
        message: "Não há texto no arquivo para a IA ler.",
      };
    } else {
      const body = stripD4SignCertificate(extracted.text).body;
      // Proposta: a leitura própria (serviços, objeto completo, vigência, pagamento) roda junto; se ela
      // falhar, fica o que o leitor de contratos trouxe.
      const [ai, detalhesProposta] = await Promise.all([
        extractContractFromText(version.originalFilename, body, { timeoutMs: LEITURA_IA_TIMEOUT_MS }),
        params.tipo === "proposta"
          ? extrairDetalhesDaProposta(version.originalFilename, body, { timeoutMs: LEITURA_IA_TIMEOUT_MS }).catch(
              (error) => {
                logServerError("proposta-arquivo/detalhes-ia", error, { versionId: params.versionId });
                return null;
              },
            )
          : Promise.resolve(null),
      ]);
      reading = {
        status: "read",
        readAt: new Date().toISOString(),
        model: ai.model,
        extraction: ai.data as ContractImportExtraction,
        ...(params.tipo === "proposta" ? { detalhesProposta } : {}),
      };
    }
  } catch (error) {
    logServerError("contrato-arquivo/leitura-ia", error, { versionId: params.versionId });
    reading = {
      status: "failed",
      readAt: new Date().toISOString(),
      message: publicErrorMessage(error, `A IA não conseguiu ler ${nome.artigo} ${nome.o}. Tente de novo em instantes.`),
    };
  }

  await mergeDocumentoArquivoSnapshot(supabase, version.id, { aiReading: reading });
  return reading;
}

/** Versão subida do documento deste lead (confere que é do lead e que veio de upload). */
async function loadUploadVersion(
  supabase: AdminClient,
  params: { oportunidadeId: string; versionId: string; tipo: DocumentoArquivoTipo },
): Promise<{ id: string; filePath: string; contentType: string; originalFilename: string } | null> {
  const template =
    params.tipo === "proposta" ? await loadDefaultDocumentTemplate(supabase) : await loadDefaultContratoTemplate(supabase);
  if (!template) return null;
  const { data: instance } = await supabase
    .from("document_instances")
    .select("id")
    .eq("oportunidade_id", params.oportunidadeId)
    .eq("template_id", template.id)
    .maybeSingle();
  if (!instance) return null;
  const { data: version, error } = await supabase
    .from("document_versions")
    .select("id, generated_file_path, data_snapshot")
    .eq("id", params.versionId)
    .eq("instance_id", instance.id)
    .maybeSingle();
  if (error) throw error;
  if (!version?.generated_file_path || !isDocumentoArquivoSnapshot(version.data_snapshot)) return null;
  return {
    id: version.id,
    filePath: version.generated_file_path,
    contentType: version.data_snapshot.contentType,
    originalFilename: version.data_snapshot.originalFilename,
  };
}
