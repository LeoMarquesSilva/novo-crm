import { after, NextResponse } from "next/server";
import { requireLeadActionApi } from "@/lib/auth/crm-actor";
import { internalErrorResponse, logServerError, publicErrorMessage } from "@/lib/http/api-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import {
  buildDueWhatsappValues,
  newLeadWhatsappTemplateKey,
  type BuildDueWhatsappMessageInput,
} from "@/modules/crm/application/services/build-due-whatsapp-message";
import { buildWhatsappMessage } from "@/lib/crm/whatsapp/template-store";
import { mencionadosNoTexto, pessoaNoWhatsapp } from "@/lib/crm/whatsapp/mencoes";
import { celularesDosUsuarios } from "@/lib/orqestrai/celulares";
import {
  crossSellingAreas,
  invalidCompanyDocumentMessage,
  newLeadPayloadSchema,
  type NewLeadPayload,
} from "@/modules/crm/application/services/new-lead-payload";
import { createEvolutionConnectorFromEnv } from "@/modules/crm/infrastructure/integrations/evolution-whatsapp";
import {
  buildLeadDetailUrl,
  sendLeadNotificationEmail,
} from "@/modules/crm/application/services/send-lead-notification-email";
import {
  solicitarAberturaVios,
  viosAberturaModo,
} from "@/modules/crm/application/services/solicitar-abertura-vios";
import { syncDueAreaTasksForOpportunity } from "@/lib/crm/due-area-tasks";
import { recordLeadActivityEvent } from "@/lib/crm/record-lead-activity";
import { requestIndicatorApprovalIfNew } from "@/lib/crm/ensure-pending-indicator";

type SupabaseAdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Aviso seguro para a tela: mensagem pública da integração + referência do log. */
function safeWarning(scope: string, error: unknown, fallback: string): string {
  const ref = logServerError(`leads/new/${scope}`, error);
  return `${publicErrorMessage(error, fallback)} (ref ${ref})`;
}

/**
 * Aviso de lead novo no grupo da DUE (Integrações → WhatsApp, `whatsapp_due_config` use_case
 * `due_diligence`), para todo lead: modelo `novo_lead_due` com due diligence, `novo_lead` sem.
 * Sem trava de envio (`whatsapp_enviado`): o cadastro roda uma vez por oportunidade e nada reenvia
 * esta mensagem. Falha não derruba o cadastro; volta como aviso para a tela (ou `null` quando saiu,
 * quando o admin desligou o modelo, ou lead sem DUE sem destino ativo).
 */
/**
 * Quem faz o levantamento de cada área (tarefas da DUE recém-criadas), na ordem das áreas do cadastro:
 * uma linha por área, com a pessoa marcada no grupo quando o CRM acha o celular (teste com a equipe,
 * 09/12/2026). Sem tarefas, `linhas` fica `null` e a mensagem lista só as áreas.
 */
async function responsaveisDoLevantamento(
  supabase: SupabaseAdminClient,
  oportunidadeId: string,
  areasDoCadastro: readonly string[],
): Promise<{ linhas: string | null; celulares: string[]; areasSemResponsavel: string[] }> {
  const { data: tarefas } = await supabase
    .from("due_area_tasks")
    .select("area_key, responsavel_app_user_id")
    .eq("oportunidade_id", oportunidadeId);
  const lista = (tarefas ?? []).filter((t) => String(t.area_key ?? "").trim());
  const areasSemResponsavel = lista.filter((t) => !t.responsavel_app_user_id).map((t) => String(t.area_key));
  if (!lista.length) return { linhas: null, celulares: [], areasSemResponsavel };

  const ids = [...new Set(lista.map((t) => t.responsavel_app_user_id).filter((id): id is string => Boolean(id)))];
  const [{ data: users }, celularPorUsuario] = await Promise.all([
    ids.length ? supabase.from("app_users").select("id, full_name").in("id", ids) : Promise.resolve({ data: [] }),
    celularesDosUsuarios(supabase, ids),
  ]);
  const nomePorUsuario = new Map((users ?? []).map((u) => [String(u.id), String(u.full_name ?? "")]));
  const ordem = (area: string) => {
    const i = areasDoCadastro.indexOf(area);
    return i === -1 ? areasDoCadastro.length : i;
  };
  const ordenadas = [...lista].sort((a, b) => ordem(String(a.area_key)) - ordem(String(b.area_key)));
  const linhas = ordenadas
    .map((t) => {
      const id = t.responsavel_app_user_id ? String(t.responsavel_app_user_id) : null;
      const pessoa = id ? pessoaNoWhatsapp(nomePorUsuario.get(id), celularPorUsuario.get(id)) : "sem responsável";
      return `- *${String(t.area_key)}:* ${pessoa}`;
    })
    .join("\n");
  return { linhas, celulares: [...celularPorUsuario.values()], areasSemResponsavel };
}

async function notifyNewLeadWhatsapp(
  supabase: SupabaseAdminClient,
  oportunidadeId: string,
  input: BuildDueWhatsappMessageInput,
): Promise<string | null> {
  const hasDue = input.due_diligence === "Sim";
  const { data: whatsappConfig, error: configError } = await supabase
    .from("whatsapp_due_config")
    .select("destination, is_active")
    .eq("is_active", true)
    .eq("use_case", "due_diligence")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (configError) {
    return `WhatsApp DUE: ${safeWarning("whatsapp-config", configError, "Não foi possível ler o destino do WhatsApp.")}`;
  }
  if (!whatsappConfig?.destination) {
    // Sem destino ativo o aviso está desligado. Lead com DUE avisa na tela (como antes); lead sem DUE
    // só registra no log: quem cadastra não resolve a configuração e o lead com DUE já aponta a falta.
    if (hasDue) return "WhatsApp DUE: Configuração de destino WhatsApp não encontrada ou inativa.";
    console.warn("[leads/new] Aviso de novo lead no WhatsApp não enviado: destino da DUE não configurado ou inativo.");
    return null;
  }

  try {
    const connector = createEvolutionConnectorFromEnv();

    // Área do lead sem ninguém no cadastro de usuários: o alerta vai nesta mensagem (não numa à parte).
    // Só existe com due diligence (as tarefas por área são da DUE).
    let avisos = "";
    let responsaveis: string | null = null;
    let celulares: string[] = [];
    if (hasDue) {
      const levantamento = await responsaveisDoLevantamento(supabase, oportunidadeId, input.areas_analise);
      responsaveis = levantamento.linhas;
      celulares = levantamento.celulares;
      avisos = levantamento.areasSemResponsavel.length
        ? `*Atenção:* nenhum usuário cadastrado na área ${levantamento.areasSemResponsavel.join(", ")}. Defina no cadastro de usuários quem faz o levantamento.`
        : "";
    }

    const message = await buildWhatsappMessage(
      supabase,
      newLeadWhatsappTemplateKey(input),
      buildDueWhatsappValues(input, avisos, { link: buildLeadDetailUrl(oportunidadeId), responsaveis }),
    );

    if (message) {
      await connector.sendText({
        destination: whatsappConfig.destination,
        text: message,
        mentioned: mencionadosNoTexto(message, celulares),
      });
    }
    return null;
  } catch (error) {
    return `WhatsApp DUE: ${safeWarning(
      "whatsapp",
      error,
      hasDue ? "Falha ao enviar mensagem de due diligence." : "Falha ao enviar o aviso de novo lead.",
    )}`;
  }
}

export async function POST(request: Request) {
  const auth = await requireLeadActionApi({ action: "lead.create" });
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = newLeadPayloadSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Payload inválido",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const documentoInvalido = invalidCompanyDocumentMessage(parsed.data.empresas);
  if (documentoInvalido) {
    return NextResponse.json({ ok: false, error: documentoInvalido }, { status: 400 });
  }

  try {
    const payload = parsed.data;
    const supabase = createSupabaseAdminClient();

    const initialStage =
      payload.due_diligence === "Sim" ? "levantamento_dados" : "reuniao";

    const criadoPor = auth.profile?.id ?? null;
    const cadastradoPorEmail =
      auth.user.email?.trim().toLowerCase() ??
      payload.cadastrado_por.trim().toLowerCase();

    const firstCompany = payload.empresas[0];
    /** Nome exibido no pipeline / ficha: empresa ou pessoa do lead (não o colaborador interno). */
    const nomeLeadCadastro = firstCompany.razao_social.trim();

    const demandTipo =
      payload.cliente_id && payload.relacao_contrato === "aditivo"
        ? "aditivo"
        : payload.cliente_id && payload.relacao_contrato === "novo"
          ? "novo_contrato"
          : "novo_lead";

    const { data: oportunidade, error: oportunidadeError } = await supabase
      .from("oportunidades")
      .insert({
        tipo: demandTipo,
        etapa: initialStage,
        havera_due_diligence: payload.due_diligence === "Sim",
        solicitante_nome: nomeLeadCadastro,
        solicitante_email: payload.email,
        criado_por: criadoPor,
        indicador_nome_digitado: payload.nome_indicacao?.trim() || null,
        cliente_id: payload.cliente_id ?? null,
        contrato_base_id:
          payload.relacao_contrato === "aditivo" ? (payload.contrato_base_id ?? null) : null,
      })
      .select("id")
      .single();

    if (oportunidadeError || !oportunidade) {
      return internalErrorResponse("leads/new/oportunidade", oportunidadeError, "Falha ao criar lead.");
    }
    const leadDetailsInsert: Database["public"]["Tables"]["lead_intakes"]["Insert"] = {
      oportunidade_id: oportunidade.id,
      solicitante_nome: payload.solicitante.trim(),
      cadastrado_por_email: cadastradoPorEmail,
      contexto_comercial:
        payload.contexto_comercial?.trim() ||
        (payload.cliente_id && payload.relacao_contrato === "aditivo"
          ? "Cliente já cadastrado — demanda tratada como aditivo."
          : payload.cliente_id && payload.relacao_contrato === "novo"
            ? "Cliente já cadastrado — demanda tratada como contrato novo."
            : null),
      due_diligence: payload.due_diligence === "Sim",
      data_entrega_due: payload.data_entrega_due ?? null,
      horario_entrega_due: payload.horario_entrega_due ?? null,
      empresas_json: payload.empresas,
      areas_analise: payload.areas_analise,
      local_reuniao: payload.local_reuniao,
      data_reuniao: payload.data_reuniao ?? null,
      horario_reuniao: payload.horario_reuniao ?? null,
      tipo_lead: payload.tipo_de_lead,
      tipo_indicacao: payload.tipo_indicacao ?? null,
      nome_indicacao: payload.nome_indicacao?.trim() || null,
    };

    const { error: leadDetailsError } = await supabase
      .from("lead_intakes")
      .insert(leadDetailsInsert);

    if (leadDetailsError) {
      return internalErrorResponse("leads/new/intake", leadDetailsError, "Falha ao gravar os dados do lead.");
    }

    const warnings: string[] = [];

    // Colunas da migration 20261008183000 (ainda não aplicada no remoto): sem elas o
    // lead é criado, mas o usuário precisa saber que esses campos não ficaram gravados.
    const areasCrossSelling = payload.tipo_de_lead === "Cross Selling" ? crossSellingAreas(payload) : [];
    const extraFields = {
      plataforma: payload.tipo_de_lead === "Lead Digital" ? payload.plataforma ?? null : null,
      // Coluna antiga (uma área) fica com a primeira; a lista vai em `areas_cross_selling` abaixo.
      area_cross_selling: (areasCrossSelling[0] as NewLeadPayload["area_cross_selling"]) ?? null,
      decisor: payload.decisor?.trim() || null,
    };
    const filledExtraLabels = [
      extraFields.plataforma ? "Plataforma" : null,
      extraFields.area_cross_selling ? "Área do cross selling" : null,
      extraFields.decisor ? "Decisor" : null,
    ].filter((label): label is string => Boolean(label));
    if (filledExtraLabels.length > 0) {
      const { error: extraFieldsError } = await supabase
        .from("lead_intakes")
        .update(extraFields)
        .eq("oportunidade_id", oportunidade.id);
      if (extraFieldsError) {
        const missingColumn = /plataforma|area_cross_selling|decisor/.test(extraFieldsError.message);
        // Plataforma (Lead Digital) e área (Cross Selling) não vêm juntas: no máximo dois rótulos.
        const fields = filledExtraLabels.join(" e ");
        warnings.push(
          missingColumn
            ? `O lead foi criado, mas ${fields} não ${filledExtraLabels.length > 1 ? "foram gravados" : "foi gravado"}: o banco ainda não tem ${filledExtraLabels.length > 1 ? "esses campos" : "esse campo"} (migration 20261008183000 pendente). Avise o administrador e anote a informação na ficha do lead.`
            : `Campos extras do lead: ${safeWarning("extra-fields", extraFieldsError, "não foram gravados.")}`,
        );
      }
    }
    // Contato do decisor (09/11/2026). Update à parte: sem as colunas (migration 20261109120000
    // pendente) o lead é criado e o aviso pede para anotar o contato na ficha.
    const decisorContato = {
      decisor_telefone: payload.decisor_telefone?.trim() || null,
      decisor_email: payload.decisor_email?.trim().toLowerCase() || null,
    };
    if (decisorContato.decisor_telefone || decisorContato.decisor_email) {
      const { error: contatoError } = await supabase
        .from("lead_intakes")
        .update(decisorContato as never)
        .eq("oportunidade_id", oportunidade.id);
      if (contatoError) {
        warnings.push(
          /decisor_(telefone|email)/.test(contatoError.message)
            ? "O lead foi criado, mas o telefone e o e-mail do decisor não foram gravados: o banco ainda não tem esses campos (migration 20261109120000 pendente). Anote o contato na ficha do lead."
            : `Contato do decisor: ${safeWarning("decisor-contato", contatoError, "não foi gravado.")}`,
        );
      }
    }
    // Várias áreas de cross selling (03/11/2026). Update à parte: sem a coluna (migration
    // 20261103133000 pendente) a primeira área já ficou em `area_cross_selling`.
    if (areasCrossSelling.length > 0) {
      const { error: areasError } = await supabase
        .from("lead_intakes")
        .update({ areas_cross_selling: areasCrossSelling } as never)
        .eq("oportunidade_id", oportunidade.id);
      if (areasError && areasCrossSelling.length > 1) {
        warnings.push(
          /areas_cross_selling/.test(areasError.message)
            ? `O lead foi criado, mas só a primeira área do cross selling (${areasCrossSelling[0]}) foi gravada: o banco ainda não tem o campo de várias áreas (migration 20261103133000 pendente). Anote as outras na ficha do lead.`
            : `Áreas do cross selling: ${safeWarning("cross-selling-areas", areasError, "não foram gravadas.")}`,
        );
      }
    }

    await recordLeadActivityEvent(supabase, {
      oportunidadeId: oportunidade.id,
      kind: "lead_criado",
      title: `Lead criado — ${nomeLeadCadastro}`,
      detail: payload.due_diligence === "Sim" ? "Com due diligence" : "Sem due diligence",
      etapa: initialStage,
      actorAppUserId: criadoPor,
      sourceId: `lead-create:${oportunidade.id}`,
    });

    if (payload.tipo_de_lead === "Indicacao" && payload.nome_indicacao?.trim()) {
      await requestIndicatorApprovalIfNew({
        supabase,
        tipoLead: payload.tipo_de_lead,
        tipoIndicacao: payload.tipo_indicacao,
        nomeIndicacao: payload.nome_indicacao,
        actor: auth.profile
          ? {
              id: auth.profile.id,
              full_name: auth.profile.full_name,
              avatar_url: auth.profile.avatar_url,
            }
          : null,
      });
    }

    const hasDue = payload.due_diligence === "Sim";

    // Antes do WhatsApp: o aviso de área sem responsável lê as tarefas criadas aqui.
    if (hasDue) {
      try {
        await syncDueAreaTasksForOpportunity(supabase, oportunidade.id);
      } catch (error) {
        warnings.push(
          `Tarefas DUE: ${safeWarning("due-tasks", error, "Falha ao gerar tarefas automáticas por área.")}`,
        );
      }
    }

    // Todo lead novo avisa o grupo da DUE: `novo_lead_due` com due diligence, `novo_lead` sem.
    const whatsappWarning = await notifyNewLeadWhatsapp(supabase, oportunidade.id, {
      ...payload,
      razao_social_completa: firstCompany.razao_social,
      cnpj_completo: firstCompany.documento,
    });
    if (whatsappWarning) warnings.push(whatsappWarning);

    // Abertura no VIOS pelo robô do SAMA (`VIOS_ABERTURA_MODO`): `ativo` grava no VIOS, `simular` só
    // confere as telas, `desligado` não pede nada. A lista do SharePoint era do CRM antigo e saiu daqui
    // em 13/11/2026. No `ativo`, uma falha no pedido vira aviso na tela do cadastro.
    const modoVios = viosAberturaModo();

    if (hasDue && modoVios !== "desligado") {
      const abertura = await solicitarAberturaVios(supabase, oportunidade.id, { modo: modoVios });
      if (modoVios === "ativo" && (abertura.status === "erro" || abertura.status === "pulado")) {
        warnings.push(
          `Abertura no VIOS: ${abertura.status === "erro" ? abertura.mensagem : `pedido não enviado (${abertura.motivo})`}`,
        );
      }
    }

    // E-mail de notificação depois da resposta. Com `after` a Vercel mantém a função viva até o envio
    // terminar; a promessa solta de antes podia ser cortada quando a resposta saía (16/11/2026).
    after(async () => {
      try {
        const result = await sendLeadNotificationEmail(supabase, payload, { oportunidadeId: oportunidade.id });
        if (!result.ok) console.warn("[leads/new] E-mail de notificação falhou:", result.error);
      } catch (err) {
        console.error("[leads/new] Erro inesperado ao enviar e-mail:", err);
      }
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          oportunidade_id: oportunidade.id,
        },
        warning: warnings.length > 0 ? warnings.join(" ") : null,
      },
      { status: 201 },
    );
  } catch (error) {
    return internalErrorResponse("leads/new", error, "Falha inesperada ao criar lead.");
  }
}
