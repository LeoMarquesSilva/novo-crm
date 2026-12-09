import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { ensureDocumentInstance } from "@/lib/crm/document-instance";
import {
  enrichGeneratedDocumentVersions,
  GENERATED_DOCUMENTS_BUCKET,
} from "@/lib/crm/generated-document-storage";
import {
  loadDefaultContratoTemplate,
  loadDefaultDocumentTemplate,
  sanitizeFilenamePart,
} from "@/lib/crm/proposta-document-data";
import {
  DOCUMENTO_ARQUIVO_TIPOS_MIME,
  documentoArquivoExtensao,
  documentoArquivoPasta,
  isDocumentoArquivoSnapshot,
  type DocumentoArquivoSnapshot,
  type DocumentoArquivoTipo,
} from "@/lib/crm/documentos-por-arquivo";
import { saoPauloFileStamp } from "@/lib/format-datetime";
import { logServerError } from "@/lib/http/api-errors";
import { overlayOfficialAvatars } from "@/lib/official-photos/overlay";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/**
 * Motivo para a proposta/contrato por arquivo não aceitar mudança neste lead, ou `null`.
 * Lead do RD ainda não convertido na virada é só consulta no CRM (mesma regra da transição de
 * etapa: snapshot do RD sem `rd_migrado_em`); lead perdido precisa ser reaberto antes.
 */
export async function documentoArquivoBloqueio(
  supabase: AdminClient,
  oportunidadeId: string,
): Promise<string | null> {
  const [{ data: op, error: opError }, { data: recon }] = await Promise.all([
    supabase.from("oportunidades").select("rd_migrado_em, encerramento").eq("id", oportunidadeId).maybeSingle(),
    supabase
      .from("rd_deal_reconciliacao")
      .select("oportunidade_id")
      .eq("oportunidade_id", oportunidadeId)
      .not("detalhes", "is", null)
      .limit(1)
      .maybeSingle(),
  ]);
  if (opError) throw opError;
  if (recon && !op?.rd_migrado_em) {
    return "Negociação do RD ainda não convertida: no CRM ela é só consulta.";
  }
  if (op?.encerramento === "perdido") {
    return "Negociação marcada como perdida: reabra o lead antes de mexer na proposta ou no contrato.";
  }
  return null;
}

/** Rascunho (`document_instances`) do lead para o tipo: o mesmo usado pelo editor/montador. */
export async function ensureDocumentoArquivoInstance(params: {
  supabase: AdminClient;
  oportunidadeId: string;
  tipo: DocumentoArquivoTipo;
  appUserId: string | null;
}) {
  const template =
    params.tipo === "proposta"
      ? await loadDefaultDocumentTemplate(params.supabase)
      : await loadDefaultContratoTemplate(params.supabase);
  if (!template) {
    throw new Error(
      params.tipo === "proposta" ? "Modelo de proposta não encontrado." : "Modelo de contrato não encontrado.",
    );
  }
  const instance = await ensureDocumentInstance({
    supabase: params.supabase,
    oportunidadeId: params.oportunidadeId,
    templateId: template.id,
    appUserId: params.appUserId,
  });
  return { template, instance };
}

function baseNameSemExtensao(filename: string): string {
  const trimmed = filename.trim();
  const dot = trimmed.lastIndexOf(".");
  return dot > 0 ? trimmed.slice(0, dot) : trimmed;
}

/** Caminho final da versão: `v{n}-{nome do arquivo}-{carimbo}.{ext}` na pasta do tipo. */
export function buildDocumentoArquivoPath(params: {
  tipo: DocumentoArquivoTipo;
  oportunidadeId: string;
  versionNumber: number;
  originalFilename: string;
  at: Date;
}): string {
  const ext = documentoArquivoExtensao(params.originalFilename) ?? ".pdf";
  const base = sanitizeFilenamePart(baseNameSemExtensao(params.originalFilename)).slice(0, 80) || params.tipo;
  return `${documentoArquivoPasta(params.tipo, params.oportunidadeId)}v${params.versionNumber}-${base}-${saoPauloFileStamp(params.at)}${ext}`;
}

/**
 * Grava o arquivo subido como nova versão do documento do lead (mesma tabela das versões
 * geradas): as travas de etapa ("proposta gerada", "contrato gerado", conclusão da revisão)
 * passam a enxergar o arquivo sem mudar. O objeto sai do caminho temporário para
 * `v{n}-{nome}-{carimbo}.{ext}` (nome do download).
 */
export async function registrarVersaoArquivo(params: {
  supabase: AdminClient;
  oportunidadeId: string;
  tipo: DocumentoArquivoTipo;
  storagePath: string;
  originalFilename: string;
  byteSize: number;
  appUserId: string;
  appUserName: string | null;
}): Promise<{ versionId: string; versionNumber: number; filePath: string; snapshot: DocumentoArquivoSnapshot }> {
  const { supabase, oportunidadeId, tipo } = params;
  const { instance } = await ensureDocumentoArquivoInstance({
    supabase,
    oportunidadeId,
    tipo,
    appUserId: params.appUserId,
  });
  const ext = documentoArquivoExtensao(params.originalFilename) ?? ".pdf";
  const now = new Date();
  const snapshot: DocumentoArquivoSnapshot = {
    source: "upload",
    originalFilename: params.originalFilename.slice(0, 240),
    contentType: DOCUMENTO_ARQUIVO_TIPOS_MIME[ext],
    byteSize: params.byteSize,
    uploadedByAppUserId: params.appUserId,
    uploadedByName: params.appUserName,
    uploadedAt: now.toISOString(),
  };

  // Duas tentativas: outro envio simultâneo pode ter pegado o mesmo número de versão.
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: last, error: lastError } = await supabase
      .from("document_versions")
      .select("version_number")
      .eq("instance_id", instance.id)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) throw lastError;
    const versionNumber = Math.max(Number(last?.version_number ?? 0), Number(instance.current_version ?? 0)) + 1;

    let filePath = buildDocumentoArquivoPath({
      tipo,
      oportunidadeId,
      versionNumber,
      originalFilename: params.originalFilename,
      at: now,
    });
    const { error: moveError } = await supabase.storage
      .from(GENERATED_DOCUMENTS_BUCKET)
      .move(params.storagePath, filePath);
    if (moveError) filePath = params.storagePath;

    const { data: version, error: insertError } = await supabase
      .from("document_versions")
      .insert({
        instance_id: instance.id,
        version_number: versionNumber,
        data_snapshot: snapshot as unknown as Json,
        generated_file_path: filePath,
        generated_by: params.appUserId,
      })
      .select("id")
      .single();
    if (insertError) {
      if (filePath !== params.storagePath) {
        // Volta o objeto para o caminho temporário antes de tentar outro número.
        const { error: backError } = await supabase.storage
          .from(GENERATED_DOCUMENTS_BUCKET)
          .move(filePath, params.storagePath);
        if (backError) {
          // Sem o temporário não dá para tentar de novo: apaga o movido e desiste.
          await supabase.storage.from(GENERATED_DOCUMENTS_BUCKET).remove([filePath]);
          throw insertError;
        }
      }
      if (insertError.code === "23505" && attempt === 0) continue;
      throw insertError;
    }

    // A versão já existe: falha daqui em diante só vai para o log (repetir criaria outra versão).
    const { error: versionNumberError } = await supabase
      .from("document_instances")
      .update({ current_version: versionNumber })
      .eq("id", instance.id);
    if (versionNumberError) logServerError("documento-arquivo/current-version", versionNumberError, { versionId: version.id });
    // Não solta a trava de um envio à D4Sign em andamento (`status = sending`).
    const { error: statusError } = await supabase
      .from("document_instances")
      .update({ status: "generated" })
      .eq("id", instance.id)
      .neq("status", "sending");
    if (statusError) logServerError("documento-arquivo/status", statusError, { versionId: version.id });

    return { versionId: version.id, versionNumber, filePath, snapshot };
  }
  throw new Error("Não foi possível registrar a versão do arquivo.");
}

export type DocumentoArquivoVersao = {
  id: string;
  version_number: number;
  generated_file_path: string | null;
  generated_at: string;
  file_available: boolean;
  /** Metadados da versão subida; `null` em versão gerada pelo editor/montador. */
  upload: DocumentoArquivoSnapshot | null;
  /** Quem anexou, com a foto (a oficial quando houver), para a lista de versões. */
  autor?: { nome: string; avatarUrl: string | null } | null;
};

/** Nome e foto de quem anexou cada versão (uma consulta só). Falha aqui não derruba a lista. */
async function autoresDasVersoes(
  supabase: AdminClient,
  ids: string[],
): Promise<Map<string, { nome: string; avatarUrl: string | null }>> {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (unicos.length === 0) return new Map();
  try {
    const { data } = await supabase.from("app_users").select("id, full_name, avatar_url").in("id", unicos);
    const pessoas = await overlayOfficialAvatars(
      ((data ?? []) as Array<{ id: string; full_name: string | null; avatar_url: string | null }>).map((u) => ({
        id: u.id,
        nome: u.full_name?.trim() ?? "",
        avatarUrl: u.avatar_url?.trim() || null,
      })),
    );
    return new Map(pessoas.filter((p) => p.nome).map((p) => [p.id, { nome: p.nome, avatarUrl: p.avatarUrl }]));
  } catch (error) {
    logServerError("documento-arquivo/autores", error);
    return new Map();
  }
}

/** Versões do documento do lead (subidas e geradas), da mais nova para a mais antiga. */
export async function listDocumentoArquivoVersoes(
  supabase: AdminClient,
  oportunidadeId: string,
  tipo: DocumentoArquivoTipo,
): Promise<DocumentoArquivoVersao[]> {
  const { data: templates, error: templatesError } = await supabase
    .from("document_templates")
    .select("id")
    .eq("document_type", tipo);
  if (templatesError) throw templatesError;
  const templateIds = (templates ?? []).map((row) => row.id);
  if (templateIds.length === 0) return [];

  const { data: instances, error: instancesError } = await supabase
    .from("document_instances")
    .select("id")
    .eq("oportunidade_id", oportunidadeId)
    .in("template_id", templateIds);
  if (instancesError) throw instancesError;
  const instanceIds = (instances ?? []).map((row) => row.id);
  if (instanceIds.length === 0) return [];

  const { data: versions, error: versionsError } = await supabase
    .from("document_versions")
    .select("id, version_number, generated_file_path, generated_at, data_snapshot")
    .in("instance_id", instanceIds)
    .order("generated_at", { ascending: false })
    .limit(20);
  if (versionsError) throw versionsError;

  const enriched = await enrichGeneratedDocumentVersions(supabase, versions ?? []);
  const uploads = enriched.map((v) => (isDocumentoArquivoSnapshot(v.data_snapshot) ? v.data_snapshot : null));
  const autores = await autoresDasVersoes(
    supabase,
    uploads.map((u) => u?.uploadedByAppUserId ?? ""),
  );
  return enriched.map((v, i) => ({
    id: v.id,
    version_number: v.version_number,
    generated_file_path: v.generated_file_path,
    generated_at: v.generated_at,
    file_available: v.file_available,
    upload: uploads[i] ?? null,
    autor: uploads[i] ? (autores.get(uploads[i]!.uploadedByAppUserId) ?? null) : null,
  }));
}

/**
 * Arquivo mais recente do rascunho (anexado ou gerado) que ainda existe no Storage: é o que vai
 * para a D4Sign no modo por arquivo.
 */
export async function findLatestDocumentoArquivo(
  supabase: AdminClient,
  instanceId: string,
): Promise<{ id: string; versionNumber: number; filePath: string; snapshot: Record<string, unknown> } | null> {
  const { data: versions, error } = await supabase
    .from("document_versions")
    .select("id, version_number, generated_file_path, data_snapshot")
    .eq("instance_id", instanceId)
    .not("generated_file_path", "is", null)
    .order("version_number", { ascending: false })
    .limit(10);
  if (error) throw error;
  const enriched = await enrichGeneratedDocumentVersions(supabase, versions ?? []);
  const latest = enriched.find((v) => v.file_available && v.generated_file_path);
  if (!latest?.generated_file_path) return null;
  return {
    id: latest.id,
    versionNumber: latest.version_number,
    filePath: latest.generated_file_path,
    snapshot:
      latest.data_snapshot && typeof latest.data_snapshot === "object" && !Array.isArray(latest.data_snapshot)
        ? (latest.data_snapshot as Record<string, unknown>)
        : {},
  };
}

/**
 * Contrato anexado que vai para a D4Sign: a versão conferida pela equipe de contratos
 * (`contract_review_tasks.document_version_id`), senão a mais recente — desde que seja um arquivo
 * anexado. `null` quando o contrato mais recente foi gerado pelo montador (vale o envio antigo,
 * com as posições de assinatura salvas) ou quando não há arquivo.
 */
export async function resolveContratoAnexadoParaEnvio(
  supabase: AdminClient,
  params: { instanceId: string; reviewedVersionId: string | null },
): Promise<{ id: string; versionNumber: number; filePath: string } | null> {
  if (params.reviewedVersionId) {
    const { data: reviewed, error } = await supabase
      .from("document_versions")
      .select("id, version_number, generated_file_path, data_snapshot")
      .eq("id", params.reviewedVersionId)
      .eq("instance_id", params.instanceId)
      .maybeSingle();
    if (error) throw error;
    if (reviewed?.generated_file_path && isDocumentoArquivoSnapshot(reviewed.data_snapshot)) {
      const [enriched] = await enrichGeneratedDocumentVersions(supabase, [reviewed]);
      if (enriched?.file_available) {
        return { id: reviewed.id, versionNumber: reviewed.version_number, filePath: reviewed.generated_file_path };
      }
    }
  }
  const latest = await findLatestDocumentoArquivo(supabase, params.instanceId);
  if (!latest || !isDocumentoArquivoSnapshot(latest.snapshot)) return null;
  return { id: latest.id, versionNumber: latest.versionNumber, filePath: latest.filePath };
}

/**
 * Apaga envios temporários (`envio-*`) abandonados na pasta do lead: URL assinada pedida e o
 * arquivo nunca confirmado. Só os com mais de uma hora, para não pegar um envio em curso.
 */
export async function limparEnviosAbandonados(
  supabase: AdminClient,
  pasta: string,
  manter: string | null,
): Promise<void> {
  const folder = pasta.replace(/\/+$/, "");
  const { data, error } = await supabase.storage.from(GENERATED_DOCUMENTS_BUCKET).list(folder, {
    limit: 100,
    search: "envio-",
  });
  if (error || !data) return;
  const limite = Date.now() - 60 * 60 * 1000;
  const velhos = data
    .filter((item) => item.name.startsWith("envio-") && `${folder}/${item.name}` !== manter)
    .filter((item) => {
      const criado = Date.parse(item.created_at ?? item.updated_at ?? "");
      return Number.isFinite(criado) && criado < limite;
    })
    .map((item) => `${folder}/${item.name}`);
  if (velhos.length > 0) await supabase.storage.from(GENERATED_DOCUMENTS_BUCKET).remove(velhos);
}

/** Bytes de um arquivo do bucket de documentos. */
export async function downloadDocumentoArquivo(supabase: AdminClient, filePath: string): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(GENERATED_DOCUMENTS_BUCKET).download(filePath);
  if (error || !data) throw new Error(error?.message ?? "Não foi possível ler o arquivo.");
  return new Uint8Array(await data.arrayBuffer());
}

/** Junta um campo em `document_versions.data_snapshot` sem perder o resto. */
export async function mergeDocumentoArquivoSnapshot(
  supabase: AdminClient,
  versionId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { data, error } = await supabase
    .from("document_versions")
    .select("data_snapshot")
    .eq("id", versionId)
    .maybeSingle();
  if (error) throw error;
  const current =
    data?.data_snapshot && typeof data.data_snapshot === "object" && !Array.isArray(data.data_snapshot)
      ? (data.data_snapshot as Record<string, unknown>)
      : {};
  const { error: updateError } = await supabase
    .from("document_versions")
    .update({ data_snapshot: { ...current, ...patch } as Json })
    .eq("id", versionId);
  if (updateError) throw updateError;
}
