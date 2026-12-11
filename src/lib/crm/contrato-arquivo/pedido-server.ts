import { CONTRACT_REVIEW_AREA_ALIASES, evaluateLeadAction, type CrmActor } from "@/lib/auth/crm-access-policy";
import { parseContractAdjustment } from "@/lib/crm/contract-engine/adjustment";
import { resolveContractingParties } from "@/lib/crm/contract-engine/proposal-snapshot";
import type { ContractingPartyAddress } from "@/lib/crm/contract-engine/types";
import { maskDocument } from "@/lib/crm/br-document-mask";
import {
  documentoArquivoBloqueio,
  ensureDocumentoArquivoInstance,
  listDocumentoArquivoVersoes,
  type DocumentoArquivoVersao,
} from "@/lib/crm/documento-arquivo-server";
import { notifyAudience } from "@/lib/crm/notifications/crm-notify";
import { patchLeadDetail } from "@/lib/crm/patch-lead-detail";
import { fieldOptionsFromDb } from "@/lib/crm/pipeline-field-values";
import { buildContratoDocumentSnapshot, loadDefaultContratoTemplate } from "@/lib/crm/proposta-document-data";
import { areasTextoLivreDaProposta } from "@/lib/crm/proposta-escopo-livre";
import { recordLeadActivityEvent } from "@/lib/crm/record-lead-activity";
import { buildAtomicTransitionRpcArgs } from "@/lib/crm/atomic-transition";
import { formatDateYmdBr, saoPauloMidnightIso } from "@/lib/format-datetime";
import { PublicError } from "@/lib/http/api-errors";
import { overlayOfficialAvatars } from "@/lib/official-photos/overlay";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import type { OpportunityStage } from "@/modules/crm/domain/entities";
import { parseContratoLeituraIa, type ContratoLeituraIa } from "./leitura-ia-view";
import { summarizeImportedComponents } from "@/lib/contract-import/summarize-extraction";
import { servicosPorArea } from "@/lib/crm/proposta-arquivo/detalhes-proposta";
import {
  buildPedidoContratoDefaults,
  instrumentoPeloTipoDoLead,
  opcaoDePagamento,
  parsePedidoContratoGravado,
  tipoDePagamentoDasCobrancas,
  PEDIDO_CONTRATO_DATA_KEY,
  PEDIDO_CONTRATO_FIELD_CODES,
  pedidoObservacaoResumo,
  type PedidoContratoGravado,
  type PedidoContratoInput,
} from "./pedido";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type PedidoCampo = {
  definitionId: string | null;
  label: string;
  options: string[];
};

export type ContratoArquivoVersao = DocumentoArquivoVersao & { leitura: ContratoLeituraIa | null };

export type ContratoReviewTaskView = {
  id: string;
  prazo_revisao: string | null;
  status: "pendente" | "em_revisao" | "concluido";
  observacao: string | null;
  notificado_em: string | null;
  concluido_em: string | null;
  created_at: string;
  created_by: string | null;
  assigned_to: string | null;
  /** Versão que a equipe de contratos marcou como pronta (a que vai para a D4Sign). */
  document_version_id: string | null;
};

export type PedidoContratoView = {
  stage: OpportunityStage;
  leadName: string | null;
  resumo: {
    contratantes: Array<{ razaoSocial: string; documento: string; endereco: string; principal: boolean }>;
    pontoFocal: { nome: string; email: string; telefone: string };
    tributacao: string;
    objetoProposta: string;
    areas: Array<{ area: string; textoLivre: string; investimentoLivre: string; blocosCatalogo: number }>;
    proposta: { versionId: string; versionNumber: number; filename: string; at: string } | null;
    /** O que a IA leu da proposta anexada (09/12/2026): serviços, honorários e objeto para o pedido. */
    leituraProposta: {
      honorarios: string[];
      objeto: string;
      reajuste: string;
      servicos: Array<{ area: string; servicos: string[] }>;
      /** Valores que a leitura sugere para o pedido (a janela marca "da proposta" enquanto não mudam). */
      vigencia: string;
      tipoPagamento: string;
      primeiroVencimento: string;
      lidaEm: string;
    } | null;
  };
  campos: Record<keyof typeof PEDIDO_CONTRATO_FIELD_CODES, PedidoCampo>;
  defaults: ReturnType<typeof buildPedidoContratoDefaults>;
  pedido: PedidoContratoGravado | null;
  gestorNome: string | null;
  /** Usuários do CRM com a foto (a oficial quando houver): gestor, quem pediu, quem anexou. */
  usuarios: Array<{ id: string; nome: string; avatarUrl: string | null }>;
  reviewTask: ContratoReviewTaskView | null;
  versions: ContratoArquivoVersao[];
  /** Motivo de a aba ser só consulta (lead do RD sem conversão, lead perdido), ou `null`. */
  bloqueio: string | null;
  permissions: { canRequest: boolean; canUpload: boolean };
};

function enderecoTexto(endereco: ContractingPartyAddress): string {
  const rua = [endereco.logradouro, endereco.numero].filter((p) => p?.trim()).join(", ");
  const resto = [endereco.complemento, endereco.bairro, [endereco.cidade, endereco.uf].filter(Boolean).join("/")]
    .filter((p) => p?.trim())
    .join(" · ");
  const cep = endereco.cep?.replace(/\D/g, "");
  return [rua, resto, cep?.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : ""].filter(Boolean).join(" · ");
}

function addressFromFields(f: Record<string, string>): ContractingPartyAddress {
  return {
    cep: f.cp_cliente_cep ?? "",
    logradouro: f.cp_cliente_logradouro ?? "",
    numero: f.cp_cliente_numero ?? "",
    complemento: f.cp_cliente_complemento ?? "",
    bairro: f.cp_cliente_bairro ?? "",
    cidade: f.cp_cliente_cidade ?? "",
    uf: f.cp_cliente_uf ?? "",
  };
}

async function loadReviewTask(supabase: AdminClient, oportunidadeId: string): Promise<ContratoReviewTaskView | null> {
  const { data, error } = await supabase
    .from("contract_review_tasks")
    .select("id, prazo_revisao, status, observacao, notificado_em, concluido_em, created_at, created_by, assigned_to, document_version_id")
    .eq("oportunidade_id", oportunidadeId)
    .maybeSingle();
  if (error) throw error;
  return (data as ContratoReviewTaskView | null) ?? null;
}

/**
 * Decisor do cadastro (`lead_intakes`). `select("*")`: o e-mail do decisor depende de migration
 * (20261109120000); sem a coluna, vem só o nome. Falha na leitura não derruba o pedido.
 */
async function loadDecisor(supabase: AdminClient, oportunidadeId: string): Promise<{ nome: string; email: string } | null> {
  try {
    const { data } = await supabase.from("lead_intakes").select("*").eq("oportunidade_id", oportunidadeId).maybeSingle();
    const row = (data ?? null) as Record<string, unknown> | null;
    const nome = typeof row?.decisor === "string" ? row.decisor.trim() : "";
    const email = typeof row?.decisor_email === "string" ? row.decisor_email.trim() : "";
    return nome || email ? { nome, email } : null;
  } catch {
    return null;
  }
}

async function loadPedidoFieldDefinitions(supabase: AdminClient) {
  const codes = Object.values(PEDIDO_CONTRATO_FIELD_CODES);
  const { data, error } = await supabase
    .from("field_definitions")
    .select("id, field_code, label, field_options, is_active, stage_code")
    .eq("entity_name", "oportunidade")
    .in("field_code", codes);
  if (error) throw error;
  const byCode = new Map<string, { id: string; label: string; options: string[] }>();
  for (const row of data ?? []) {
    if (!row.is_active) continue;
    if (byCode.has(row.field_code)) continue;
    byCode.set(row.field_code, {
      id: row.id,
      label: row.label,
      options: fieldOptionsFromDb(row.field_options) ?? [],
    });
  }
  return byCode;
}

/** Tudo o que a aba Contrato mostra no modo por arquivo. */
export async function loadPedidoContratoView(
  supabase: AdminClient,
  params: { oportunidadeId: string; actor: CrmActor; appUserId: string },
): Promise<PedidoContratoView | null> {
  const { data: op, error: opError } = await supabase
    .from("oportunidades")
    .select("id, etapa, solicitante_nome, tipo")
    .eq("id", params.oportunidadeId)
    .maybeSingle();
  if (opError) throw opError;
  if (!op) return null;

  // Só lê: o rascunho do contrato nasce quando alguém envia o pedido ou anexa o arquivo.
  const template = await loadDefaultContratoTemplate(supabase);
  if (!template) throw new PublicError("Modelo de contrato não encontrado.", 500);
  const { data: instance, error: instanceError } = await supabase
    .from("document_instances")
    .select("data_json")
    .eq("oportunidade_id", params.oportunidadeId)
    .eq("template_id", template.id)
    .maybeSingle();
  if (instanceError) throw instanceError;
  const dataJson =
    instance?.data_json && typeof instance.data_json === "object" && !Array.isArray(instance.data_json)
      ? (instance.data_json as Record<string, unknown>)
      : {};
  const bloqueio = await documentoArquivoBloqueio(supabase, params.oportunidadeId);

  const [{ fieldByCode, empresasIntake }, defs, reviewTask, contractVersions, proposalVersions, { data: users }, decisor] =
    await Promise.all([
      buildContratoDocumentSnapshot({ supabase, oportunidadeId: params.oportunidadeId, template, generatedAt: new Date() }),
      loadPedidoFieldDefinitions(supabase),
      loadReviewTask(supabase, params.oportunidadeId),
      listDocumentoArquivoVersoes(supabase, params.oportunidadeId, "contrato"),
      listDocumentoArquivoVersoes(supabase, params.oportunidadeId, "proposta"),
      supabase.from("app_users").select("id, full_name, avatar_url").order("full_name", { ascending: true }),
      loadDecisor(supabase, params.oportunidadeId),
    ]);

  const address = addressFromFields(fieldByCode);
  const parties = resolveContractingParties({
    empresasIntake,
    propostaEmpresasJson: fieldByCode.cp_proposta_empresas_json ?? "",
    address,
  }).filter((p) => p.role === "contratante");

  const areas = areasTextoLivreDaProposta({
    areasObjeto: fieldByCode.cp_areas_objeto ?? "",
    escopoJson: fieldByCode.cp_escopo_detalhe_json ?? "",
  });
  const gravado = parsePedidoContratoGravado(dataJson);
  const adjustment = parseContractAdjustment(dataJson.contract_adjustment);
  const usuarios = await overlayOfficialAvatars(
    ((users ?? []) as Array<{ id: string; full_name: string; avatar_url: string | null }>)
      .filter((u) => u.full_name?.trim())
      .map((u) => ({ id: u.id, nome: u.full_name.trim(), avatarUrl: u.avatar_url?.trim() || null })),
  );
  const gestorId = fieldByCode.cp_gestor_contrato ?? "";
  const latestProposal = proposalVersions.find((v) => v.file_available) ?? null;
  const leituraDaProposta = parseContratoLeituraIa(latestProposal?.upload?.aiReading);
  const extracaoDaProposta = leituraDaProposta?.status === "read" ? leituraDaProposta.extraction : null;
  const detalhesDaProposta = leituraDaProposta?.status === "read" ? (leituraDaProposta.detalhesProposta ?? null) : null;
  // Tipo de pagamento: primeiro pelas cobranças estruturadas; sem opção que bata, pelo texto lido.
  const opcoesDePagamento = defs.get(PEDIDO_CONTRATO_FIELD_CODES.tipoPagamento)?.options ?? [];
  const tipoPagamentoLido =
    opcaoDePagamento(tipoDePagamentoDasCobrancas(extracaoDaProposta), opcoesDePagamento) ||
    opcaoDePagamento(detalhesDaProposta?.tipoPagamento, opcoesDePagamento);

  const campos = Object.fromEntries(
    (Object.entries(PEDIDO_CONTRATO_FIELD_CODES) as Array<[keyof typeof PEDIDO_CONTRATO_FIELD_CODES, string]>).map(
      ([key, code]) => {
        const def = defs.get(code);
        return [key, { definitionId: def?.id ?? null, label: def?.label ?? code, options: def?.options ?? [] }];
      },
    ),
  ) as PedidoContratoView["campos"];

  return {
    stage: op.etapa as OpportunityStage,
    leadName: op.solicitante_nome ?? null,
    resumo: {
      contratantes: parties.map((p, index) => ({
        razaoSocial: p.razaoSocial,
        documento: p.documento ? maskDocument(p.documento, p.documentoTipo) : "",
        endereco: enderecoTexto(p.endereco),
        principal: index === 0,
      })),
      pontoFocal: {
        nome: fieldByCode.cp_nome_focal ?? "",
        email: fieldByCode.cp_email_focal ?? "",
        telefone: fieldByCode.cp_tel_focal ?? "",
      },
      tributacao: fieldByCode.cp_tributacao ?? "",
      objetoProposta: fieldByCode.cp_objeto_proposta ?? "",
      areas,
      leituraProposta: extracaoDaProposta
        ? {
            honorarios: summarizeImportedComponents(extracaoDaProposta).filter((linha) => linha.trim()),
            objeto:
              leituraDaProposta?.status === "read" && leituraDaProposta.detalhesProposta?.objeto
                ? leituraDaProposta.detalhesProposta.objeto
                : (extracaoDaProposta.extras?.objectText?.trim() ?? ""),
            servicos:
              leituraDaProposta?.status === "read" && leituraDaProposta.detalhesProposta
                ? servicosPorArea(leituraDaProposta.detalhesProposta)
                : [],
            vigencia: detalhesDaProposta?.vigencia?.trim() ?? "",
            tipoPagamento: tipoPagamentoLido,
            primeiroVencimento: /^\d{4}-\d{2}-\d{2}/.test(extracaoDaProposta.firstInvoiceAt ?? "")
              ? extracaoDaProposta.firstInvoiceAt!.slice(0, 10)
              : "",
            reajuste: extracaoDaProposta.adjustmentIndex?.trim() ?? "",
            lidaEm: leituraDaProposta!.readAt,
          }
        : null,
      proposta: latestProposal
        ? {
            versionId: latestProposal.id,
            versionNumber: latestProposal.version_number,
            filename:
              latestProposal.upload?.originalFilename ??
              latestProposal.generated_file_path?.split("/").at(-1) ??
              `v${latestProposal.version_number}`,
            at: latestProposal.generated_at,
          }
        : null,
    },
    campos,
    defaults: buildPedidoContratoDefaults({
      fieldByCode,
      gravado,
      adjustment,
      areasTexto: areas,
      decisor,
      reajusteDaProposta: extracaoDaProposta?.adjustmentIndex ?? null,
      vigenciaDaProposta: detalhesDaProposta?.vigencia ?? null,
      tipoPagamentoDaProposta: tipoPagamentoLido,
      objetoDaProposta: detalhesDaProposta?.objeto ?? null,
      instrumentoSugerido: instrumentoPeloTipoDoLead(
        (op as { tipo?: string | null }).tipo ?? null,
        defs.get(PEDIDO_CONTRATO_FIELD_CODES.tipoInstrumento)?.options ?? [],
      ),
    }),
    pedido: gravado,
    gestorNome: usuarios.find((u) => u.id === gestorId)?.nome ?? null,
    usuarios,
    reviewTask,
    versions: contractVersions.map((v) => ({ ...v, leitura: parseContratoLeituraIa(v.upload?.aiReading) })),
    bloqueio,
    permissions: {
      canRequest: !bloqueio && evaluateLeadAction(params.actor, { action: "contract.review.request" }).allowed,
      canUpload:
        !bloqueio &&
        evaluateLeadAction(params.actor, {
          action: "contract.review.update",
          assignedToAppUserId: reviewTask?.assigned_to ?? null,
        }).allowed,
    },
  };
}

/**
 * Grava o pedido do contrato e avisa a equipe de contratos. Cria (ou atualiza) a tarefa de
 * revisão do contrato com o prazo: é ela que Societário e Contratos conclui depois de anexar
 * o Word, levando o lead para Contrato Elaborado.
 */
export async function enviarPedidoContrato(
  supabase: AdminClient,
  params: {
    oportunidadeId: string;
    input: PedidoContratoInput;
    viewer: { authUserId: string; appUserId: string; role: CrmActor["role"]; appArea: string | null; nome: string | null };
  },
): Promise<{ reviewTaskId: string; atualizado: boolean; avancou: boolean }> {
  const { oportunidadeId, input, viewer } = params;
  const { data: op, error: opError } = await supabase
    .from("oportunidades")
    .select("id, etapa, solicitante_nome")
    .eq("id", oportunidadeId)
    .maybeSingle();
  if (opError) throw opError;
  if (!op) throw new PublicError("Negociação não encontrada.", 404);
  // Em Proposta Enviada (09/12/2026), o pedido é o que leva o lead para Elaboração do Contrato.
  if (op.etapa !== "confeccao_contrato" && op.etapa !== "proposta_enviada") {
    throw new PublicError("O pedido do contrato é enviado ao sair de Proposta Enviada ou em Elaboração do Contrato.", 422);
  }
  const bloqueio = await documentoArquivoBloqueio(supabase, oportunidadeId);
  if (bloqueio) throw new PublicError(bloqueio, 422);

  let avancou = false;
  if (op.etapa === "proposta_enviada") {
    const nowTransition = new Date().toISOString();
    const { data: atomicRow, error: atomicError } = await supabase
      .rpc(
        "transition_opportunity_atomic",
        buildAtomicTransitionRpcArgs({
          opportunityId: oportunidadeId,
          expectedStage: "proposta_enviada",
          nextStage: "confeccao_contrato",
          changedBy: viewer.appUserId,
          update: { updated_at: nowTransition },
          leadIntake: null,
          fieldValues: [],
        }),
      )
      .single();
    if (atomicError) {
      throw new PublicError(
        atomicError.code === "40001"
          ? "A etapa do lead mudou enquanto você preenchia. Atualize a tela e tente de novo."
          : "Não foi possível levar o lead para Elaboração do Contrato. Tente de novo.",
        409,
      );
    }
    avancou = true;
    if (atomicRow?.transition_id) {
      await recordLeadActivityEvent(supabase, {
        oportunidadeId,
        kind: "etapa_alterada",
        title: "Etapa alterada",
        detail: "Proposta aceita: pedido do contrato enviado à equipe de contratos.",
        etapa: "confeccao_contrato",
        actorAppUserId: viewer.appUserId,
        sourceId: `trans:${atomicRow.transition_id}`,
        metadata: { from: "proposta_enviada", to: "confeccao_contrato", trigger: "contract_request" },
      });
    }
  }

  const existingTask = await loadReviewTask(supabase, oportunidadeId);
  if (existingTask?.status === "concluido") {
    throw new PublicError("A equipe de contratos já concluiu este contrato.", 409);
  }

  // 1) Campos que já existem no funil (o resto do CRM lê destes códigos).
  const defs = await loadPedidoFieldDefinitions(supabase);
  const valores: Record<keyof typeof PEDIDO_CONTRATO_FIELD_CODES, string> = {
    tipoInstrumento: input.tipoInstrumento,
    tipoPagamento: input.tipoPagamento,
    valores: input.valores,
    objeto: input.objeto,
    prazo: input.prazo,
    gestorContratoId: input.gestorContratoId ?? "",
    primeiroVencimento: input.primeiroVencimento,
  };
  // Campos diferentes, linhas diferentes de `field_values`: gravam em paralelo.
  const results = await Promise.all(
    (Object.entries(PEDIDO_CONTRATO_FIELD_CODES) as Array<[keyof typeof PEDIDO_CONTRATO_FIELD_CODES, string]>).map(
      ([key, code]) => {
        const def = defs.get(code);
        if (!def) return Promise.resolve({ ok: true as const });
        return patchLeadDetail(
          supabase,
          oportunidadeId,
          { pipelineField: { fieldDefinitionId: def.id, value: valores[key] } },
          {
            viewer: {
              authUserId: viewer.authUserId,
              appUserId: viewer.appUserId,
              role: viewer.role,
              appArea: viewer.appArea,
            },
          },
        );
      },
    ),
  );
  const failed = results.find((result) => !result.ok);
  if (failed && !failed.ok) throw new PublicError(failed.error, failed.status ?? 500);

  // 2) Reajuste (mesma chave do montador) e o resto do pedido no rascunho do contrato.
  const { instance } = await ensureDocumentoArquivoInstance({
    supabase,
    oportunidadeId,
    tipo: "contrato",
    appUserId: viewer.appUserId,
  });
  const currentData =
    instance.data_json && typeof instance.data_json === "object" && !Array.isArray(instance.data_json)
      ? (instance.data_json as Record<string, Json>)
      : {};
  const nowIso = new Date().toISOString();
  const pedido: PedidoContratoGravado = {
    vigencia: input.vigencia,
    signatarioNome: input.signatarioNome,
    signatarioEmail: input.signatarioEmail,
    observacoes: input.observacoes,
    enviadoEm: nowIso,
    enviadoPorAppUserId: viewer.appUserId,
    enviadoPorNome: viewer.nome,
    campos: valores,
  };
  const { error: instanceError } = await supabase
    .from("document_instances")
    .update({
      data_json: {
        ...currentData,
        [PEDIDO_CONTRATO_DATA_KEY]: pedido as unknown as Json,
        contract_adjustment: {
          index: input.reajusteIndice,
          periodMonths: input.reajusteIndice === "Sem reajuste" ? null : (input.reajustePeriodicidade ?? 12),
        },
      },
    })
    .eq("id", instance.id);
  if (instanceError) throw instanceError;

  // 3) Tarefa de revisão: a equipe de contratos conclui depois de anexar o Word.
  const prazoIso = saoPauloMidnightIso(input.prazo);
  const observacao = pedidoObservacaoResumo(input);
  let taskId: string;
  if (existingTask) {
    const { error } = await supabase
      .from("contract_review_tasks")
      .update({ prazo_revisao: prazoIso, observacao })
      .eq("id", existingTask.id);
    if (error) throw error;
    taskId = existingTask.id;
  } else {
    const { data: created, error } = await supabase
      .from("contract_review_tasks")
      .upsert(
        {
          oportunidade_id: oportunidadeId,
          prazo_revisao: prazoIso,
          status: "pendente",
          created_by: viewer.appUserId,
          observacao,
        },
        { onConflict: "oportunidade_id", ignoreDuplicates: false },
      )
      .select("id")
      .single();
    if (error) throw error;
    taskId = created.id;
  }

  // 4) Aviso à equipe de contratos (sino, push e e-mail pelo Outlook do CRM).
  const { data: team } = await supabase
    .from("app_users")
    .select("id")
    .in("area", [...CONTRACT_REVIEW_AREA_ALIASES]);
  const leadName = op.solicitante_nome ?? "Lead";
  const recipients = await notifyAudience(
    supabase,
    { appUserIds: (team ?? []).map((u) => u.id) },
    {
      tipo: "contract_review_requested",
      title: existingTask ? "Pedido de contrato atualizado" : "Contrato solicitado à equipe de contratos",
      preview: `${leadName} · Prazo: ${formatDateYmdBr(input.prazo)} · Por: ${viewer.nome ?? "CRM"}`,
      path: `/crm/leads/${encodeURIComponent(oportunidadeId)}?tab=contract`,
      idempotencyKey: `pedido-contrato:${taskId}:${nowIso}`,
      extra: { oportunidade_id: oportunidadeId, review_task_id: taskId, prazo_revisao: prazoIso },
    },
  );
  if (recipients.length > 0) {
    await supabase.from("contract_review_tasks").update({ notificado_em: nowIso }).eq("id", taskId);
  }

  await recordLeadActivityEvent(supabase, {
    oportunidadeId,
    kind: "contrato_pedido_enviado",
    title: existingTask ? "Pedido do contrato atualizado" : "Contrato pedido à equipe de contratos",
    detail: `${input.tipoInstrumento} · prazo ${formatDateYmdBr(input.prazo)}`,
    etapa: "confeccao_contrato",
    actorAppUserId: viewer.appUserId,
    sourceId: `pedido-contrato:${taskId}:${nowIso}`,
    metadata: { review_task_id: taskId, prazo: input.prazo },
  });

  return { reviewTaskId: taskId, atualizado: Boolean(existingTask), avancou };
}
