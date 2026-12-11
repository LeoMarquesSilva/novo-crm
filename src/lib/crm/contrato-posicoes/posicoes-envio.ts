import type { ChosenFirmSigner } from "@/lib/crm/contract-send/firm-signer-options";
import { firmSignerForEmail } from "@/lib/d4sign/firm-signers";
import type { PosicaoAssinatura } from "./posicoes";

export type PosicoesDoEnvio =
  | { ok: true; pins: PosicaoAssinatura[] }
  | { ok: false; status: 409 | 422; code: string; error: string };

/**
 * Confere as posições antes de chamar a D4Sign. Nada é descartado em silêncio: posição de outra
 * versão do arquivo, em Word ou de quem não vai assinar interrompe o envio com a explicação.
 */
export function resolverPosicoesDoEnvio(params: {
  posicoes: { versionId: string; pins: PosicaoAssinatura[] } | null;
  /** Veio da tela de envio: até "sem posições" precisa ser sobre o arquivo atual. */
  daTela?: boolean;
  arquivo: { versionId: string; pdf: boolean };
  socios: ChosenFirmSigner[];
  /** E-mails de todos que vão assinar. */
  emails: string[];
}): PosicoesDoEnvio {
  const { posicoes, arquivo } = params;
  if (!posicoes || (posicoes.pins.length === 0 && !params.daTela)) return { ok: true, pins: [] };
  if (posicoes.versionId !== arquivo.versionId) {
    return {
      ok: false,
      status: 409,
      code: "POSICOES_DESATUALIZADAS",
      error:
        "As posições de assinatura foram marcadas em outra versão do arquivo. Abra o envio, confira as posições (ou descarte) e envie de novo.",
    };
  }
  if (posicoes.pins.length === 0) return { ok: true, pins: [] };
  if (!arquivo.pdf) {
    return {
      ok: false,
      status: 422,
      code: "POSICOES_SEM_PDF",
      error: "As posições de assinatura só funcionam com o contrato em PDF.",
    };
  }

  // Posição de sócio é gravada no e-mail canônico e segue o e-mail escolhido no envio.
  const pins = posicoes.pins.map((pin) => {
    const socio = firmSignerForEmail(pin.email)?.email.trim().toLowerCase();
    const escolhido = socio ? params.socios.find((s) => s.key === socio)?.email : undefined;
    return escolhido ? { ...pin, email: escolhido.toLowerCase() } : pin;
  });
  const assinam = new Set(params.emails.map((e) => e.toLowerCase()));
  const sobrando = [...new Set(pins.filter((p) => !assinam.has(p.email)).map((p) => p.email))];
  if (sobrando.length > 0) {
    return {
      ok: false,
      status: 422,
      code: "POSICOES_SEM_SIGNATARIO",
      error: `Há posições marcadas para quem não está entre os signatários: ${sobrando.join(", ")}. Inclua a pessoa ou apague as posições dela.`,
    };
  }
  return { ok: true, pins };
}
