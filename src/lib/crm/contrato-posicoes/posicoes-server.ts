import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { parsePedidoContratoGravado } from "@/lib/crm/contrato-arquivo/pedido";
import { listFirmSignerOptions } from "@/lib/crm/contract-send/firm-signer-options";
import { buildClientSignerSuggestions } from "@/lib/crm/contract-send/signer-suggestions";
import { resolveContratoAnexadoParaEnvio } from "@/lib/crm/documento-arquivo-server";
import { isDocumentUploadMode } from "@/lib/crm/documentos-por-arquivo";
import { buildContratoDocumentSnapshot, loadDefaultContratoTemplate } from "@/lib/crm/proposta-document-data";
import { fetchAppUsersByEmailLookup } from "@/lib/crm/resolve-app-user-display";
import { isFirmSignerEmail } from "@/lib/d4sign/firm-signers";
import { logServerError } from "@/lib/http/api-errors";
import {
  parsePosicoesGravadas,
  POSICOES_DATA_JSON_KEY,
  type PosicaoAssinatura,
  type PosicoesGravadas,
} from "./posicoes";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type SignatarioDasPosicoes = {
  /** E-mail que identifica o signatário nas posições (o canônico, no caso do sócio). */
  email: string;
  nome: string;
  grupo: "contratada" | "contratante";
  avatarUrl: string | null;
};

export type ArquivoDasPosicoes = {
  versionId: string;
  versionNumber: number;
  nome: string;
  /** Só PDF aceita posições. */
  pdf: boolean;
};

export type PosicoesView = {
  /** `null`: nenhum arquivo anexado que vá para a D4Sign. */
  arquivo: ArquivoDasPosicoes | null;
  signatarios: SignatarioDasPosicoes[];
  gravadas: PosicoesGravadas | null;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Rascunho do contrato do lead e o arquivo anexado que o envio vai usar. */
export async function loadArquivoDasPosicoes(supabase: AdminClient, oportunidadeId: string) {
  const template = await loadDefaultContratoTemplate(supabase);
  if (!template) return { template: null, instance: null, arquivo: null };
  const { data: instance, error } = await supabase
    .from("document_instances")
    .select("id, data_json")
    .eq("oportunidade_id", oportunidadeId)
    .eq("template_id", template.id)
    .maybeSingle();
  if (error) throw error;
  if (!instance || !isDocumentUploadMode()) return { template, instance, arquivo: null };

  const { data: reviewTask, error: reviewError } = await supabase
    .from("contract_review_tasks")
    .select("document_version_id")
    .eq("oportunidade_id", oportunidadeId)
    .maybeSingle();
  if (reviewError) throw reviewError;
  const anexado = await resolveContratoAnexadoParaEnvio(supabase, {
    instanceId: instance.id,
    reviewedVersionId: reviewTask?.document_version_id ?? null,
  });
  const arquivo: ArquivoDasPosicoes | null = anexado
    ? {
        versionId: anexado.id,
        versionNumber: anexado.versionNumber,
        nome: anexado.filePath.split("/").at(-1) ?? `v${anexado.versionNumber}`,
        pdf: anexado.filePath.toLowerCase().endsWith(".pdf"),
      }
    : null;
  return { template, instance, arquivo };
}

/** Foto de cada sócio (por qualquer um dos e-mails dele). Falha aqui não derruba a tela. */
async function fotosDosSocios(supabase: AdminClient): Promise<Map<string, string>> {
  const fotos = new Map<string, string>();
  try {
    const usuarios = await fetchAppUsersByEmailLookup(supabase);
    for (const socio of listFirmSignerOptions()) {
      // O e-mail canônico vem primeiro: a foto dele vale mais que a de uma conta alternativa.
      const foto = [socio.key, ...socio.emailOptions].map((email) => usuarios[email]?.avatarUrl).find(Boolean);
      if (foto) fotos.set(socio.key, foto);
    }
  } catch (error) {
    logServerError("contrato-posicoes/fotos", error);
  }
  return fotos;
}

/** Tela de posições: o arquivo, quem pode assinar (sócios + sugestões do cliente) e o que já foi marcado. */
export async function loadPosicoesView(supabase: AdminClient, oportunidadeId: string): Promise<PosicoesView | null> {
  const { data: op, error } = await supabase
    .from("oportunidades")
    .select("id, d4sign_signers, cliente_id")
    .eq("id", oportunidadeId)
    .maybeSingle();
  if (error) throw error;
  if (!op) return null;

  const { template, instance, arquivo } = await loadArquivoDasPosicoes(supabase, oportunidadeId);
  const dataJson = asRecord(instance?.data_json);
  const gravadas = parsePosicoesGravadas(dataJson);
  if (!arquivo || !template) return { arquivo: null, signatarios: [], gravadas };

  const [{ fieldByCode }, fotos, { data: contacts }, { data: cliente }] = await Promise.all([
    buildContratoDocumentSnapshot({ supabase, oportunidadeId, template, generatedAt: new Date() }),
    fotosDosSocios(supabase),
    op.cliente_id
      ? supabase.from("contatos_cliente").select("nome, email").eq("cliente_id", op.cliente_id)
      : Promise.resolve({ data: [] as { nome: string | null; email: string | null }[] }),
    op.cliente_id
      ? supabase.from("clientes").select("razao_social, email_principal").eq("id", op.cliente_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const pedido = parsePedidoContratoGravado(dataJson);
  const dadosCliente = cliente as { razao_social: string | null; email_principal: string | null } | null;
  const sugestoes = buildClientSignerSuggestions({
    previousSigners: op.d4sign_signers,
    focal: {
      name: pedido?.signatarioNome || fieldByCode.cp_nome_focal || null,
      email: pedido?.signatarioEmail || fieldByCode.cp_email_focal || null,
    },
    contacts: (contacts ?? []) as { nome: string | null; email: string | null }[],
    cliente: dadosCliente ? { nome: dadosCliente.razao_social, email: dadosCliente.email_principal } : null,
    isFirmEmail: isFirmSignerEmail,
  });

  return {
    arquivo,
    gravadas,
    signatarios: [
      ...listFirmSignerOptions().map((s) => ({
        email: s.key,
        nome: s.name,
        grupo: "contratada" as const,
        avatarUrl: fotos.get(s.key) ?? null,
      })),
      ...sugestoes.map((s) => ({
        email: s.email,
        nome: s.name || s.email,
        grupo: "contratante" as const,
        avatarUrl: null,
      })),
    ],
  };
}

/** Grava as posições no rascunho do contrato (lista vazia apaga). */
export async function gravarPosicoes(
  supabase: AdminClient,
  params: { instanceId: string; versionId: string; pins: PosicaoAssinatura[]; appUserId: string },
): Promise<PosicoesGravadas> {
  // Relê o data_json na hora: pedido e cláusulas também escrevem nele.
  const { data, error } = await supabase
    .from("document_instances")
    .select("data_json")
    .eq("id", params.instanceId)
    .maybeSingle();
  if (error) throw error;
  const gravadas: PosicoesGravadas = {
    versionId: params.versionId,
    pins: params.pins,
    gravadoEm: new Date().toISOString(),
    gravadoPorAppUserId: params.appUserId,
  };
  const { error: updateError } = await supabase
    .from("document_instances")
    .update({ data_json: { ...asRecord(data?.data_json), [POSICOES_DATA_JSON_KEY]: gravadas } as unknown as Json })
    .eq("id", params.instanceId);
  if (updateError) throw updateError;
  return gravadas;
}
