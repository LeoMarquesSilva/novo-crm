/**
 * Relatório de indicações (tela /crm/indicacoes): tipos do dado publicado pelo script
 * `relatorio-indicacoes` (tabelas `relatorio_indicacoes*`) e os somatórios da tela. Funções puras.
 *
 * Fontes de cada campo: quem indicou = RD; serviço/objeto = contrato assinado no SharePoint;
 * assinatura = D4Sign; rateio, honorários e comissões pagas = SIOE; captador e % = planilha
 * "Controle de Comissões" da Tesouraria. O RD aparece só como comparação (divergências).
 */

export type IndicacaoStatus = "Ganho" | "Perdido" | "Em andamento";

/** Quem revisa o lead: a equipe, o sócio de área dela e de onde isso veio ("Solicitado por Ligia Gilberti Lopes (Reestruturação)"). */
export type ResponsavelLead = { equipe: string; lider: string; motivo: string };

export type DocumentoRef = { nome: string; tipo: string; data: string | null; url: string | null };

export type RepasseFavorecido = { nome: string; tipo: string; valor: number };
export type RepasseCaptador = { captador: string; percentual: number | null; comissao: number; meses: number };

export type IndicacaoRelatorio = {
  dealId: string;
  /** `tipoRd`: tipo original do RD quando a tela reclassifica (ex.: Colaborador → Ex-colaborador). */
  indicador: { nome: string; tipo: string; tipoRd?: string; /** Grafia original no RD quando foi unificada ("Ricardo Ungaru"). */ grafiaRd?: string };
  cliente: string;
  grupo: string | null;
  dataIndicacao: string;
  status: IndicacaoStatus;
  origemRd: string;
  servicos: string[];
  fonteServico: string | null;
  natureza: string | null;
  instrumento: string | null;
  resumoObjeto: string | null;
  assinatura: string | null;
  documento: DocumentoRef | null;
  mudancasDepois: string | null;
  aditivosDepois: DocumentoRef[];
  contratosAnterioresPasta: DocumentoRef[];
  contratosAnterioresSioe: string | null;
  rateioSioe: string | null;
  /**
   * Cópia da venda no funil de pós-venda do RD (Boas-Vindas, Kick-Off, cadastro, faturamento, execução).
   * `undefined` em cargas antigas; `null` quando a cópia não foi achada.
   */
  posVenda?: {
    etapa: string;
    situacao: "Em andamento" | "Perdido";
    /** Data em que a cópia foi criada (= quando a venda foi marcada como vendida). */
    desde: string;
    /** Posição da etapa no funil "Pós-Venda (Onboarding do Cliente)" do RD (1 = Aguardando Cadastro) e total de etapas. */
    passo?: number;
    total?: number;
    /** Já passou de "Inclusão no fluxo de faturamento" (o financeiro já devia ter cadastrado rateio e repasses no SIOE). */
    passouFinanceiro?: boolean;
  } | null;
  /** Marcada como vendida para duplicar ao pós-venda e desmarcada para completar os campos (ex.: Gocil); conta como ganha. */
  vendaDesmarcada?: boolean;
  rateioRd: string | null;
  inicioCobranca: string | null;
  modalidade: string | null;
  /** Honorários pagos das cobranças do CONTRATO desta indicação (desde a indicação). */
  recebido: number;
  abertoVencido: number;
  /**
   * Tudo o que o CLIENTE (grupo) pagou na janela da indicação, pela data do pagamento: do início dela até a próxima
   * venda ganha do mesmo cliente. Mesma janela das comissões; é a base para comparar com `repasses.pagoCliente`.
   */
  recebidoCliente?: number;
  abertoVencidoCliente?: number;
  recebidoPorArea: { area: string; valor: number }[];
  pastasVios: { area: string; n: number }[];
  repasses: {
    /** Repasse do CONTRATO: comissões do cliente × (recebido ÷ recebidoCliente), comparável a `recebido`. */
    pago: number;
    aberto: number;
    /** Comissões do SIOE que citam o cliente na janela da indicação (comissão de vários clientes já dividida). */
    pagoCliente?: number;
    abertoCliente?: number;
    /** Parte do contrato no que o cliente pagou na janela (0 a 1). */
    parteContrato?: number | null;
    termoPendente: boolean;
    favorecidos: RepasseFavorecido[];
    captadores: RepasseCaptador[];
  } | null;
  divergencias: { rateioRdSioe: string | null; objetoRdContrato: string | null; contratoSioe: string | null } | null;
  pendencias: string[];
  areasAnaliseRd: string[];
  captadorRd: string | null;
  solicitanteRd: string | null;
  /** "Cadastro realizado por" do RD (e-mail ou nome); undefined em cargas antes de 07/12/2026. */
  cadastradoPorRd?: string | null;
  /** Sócio de área que revisa este lead (calculado no servidor, `responsaveis.ts`); null = sem responsável. */
  responsavel?: ResponsavelLead | null;
  linkRd: string;
  pastasSharepoint: string[];
  /** Preenchido no servidor a partir das logos do ICP. */
  logoUrl?: string | null;
};

export type RepasseRelatorio = {
  fonte: "sioe" | "planilha_tesouraria";
  favorecido: string;
  tipo: string | null;
  cliente: string | null;
  dealId: string | null;
  valor: number;
  data: string | null;
  situacao: string | null;
  indicador: string | null;
  grupo: string | null;
  percentual: number | null;
  observacao: string | null;
  /** Conta do SIOE em que foi lançado (COMISSÕES PARCEIROS, BÔNUS…); null na planilha. */
  conta: string | null;
  /** Outro título com o mesmo favorecido, valor, vencimento e descrição: conferir no SIOE se não foi lançado em dobro. */
  possivelDobro: boolean;
  /** Só SIOE: ligada a indicação ganha ou o motivo de não estar (null na planilha e em cargas antigas). */
  motivo: MotivoRepasse | null;
  /** Parte de uma comissão que citava vários clientes (dividida pelo valor da descrição ou pelo que cada um pagou). */
  parte?: { n: number; de: number; valorTotal: number; criterio: string } | null;
};

/** Uma checagem da auditoria automática da carga (relatorio-indicacoes/audita.cjs). */
export type ChecagemAuditoria = {
  grupo: string;
  nome: string;
  ok: boolean;
  /** Checagem de cálculo: se falhar, a carga nem é publicada. As outras apontam dados a conferir nas fontes. */
  critica: boolean;
  detalhe: string;
  exemplos: string[];
};

export type CargaRelatorio = {
  geradoEm: string;
  carregadoEm: string;
  periodoInicio: string;
  periodoFim: string;
  /** null em cargas publicadas antes da auditoria. */
  auditoria: { geradoEm: string; checks: ChecagemAuditoria[] } | null;
};

/** Foto de cada pessoa citada na tela (quem indicou, captador, quem recebeu comissão), pelo nome exibido. */
/**
 * Quem é a pessoa, pelo quadro do escritório (ORQESTRAI + usuários do CRM). `colaborador` = está ou esteve no quadro;
 * `ativo` = false para quem foi desligado (`desligadoEm` = data de saída no RH, quando houver).
 */
export type PessoaTela = { foto: string | null; colaborador: boolean; nomeCompleto: string | null; ativo: boolean; desligadoEm: string | null };

export type RelatorioIndicacoes = {
  carga: CargaRelatorio;
  indicacoes: IndicacaoRelatorio[];
  repasses: RepasseRelatorio[];
  pessoas: Record<string, PessoaTela>;
  /** Logo (do ICP) de cada cliente citado nos repasses, pelo nome como aparece em `clientesDaDescricao`. */
  logosClientes: Record<string, string>;
  /** Foto de cada sócio de área (nome em `LIDERES`), para a fila da revisão; sem foto, fica de fora. */
  fotosLideres?: Record<string, string>;
};

/* ------------------------------------------------------------------ helpers */

/**
 * Grupos de cadastro que não são o cliente: a carteira junta os prospects num "Grupo prospect" (42 leads
 * de 42 empresas diferentes em 07/12/2026). Com eles, a tela usa o nome do negócio no RD.
 */
const GRUPOS_GENERICOS = new Set(["prospect", "prospects", "lead", "leads", "sem grupo", "a definir"]);

/** Grupo econômico sem "Grupo ", ou null quando não há grupo de verdade. */
export function grupoDoCliente(grupo: string | null | undefined): string | null {
  const g = grupo?.replace(/^grupo\s+/i, "").trim();
  if (!g) return null;
  return GRUPOS_GENERICOS.has(g.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()) ? null : g;
}

/** Nome que a tela mostra: o grupo econômico sem "Grupo ", ou o nome do negócio no RD. */
export function nomeDoCliente(row: Pick<IndicacaoRelatorio, "grupo" | "cliente">): string {
  return grupoDoCliente(row.grupo) ?? row.cliente.trim();
}

/** "Cível · Contencioso + Consultivo" → área e natureza. */
export function partesDoServico(servico: string): { area: string; natureza: string | null } {
  const [area, natureza] = servico.split(" · ");
  return { area: area.trim(), natureza: natureza?.trim() || null };
}

/** Ganhas ÷ encerradas (ganhas + perdidas); null quando nada foi encerrado. */
export function conversao(ganhas: number, perdidas: number): number | null {
  const encerradas = ganhas + perdidas;
  return encerradas > 0 ? ganhas / encerradas : null;
}

export function anoDe(iso: string): string {
  return iso.slice(0, 4);
}

/* ---------------------------------------------------------------- somatórios */

export type ResumoGeral = {
  indicacoes: number;
  ganhas: number;
  perdidas: number;
  emAndamento: number;
  conversao: number | null;
  indicadores: number;
  recebido: number;
  abertoVencido: number;
  repassesPagos: number;
  clientesComPendencia: number;
};

export function resumoGeral(rows: IndicacaoRelatorio[]): ResumoGeral {
  const ganhas = rows.filter((r) => r.status === "Ganho");
  const perdidas = rows.filter((r) => r.status === "Perdido").length;
  return {
    indicacoes: rows.length,
    ganhas: ganhas.length,
    perdidas,
    emAndamento: rows.filter((r) => r.status === "Em andamento").length,
    conversao: conversao(ganhas.length, perdidas),
    indicadores: new Set(rows.map((r) => `${r.indicador.nome}\u0000${r.indicador.tipo}`)).size,
    recebido: soma(ganhas, (r) => r.recebido),
    abertoVencido: soma(ganhas, (r) => r.abertoVencido),
    repassesPagos: soma(ganhas, (r) => r.repasses?.pago ?? 0),
    clientesComPendencia: ganhas.filter((r) => r.pendencias.length > 0).length,
  };
}

export type ClienteDoIndicador = { dealId: string; nome: string; logoUrl: string | null; recebido: number };
/** Indicação que ainda não virou cliente: perdida ou em andamento no RD. */
export type LeadDoIndicador = { dealId: string; nome: string; logoUrl: string | null; status: "Perdido" | "Em andamento"; data: string };

export type ResumoIndicador = {
  chave: string;
  nome: string;
  tipo: string;
  indicacoes: number;
  ganhas: number;
  perdidas: number;
  emAndamento: number;
  conversao: number | null;
  recebido: number;
  repassesPagos: number;
  clientes: ClienteDoIndicador[];
  /** Perdidas e em andamento, as em andamento primeiro e as mais recentes antes. */
  leads: LeadDoIndicador[];
  areas: string[];
};

export function resumoPorIndicador(rows: IndicacaoRelatorio[]): ResumoIndicador[] {
  const mapa = new Map<string, ResumoIndicador & { areasMap: Map<string, number> }>();
  for (const r of rows) {
    const chave = `${r.indicador.nome}\u0000${r.indicador.tipo}`;
    const atual =
      mapa.get(chave) ??
      {
        chave,
        nome: r.indicador.nome,
        tipo: r.indicador.tipo,
        indicacoes: 0,
        ganhas: 0,
        perdidas: 0,
        emAndamento: 0,
        conversao: null,
        recebido: 0,
        repassesPagos: 0,
        clientes: [],
        leads: [],
        areas: [],
        areasMap: new Map<string, number>(),
      };
    atual.indicacoes += 1;
    if (r.status === "Ganho") {
      atual.ganhas += 1;
      atual.recebido += r.recebido;
      atual.repassesPagos += r.repasses?.pago ?? 0;
      atual.clientes.push({ dealId: r.dealId, nome: nomeDoCliente(r), logoUrl: r.logoUrl ?? null, recebido: r.recebido });
      for (const s of r.servicos) {
        const { area } = partesDoServico(s);
        atual.areasMap.set(area, (atual.areasMap.get(area) ?? 0) + 1);
      }
    } else {
      if (r.status === "Perdido") atual.perdidas += 1;
      else atual.emAndamento += 1;
      atual.leads.push({ dealId: r.dealId, nome: nomeDoCliente(r), logoUrl: r.logoUrl ?? null, status: r.status === "Perdido" ? "Perdido" : "Em andamento", data: r.dataIndicacao });
    }
    mapa.set(chave, atual);
  }
  return [...mapa.values()]
    .map(({ areasMap, ...resto }) => ({
      ...resto,
      conversao: conversao(resto.ganhas, resto.perdidas),
      clientes: [...resto.clientes].sort((a, b) => b.recebido - a.recebido),
      leads: [...resto.leads].sort((a, b) => Number(a.status === "Perdido") - Number(b.status === "Perdido") || b.data.localeCompare(a.data)),
      areas: [...areasMap].sort((a, b) => b[1] - a[1]).map(([area]) => area),
    }))
    .sort((a, b) => b.recebido - a.recebido || b.ganhas - a.ganhas || b.indicacoes - a.indicacoes || a.nome.localeCompare(b.nome, "pt-BR"));
}

export type ResumoTipo = {
  tipo: string;
  indicadores: number;
  indicacoes: number;
  ganhas: number;
  perdidas: number;
  conversao: number | null;
  recebido: number;
  repassesPagos: number;
};

export function resumoPorTipo(rows: IndicacaoRelatorio[]): ResumoTipo[] {
  const mapa = new Map<string, ResumoTipo & { nomes: Set<string> }>();
  for (const r of rows) {
    const t = r.indicador.tipo;
    const atual =
      mapa.get(t) ?? { tipo: t, indicadores: 0, indicacoes: 0, ganhas: 0, perdidas: 0, conversao: null, recebido: 0, repassesPagos: 0, nomes: new Set<string>() };
    atual.nomes.add(r.indicador.nome);
    atual.indicacoes += 1;
    if (r.status === "Ganho") {
      atual.ganhas += 1;
      atual.recebido += r.recebido;
      atual.repassesPagos += r.repasses?.pago ?? 0;
    } else if (r.status === "Perdido") atual.perdidas += 1;
    mapa.set(t, atual);
  }
  return [...mapa.values()]
    .map(({ nomes, ...resto }) => ({ ...resto, indicadores: nomes.size, conversao: conversao(resto.ganhas, resto.perdidas) }))
    .sort((a, b) => b.indicacoes - a.indicacoes);
}

export type ResumoArea = {
  area: string;
  contratos: number;
  naturezas: { natureza: string; contratos: number }[];
  recebido: number;
  porTipoIndicacao: { tipo: string; contratos: number }[];
};

/** Serviços dos contratos ganhos: um contrato com 3 áreas conta nas 3. Receita = rateio do SIOE por área. */
export function resumoPorArea(rows: IndicacaoRelatorio[]): ResumoArea[] {
  const mapa = new Map<string, { contratos: number; naturezas: Map<string, number>; recebido: number; tipos: Map<string, number> }>();
  const pega = (area: string) => {
    const atual = mapa.get(area) ?? { contratos: 0, naturezas: new Map(), recebido: 0, tipos: new Map() };
    mapa.set(area, atual);
    return atual;
  };
  for (const r of rows) {
    if (r.status !== "Ganho") continue;
    const vistas = new Set<string>();
    for (const s of r.servicos) {
      const { area, natureza } = partesDoServico(s);
      const atual = pega(area);
      if (!vistas.has(area)) {
        atual.contratos += 1;
        atual.tipos.set(r.indicador.tipo, (atual.tipos.get(r.indicador.tipo) ?? 0) + 1);
        vistas.add(area);
      }
      if (natureza) atual.naturezas.set(natureza, (atual.naturezas.get(natureza) ?? 0) + 1);
    }
    for (const { area, valor } of r.recebidoPorArea) pega(area).recebido += valor;
  }
  return [...mapa]
    .filter(([, v]) => v.contratos > 0)
    .map(([area, v]) => ({
      area,
      contratos: v.contratos,
      recebido: v.recebido,
      naturezas: [...v.naturezas].map(([natureza, contratos]) => ({ natureza, contratos })).sort((a, b) => b.contratos - a.contratos),
      porTipoIndicacao: [...v.tipos].map(([tipo, contratos]) => ({ tipo, contratos })).sort((a, b) => b.contratos - a.contratos),
    }))
    .sort((a, b) => b.contratos - a.contratos);
}

export type ResumoFavorecido = {
  favorecido: string;
  /** Está no quadro do escritório (ORQESTRAI/usuários do CRM). */
  colaborador: boolean;
  /** Quanto foi pago em cada conta do SIOE (comissão de parceiro × interna). */
  porConta: { conta: string; pago: number }[];
  pago: number;
  aberto: number;
  lancamentos: number;
  clientes: string[];
  indicadores: string[];
  /** Lançamentos marcados como possível dobro no SIOE (já somados em `pago`/`aberto`). */
  dobro: { lancamentos: number; valor: number };
  /**
   * De onde vieram os clientes das comissões desta pessoa (valores pagos): indicações ganhas dela mesma,
   * indicações ganhas de outra pessoa (ex.: captador que recebe pela indicação de um parceiro) ou sem indicação no período.
   */
  origem: {
    proprias: { pago: number; clientes: ClienteDoRepasse[] };
    deOutros: { pago: number; clientes: ClienteDoRepasse[] };
    semIndicacao: { pago: number; clientes: string[]; semClientePago: number };
  };
};

/** Cliente de uma comissão ligada a uma indicação ganha, com quem indicou e quanto foi pago. */
export type ClienteDoRepasse = { nome: string; dealId: string; indicador: string | null; pago: number };

/**
 * Por que a comissão ficou (ou não) com uma indicação ganha. Vem do gerador (`report.cjs`):
 * ligado; cliente sem indicação no período (cliente antigo ou de outra origem); descrição sem cliente;
 * contrato anterior à indicação; indicação do cliente não ganha.
 */
export type MotivoRepasse = "ligado" | "cliente-sem-indicacao" | "sem-cliente" | "antes-da-indicacao" | "indicacao-nao-ganha";

/**
 * Comissões pagas no SIOE por quem recebeu. Uma linha por pessoa/empresa.
 * Colaborador ou parceiro é decidido pelo QUADRO do escritório (`ehColaborador`), não pela conta do SIOE:
 * a P2 Mr Adm (empresa do consultor Pivato) tem pagamentos lançados no plano antigo "Comissão", que é interno.
 * A conta usada no SIOE fica em `porConta` para o tooltip.
 */
/**
 * Mesma pessoa? Nome igual (sem acento/caixa), um nome contido no outro (2+ palavras: "Wagner Armani" ×
 * "Wagner José Penereiro Armani") ou o apelido entre parênteses do favorecido ("P2 Mr Adm (Pivato)" × "Antonio Pivato").
 */
export function mesmaPessoa(a: string | null | undefined, b: string | null | undefined): boolean {
  const palavras = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((p) => p.length > 2 && !["dos", "das"].includes(p));
  if (!a || !b) return false;
  const pa = palavras(a), pb = palavras(b);
  if (pa.join(" ") === pb.join(" ")) return true;
  const [menor, maior] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  if (menor.length >= 2 && menor.every((p) => maior.includes(p))) return true;
  const apelido = (s: string) => /\(([^)]+)\)\s*$/.exec(s)?.[1];
  const ap = apelido(a) ?? apelido(b);
  const outro = apelido(a) ? pb : pa;
  return Boolean(ap && palavras(ap).length > 0 && palavras(ap).every((p) => outro.includes(p)));
}

/** Total pago das comissões do SIOE por motivo (ligada a indicação ganha ou por que não), na ordem da tela. */
export function composicaoDosRepasses(repasses: RepasseRelatorio[]): { motivo: MotivoRepasse; pago: number; lancamentos: number }[] {
  const ordem: MotivoRepasse[] = ["ligado", "cliente-sem-indicacao", "sem-cliente", "antes-da-indicacao", "indicacao-nao-ganha"];
  const soma = new Map<MotivoRepasse, { pago: number; lancamentos: number }>();
  for (const r of repasses) {
    if (r.fonte !== "sioe" || r.situacao !== "PAGO") continue;
    const m: MotivoRepasse = r.motivo ?? (r.dealId ? "ligado" : "cliente-sem-indicacao");
    const atual = soma.get(m) ?? { pago: 0, lancamentos: 0 };
    atual.pago += r.valor;
    atual.lancamentos += 1;
    soma.set(m, atual);
  }
  return ordem.filter((m) => soma.has(m)).map((m) => ({ motivo: m, ...soma.get(m)! }));
}

export function repassesPorFavorecido(
  repasses: RepasseRelatorio[],
  ehColaborador: (nome: string) => boolean = () => false,
  ehAMesmaPessoa: (favorecido: string, indicador: string) => boolean = mesmaPessoa,
): ResumoFavorecido[] {
  type Interno = ResumoFavorecido & { cli: Set<string>; ind: Set<string>; contas: Map<string, number>; porDeal: Map<string, ClienteDoRepasse & { proprio: boolean }>; soltos: Set<string> };
  const mapa = new Map<string, Interno>();
  for (const r of repasses) {
    if (r.fonte !== "sioe") continue;
    const atual: Interno =
      mapa.get(r.favorecido) ??
      {
        favorecido: r.favorecido,
        colaborador: ehColaborador(r.favorecido),
        pago: 0,
        aberto: 0,
        lancamentos: 0,
        clientes: [],
        indicadores: [],
        porConta: [],
        dobro: { lancamentos: 0, valor: 0 },
        origem: { proprias: { pago: 0, clientes: [] }, deOutros: { pago: 0, clientes: [] }, semIndicacao: { pago: 0, clientes: [], semClientePago: 0 } },
        cli: new Set<string>(),
        ind: new Set<string>(),
        contas: new Map<string, number>(),
        porDeal: new Map(),
        soltos: new Set<string>(),
      };
    // Origem do cliente desta comissão: indicação ganha da própria pessoa, de outra pessoa ou sem indicação.
    const pago = r.situacao === "PAGO" ? r.valor : 0;
    if (r.dealId) {
      const proprio = Boolean(r.indicador && ehAMesmaPessoa(r.favorecido, r.indicador));
      const c = atual.porDeal.get(r.dealId) ?? { nome: (r.grupo ?? r.cliente ?? "").replace(/^grupo\s+/i, "").trim(), dealId: r.dealId, indicador: r.indicador, pago: 0, proprio };
      c.pago += pago;
      atual.porDeal.set(r.dealId, c);
      if (proprio) atual.origem.proprias.pago += pago;
      else atual.origem.deOutros.pago += pago;
    } else {
      atual.origem.semIndicacao.pago += pago;
      const nomes = clientesDaDescricao(r.cliente);
      if (nomes.length === 0) atual.origem.semIndicacao.semClientePago += pago;
      for (const n of nomes) atual.soltos.add(n);
    }
    atual.lancamentos += 1;
    if (r.situacao === "PAGO") {
      atual.pago += r.valor;
      const tipo = r.tipo ?? "";
      const conta = tipo.startsWith("Parceiro") ? "Comissão de parceiro" : tipo.startsWith("Outra conta") ? `Lançada em outra conta (${r.conta ?? "?"})` : "Comissão interna";
      atual.contas.set(conta, (atual.contas.get(conta) ?? 0) + r.valor);
    } else if (r.situacao === "ABERTO") atual.aberto += r.valor;
    if (r.possivelDobro) {
      atual.dobro.lancamentos += 1;
      atual.dobro.valor += r.valor;
    }
    if (r.grupo) atual.cli.add(r.grupo.replace(/^grupo\s+/i, "").trim());
    else for (const c of clientesDaDescricao(r.cliente)) atual.cli.add(c);
    if (r.indicador) atual.ind.add(r.indicador);
    mapa.set(r.favorecido, atual);
  }
  const porValor = (a: { pago: number }, b: { pago: number }) => b.pago - a.pago;
  return [...mapa.values()]
    .map(({ cli, ind, contas, porDeal, soltos, origem, ...resto }) => {
      const deals = [...porDeal.values()];
      const cliente = (c: ClienteDoRepasse): ClienteDoRepasse => ({ nome: c.nome, dealId: c.dealId, indicador: c.indicador, pago: c.pago });
      return {
        ...resto,
        clientes: semRepetidos([...cli]),
        indicadores: [...ind].sort(),
        porConta: [...contas].map(([conta, pago]) => ({ conta, pago })).sort((a, b) => b.pago - a.pago),
        origem: {
          proprias: { pago: origem.proprias.pago, clientes: deals.filter((c) => c.proprio).map(cliente).sort(porValor) },
          deOutros: { pago: origem.deOutros.pago, clientes: deals.filter((c) => !c.proprio).map(cliente).sort(porValor) },
          semIndicacao: { ...origem.semIndicacao, clientes: semRepetidos([...soltos]) },
        },
      };
    })
    .sort((a, b) => b.pago - a.pago);
}

/** Departamentos do SIOE que não são área jurídica: honorário lançado neles não diz quem prestou o serviço. */
export const DEPARTAMENTOS_NAO_JURIDICOS = ["Facilities", "Financeiro", "Comercial", "BP", "Conta Corrente Clientes"] as const;

export function ehAreaJuridica(area: string): boolean {
  return !(DEPARTAMENTOS_NAO_JURIDICOS as readonly string[]).includes(area.trim());
}

/**
 * Clientes citados na descrição de uma comissão do SIOE ("FAVIFER, LATASA", "YHOSEF E MMP",
 * "Referente - Favifer Setembro/24", "CRISTAL & CORES (VALOR ACORDO)"), um por item, sem mês/ano, valor e parênteses.
 * Separa por vírgula; " E " fica junto aqui ("CRISTAL E CORES" é um cliente) e só se separa em `clientesParaTela`,
 * quando o nome inteiro não é um cliente conhecido e as partes são ("YHOSEF E MMP").
 */
export function clientesDaDescricao(texto: string | null | undefined): string[] {
  const limpo = String(texto ?? "")
    .replace(/^\s*referente\s*-\s*/i, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\s*[-/]?\s*\d{2,4}\b/gi, " ")
    .replace(/\b\d{1,2}\s*\/\s*\d{2,4}\b/g, " ")
    .replace(/\b(id|parcela)\s*\d[\d ,]*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!limpo) return [];
  const partes = limpo.split(/\s*[,;]\s*/);
  return semRepetidos(partes.map((p) => p.replace(/^[\s-]+|[\s-]+$/g, "")).filter((p) => p.length >= 2 && /[\p{L}]/u.test(p)));
}

/** Nome de cliente para a tela: maiúsculas viram "Título", siglas curtas (MMP, GVW, 3TM) ficam como estão. */
export function nomeDeClienteLegivel(nome: string): string {
  if (nome !== nome.toUpperCase()) return nome;
  return nome
    .toLowerCase()
    .split(/(\s+)/)
    .map((p, i, todas) => {
      if (/^\s+$/.test(p) || !p) return p;
      if (p.length <= 3 && todas.filter((t) => t.trim()).length <= 2) return p.toUpperCase();
      if (/^(de|da|do|das|dos|e)$/.test(p) && i > 0) return p;
      if (/^(ltda|s\.?a\.?|me|epp|eireli)$/.test(p)) return p.toUpperCase();
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join("");
}

/** `exato`: o nome bateu inteiro com uma indicação (não só pela primeira palavra). */
export type ClienteResolvido = { nome: string; logoUrl: string | null; dealId: string | null; exato: boolean };

const PALAVRAS_GENERICAS_CLIENTE = /\b(grupo|ltda|s ?a|me|epp|eireli|ind|com|industria|comercio|importacao|exportacao|e|de|da|do|das|dos)\b/g;
const chaveCliente = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/&/g, " e ").replace(/[^a-z0-9 ]/g, " ").replace(PALAVRAS_GENERICAS_CLIENTE, " ").replace(/\s+/g, " ").trim();

/**
 * Liga o nome solto de um cliente (descrição da comissão, planilha da Tesouraria) à indicação dele:
 * nome igual (sem "Grupo", forma societária e conectivos) ou, se só uma indicação começa com a mesma palavra
 * (4+ letras), por ela. Prefere a indicação ganha mais recente. Sem indicação, fica o nome legível e a logo do ICP.
 */
export function criarResolverDeClientes(indicacoes: IndicacaoRelatorio[], logos: Record<string, string> = {}): (nome: string) => ClienteResolvido {
  const ordem = [...indicacoes].sort((a, b) => Number(b.status === "Ganho") - Number(a.status === "Ganho") || b.dataIndicacao.localeCompare(a.dataIndicacao));
  const porChave = new Map<string, IndicacaoRelatorio>();
  const porPrimeira = new Map<string, IndicacaoRelatorio | null>();
  for (const r of ordem) {
    for (const n of [nomeDoCliente(r), r.cliente]) {
      const k = chaveCliente(n);
      if (!k) continue;
      if (!porChave.has(k)) porChave.set(k, r);
      const p = k.split(" ")[0];
      if (p.length < 4) continue;
      const atual = porPrimeira.get(p);
      if (atual === undefined) porPrimeira.set(p, r);
      else if (atual && nomeDoCliente(atual) !== nomeDoCliente(r)) porPrimeira.set(p, null);
    }
  }
  return (nome) => {
    const k = chaveCliente(nome);
    const p = k.split(" ")[0] ?? "";
    const exata = porChave.get(k);
    const r = exata ?? (p.length >= 4 ? (porPrimeira.get(p) ?? null) : null);
    if (r) return { nome: nomeDoCliente(r), logoUrl: r.logoUrl ?? logos[nome] ?? null, dealId: r.dealId, exato: Boolean(exata) };
    return { nome: nomeDeClienteLegivel(nome), logoUrl: logos[nome] ?? null, dealId: null, exato: false };
  };
}

/**
 * Clientes para os chips da tela: resolve cada nome; "A E B" que não bate inteiro com uma indicação vira dois
 * quando alguma parte bate ("YHOSEF E MMP"). Sem repetição; os ligados a indicação primeiro, depois por nome.
 */
export function clientesParaTela(nomes: string[], resolver: (nome: string) => ClienteResolvido): ClienteResolvido[] {
  const saida: ClienteResolvido[] = [];
  for (const nome of nomes) {
    const inteiro = resolver(nome);
    const lados = nome.split(/\s+e\s+/i);
    if (!inteiro.exato && lados.length > 1) {
      const partes = lados.map((l) => resolver(l.trim()));
      if (partes.some((x) => x.exato || x.dealId || x.logoUrl)) {
        saida.push(...partes);
        continue;
      }
    }
    saida.push(inteiro);
  }
  return [...new Map(saida.map((c) => [c.dealId ?? c.nome.toLowerCase(), c])).values()].sort(
    (a, b) => Number(Boolean(b.dealId)) - Number(Boolean(a.dealId)) || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/** Nomes de cliente sem repetição: ignora caixa/acento e descarta o que já está contido em outro nome. */
function semRepetidos(nomes: string[]): string[] {
  const chave = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/&/g, " e ").replace(/[^a-z0-9]/g, "");
  const unicos = [...new Map(nomes.map((n) => [chave(n), n])).values()];
  return unicos
    .filter((n) => !unicos.some((outro) => outro !== n && chave(outro).length < chave(n).length && chave(n).includes(chave(outro))))
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export type ResumoCaptador = {
  captador: string;
  comissao: number;
  clientes: { cliente: string; percentual: number | null; comissao: number; termoPendente: boolean }[];
};

/** Planilha "Controle de Comissões" da Tesouraria, por captador. */
export function comissoesPorCaptador(repasses: RepasseRelatorio[]): ResumoCaptador[] {
  const mapa = new Map<string, Map<string, { cliente: string; percentual: number | null; comissao: number; termoPendente: boolean }>>();
  for (const r of repasses) {
    if (r.fonte !== "planilha_tesouraria") continue;
    const porCliente = mapa.get(r.favorecido) ?? new Map();
    const nome = (r.grupo ?? r.cliente ?? "").replace(/^grupo\s+/i, "") || "(sem cliente)";
    const atual = porCliente.get(nome) ?? { cliente: nome, percentual: r.percentual, comissao: 0, termoPendente: false };
    atual.comissao += r.valor;
    if (/termo pendente/i.test(r.observacao ?? "")) atual.termoPendente = true;
    porCliente.set(nome, atual);
    mapa.set(r.favorecido, porCliente);
  }
  return [...mapa]
    .map(([captador, porCliente]) => {
      const clientes = [...porCliente.values()].sort((a, b) => b.comissao - a.comissao);
      return { captador, clientes, comissao: soma(clientes, (c) => c.comissao) };
    })
    .sort((a, b) => b.comissao - a.comissao);
}

export type PontoMensal = { mes: string; ganhas: number; emAndamento: number; perdidas: number; recebido: number };

/**
 * Indicações por mês de criação no RD (AAAA-MM), do primeiro ao último mês com dado, sem buracos.
 * `recebido` = honorários dos contratos ganhos indicados naquele mês (pelo mês da indicação).
 */
export function serieMensal(rows: IndicacaoRelatorio[]): PontoMensal[] {
  if (rows.length === 0) return [];
  const mapa = new Map<string, PontoMensal>();
  for (const r of rows) {
    const mes = r.dataIndicacao.slice(0, 7);
    const atual = mapa.get(mes) ?? { mes, ganhas: 0, emAndamento: 0, perdidas: 0, recebido: 0 };
    if (r.status === "Ganho") {
      atual.ganhas += 1;
      atual.recebido += r.recebido;
    } else if (r.status === "Perdido") atual.perdidas += 1;
    else atual.emAndamento += 1;
    mapa.set(mes, atual);
  }
  const meses = [...mapa.keys()].sort();
  const out: PontoMensal[] = [];
  let [ano, mes] = meses[0].split("-").map(Number);
  const [anoFim, mesFim] = meses[meses.length - 1].split("-").map(Number);
  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    const chave = `${ano}-${String(mes).padStart(2, "0")}`;
    out.push(mapa.get(chave) ?? { mes: chave, ganhas: 0, emAndamento: 0, perdidas: 0, recebido: 0 });
    mes += 1;
    if (mes > 12) { mes = 1; ano += 1; }
  }
  return out;
}

export const CATEGORIAS_PENDENCIA = [
  "Assinatura",
  "Contrato não achado",
  "Sem cobrança no SIOE",
  "Comissão × pagamento",
  "Pós-venda",
  "Objeto RD × contrato",
  "Contrato × SIOE",
  "Documento escaneado",
  "Link do RD",
  "Outras",
] as const;
export type CategoriaPendencia = (typeof CATEGORIAS_PENDENCIA)[number];

/**
 * Ordem importa: do mais específico para o mais genérico. "nenhum contrato, aditivo, proposta assinada…"
 * e "CONTRATO_X_ASSINADO.pdf escaneado" citam "assinad" mas não são problema de assinatura.
 */
export function categoriaDaPendencia(texto: string): CategoriaPendencia {
  const t = texto.toLowerCase();
  if (/escaneado/.test(t)) return "Documento escaneado";
  if (/não lido|nenhum contrato|não encontrada|sharepoint:/.test(t)) return "Contrato não achado";
  if (/link do rd|rd sem link|pasta geral|outro cliente/.test(t)) return "Link do RD";
  if (/sem cobrança no sioe/.test(t)) return "Sem cobrança no SIOE";
  if (/^comissão paga/.test(t)) return "Comissão × pagamento";
  if (/pós-venda/.test(t)) return "Pós-venda";
  if (/objeto rd × contrato/.test(t)) return "Objeto RD × contrato";
  if (/contrato × sioe/.test(t)) return "Contrato × SIOE";
  if (/assinad|assinatura|aguardando|cancelad/.test(t)) return "Assinatura";
  return "Outras";
}

function soma<T>(itens: T[], f: (item: T) => number): number {
  return itens.reduce((acc, item) => acc + (f(item) || 0), 0);
}
