import type { ProximoPasso } from "@/lib/crm/contrato-arquivo/caminho";
import { formatDateYmdBr } from "@/lib/format-datetime";

/**
 * Próximo passo das etapas que não têm aba própria de trabalho (teste de usabilidade de 08/12/2026):
 * em Reunião não havia onde pôr a data da reunião e em Proposta Enviada nada perguntava se o cliente
 * aceitou. Puro, para a tela e os testes usarem a mesma regra. Outras etapas: `null` (a aba da
 * etapa — Proposta, Contrato — já tem a sua faixa).
 */
export type ProximoPassoEtapaInput = {
  etapa: string;
  perdido: boolean;
  reuniao: { local: string; dataYmd: string; horario: string };
  hojeYmd: string;
  /** Tempo na etapa atual ("3 dias"), ou vazio/"—" quando não se sabe. */
  tempoNaEtapa: string | null;
  /** Escopo escrito pelas áreas (desligado por padrão desde 09/12/2026): muda o que se diz depois da reunião. */
  escopoPelasAreas?: boolean;
};

const DEPOIS_DA_REUNIAO_AREAS =
  "Depois da reunião, avance para Elaboração da Proposta: as áreas do lead recebem o aviso para escrever o escopo e os honorários.";
const DEPOIS_DA_REUNIAO_ARQUIVO =
  "Depois da reunião, avance para Elaboração da Proposta, monte a proposta com as áreas e anexe o arquivo: a IA lê e preenche os dados do contrato.";

export function proximoPassoDaEtapa(input: ProximoPassoEtapaInput): ProximoPasso | null {
  if (input.perdido) return null;
  const DEPOIS_DA_REUNIAO = input.escopoPelasAreas ? DEPOIS_DA_REUNIAO_AREAS : DEPOIS_DA_REUNIAO_ARQUIVO;

  if (input.etapa === "reuniao") {
    const data = /^\d{4}-\d{2}-\d{2}$/.test(input.reuniao.dataYmd) ? input.reuniao.dataYmd : "";
    const horario = input.reuniao.horario.trim();
    if (!data) {
      return {
        tom: "acao",
        quem: "comercial",
        titulo: "Marcar a reunião com o cliente",
        texto: `Combine local, data e horário e registre abaixo. ${DEPOIS_DA_REUNIAO}`,
        acao: null,
      };
    }
    if (data < input.hojeYmd) {
      return {
        tom: "acao",
        quem: "comercial",
        titulo: `A reunião foi em ${formatDateYmdBr(data)}: hora de avançar para a proposta`,
        texto:
          "Se a reunião aconteceu, avance para Elaboração da Proposta no botão do topo. Se ela mudou de data, corrija abaixo.",
        acao: null,
      };
    }
    const quando = data === input.hojeYmd ? "hoje" : `em ${formatDateYmdBr(data)}`;
    return {
      tom: "espera",
      quem: "comercial",
      titulo: `Reunião ${quando}${horario ? ` às ${horario}` : ""}`,
      texto: DEPOIS_DA_REUNIAO,
      acao: null,
    };
  }

  if (input.etapa === "proposta_enviada") {
    const tempo = input.tempoNaEtapa?.trim();
    const ha =
      !tempo || tempo === "—"
        ? ""
        : tempo.startsWith("<")
          ? "A proposta acabou de ser enviada. "
          : `A proposta foi enviada há ${tempo}. `;
    return {
      tom: "espera",
      quem: "comercial",
      titulo: "Aguardando a resposta do cliente",
      texto: `${ha}Aceitou: use "Avançar para Elaboração do Contrato", no topo${input.escopoPelasAreas ? "" : ": abre o pedido do contrato, já preenchido pela IA com o que leu da proposta"}. Recusou: use "Marcar perda".`,
      acao: null,
    };
  }

  return null;
}
