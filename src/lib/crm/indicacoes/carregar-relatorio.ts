import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { carregarLogosPorNomeDeGrupo } from "@/lib/crm/logo-cliente-server";
import { carregarEquipe, type PessoaEquipe } from "@/lib/crm/indicacoes/fotos-equipe";
import { LIDERES, criarBuscaDeColaborador, responsavelDoLead } from "@/lib/crm/indicacoes/responsaveis";
import { getOrqestraiColaboradoresLocal } from "@/lib/orqestrai/client";
import { clientesDaDescricao, grupoDoCliente, type IndicacaoRelatorio, type MotivoRepasse, type PessoaTela, type RelatorioIndicacoes, type RepasseRelatorio } from "@/lib/crm/indicacoes/relatorio";

/**
 * Lê a carga mais recente do relatório de indicações (tabelas `relatorio_indicacoes*`, só service role)
 * e junta a logo de cada cliente (a mesma do ICP). Sem carga publicada, devolve null.
 */

const PAGE = 1000;
/**
 * Tipos do RD que o quadro do escritório corrige: quem está no quadro vira Colaborador (ativo) ou Ex-colaborador
 * (desligado), mesmo que o RD diga parceiro ou consultor (ex.: Rafael Sampaio, do comercial). Contador, Cliente e Fundo continuam.
 */
const TIPOS_CORRIGIDOS_PELO_QUADRO = new Set(["Colaborador", "Outros parceiros", "Consultor", "(sem tipo)", "(sem tipo no RD)"]);

type Pagina<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function lerTudo<T>(consulta: (from: number, to: number) => Pagina<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await consulta(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

const normalizaNome = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

const FORA_DO_QUADRO: PessoaTela = { foto: null, colaborador: false, nomeCompleto: null, ativo: false, desligadoEm: null };
const doQuadro = (p: PessoaEquipe): PessoaTela => ({ foto: p.foto, colaborador: true, nomeCompleto: p.nome, ativo: p.ativo, desligadoEm: p.desligadoEm });

type DadosRepasse = { indicador?: string | null; grupo?: string | null; percentual?: number | null; conta?: string | null; possivelDobro?: boolean; motivo?: MotivoRepasse | null; parte?: RepasseRelatorio["parte"] } | null;

export async function carregarRelatorioIndicacoes(): Promise<RelatorioIndicacoes | null> {
  const supabase = createSupabaseAdminClient();
  const { data: carga, error } = await supabase
    .from("relatorio_indicacoes_cargas")
    .select("id, gerado_em, carregado_em, periodo_inicio, periodo_fim, auditoria")
    .order("carregado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o relatório de indicações: ${error.message}`);
  if (!carga) return null;

  const [linhas, repasses, logoDoGrupo, equipe, quadro] = await Promise.all([
    lerTudo((from, to) =>
      supabase.from("relatorio_indicacoes").select("dados").eq("carga_id", carga.id).order("deal_id").range(from, to),
    ),
    lerTudo((from, to) =>
      supabase
        .from("relatorio_repasses")
        .select("fonte, favorecido, tipo, cliente, deal_id, valor, data, situacao, dados")
        .eq("carga_id", carga.id)
        .order("id")
        .range(from, to),
    ),
    carregarLogosPorNomeDeGrupo(supabase),
    carregarEquipe(supabase),
    // Equipe (departamento do RH) de quem solicitou/cadastrou: decide o sócio de área que revisa o lead.
    getOrqestraiColaboradoresLocal(supabase),
  ]);
  const acharColaborador = criarBuscaDeColaborador(
    quadro.map((c) => ({ nome: c.fullName, email: c.email, departamento: c.department, ativo: c.isActive })),
  );

  const indicacoes = linhas.map((linha) => {
    const dados = linha.dados as unknown as IndicacaoRelatorio;
    // "Grupo prospect" não é o cliente: sem grupo de verdade, nada de logo pelo grupo.
    const grupo = grupoDoCliente(dados.grupo);
    return { ...dados, logoUrl: grupo ? logoDoGrupo(dados.grupo) : null, responsavel: responsavelDoLead(dados, acharColaborador) };
  });
  const repassesTela: RepasseRelatorio[] = repasses.map((r) => {
    const extra = r.dados as DadosRepasse;
    const daPlanilha = r.fonte === "planilha_tesouraria";
    return {
      fonte: daPlanilha ? "planilha_tesouraria" : "sioe",
      favorecido: r.favorecido,
      tipo: r.tipo,
      cliente: r.cliente,
      dealId: r.deal_id,
      valor: Number(r.valor) || 0,
      data: r.data,
      // na planilha, a coluna `situacao` guarda a observação ("TERMO PENDENTE"…)
      situacao: daPlanilha ? null : r.situacao,
      indicador: extra?.indicador ?? null,
      grupo: extra?.grupo ?? null,
      percentual: extra?.percentual ?? null,
      observacao: daPlanilha ? r.situacao : null,
      conta: daPlanilha ? null : (extra?.conta ?? null),
      possivelDobro: !daPlanilha && Boolean(extra?.possivelDobro),
      motivo: daPlanilha ? null : (extra?.motivo ?? null),
      parte: daPlanilha ? null : (extra?.parte ?? null),
    };
  });

  // Busca aproximada (nome curto → nome completo) livre para quem é do escritório; para quem o RD diz que é de fora,
  // só nome idêntico ou nome forte (mesmo primeiro e último nome e todas as palavras no nome do quadro, ex.:
  // "Rafael Sampaio" × "Rafael Denaro de Almeida Sampaio"), para não emprestar a foto de outra pessoa.
  const palavrasDoNome = (s: string) => normalizaNome(s).split(" ").filter((p) => p.length > 2);
  const nomeForte = (curto: string, completo: string) => {
    const a = palavrasDoNome(curto), b = palavrasDoNome(completo);
    return a.length >= 2 && a[0] === b[0] && a[a.length - 1] === b[b.length - 1] && a.every((p) => b.includes(p));
  };
  // Nome forte com mais de um dono possível não vale: "Wagner Armani" pode ser o colaborador Wagner José Penereiro Armani
  // ou o parceiro Wagner Sotello Armani, que também indica. Aí fica como o RD diz.
  const nomesDeQuemIndicou = [...new Set(indicacoes.map((r) => r.indicador.nome.trim()))];
  const nomeForteSemDuvida = (curto: string, completo: string) =>
    nomeForte(curto, completo) && !nomesDeQuemIndicou.some((outro) => outro !== curto && normalizaNome(outro) !== normalizaNome(completo) && nomeForte(curto, outro));
  const pessoas: Record<string, PessoaTela> = {};
  const registra = (nome: string | null | undefined, doEscritorio: boolean) => {
    const chave = nome?.trim();
    if (!chave) return;
    // Já resolvido como colaborador, ou agora sem permissão de busca aproximada: mantém o que está.
    const atual = pessoas[chave];
    if (atual && (atual.colaborador || !doEscritorio)) return;
    const achado = equipe(chave);
    const valido = achado && (doEscritorio || normalizaNome(achado.nome) === normalizaNome(chave) || nomeForteSemDuvida(chave, achado.nome));
    pessoas[chave] = valido ? doQuadro(achado) : FORA_DO_QUADRO;
  };
  // Captador da planilha vem só com o primeiro nome ("Leonardo", "Gian"), e o quadro tem homônimos.
  // Desempata pelas pessoas que de fato recebem comissão interna no SIOE ou indicaram como colaborador.
  const quemRecebe = [
    ...new Set([
      ...repassesTela.filter((r) => r.fonte === "sioe" && !(r.tipo ?? "").startsWith("Parceiro")).map((r) => r.favorecido),
      ...indicacoes.filter((r) => r.indicador.tipo === "Colaborador").map((r) => r.indicador.nome),
    ]),
  ];
  const registraCaptador = (apelido: string | null | undefined) => {
    const chave = apelido?.trim();
    if (!chave || pessoas[chave]?.colaborador) return;
    if (/\s/.test(chave)) return registra(chave, true);
    const prefixo = normalizaNome(chave);
    // Grafias da mesma pessoa ("Wagner Armani" / "Wagner José Penereiro Armani") contam como uma só.
    const brutos = [
      ...new Set(
        quemRecebe
          .filter((n) => normalizaNome(n).split(" ")[0]?.startsWith(prefixo))
          .map((n) => equipe(n)?.nome ?? n),
      ),
    ];
    // Nome contido em outro (todas as palavras) é a mesma pessoa: fica o mais completo.
    const palavras = (n: string) => normalizaNome(n).split(" ").filter((p) => p.length > 2);
    const cands = brutos.filter((n) => !brutos.some((o) => o !== n && palavras(o).length > palavras(n).length && palavras(n).every((p) => palavras(o).includes(p))));
    const nomeCompleto = cands.length === 1 ? cands[0] : null;
    const achado = equipe(nomeCompleto ?? chave);
    pessoas[chave] = achado
      ? doQuadro(achado)
      : { ...FORA_DO_QUADRO, colaborador: Boolean(nomeCompleto), nomeCompleto };
  };
  for (const r of indicacoes) {
    registra(r.indicador.nome, r.indicador.tipo === "Colaborador");
    for (const f of r.repasses?.favorecidos ?? []) registra(f.nome, !f.tipo.startsWith("Parceiro"));
  }
  for (const r of repassesTela) if (r.fonte === "sioe") registra(r.favorecido, !(r.tipo ?? "").startsWith("Parceiro"));
  for (const r of indicacoes) for (const c of r.repasses?.captadores ?? []) registraCaptador(c.captador);
  for (const r of repassesTela) if (r.fonte === "planilha_tesouraria") registraCaptador(r.favorecido);

  // O quadro decide: quem está nele é Colaborador (ativo) ou Ex-colaborador (desligado), mesmo que o RD diga
  // parceiro, consultor ou nada. O tipo do RD fica em `tipoRd` (aparece no detalhe).
  // Também o nome: grafias da mesma pessoa no RD ("Rafael Sampaio" e "Rafael Denaro de Almeida Sampaio") viram o
  // nome do quadro, para a pessoa ter uma linha só no ranking.
  for (const r of indicacoes) {
    const p = pessoas[r.indicador.nome.trim()];
    if (!p?.colaborador || !TIPOS_CORRIGIDOS_PELO_QUADRO.has(r.indicador.tipo)) continue;
    const tipo = p.ativo ? "Colaborador" : "Ex-colaborador";
    const nome = p.nomeCompleto ?? r.indicador.nome;
    if (tipo !== r.indicador.tipo || nome !== r.indicador.nome) {
      r.indicador = { ...r.indicador, nome, tipo, ...(tipo !== r.indicador.tipo ? { tipoRd: r.indicador.tipoRd ?? r.indicador.tipo } : {}) };
      pessoas[nome] ??= p;
    }
  }

  // Logo de cada cliente citado nos repasses (nome solto da descrição do SIOE ou da planilha): mesma busca do ICP,
  // pelo nome e por "Grupo <nome>".
  const logosClientes: Record<string, string> = {};
  for (const r of repassesTela) {
    const soltos = r.grupo ? [r.grupo.replace(/^grupo\s+/i, "").trim()] : clientesDaDescricao(r.cliente);
    // "YHOSEF E MMP": a tela pode separar em dois chips, então as partes também ganham logo
    const nomes = soltos.flatMap((n) => [n, ...(/\s+e\s+/i.test(n) ? n.split(/\s+e\s+/i).map((p) => p.trim()) : [])]);
    for (const nome of nomes) {
      if (nome in logosClientes) continue;
      const logo = logoDoGrupo(nome) ?? logoDoGrupo(`Grupo ${nome}`);
      if (logo) logosClientes[nome] = logo;
    }
  }

  // Foto dos sócios de área (fila da revisão), pelo nome completo do quadro.
  const fotosLideres: Record<string, string> = {};
  for (const l of LIDERES) {
    const foto = equipe(l.nome)?.foto;
    if (foto) fotosLideres[l.nome] = foto;
  }

  return {
    logosClientes,
    fotosLideres,
    pessoas,
    carga: {
      geradoEm: carga.gerado_em,
      carregadoEm: carga.carregado_em,
      periodoInicio: carga.periodo_inicio,
      periodoFim: carga.periodo_fim,
      auditoria: (carga.auditoria as unknown as RelatorioIndicacoes["carga"]["auditoria"]) ?? null,
    },
    indicacoes,
    repasses: repassesTela,
  };
}
