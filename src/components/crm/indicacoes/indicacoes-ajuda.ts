/**
 * Textos de ajuda da tela Indicações (tooltips "?" e explicações ao passar o mouse).
 * Público: sócios e diretoria numa reunião — linguagem direta, sem jargão técnico, sempre dizendo
 * DE ONDE vem o número e COMO foi calculado. As chaves são usadas pela tela: não renomear.
 * Limites: título até 40 caracteres; texto até 260.
 * Regras conferidas no gerador (pasta relatorio-indicacoes, ao lado de crm/) e nos somatórios de
 * src/lib/crm/indicacoes/relatorio.ts. Mudou a regra lá? Atualize o texto aqui.
 */

export type Dica = { titulo: string; texto: string };

export const AJUDA = {
  // cabeçalho
  periodo: {
    titulo: "Período",
    texto:
      "Negócios criados no RD nos 24 meses até a data dos dados. O RD só tem negócios desde mar/2025. Até set/2025 o Tipo de Lead quase não era preenchido: desse tempo entram os negócios com o campo Indicação preenchido. Negócios de teste ficam fora.",
  },
  fontes: {
    titulo: "De onde vêm os dados",
    texto:
      "Quem indicou: RD. Colaborador ou não: quadro do RH (ORQESTRAI). Cliente: carteira do CRM. Serviço: contrato no SharePoint. Assinatura: D4Sign. Rateio, honorários e comissões: SIOE. Captador e %: planilha da Tesouraria. RD não vale para serviço nem valores.",
  },
  atualizadoEm: {
    titulo: "Data dos dados",
    texto:
      "Quando o relatório foi gerado, lendo RD, SharePoint, D4Sign, SIOE, VIOS, ORQESTRAI e a planilha da Tesouraria (horário de Brasília). Pagos, vencidos e a situação de cada negócio valem para essa data. A tela não se atualiza sozinha.",
  },
  auditoria: {
    titulo: "Auditoria dos dados",
    texto:
      "A cada carga, uma auditoria automática confere os números da tela contra as fontes antes de publicar. Cálculo: contagens batem com o RD, honorários e comissões batem com o SIOE, cada comissão dividida soma o valor pago, nenhum valor negativo ou repetido. Se alguma dessas falhar, a carga não é publicada. Dados a conferir: diferenças que vêm das próprias fontes (planilha × SIOE, venda sem contrato, venda sem cobrança, pós-venda) e que alguém precisa olhar no sistema de origem.",
  },

  // números do topo
  kpiIndicacoes: {
    titulo: "Indicações",
    texto:
      "Negócios criados no RD no período com Tipo de Lead = Indicação ou, sem Tipo de Lead, com o campo Indicação preenchido. Conta ganhos, perdidos e em andamento. A cópia que o RD cria no pós-venda ao ganhar a venda não conta.",
  },
  kpiIndicadores: {
    titulo: "Quem indicou",
    texto:
      "Nomes diferentes de quem indicou (pessoa ou empresa) nas indicações do filtro, ganhas ou não. Quem está no RD com dois tipos (ex.: consultor e outros parceiros) conta duas vezes.",
  },
  kpiGanhos: {
    titulo: "Clientes ganhos",
    texto: "Indicações marcadas como ganhas no RD. Conta negócios: um cliente com duas vendas indicadas conta duas vezes.",
  },
  kpiConversao: {
    titulo: "Conversão",
    texto: "Ganhas ÷ (ganhas + perdidas), pela situação no RD. As em andamento ficam de fora porque ainda não terminaram.",
  },
  kpiHonorarios: {
    titulo: "Honorários recebidos",
    texto:
      "Contrato: pagos no SIOE das cobranças do contrato de cada indicação ganha (contratos anteriores do cliente e reembolsos não entram). Cliente: tudo o que o cliente pagou desde a indicação, pela data do pagamento.",
  },
  kpiVencidoAberto: {
    titulo: "Vencido em aberto",
    texto:
      "Honorários dessas mesmas cobranças com situação ABERTO no SIOE e vencimento até a data dos dados. Parcelas que ainda vão vencer não entram.",
  },
  kpiRepasses: {
    titulo: "Repasses pagos",
    texto:
      "Comissões pagas no SIOE ligadas às indicações ganhas. Contrato: proporcional à parte do contrato no que o cliente pagou. Cliente: todas as do cliente no período. Comissão que cita vários clientes é dividida entre eles.",
  },
  kpiRepassesPercentual: {
    titulo: "Repasse sobre honorários",
    texto:
      "Repasses ÷ honorários, na mesma visão (contrato ou cliente inteiro) e no mesmo período, então os dois lados são comparáveis.",
  },

  // filtros
  filtroAno: {
    titulo: "Ano da indicação",
    texto: "Filtra pelo ano em que o negócio foi criado no RD (data da indicação). '24 meses' mostra o período todo.",
  },
  filtroTipoIndicacao: {
    titulo: "Tipo de indicação",
    texto:
      "Tipo do campo Indicação do RD (colaborador, consultor, contador, cliente, fundo, outros parceiros), conferido com o quadro do RH: desligado vira Ex-colaborador e 'colaborador' que não está no quadro vira Outros parceiros.",
  },
  filtroSituacao: {
    titulo: "Situação",
    texto: "Situação do negócio no RD na data dos dados: ganho, perdido ou em andamento (ainda aberto).",
  },
  filtroArea: {
    titulo: "Área",
    texto: "Mostra só clientes ganhos cujo contrato tem serviço desta área (lida no contrato assinado).",
  },
  busca: {
    titulo: "Busca",
    texto:
      "Procura no nome do cliente (grupo econômico e nome do negócio no RD) e no nome de quem indicou, ignorando acentos. Escolha uma pessoa nas sugestões para ver só as indicações dela, ou um cliente para abrir o detalhe.",
  },
  filtroAssinatura: {
    titulo: "Assinatura do contrato",
    texto: "Só clientes ganhos: assinado (D4Sign Finalizado ou arquivo assinado na pasta), não confirmado, aguardando assinatura ou cancelado.",
  },
  filtroPendencia: {
    titulo: "Só com algo a conferir",
    texto: "Mostra só as indicações com pelo menos um ponto na Conferência (contrato não achado, rateio divergente, assinatura não confirmada…).",
  },
  modoValores: {
    titulo: "Valores: contrato ou cliente",
    texto:
      "Contrato: honorários do contrato da indicação e o repasse proporcional à parte dele no que o cliente pagou. Cliente: tudo o que o cliente pagou e todas as comissões dele no mesmo período, desde a indicação.",
  },
  filtroIndicador: {
    titulo: "Quem indicou",
    texto: "A tela inteira mostra só as indicações desta pessoa: números do topo, gráfico, clientes, serviços e repasses.",
  },

  // abas
  abaRevisao: {
    titulo: "Revisar quem indica",
    texto:
      "Confira quem indicou os leads da sua área: corrija o nome (nome e sobrenome), o tipo e a empresa, escritório ou fundo e clique em Salvar. O que os outros gestores salvam aparece na hora, como sugestão.",
  },
  abaQuemIndica: {
    titulo: "Quem indica",
    texto: "Ranking de quem indicou: indicações, conversão, clientes ganhos, serviços contratados, honorários recebidos e repasses de cada um.",
  },
  abaClientes: {
    titulo: "Clientes",
    texto: "Cada negócio indicado: quem indicou, data e situação, serviço do contrato, assinatura, honorários e repasses. Clique para ver o detalhe.",
  },
  abaServicos: {
    titulo: "Serviços",
    texto: "O que foi vendido por indicação: contratos ganhos por área do direito (lida no contrato assinado) e honorários recebidos em cada área.",
  },
  abaRepasses: {
    titulo: "Repasses",
    texto:
      "Comissões lançadas no SIOE, por quem recebeu (parceiros e colaboradores), e o percentual de cada captador na planilha de comissões da Tesouraria.",
  },
  abaConferencia: {
    titulo: "Conferência",
    texto:
      "Clientes ganhos com algo a revisar: contrato ou assinatura não confirmados, documento ilegível ou dados que não batem entre RD, contrato e SIOE.",
  },

  // ranking de quem indica
  ranking: {
    titulo: "Ranking",
    texto:
      "Ordem: honorários recebidos dos contratos indicados; empate, por indicações ganhas e depois pelo total de indicações. Uma linha por nome e tipo: quem está no RD com dois tipos aparece duas vezes.",
  },
  colIndicacoes: { titulo: "Indicações", texto: "Negócios que esta pessoa indicou no filtro: ganhos, perdidos e em andamento." },
  colGanhas: { titulo: "Ganhas", texto: "Indicações desta pessoa marcadas como ganhas no RD." },
  colConversao: {
    titulo: "Conversão",
    texto: "Ganhas ÷ (ganhas + perdidas). As em andamento não entram; '—' quando nenhuma terminou.",
  },
  colClientesGanhos: {
    titulo: "Clientes",
    texto: "Clientes ganhos por indicação desta pessoa, do que mais rendeu em honorários ao que menos (logo do grupo na carteira do CRM). Embaixo, as indicações que ainda não viraram cliente: em andamento (azul) e perdidas (vermelho) no RD. Quem não tem cliente ganho mostra o nome do lead.",
  },
  colServicos: {
    titulo: "Serviços",
    texto: "Áreas dos contratos ganhos por indicação desta pessoa, lidas no contrato assinado, da mais frequente à menos.",
  },
  colHonorarios: {
    titulo: "Honorários",
    texto:
      "Honorários pagos no SIOE dos contratos que vieram das indicações ganhas desta pessoa. Mesma regra do total do topo: contratos anteriores do cliente não entram.",
  },
  colRepasses: {
    titulo: "Repasses",
    texto:
      "Comissões ligadas aos clientes que esta pessoa indicou, seja quem for que recebeu. Contrato: proporcional ao contrato; Cliente: todas as do cliente no período (veja o seletor Valores).",
  },
  ordemPorTipo: {
    titulo: "Ordem dos tipos",
    texto:
      "Honorários: recebidos no SIOE dos contratos ganhos. Indicações: total de negócios indicados. Conversão: ganhas ÷ (ganhas + perdidas); tipo com poucas encerradas pode ter conversão alta com pouco volume (veja 'x de y encerradas').",
  },
  porTipo: {
    titulo: "Por tipo de indicação",
    texto:
      "Por tipo de quem indicou: nomes distintos, ganhas sobre o total de indicações, conversão (ganhas ÷ encerradas) e honorários e repasses pagos das indicações ganhas.",
  },

  // lista de clientes
  colCliente: {
    titulo: "Cliente",
    texto:
      "Grupo econômico da carteira do CRM, achado pelo CNPJ/CPF ou pelo nome do negócio no RD (sem ele, o grupo do cliente no SIOE). Embaixo, o nome do negócio no RD.",
  },
  colQuemIndicou: {
    titulo: "Quem indicou",
    texto:
      "Nome do RD, padronizado: colaborador pelo nome completo do quadro do RH (desligado aparece como Ex-colaborador); parceiro pela grafia da base de indicadores do CRM ou a mais usada no RD. Embaixo, o tipo.",
  },
  colDataIndicacao: { titulo: "Indicação", texto: "Data em que o negócio foi criado no RD e a situação dele no RD na data dos dados." },
  colServicoContratado: {
    titulo: "Serviço contratado",
    texto:
      "Área e natureza lidas na cláusula de objeto do contrato no SharePoint, não no RD. Se o contrato não foi achado, mostra as áreas do RD e o cliente vai para a Conferência.",
  },
  colContrato: {
    titulo: "Contrato",
    texto:
      "Selo: assinatura confirmada pelo D4Sign ou pelo arquivo do SharePoint. Embaixo: contrato novo, aditivo, proposta assinada ou recibo, pela leitura do documento. Só para ganhos.",
  },
  colConferir: { titulo: "Conferir", texto: "Quantos pontos a revisar este cliente ganho tem. A lista está no detalhe e na aba Conferência." },

  // detalhe do cliente
  origemRd: {
    titulo: "Origem no RD",
    texto:
      "'Tipo de Lead = Indicação': marcado como indicação no RD. 'RD antigo': negócio sem Tipo de Lead (campo só usado com regularidade desde out/2025), mas com o campo Indicação preenchido (tipo ou nome).",
  },
  captadorRd: {
    titulo: "Captador (RD)",
    texto: "Campo Captador do RD, como estava. Só referência: pode estar desatualizado. Captador e percentual que valem são os da planilha da Tesouraria.",
  },
  solicitanteRd: {
    titulo: "Solicitante (RD)",
    texto: "Campo Solicitante do RD (quem do escritório pediu o negócio), como estava preenchido. Só referência.",
  },
  servicoContratado: {
    titulo: "Serviço contratado",
    texto:
      "Área do direito e natureza (contencioso ou consultivo) lidas na cláusula de objeto do documento da venda no SharePoint. O RD só é usado se o contrato não foi achado (ver Fonte).",
  },
  resumoObjeto: {
    titulo: "Objeto do contrato",
    texto: "Resumo da cláusula de objeto do documento da venda, feito na leitura do arquivo do SharePoint. Sem resumo: documento não achado ou sem texto legível.",
  },
  mudancasDepois: {
    titulo: "O que mudou depois desta venda",
    texto:
      "Resumo dos documentos da pasta do cliente datados depois do contrato desta indicação: aditivos, alterações de escopo ou valor, distratos e contratos separados. Não muda o serviço contratado acima, que é o do contrato da indicação.",
  },
  documentos: {
    titulo: "Documentos",
    texto:
      "Documento da venda: 1º contrato, aditivo ou alteração do cliente datado a partir de 30 dias antes da criação do negócio no RD (sem ele, proposta assinada; depois recibo), preferindo a versão assinada. Abaixo, aditivos e alterações posteriores.",
  },
  contratosAnteriores: {
    titulo: "Contratos anteriores",
    texto:
      "O que o cliente já tinha antes desta venda. Pasta: contratos, aditivos e alterações com data anterior ao documento da venda. SIOE: cobranças do cliente que ficaram com vendas anteriores ou com nenhuma. Não entram nos honorários.",
  },
  recebidoContrato: {
    titulo: "Recebido do contrato",
    texto:
      "Honorários com situação PAGO no SIOE até a data dos dados, nas cobranças deste contrato (as do cliente com o mesmo rateio, ligadas a esta venda). Sem reembolsos e despesas. Contratos anteriores do cliente não entram.",
  },
  vencidoAberto: {
    titulo: "Vencido em aberto",
    texto: "Honorários das cobranças deste contrato com situação ABERTO no SIOE e vencimento até a data dos dados. Parcelas a vencer não entram.",
  },
  inicioCobranca: { titulo: "Início da cobrança", texto: "Primeiro vencimento das cobranças do SIOE ligadas a esta venda." },
  modalidade: {
    titulo: "Modalidade",
    texto: "Planos de contas de honorários dessas cobranças no SIOE, sem a palavra 'Honorários' (ex.: mensais, spot, êxito, manutenção, advocatícios).",
  },
  rateioFaturado: {
    titulo: "Rateio faturado",
    texto:
      "Divisão por departamento do SIOE do valor cobrado neste contrato (pago, em aberto e a vencer). É o rateio que vale; o do RD aparece só para comparar.",
  },
  recebidoPorArea: {
    titulo: "Recebido por área",
    texto:
      "O recebido do contrato dividido pelo rateio do SIOE (proporção do valor cobrado em cada departamento). Pode aparecer departamento que não é área do direito (ex.: Facilities).",
  },
  repassesPagosSioe: {
    titulo: "Pagos no SIOE",
    texto:
      "Comissões PAGAS no SIOE que citam este cliente na janela da indicação (comissão de vários clientes já dividida). Contrato: a parte proporcional ao contrato; Cliente: todas. A pagar = ABERTO.",
  },
  captadorPlanilha: {
    titulo: "Captador (Tesouraria)",
    texto:
      "Captador e percentual deste cliente na planilha Controle de Comissões da Tesouraria. Valor = soma das comissões calculadas nas abas mensais. O cliente da planilha é reconhecido pelo nome.",
  },
  termoPendente: {
    titulo: "Termo pendente",
    texto: "Em alguma aba mensal da planilha de comissões da Tesouraria, a observação deste cliente diz 'termo pendente'.",
  },
  paraConferir: {
    titulo: "Para conferir",
    texto: "Divergências entre RD, contrato e SIOE e pontos achados na leitura dos documentos. Não mudam os números da tela: servem para revisão.",
  },
  pastasVios: {
    titulo: "Pastas no VIOS",
    texto:
      "Pastas cadastradas no VIOS para o cliente (CNPJ e grupo) a partir da data da indicação, por área. Mostram atividade do cliente; não dizem se vieram deste contrato.",
  },

  // serviços
  servicosArea: {
    titulo: "Serviços por área",
    texto:
      "Contratos ganhos por indicação, pela área lida no contrato. Um contrato com mais de uma área conta em cada uma, então a soma dos cartões passa do total de contratos.",
  },
  servicosHonorarios: {
    titulo: "Honorários da área",
    texto:
      "Honorários recebidos das indicações ganhas na parte que o SIOE faturou neste departamento. Valor faturado em departamento que nenhum contrato cita (ex.: Facilities) fica fora dos cartões.",
  },
  servicosIndicadoPor: {
    titulo: "Indicado por",
    texto: "Quantos contratos desta área vieram de cada tipo de indicação (colaborador, consultor, contador…).",
  },

  // repasses
  comissoesPagas: {
    titulo: "Comissões pagas",
    texto:
      "Comissões do SIOE por quem recebeu (situação PAGO), inclusive de clientes que não vieram por indicação: contas de comissão e comissão lançada em outra conta. Ficam fora folha, lucros, sócio de área, reembolsos, benefícios, eventos, tarifas e fornecedores.",
  },
  repasseParceiro: {
    titulo: "Parceiro externo",
    texto: "Pessoa ou empresa de fora do escritório (não está no quadro de colaboradores), qualquer que seja a conta do SIOE em que o pagamento foi lançado.",
  },
  repasseInterno: {
    titulo: "Colaborador",
    texto: "Pessoa do quadro do escritório (RH e usuários do CRM). No SIOE, costuma ser paga em COMISSÕES INTERNAS ou na conta antiga Comissão (até set/2025).",
  },
  possivelDobro: {
    titulo: "Possível lançamento em dobro",
    texto:
      "Há outro título no SIOE com o mesmo favorecido, valor, vencimento e descrição (não é rateio entre áreas, que fica no mesmo título). O valor continua somado porque o SIOE diz que foi pago; vale o financeiro conferir.",
  },
  repasseAPagar: { titulo: "A pagar", texto: "Comissões lançadas no SIOE com situação ABERTO, vencidas ou a vencer." },
  repasseLigados: {
    titulo: "Ligados às indicações",
    texto:
      "Comissões pagas ligadas a uma indicação ganha: a descrição cita o cliente e o vencimento é a partir da indicação. É o mesmo valor de Repasses pagos no topo; o resto é de outros clientes ou sem cliente na descrição.",
  },
  captadores: {
    titulo: "Captadores",
    texto:
      "Planilha Controle de Comissões da Tesouraria: por captador, os clientes, o percentual combinado e a soma das comissões calculadas em todas as abas mensais (desde nov/2025).",
  },
  captadorPercentual: {
    titulo: "Percentual",
    texto: "Percentual combinado com o captador. Na planilha, comissão = percentual × (valor pago pelo cliente − impostos).",
  },

  // conferência
  conferencia: {
    titulo: "Conferência",
    texto:
      "Clientes ganhos com pelo menos um ponto a revisar, agrupados por tipo de problema (um cliente pode estar em mais de um grupo). Clique para ver o detalhe.",
  },

  // chaves novas (lugares da tela que pediam explicação)
  porMes: {
    titulo: "Indicações por mês",
    texto:
      "Indicações por mês de criação no RD, por situação. Honorários do mês = recebido dos contratos indicados naquele mês (conta pela data da indicação, não pela do pagamento).",
  },
  indicadorSemNome: { titulo: "Sem nome no RD", texto: "O RD tem o tipo da indicação, mas não o nome de quem indicou." },
  fonteServico: {
    titulo: "Fonte do serviço",
    texto:
      "'Contrato no SharePoint': lido no contrato. 'RD … contrato não lido': o contrato não foi achado, então as áreas vêm do RD e o cliente vai para a Conferência.",
  },
  financeiroSioe: {
    titulo: "Como achamos o contrato no SIOE",
    texto:
      "O SIOE não guarda o contrato: juntamos as cobranças do cliente (CNPJ do RD e grupo) com o mesmo rateio, sem pausa maior que 120 dias. Cada sequência fica com a venda ganha mais recente criada até 45 dias após o 1º vencimento.",
  },
  posVenda: {
    titulo: "Pós-venda no RD",
    texto:
      "Ao marcar a venda como vendida, o RD a copia para o funil Pós-Venda: cadastro (VIOS e financeiro), Inclusão no fluxo de faturamento, Boas-Vindas, Kick-Off, Execução, Feedback, Concluído. Passado o faturamento, rateio e repasses ficam no SIOE.",
  },
  contratosAnterioresSioe: {
    titulo: "Contratos anteriores no SIOE",
    texto:
      "Cobranças do cliente no SIOE que ficaram com vendas anteriores ou com nenhuma venda do RD, com o rateio e o 1º vencimento de cada uma. Não entram nos honorários desta indicação.",
  },
  pastasSharepoint: {
    titulo: "Pastas no SharePoint",
    texto:
      "Pastas lidas: a do link do contrato no RD e as achadas pelo nome do cliente em 3. CLIENTES. Documento que não cita o cliente (nome ou CNPJ) é ignorado.",
  },
  servicosNatureza: {
    titulo: "Contencioso × consultivo",
    texto: "Quantos serviços desta área são contencioso, consultivo ou os dois, pela leitura do objeto do contrato.",
  },
  origemPropria: {
    titulo: "Clientes que indicou",
    texto: "Comissões de clientes que esta pessoa (ou a empresa dela) indicou e que viraram indicação ganha. É a comissão pela própria indicação.",
  },
  origemOutros: {
    titulo: "Indicados por outros",
    texto:
      "Comissões de clientes indicados por outra pessoa (ao lado, quem indicou). Acontece quando quem recebe é o captador ou o responsável pelo cliente, e não quem indicou.",
  },
  origemSemIndicacao: {
    titulo: "Sem indicação no período",
    texto:
      "Comissões de clientes que não vieram por indicação ganha no período (clientes antigos, de antes de mar/2025, ou de outra origem), de contrato anterior à indicação ou sem cliente na descrição.",
  },
  composicaoComissoes: {
    titulo: "Do que é feito o total",
    texto:
      "Cada comissão paga do SIOE, pelo cliente que a descrição cita: ligada a uma indicação ganha do período ou o motivo de não estar. Passe o mouse em cada parte para ver o que entra.",
  },
  areaNaoJuridica: {
    titulo: "Departamento administrativo no SIOE",
    texto: "Esta parte do honorário foi lançada no SIOE num departamento administrativo (Facilities, Financeiro, BP…) e não numa área jurídica. O valor é real; só não diz qual área prestou o serviço. Mostramos como veio do SIOE.",
  },
  colaboradorOuParceiro: {
    titulo: "Colaborador ou parceiro",
    texto: "Decidido pelo quadro do escritório (RH e usuários do CRM), não pela conta do SIOE. Alguns parceiros têm pagamentos na conta antiga \"Comissão\", que é interna. No hover do valor: quanto foi pago em cada conta do SIOE.",
  },
  semCobrancaSioe: {
    titulo: "Sem cobrança no SIOE",
    texto: "Cliente ganho, mas o SIOE ainda não tem cobrança deste contrato (recém-assinado, cobrado junto de outro contrato ou cadastro pendente no financeiro).",
  },
  repassesSemFiltro: {
    titulo: "Repasses e os filtros",
    texto:
      "Sem filtro: tudo o que o SIOE tem desde out/2024 e todas as abas da planilha da Tesouraria (desde nov/2025), inclusive clientes que não vieram por indicação. Com algum filtro: só os lançamentos ligados às indicações filtradas.",
  },
} as const satisfies Record<string, Dica>;

export type ChaveAjuda = keyof typeof AJUDA;

/** Partes do total de comissões pagas (barra do topo da aba Repasses), na mesma ordem e com o mesmo nome. */
export const AJUDA_MOTIVO: Record<string, Dica> = {
  ligado: {
    titulo: "Ligadas a indicações ganhas",
    texto: "A descrição cita um cliente que veio por indicação ganha no período, com vencimento a partir da indicação. É o valor de Repasses pagos no topo da tela.",
  },
  "cliente-sem-indicacao": {
    titulo: "Clientes sem indicação no período",
    texto:
      "A descrição cita um cliente que não veio por indicação no período: cliente antigo da casa (o RD só tem negócios desde mar/2025) ou de outra origem. Ex.: Gold Land/Suguita, MMP, Adhemar, Linoplast.",
  },
  "sem-cliente": {
    titulo: "Descrição sem cliente",
    texto: "O lançamento só diz 'COMISSÃO' (ou está em branco): não dá para saber de qual cliente é a comissão.",
  },
  "antes-da-indicacao": {
    titulo: "Contrato anterior à indicação",
    texto: "O cliente foi indicado, mas a comissão vence antes da data da indicação: é de um contrato que ele já tinha.",
  },
  "indicacao-nao-ganha": {
    titulo: "Indicação não ganha",
    texto: "O cliente citado tem indicação no período, mas o negócio não foi ganho (perdido ou ainda em andamento).",
  },
};

/** O que cada sistema entrega para a tela (pílulas de fontes no topo). */
export const AJUDA_FONTES: Record<string, Dica> = {
  rd: { titulo: "RD Station CRM", texto: "Quem indicou (Tipo de Lead, Indicação e Nome da Indicação), data e situação do negócio. Rateio e objeto do RD aparecem só para comparar." },
  sharepoint: { titulo: "SharePoint", texto: "Contratos, aditivos, alterações, propostas assinadas e recibos na pasta do cliente. O serviço contratado é lido no objeto do contrato." },
  d4sign: { titulo: "D4Sign", texto: "Confirma se o contrato foi assinado (Finalizado) e quando; mostra os que ficaram aguardando ou foram cancelados." },
  sioe: {
    titulo: "SIOE",
    texto:
      "Financeiro: honorários faturados e recebidos de cada contrato, rateio por área e comissões pagas a parceiros e colaboradores (filtradas pela descrição: folha, reembolso e outras despesas lançadas nas contas de comissão ficam fora).",
  },
  vios: { titulo: "VIOS", texto: "Pastas e processos abertos para o cliente depois da indicação." },
  tesouraria: { titulo: "Planilha de comissões da Tesouraria", texto: "Controle de Comissões: captador de cada cliente, percentual combinado e termos pendentes." },
};

export const AJUDA_TIPO_INDICACAO: Record<string, Dica> = {
  Colaborador: {
    titulo: "Colaborador",
    texto: "Alguém do escritório indicou (campo Indicação do RD). Quando o RD traz só o nome, ele foi reconhecido no quadro de colaboradores.",
  },
  "Ex-colaborador": {
    titulo: "Ex-colaborador",
    texto:
      "Indicou como colaborador (ou parceiro), mas hoje está desligado do escritório pelo quadro do RH (ORQESTRAI), que tem a data de saída. Separado para não misturar com quem ainda está na casa; o tipo original do RD aparece no detalhe.",
  },
  "Outros parceiros": {
    titulo: "Outros parceiros",
    texto: "Parceiro de fora do escritório que não é consultor, contador, cliente nem fundo (campo Indicação do RD).",
  },
  Consultor: { titulo: "Consultor", texto: "Consultor ou consultoria que indicou o cliente (campo Indicação do RD)." },
  Contador: { titulo: "Contador", texto: "Contador ou escritório de contabilidade que indicou o cliente (campo Indicação do RD)." },
  Cliente: { titulo: "Cliente", texto: "Um cliente do escritório indicou outro (campo Indicação do RD)." },
  Fundo: { titulo: "Fundo", texto: "Um fundo indicou o cliente (campo Indicação do RD)." },
  Sindicatos: { titulo: "Sindicato", texto: "Um sindicato indicou o cliente (campo Indicação do RD)." },
  "Conselhos profissionais": { titulo: "Conselho profissional", texto: "Um conselho profissional indicou o cliente (campo Indicação do RD)." },
  "(sem tipo)": {
    titulo: "Sem tipo",
    texto: "Marcado como indicação no RD, mas sem o tipo: o campo Indicação está vazio ou tem só um nome que não é de colaborador do quadro.",
  },
  "(sem tipo no RD)": {
    titulo: "Sem tipo no RD",
    texto: "Negócio antigo, sem Tipo de Lead, com um nome no campo Indicação que não é tipo de indicação nem colaborador do quadro.",
  },
};

export const AJUDA_STATUS: Record<"Ganho" | "Em andamento" | "Perdido", Dica> = {
  Ganho: { titulo: "Ganho", texto: "Negócio marcado como ganho (venda fechada) no RD na data dos dados." },
  "Em andamento": {
    titulo: "Em andamento",
    texto: "Negócio de venda ainda aberto no RD na data dos dados: nem ganho nem perdido. Negócios do funil de pós-venda (Boas-Vindas, Faturamento, Kick-Off…) não entram: são a mesma venda já ganha.",
  },
  Perdido: { titulo: "Perdido", texto: "Negócio marcado como perdido no RD." },
};

export const AJUDA_ASSINATURA: Record<"Assinado" | "Não confirmado" | "Aguardando" | "Cancelado", Dica> = {
  Assinado: {
    titulo: "Assinado",
    texto:
      "D4Sign com documento Finalizado do cliente, datado até 60 dias do contrato achado no SharePoint; ou o próprio arquivo traz assinatura eletrônica (D4Sign, DocuSign, Clicksign) ou 'assinado' no nome do arquivo ou da pasta.",
  },
  "Não confirmado": {
    titulo: "Assinatura não confirmada",
    texto: "Sem Finalizado no D4Sign e sem sinal de assinatura no arquivo do SharePoint. Pode ter sido assinado em papel ou por outro meio: conferir.",
  },
  Aguardando: {
    titulo: "Aguardando assinatura",
    texto: "O D4Sign tem o documento do cliente em 'Aguardando Assinaturas' e não achamos versão assinada (nem Finalizado, nem arquivo assinado).",
  },
  Cancelado: {
    titulo: "Cancelado no D4Sign",
    texto: "O envio do documento do cliente no D4Sign foi cancelado e não achamos versão assinada (nem Finalizado, nem arquivo assinado).",
  },
};

export const AJUDA_INSTRUMENTO: Record<string, Dica> = {
  "Contrato novo": { titulo: "Contrato novo", texto: "Contrato próprio desta venda; a pasta do cliente no SharePoint não tinha contrato anterior." },
  "Contrato novo (cliente já tinha contrato)": {
    titulo: "Contrato novo de cliente da casa",
    texto:
      "Contrato separado para esta venda, de cliente que já tinha contrato na pasta do SharePoint. Os honorários contam só as cobranças deste contrato novo.",
  },
  Aditivo: {
    titulo: "Aditivo",
    texto: "A venda foi formalizada por aditivo a um contrato que o cliente já tinha. Serviço e objeto mostrados são os do aditivo.",
  },
  "Alteração": {
    titulo: "Alteração",
    texto: "A venda foi formalizada por alteração de um contrato que o cliente já tinha. Serviço e objeto mostrados são os da alteração.",
  },
  "Proposta assinada (vale como contrato)": {
    titulo: "Proposta assinada",
    texto: "Não achamos contrato: o documento da venda é a proposta aceita pelo cliente, que vale como contrato.",
  },
  "Recibo (serviço avulso)": { titulo: "Recibo", texto: "Serviço avulso (ex.: uma consulta) cobrado por recibo, sem contrato." },
};

export const AJUDA_NATUREZA: Record<string, Dica> = {
  Contencioso: {
    titulo: "Contencioso",
    texto: "O objeto do contrato prevê atuação em processos: ações, defesas, recuperação judicial, arbitragem. Classificação feita na leitura do contrato.",
  },
  Consultivo: {
    titulo: "Consultivo",
    texto: "O objeto do contrato prevê assessoria sem processo: pareceres, contratos, consultoria, reestruturação societária. Classificação feita na leitura do contrato.",
  },
  "Contencioso + Consultivo": {
    titulo: "Contencioso + Consultivo",
    texto: "O objeto do contrato prevê as duas coisas: atuação em processos e assessoria.",
  },
};

export const AJUDA_PENDENCIA: Record<string, Dica> = {
  Assinatura: {
    titulo: "Assinatura",
    texto:
      "Não dá para confirmar a assinatura do documento da venda: sem Finalizado no D4Sign nem sinal no arquivo, D4Sign aguardando ou cancelado, ou o arquivo é minuta ou proposta sem assinatura.",
  },
  "Contrato não achado": {
    titulo: "Contrato não achado",
    texto: "Nenhum contrato, aditivo, proposta assinada ou recibo do cliente nas pastas do SharePoint, pasta que não abriu, ou contrato ainda não lido.",
  },
  "Comissão × pagamento": {
    titulo: "Comissão × pagamento do cliente",
    texto:
      "Comissões pagas sem nenhum pagamento do cliente no mesmo período, ou acima de 30% do que ele pagou (pela data do pagamento). Pode ser cliente inadimplente, comissão adiantada ou comissão de outro cliente com nome parecido.",
  },
  "Sem cobrança no SIOE": {
    titulo: "Sem cobrança no SIOE",
    texto:
      "O SIOE não tem cobrança do contrato e o pós-venda já passou do faturamento (Boas-Vindas em diante), ou está parado em Inclusão no fluxo de faturamento há mais de 60 dias. No cadastro ou recém-chegado ao faturamento, é normal.",
  },
  "Pós-venda": {
    titulo: "Pós-venda",
    texto:
      "Venda ganha cuja cópia no Pós-Venda foi encerrada como perdida (venda desfeita?), ou venda desmarcada no RD para completar os campos depois de já ter ido ao pós-venda (conta como ganha).",
  },
  "Objeto RD × contrato": {
    titulo: "Objeto RD × contrato",
    texto: "O serviço que o RD descreve (objeto, rateio ou proposta) é diferente do contrato assinado. Vale o contrato.",
  },
  "Contrato × SIOE": {
    titulo: "Contrato × SIOE",
    texto:
      "As áreas do contrato não batem com as faturadas no SIOE (ex.: cobrança em Facilities ou em área que o contrato não cita), ou o SIOE ainda não tem cobrança.",
  },
  "Documento escaneado": {
    titulo: "Documento escaneado",
    texto: "O PDF é imagem, sem texto para ler: objeto e assinatura precisam ser conferidos à mão.",
  },
  "Link do RD": {
    titulo: "Link do RD",
    texto: "O link do contrato no RD aponta para a pasta geral ou não abre, ou o arquivo achado parece ser de outro cliente (e foi ignorado).",
  },
  Outras: {
    titulo: "Outras",
    texto: "Outros pontos da leitura: data do documento duvidosa, só recibo, área ambígua, arquivo é minuta, contratante diferente etc.",
  },
};

/** Dicas da aba "Revisar quem indica" (gestores de área corrigem quem indicou). */
export const AJUDA_REVISAO = {
  nome: {
    titulo: "Nome e sobrenome",
    texto:
      "Nome e sobrenome de quem indicou, sem abreviar (ex.: Rafael Sampaio). A primeira letra de cada palavra vira maiúscula sozinha; números e símbolos não entram. Enquanto digita, aparecem nomes já usados: escolha um para não criar a mesma pessoa duas vezes.",
  },
  nomesParecidos: {
    titulo: "Nomes parecidos",
    texto:
      "Nomes parecidos com o de hoje que já existem: o que outro gestor escreveu, o nome completo no quadro do RH ou outra grafia no RD. Clique para usar. Se for a mesma pessoa, ela fica com um nome só.",
  },
  tipo: {
    titulo: "Tipo",
    texto:
      "Colaborador: trabalha hoje no escritório. Ex-colaborador: já trabalhou. Cliente: cliente que indicou outro. Contador, Consultor e Fundo: o parceiro é desse tipo. Outros parceiros: advogados, bancos e demais.",
  },
  organizacao: {
    titulo: "Empresa, escritório ou fundo",
    texto:
      "Onde a pessoa trabalha: o escritório de contabilidade, o fundo ou gestora, a consultoria ou a empresa. Fica sempre em maiúsculas. Ajuda a juntar indicações da mesma casa. Se souber só a empresa, marque a opção ao lado do nome.",
  },
  soEmpresa: {
    titulo: "Só sei a empresa",
    texto: "Marque quando a indicação veio de uma empresa e você não sabe quem foi a pessoa. Aí o nome fica em branco e a empresa passa a ser obrigatória.",
  },
  sugestoes: {
    titulo: "O que os outros gestores salvaram",
    texto:
      "Revisões dos outros gestores para a mesma pessoa, atualizadas na hora. Se concordar, clique em Usar esta: copia para o seu formulário, e aí é só salvar. Quando os gestores escrevem diferente, a pessoa fica como divergente.",
  },
  parecidos: {
    titulo: "Pode ser a mesma pessoa",
    texto:
      "Nomes parecidos na lista (mesmo nome com tipo diferente, um nome dentro do outro ou duas palavras iguais). Se for a mesma pessoa, salve as duas com o mesmo nome e tipo, e elas viram uma só.",
  },
  leads: {
    titulo: "Leads desta pessoa",
    texto: "Negócios do RD em que ela aparece como quem indicou, com a situação e as áreas. Clique para abrir o detalhe; o ícone abre o negócio no RD.",
  },
  situacao: {
    titulo: "Situação da revisão",
    texto:
      "Falta revisar: nenhum gestor salvou ainda. Revisada: todos os que salvaram escreveram igual. Divergente: gestores escreveram nome ou tipo diferente. Do quadro do RH: colaborador reconhecido pelo RH, o nome já vem de lá.",
  },
  fila: {
    titulo: "Fila do responsável",
    texto:
      "Cada lead é do sócio da área da equipe de quem pediu no RD (Solicitante); se foi um sócio, de quem cadastrou (Cadastro realizado por). Ex.: Lavínia ou Ligia → Leonardo Loureiro. Abre na sua fila.",
  },
  aoVivo: {
    titulo: "Ao vivo",
    texto: "Quando outro gestor salva, a revisão dele aparece aqui sem precisar recarregar a página.",
  },
} as const satisfies Record<string, Dica>;
