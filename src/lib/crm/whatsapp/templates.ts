/**
 * Modelos das mensagens de WhatsApp do CRM. O padrão fica aqui; o admin pode sobrescrever o texto e
 * ligar/desligar cada modelo em Integrações → WhatsApp (tabela `whatsapp_message_templates`).
 *
 * Placeholders `{{nome}}`. Linha cujos placeholders ficaram todos vazios some (ex.: "*Respondido por:* {{x}}"
 * sem nome), e linhas em branco seguidas viram uma só — o modelo não precisa prever cada ausência.
 */

export const WHATSAPP_TEMPLATE_KEYS = [
  "novo_lead",
  "novo_lead_due",
  "due_levantamento_concluido",
  "due_revisao_inicio",
  "due_revisao_aprovada",
  "due_revisao_ajustes",
  "due_revisao_ajuste_adicional",
  "proposta_escopo_pedido",
] as const;

export type WhatsappTemplateKey = (typeof WHATSAPP_TEMPLATE_KEYS)[number];

export type WhatsappTemplatePlaceholder = {
  name: string;
  description: string;
  /** Valor usado na prévia da tela de administração. */
  example: string;
};

export type WhatsappTemplateDef = {
  key: WhatsappTemplateKey;
  label: string;
  /** Quando o CRM manda a mensagem. */
  when: string;
  /** Para onde vai. */
  destination: string;
  placeholders: WhatsappTemplatePlaceholder[];
  defaultBody: string;
  defaultEnabled: boolean;
};

const CLIENTE: WhatsappTemplatePlaceholder = {
  name: "cliente",
  description: "Nome do cliente (lead)",
  example: "LE BLOG CONFECÇÕES LTDA",
};
const LINK: WhatsappTemplatePlaceholder = {
  name: "link",
  description: "Link da ficha do lead no CRM (some quando o CRM não tem endereço público)",
  example: "https://crm.bismarchipires.com.br/crm/leads/…",
};
const CICLO: WhatsappTemplatePlaceholder = {
  name: "ciclo",
  description: "Ciclo da revisão (1, ou 2 em diante depois de ajustes)",
  example: "1",
};

const DESTINO_DUE = "Destino da DUE (Integrações → WhatsApp)";

/**
 * Campos do cadastro do lead comuns a `novo_lead` e `novo_lead_due` (valores em `buildDueWhatsappValues`).
 * Os modelos padrão (04/11/2026) usam a formatação do WhatsApp: título em negrito, seções curtas, listas
 * com "- ", aviso em citação ("> ") e rodapé em itálico. `empresas`, `documentos`, `email`,
 * `cadastrado_por`, `reuniao_data` e `reuniao_horario` seguem disponíveis para modelos personalizados.
 */
const LEAD_CABECALHO: WhatsappTemplatePlaceholder[] = [
  { name: "data_cadastro", description: "Data e hora do cadastro (Brasília)", example: "04/11/2026 às 14:30" },
  {
    name: "empresas_lista",
    description: "Uma linha por empresa/pessoa, com o documento",
    example: "- *LE BLOG CONFECÇÕES LTDA* · CNPJ 13.030.003/0001-10\n- *PEC COMÉRCIO DO VESTUÁRIO LTDA* · CNPJ 48.030.003/0001-02",
  },
];
const LEAD_CAPTADOR: WhatsappTemplatePlaceholder[] = [
  { name: "solicitante", description: "Captador do lead", example: "Leonardo Marques" },
  {
    name: "captador_contato",
    description: "E-mail do captador e, se foi outra pessoa, quem cadastrou",
    example: "leonardo.marques@bismarchipires.com.br",
  },
  { name: "email", description: "E-mail do captador", example: "leonardo.marques@bismarchipires.com.br" },
  { name: "cadastrado_por", description: "Quem cadastrou", example: "leonardo.marques@bismarchipires.com.br" },
  { name: "empresas", description: "Razões sociais, separadas por vírgula", example: "LE BLOG CONFECÇÕES LTDA, PEC COMÉRCIO DO VESTUÁRIO LTDA" },
  { name: "documentos", description: "CNPJs/CPFs, separados por vírgula", example: "13.030.003/0001-10, 48.030.003/0001-02" },
];
const LEAD_AREAS: WhatsappTemplatePlaceholder = {
  name: "areas",
  description: "Áreas de análise",
  example: "Cível, Trabalhista, Tributário",
};
const LEAD_REUNIAO: WhatsappTemplatePlaceholder[] = [
  { name: "reuniao_quando", description: "Data e horário da reunião", example: "27/10/2026 às 12:00" },
  { name: "reuniao_local", description: "Local da reunião", example: "Escritório de Campinas" },
  { name: "reuniao_data", description: "Data da reunião", example: "27/10/2026" },
  { name: "reuniao_horario", description: "Horário da reunião", example: "12:00" },
];
const LEAD_LINK: WhatsappTemplatePlaceholder = {
  name: "link",
  description: "Link da ficha do lead no CRM (a linha some quando o CRM não tem endereço público)",
  example: "https://crm.bismarchipires.com.br/crm/leads/…",
};
const LEAD_RODAPE = "_Mensagem automática do CRM · Bismarchi | Pires_";

/** Seções iguais nos dois modelos de lead novo, depois do bloco próprio de cada um. */
const LEAD_CORPO_FINAL = [
  "*Origem do lead*",
  "{{origem}}",
  "",
  "*Reunião*",
  "- *Quando:* {{reuniao_quando}}",
  "- *Local:* {{reuniao_local}}",
  "",
  "*Captador*",
  "{{solicitante}}",
  "{{captador_contato}}",
];

export const WHATSAPP_TEMPLATE_DEFS: Record<WhatsappTemplateKey, WhatsappTemplateDef> = {
  novo_lead: {
    key: "novo_lead",
    label: "Novo lead",
    when: "Ao cadastrar um lead sem due diligence. Todo lead novo avisa o grupo da DUE; o lead com due diligence usa o modelo \"Novo lead com Due Diligence\".",
    destination: DESTINO_DUE,
    defaultEnabled: true,
    placeholders: [
      ...LEAD_CABECALHO,
      {
        name: "origem",
        description: "Origem do lead em lista (tipo, indicação, plataforma, áreas do cross-selling…)",
        example: "- *Tipo:* Cross Selling\n- *Áreas do cross-selling:* Tributário, Trabalhista\n- *Origem do cross-selling:* Cliente da base / relacionamento existente",
      },
      LEAD_AREAS,
      ...LEAD_REUNIAO,
      ...LEAD_CAPTADOR,
      { name: "due_diligence", description: "Sim/Não (neste modelo, sempre Não)", example: "Não" },
      LEAD_LINK,
    ],
    defaultBody: [
      "*NOVO LEAD*",
      "_Cadastrado em {{data_cadastro}}_",
      "",
      "*Empresas e pessoas*",
      "{{empresas_lista}}",
      "",
      "*Áreas de análise*",
      "{{areas}}",
      "",
      ...LEAD_CORPO_FINAL,
      "",
      "*Due diligence:* {{due_diligence}}",
      "",
      "*Abrir no CRM:* {{link}}",
      "",
      LEAD_RODAPE,
    ].join("\n"),
  },
  novo_lead_due: {
    key: "novo_lead_due",
    label: "Novo lead com Due Diligence",
    when: "Ao cadastrar um lead com due diligence (o lead sem due diligence usa o modelo \"Novo lead\").",
    destination: DESTINO_DUE,
    defaultEnabled: true,
    placeholders: [
      ...LEAD_CABECALHO,
      {
        name: "origem",
        description: "Origem do lead em lista (tipo, indicação…)",
        example: "- *Tipo:* Indicação\n- *Indicação:* Outros parceiros\n- *Nome da indicação:* CAIO CIRINO",
      },
      { name: "prazo_due", description: "Prazo de entrega da base", example: "26/10/2026 às 18:00" },
      {
        name: "responsaveis",
        description:
          "Uma linha por área com quem faz o levantamento, marcado no grupo (@) quando o CRM acha o celular na ficha cadastral do ORQESTRAI",
        example: "- *Cível:* @Giancarlo Zotini\n- *Trabalhista:* @Daniel Pressatto Fernandes\n- *Recuperação de Créditos:* sem responsável",
      },
      LEAD_AREAS,
      ...LEAD_REUNIAO,
      ...LEAD_CAPTADOR,
      { name: "due_diligence", description: "Sim/Não", example: "Sim" },
      {
        name: "avisos",
        description: "Alerta de área sem responsável (vazio quando está tudo certo)",
        example: "*Atenção:* nenhum usuário cadastrado na área Recuperação de Créditos. Defina no cadastro de usuários quem faz o levantamento.",
      },
      LEAD_LINK,
    ],
    defaultBody: [
      "*NOVO LEAD · DUE DILIGENCE*",
      "_Cadastrado em {{data_cadastro}}_",
      "",
      "*Empresas e pessoas*",
      "{{empresas_lista}}",
      "",
      "*Due diligence*",
      "- *Prazo de entrega:* {{prazo_due}}",
      "",
      "*Levantamento por área*",
      "{{responsaveis}}",
      "",
      ...LEAD_CORPO_FINAL,
      "",
      "> {{avisos}}",
      "",
      "*Abrir no CRM:* {{link}}",
      "",
      LEAD_RODAPE,
    ].join("\n"),
  },
  due_levantamento_concluido: {
    key: "due_levantamento_concluido",
    label: "Levantamento da DUE concluído",
    when: "Uma vez, quando a última área entrega o levantamento e o lead vai sozinho para Compilação.",
    destination: DESTINO_DUE,
    defaultEnabled: true,
    placeholders: [
      CLIENTE,
      {
        name: "areas",
        description: "Uma linha por área com o que foi entregue",
        example: "• Cível: planilha anexada\n• Trabalhista: planilha anexada\n• Reestruturação e Insolvência: pasta Due Diligence confirmada",
      },
      LINK,
    ],
    defaultBody: [
      "*Levantamento da DUE concluído*",
      "*Cliente:* {{cliente}}",
      "",
      "Todas as áreas entregaram. A DUE está pronta para a compilação.",
      "",
      "*Entregas*",
      "{{areas}}",
      "",
      "{{link}}",
    ].join("\n"),
  },
  due_revisao_inicio: {
    key: "due_revisao_inicio",
    label: "DUE em revisão",
    when: "Uma vez por ciclo, quando a compilação vai para Revisão (no ciclo 2 em diante, só as áreas que voltam a revisar).",
    destination: DESTINO_DUE,
    defaultEnabled: true,
    placeholders: [
      CLIENTE,
      CICLO,
      { name: "prazo", description: "Prazo da revisão", example: "27/10/2026 às 12:42" },
      {
        name: "areas",
        description:
          "Uma linha por área com o responsável pela revisão, marcado no grupo (@) quando o CRM acha o celular na ficha cadastral do ORQESTRAI",
        example: "• Cível: @Giancarlo Zotini\n• Trabalhista: @Daniel Pressatto Fernandes\n• Recuperação de Créditos: sem responsável",
      },
      {
        name: "avisos",
        description: "Alerta de área sem responsável (vazio quando está tudo certo)",
        example: "*Atenção:* defina no cadastro de usuários quem revisa Recuperação de Créditos.",
      },
      LINK,
    ],
    defaultBody: [
      "*DUE em revisão*",
      "*Cliente:* {{cliente}}",
      "*Ciclo:* {{ciclo}}",
      "*Prazo:* {{prazo}}",
      "",
      "*Revisores*",
      "{{areas}}",
      "",
      "{{avisos}}",
      "",
      "Cada área aprova ou pede ajustes no CRM.",
      "{{link}}",
    ].join("\n"),
  },
  due_revisao_aprovada: {
    key: "due_revisao_aprovada",
    label: "DUE aprovada por todas as áreas",
    when: "Uma vez, quando a última área do ciclo aprova e todas as áreas estão aprovadas.",
    destination: DESTINO_DUE,
    defaultEnabled: true,
    placeholders: [
      CLIENTE,
      CICLO,
      {
        name: "areas",
        description: "Uma linha por área com quem aprovou",
        example: "• Cível: aprovada por Giancarlo Zotini\n• Trabalhista: aprovada por Daniel Pressatto Fernandes",
      },
      LINK,
    ],
    defaultBody: [
      "*DUE aprovada por todas as áreas*",
      "*Cliente:* {{cliente}}",
      "*Ciclo:* {{ciclo}}",
      "",
      "{{areas}}",
      "",
      "*Próximo passo:* avançar para Reunião e marcar a reunião com o cliente.",
      "{{link}}",
    ].join("\n"),
  },
  due_revisao_ajustes: {
    key: "due_revisao_ajustes",
    label: "Ajustes pedidos na revisão",
    when: "Uma vez por ciclo, quando um pedido de ajuste devolve a DUE para Compilação (ou quando todas respondem e há ajuste).",
    destination: DESTINO_DUE,
    defaultEnabled: true,
    placeholders: [
      CLIENTE,
      CICLO,
      {
        name: "ajustes",
        description: "Uma linha por área que pediu ajuste, com a observação",
        example: "• Trabalhista: processo 1000581-21.2026.5.02.0029 entrou com valor zero.",
      },
      { name: "aprovadas", description: "Áreas que já aprovaram", example: "Cível, Tributário" },
      { name: "pendentes", description: "Áreas sem resposta, que voltam no próximo ciclo", example: "Recuperação de Créditos" },
      LINK,
    ],
    defaultBody: [
      "*Ajustes pedidos na revisão da DUE*",
      "*Cliente:* {{cliente}}",
      "*Ciclo:* {{ciclo}}",
      "",
      "*Ajustes*",
      "{{ajustes}}",
      "",
      "*Já aprovaram:* {{aprovadas}}",
      "*Sem resposta (voltam no próximo ciclo):* {{pendentes}}",
      "",
      "*Próximo passo:* corrigir a compilação, anexar o PPT novo e concluir os ajustes no CRM.",
      "{{link}}",
    ].join("\n"),
  },
  due_revisao_ajuste_adicional: {
    key: "due_revisao_ajuste_adicional",
    label: "Ajuste a mais na revisão",
    when: "Quando uma área pede ajuste depois que a mensagem \"Ajustes pedidos na revisão\" do ciclo já saiu (uma vez por área e ciclo).",
    destination: DESTINO_DUE,
    defaultEnabled: true,
    placeholders: [
      CLIENTE,
      CICLO,
      { name: "area", description: "Área que pediu o ajuste", example: "Recuperação de Créditos" },
      {
        name: "observacao",
        description: "O que a área pediu",
        example: "Faltou o processo 0012345-67.2026.8.26.0100 na planilha.",
      },
      { name: "respondido_por", description: "Quem pediu o ajuste", example: "Renato Vallim" },
      LINK,
    ],
    defaultBody: [
      "*Mais um ajuste na revisão da DUE*",
      "*Cliente:* {{cliente}}",
      "*Ciclo:* {{ciclo}}",
      "",
      "*{{area}}:* {{observacao}}",
      "*Pedido por:* {{respondido_por}}",
      "",
      "Inclua este ajuste na mesma correção da compilação.",
      "{{link}}",
    ].join("\n"),
  },
  proposta_escopo_pedido: {
    key: "proposta_escopo_pedido",
    label: "Escopo da proposta solicitado",
    when: "Uma vez por pedido de escopo (todas as áreas pedidas juntas).",
    destination: "Grupo do escopo da proposta (EVOLUTION_GROUP_JID)",
    defaultEnabled: true,
    placeholders: [
      CLIENTE,
      { name: "prazo", description: "Prazo para preencher o escopo", example: "25/10/2026 às 12:55" },
      {
        name: "areas",
        description: "Uma linha por área com o gestor",
        example: "• Reestruturação e Insolvência: Lavinia Ferraz Crispim",
      },
      LINK,
    ],
    defaultBody: [
      "*Escopo da proposta solicitado*",
      "*Cliente:* {{cliente}}",
      "*Prazo:* {{prazo}}",
      "",
      "*Áreas*",
      "{{areas}}",
      "",
      "Preencha o escopo da sua área na Elaboração da Proposta.",
      "{{link}}",
    ].join("\n"),
  },
};

export function isWhatsappTemplateKey(value: string): value is WhatsappTemplateKey {
  return (WHATSAPP_TEMPLATE_KEYS as readonly string[]).includes(value);
}

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export type WhatsappTemplateValues = Record<string, string | null | undefined>;

function valueOf(values: WhatsappTemplateValues, name: string): string {
  return String(values[name.toLowerCase()] ?? "").trim();
}

/** Troca os placeholders; linha cujos placeholders ficaram vazios some; no máximo uma linha em branco seguida. */
export function renderWhatsappTemplate(body: string, values: WhatsappTemplateValues): string {
  const out: string[] = [];
  for (const line of body.replace(/\r\n/g, "\n").split("\n")) {
    const names = [...line.matchAll(PLACEHOLDER)].map((match) => match[1]!);
    if (names.length > 0 && names.every((name) => !valueOf(values, name))) continue;
    out.push(line.replace(PLACEHOLDER, (_, name: string) => valueOf(values, name)).trimEnd());
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Valores de exemplo do modelo (prévia na tela de administração). */
export function exampleValuesFor(key: WhatsappTemplateKey): WhatsappTemplateValues {
  return Object.fromEntries(WHATSAPP_TEMPLATE_DEFS[key].placeholders.map((p) => [p.name, p.example]));
}
