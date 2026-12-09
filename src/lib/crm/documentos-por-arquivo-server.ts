import { NextResponse } from "next/server";

import { isDocumentUploadMode } from "@/lib/crm/documentos-por-arquivo";

/**
 * Rotas dos montadores (gerar Word/PDF da proposta, montar o contrato, pedir revisão pelo
 * builder) com o modo por arquivo ligado: 409 em vez de rodar. A tela já não as chama; isto
 * impede chamada direta (ex.: pedir revisão pelo builder voltaria a tarefa já pronta para
 * "pendente"). `null` = montadores ativos, segue normal.
 */
export function montadorInativoResponse(): NextResponse | null {
  if (!isDocumentUploadMode()) return null;
  return NextResponse.json(
    {
      ok: false,
      error:
        "O montador de proposta e contrato está inativo: anexe o arquivo na aba (e, no contrato, use o pedido à equipe de contratos).",
      code: "MONTADOR_INATIVO",
    },
    { status: 409 },
  );
}
