import { CONTRACT_IMPORT_INPUT_CHAR_CAP } from "@/lib/contract-import/constants";
import { getContractImportModel } from "@/lib/contract-import/extract";
import { CRM_PRACTICE_AREAS } from "@/lib/crm/crm-areas";
import { callStructured } from "@/lib/scope-import/openai";
import { detalhesPropostaSchema, type DetalhesProposta } from "./detalhes-proposta";

const jsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    servicos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { area: { type: "string" }, descricao: { type: "string" } },
        required: ["area", "descricao"],
      },
    },
    objeto: { type: ["string", "null"] },
    vigencia: { type: ["string", "null"] },
    tipoPagamento: { type: ["string", "null"] },
  },
  required: ["servicos", "objeto", "vigencia", "tipoPagamento"],
} as const;

const SYSTEM = `Você lê propostas de honorários do escritório de advocacia Bismarchi | Pires e devolve, em português do Brasil, só o que está escrito na proposta (nunca invente).

- "servicos": um item por serviço que o escritório vai prestar, com a "area" (uma destas: ${CRM_PRACTICE_AREAS.join(", ")}; se não der para saber, a mais provável pelo assunto) e a "descricao" objetiva do serviço, com quantidades e limites quando houver (ex.: "Acompanhamento de até 10 processos judiciais", "Consultoria preventiva em contratos"). Não ponha valores em reais nos serviços.
- "objeto": um parágrafo pronto para a cláusula de objeto do contrato, listando todos os serviços (sem valores), começando por "Prestação de serviços advocatícios de…". null se a proposta não descrever serviços.
- "vigencia": o prazo da contratação como escrito (ex.: "12 meses a contar da assinatura", "Prazo indeterminado"). null se não houver.
- "tipoPagamento": a forma de cobrança em poucas palavras (ex.: "Mensal fixo", "Preço fechado em parcelas", "Mensal fixo + êxito", "Êxito"). null se não houver.`;

/** Lê os serviços, o objeto, a vigência e a forma de pagamento da proposta. Lança se a IA falhar. */
export async function extrairDetalhesDaProposta(
  filename: string,
  texto: string,
  options?: { timeoutMs?: number },
): Promise<DetalhesProposta> {
  const result = await callStructured(
    getContractImportModel(),
    SYSTEM,
    `Arquivo: ${filename}\n\nTexto da proposta:\n${texto}`,
    jsonSchema as unknown as Record<string, unknown>,
    "proposta_detalhes",
    2048,
    (raw) => detalhesPropostaSchema.parse(raw),
    CONTRACT_IMPORT_INPUT_CHAR_CAP,
    options?.timeoutMs ? { timeoutMs: options.timeoutMs } : undefined,
  );
  return result.data;
}
