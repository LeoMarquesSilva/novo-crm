/**
 * Caminho do contrato na aba Contrato (modo por arquivo): as quatro etapas (pedido, Word anexado,
 * conferência, assinatura) e o próximo passo — o que fazer agora, quem faz e qual o botão.
 * Puro, para a tela e os testes usarem a mesma regra.
 */

export type PassoId = "pedido" | "arquivo" | "conferencia" | "assinatura";
export type PassoStatus = "feito" | "agora" | "depois";
export type Passo = { id: PassoId; titulo: string; quem: string; status: PassoStatus };

/** Quem age no próximo passo: define o avatar/ícone e a cor da faixa. */
export type QuemAge = "comercial" | "contratos" | "assinantes" | "ninguem";
export type ProximoPassoAcao = "pedir" | "anexar" | "pronto" | "assinatura" | "avancar";
export type ProximoPasso = {
  /** `acao`: quem vê tem o que fazer; `espera`: outra pessoa age; `alerta`: agir com cuidado. */
  tom: "acao" | "espera" | "alerta" | "feito" | "info";
  quem: QuemAge;
  titulo: string;
  texto: string;
  /** Botão principal da faixa (só quando quem vê pode fazer). */
  acao: ProximoPassoAcao | null;
};

export type PrazoContrato = { ymd: string; dias: number; atrasado: boolean };

export type CaminhoInput = {
  stage: string;
  bloqueio: string | null;
  task: { status: "pendente" | "em_revisao" | "concluido"; prazoYmd: string | null } | null;
  /** Último arquivo do contrato (anexado ou, em lead antigo, gerado pelo montador). */
  arquivo: { versao: number } | null;
  /** Diferenças que a IA achou entre o contrato e o pedido; `null` sem leitura. */
  divergencias: number | null;
  d4sign: { enviado: boolean; assinado: boolean };
  permissoes: { pedir: boolean; anexar: boolean };
  hojeYmd: string;
};

const PEDIDO_STAGE = "confeccao_contrato";
const ASSINATURA_STAGES = new Set(["contrato_elaborado", "contrato_enviado", "contrato_assinado"]);

function diasEntre(deYmd: string, ateYmd: string): number {
  const [a, b] = [deYmd, ateYmd].map((ymd) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)));
  return Math.round((b! - a!) / 86_400_000);
}

/** Prazo da equipe de contratos enquanto o contrato não está pronto. */
export function prazoDoContrato(input: Pick<CaminhoInput, "task" | "hojeYmd">): PrazoContrato | null {
  const ymd = input.task?.prazoYmd;
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd) || input.task?.status === "concluido") return null;
  const dias = diasEntre(input.hojeYmd, ymd);
  return { ymd, dias, atrasado: dias < 0 };
}

/** "vence hoje", "em 2 dias", "atrasado 1 dia". */
export function prazoRelativo(prazo: PrazoContrato): string {
  if (prazo.dias === 0) return "vence hoje";
  if (prazo.dias === 1) return "vence amanhã";
  if (prazo.dias > 1) return `em ${prazo.dias} dias`;
  const atraso = -prazo.dias;
  return `atrasado ${atraso} ${atraso === 1 ? "dia" : "dias"}`;
}

export function caminhoDoContrato(input: CaminhoInput): { passos: Passo[]; proximo: ProximoPasso } {
  const { task, arquivo, d4sign } = input;
  const pronto = task?.status === "concluido";
  const pedidoFeito = Boolean(task);

  const passos: Passo[] = [
    {
      id: "pedido",
      titulo: "Pedido",
      quem: "Comercial",
      status: pedidoFeito ? "feito" : input.stage === PEDIDO_STAGE && !input.bloqueio ? "agora" : "depois",
    },
    {
      id: "arquivo",
      titulo: "Contrato no Word",
      quem: "Equipe de contratos",
      status: arquivo ? "feito" : pedidoFeito ? "agora" : "depois",
    },
    {
      id: "conferencia",
      titulo: "Conferência",
      quem: "IA + equipe de contratos",
      status: pronto ? "feito" : arquivo && pedidoFeito ? "agora" : "depois",
    },
    {
      id: "assinatura",
      titulo: "Assinatura",
      quem: "D4Sign",
      status: d4sign.assinado ? "feito" : pronto || d4sign.enviado ? "agora" : "depois",
    },
  ];

  // Lead só de consulta: nada fica "agora", porque ninguém pode agir nele.
  const visiveis = input.bloqueio ? passos.map((p) => (p.status === "agora" ? { ...p, status: "depois" as const } : p)) : passos;
  return { passos: visiveis, proximo: proximoPasso(input) };
}

function proximoPasso(input: CaminhoInput): ProximoPasso {
  const { task, arquivo, d4sign, permissoes } = input;

  if (input.bloqueio) {
    return { tom: "info", quem: "ninguem", titulo: "Só consulta", texto: input.bloqueio, acao: null };
  }
  if (d4sign.assinado) {
    return {
      tom: "feito",
      quem: "ninguem",
      titulo: "Contrato assinado",
      texto: "Todos assinaram na D4Sign.",
      acao: null,
    };
  }
  if (d4sign.enviado) {
    return {
      tom: "espera",
      quem: "assinantes",
      titulo: "Aguardando as assinaturas",
      texto: "O contrato está na D4Sign. Quando todos assinarem, o lead vai sozinho para Contrato Assinado.",
      acao: null,
    };
  }
  if (task?.status === "concluido" && input.stage === PEDIDO_STAGE) {
    // Marcar como pronto leva o lead para Contrato Elaborado; se a etapa não mudou (a rota avisa
    // "avance pelo kanban"), o avanço fica aqui mesmo, na faixa.
    return {
      tom: "alerta",
      quem: "comercial",
      titulo: "Avançar para Contrato Elaborado",
      texto: "O contrato está pronto, mas o lead continua em Elaboração do Contrato. Avance a etapa para liberar a assinatura.",
      acao: permissoes.pedir ? "avancar" : null,
    };
  }
  if (task?.status === "concluido") {
    return {
      tom: "acao",
      quem: "comercial",
      titulo: "Enviar para assinatura",
      texto: "O contrato está pronto. Confira quem assina e envie pela D4Sign.",
      acao: ASSINATURA_STAGES.has(input.stage) ? "assinatura" : null,
    };
  }
  if (task && arquivo) {
    const n = input.divergencias ?? 0;
    return n > 0
      ? {
          tom: "alerta",
          quem: "contratos",
          titulo: `A IA achou ${n} ${n === 1 ? "diferença" : "diferenças"} com o pedido`,
          texto:
            "Confira a tabela abaixo. Se o Word estiver errado, corrija e anexe a nova versão; se estiver certo, marque como pronto.",
          acao: permissoes.anexar ? "pronto" : null,
        }
      : {
          tom: "acao",
          quem: "contratos",
          titulo: "Conferir o contrato e marcar como pronto",
          texto: `A v${arquivo.versao} foi anexada. Confira a leitura da IA e marque como pronto para liberar a assinatura.`,
          acao: permissoes.anexar ? "pronto" : null,
        };
  }
  if (task) {
    return permissoes.anexar
      ? {
          tom: "acao",
          quem: "contratos",
          titulo: "Montar o contrato no Word e anexar",
          texto: "Monte o Word com os dados do pedido e anexe aqui. A IA lê o arquivo e confere com o pedido.",
          acao: "anexar",
        }
      : {
          tom: "espera",
          quem: "contratos",
          titulo: "Aguardando a equipe de contratos",
          texto: "A equipe de Societário e Contratos está montando o contrato no Word.",
          acao: null,
        };
  }
  if (input.stage === PEDIDO_STAGE) {
    return permissoes.pedir
      ? {
          tom: "acao",
          quem: "comercial",
          titulo: "Conferir os dados e pedir o contrato",
          texto: "Confira os dados da proposta e mande à equipe de contratos o que ela precisa para montar o Word.",
          acao: "pedir",
        }
      : {
          tom: "espera",
          quem: "comercial",
          titulo: "Aguardando o pedido do comercial",
          texto: "O comercial confere os dados da proposta e manda o pedido à equipe de contratos.",
          acao: null,
        };
  }
  return {
    tom: "info",
    quem: "ninguem",
    titulo: "Sem pedido de contrato no CRM",
    texto: arquivo
      ? `O contrato desta negociação (v${arquivo.versao}) foi feito antes do pedido por arquivo.`
      : "Nenhum pedido de contrato foi registrado no CRM nesta negociação.",
    acao: null,
  };
}
