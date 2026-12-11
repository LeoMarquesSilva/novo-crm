import { z } from "zod";

import { CRM_PRACTICE_AREAS } from "@/lib/crm/crm-areas";

/**
 * Leitura própria da proposta (09/12/2026). O leitor de contratos resume o objeto em até 240
 * caracteres e o objeto da proposta ficava vago ("Assessoria jurídica contínua…"); aqui a IA lista os
 * serviços de cada área e devolve também a vigência e a forma de pagamento, que vão para o pedido do
 * contrato. Roda junto com o leitor de contratos (que continua trazendo partes, honorários, tributação,
 * reajuste e 1º vencimento).
 */
export const detalhesPropostaSchema = z.object({
  servicos: z
    .array(z.object({ area: z.string().trim(), descricao: z.string().trim() }))
    .default([])
    .transform((itens) => itens.filter((item) => item.descricao).slice(0, 40)),
  objeto: z.string().trim().nullable().default(null),
  vigencia: z.string().trim().nullable().default(null),
  tipoPagamento: z.string().trim().nullable().default(null),
});

export type DetalhesProposta = z.infer<typeof detalhesPropostaSchema>;

/** Serviços agrupados por área, na ordem das áreas do CRM (área desconhecida vai para o fim). */
export function servicosPorArea(detalhes: DetalhesProposta): Array<{ area: string; servicos: string[] }> {
  const grupos = new Map<string, string[]>();
  for (const item of detalhes.servicos) {
    const area = item.area || "Outros";
    grupos.set(area, [...(grupos.get(area) ?? []), item.descricao]);
  }
  const ordem = (area: string) => {
    const i = (CRM_PRACTICE_AREAS as readonly string[]).indexOf(area);
    return i < 0 ? 99 : i;
  };
  return [...grupos.entries()]
    .map(([area, servicos]) => ({ area, servicos }))
    .sort((a, b) => ordem(a.area) - ordem(b.area));
}
