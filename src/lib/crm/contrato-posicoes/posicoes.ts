/**
 * Posições de assinatura e rubrica marcadas sobre o contrato anexado.
 *
 * O responsável vê as páginas do PDF e coloca um pin por signatário; no envio, os pins vão para a
 * D4Sign (`POST /documents/{uuid}/addpins`) antes do `sendtosigner`. Só vale para PDF: um Word é
 * repaginado na conversão da D4Sign e a posição marcada cairia em outro lugar.
 *
 * Coordenadas em pixels da página a 96 dpi (A4 retrato = 794×1123, o padrão do exemplo da D4Sign),
 * origem no canto superior esquerdo; `x`/`y` são o canto superior esquerdo do pin (conferido na
 * D4Sign em 11/12/2026, num envio real).
 */
import { z } from "zod";

export type TipoPosicao = "assinatura" | "rubrica";

export type MedidaPagina = { largura: number; altura: number };

/**
 * Tamanho do quadro que a D4Sign desenha, em pixels da página: o mesmo para assinatura e rubrica.
 * A tela usa a mesma medida, para o pin não cobrir no documento um texto que no CRM parecia livre.
 */
export const TAMANHO_PIN: Record<TipoPosicao, MedidaPagina> = {
  assinatura: { largura: 150, altura: 78 },
  rubrica: { largura: 150, altura: 78 },
};

/** Campo `type` do addpins: 0 = assinatura, 1 = rubrica. */
const TIPO_D4SIGN: Record<TipoPosicao, 0 | 1> = { assinatura: 0, rubrica: 1 };

export const MAX_POSICOES = 500;

export const posicaoSchema = z
  .object({
    /** Quem assina ali. Sócio: o e-mail canônico (o envio troca pelo e-mail escolhido). */
    email: z.string().trim().toLowerCase().email("Posição com e-mail inválido."),
    tipo: z.enum(["assinatura", "rubrica"]),
    /** Página do PDF, a partir de 1. */
    pagina: z.number().int().min(1),
    x: z.number().min(0),
    y: z.number().min(0),
    larguraPagina: z.number().int().positive(),
    alturaPagina: z.number().int().positive(),
  })
  .refine((p) => p.x <= p.larguraPagina && p.y <= p.alturaPagina, "Posição fora da página.");

export type PosicaoAssinatura = z.infer<typeof posicaoSchema>;

/** Posições marcadas sobre uma versão específica do arquivo. */
export const posicoesDaVersaoSchema = z.object({
  versionId: z.string().min(1),
  pins: z.array(posicaoSchema).max(MAX_POSICOES, "Há posições demais neste contrato."),
});

/** O que o envio recebe da tela: as posições e a data das gravadas que ela carregou (`null` = nenhuma). */
export const posicoesDoEnvioSchema = posicoesDaVersaoSchema.extend({ vistasEm: z.string().nullable().optional() });

/** Chave em `document_instances.data_json`. */
export const POSICOES_DATA_JSON_KEY = "posicoes_assinatura";

const gravadasSchema = posicoesDaVersaoSchema.extend({
  gravadoEm: z.string(),
  gravadoPorAppUserId: z.string().nullable(),
});

export type PosicoesGravadas = z.infer<typeof gravadasSchema>;

export function parsePosicoesGravadas(dataJson: unknown): PosicoesGravadas | null {
  if (!dataJson || typeof dataJson !== "object" || Array.isArray(dataJson)) return null;
  const parsed = gravadasSchema.safeParse((dataJson as Record<string, unknown>)[POSICOES_DATA_JSON_KEY]);
  return parsed.success ? parsed.data : null;
}

/** Medida da página em pixels a 96 dpi a partir dos pontos do PDF (72 por polegada). */
export function medidaEmPixels(larguraPt: number, alturaPt: number): MedidaPagina {
  return { largura: Math.round((larguraPt * 96) / 72), altura: Math.round((alturaPt * 96) / 72) };
}

/** Mantém o pin inteiro dentro da página. */
export function limitarNaPagina(tipo: TipoPosicao, canto: { x: number; y: number }, pagina: MedidaPagina) {
  const pin = TAMANHO_PIN[tipo];
  const limitar = (valor: number, maximo: number) => Math.round(Math.min(Math.max(valor, 0), Math.max(maximo, 0)));
  return { x: limitar(canto.x, pagina.largura - pin.largura), y: limitar(canto.y, pagina.altura - pin.altura) };
}

/**
 * Usa a medida atual de cada página do PDF aberto (uma versão nova do arquivo pode ter outro papel).
 * Posição em página que o arquivo não tem fica como está: a tela pede para apagar.
 */
export function ajustarAsPaginas<T extends Omit<PosicaoAssinatura, "email">>(posicoes: T[], paginas: MedidaPagina[]) {
  let mudou = false;
  const ajustadas = posicoes.map((p) => {
    const pagina = paginas[p.pagina - 1];
    if (!pagina || (pagina.largura === p.larguraPagina && pagina.altura === p.alturaPagina)) return p;
    mudou = true;
    const relativo = {
      x: (p.x / p.larguraPagina) * pagina.largura,
      y: (p.y / p.alturaPagina) * pagina.altura,
    };
    return {
      ...p,
      ...limitarNaPagina(p.tipo, relativo, pagina),
      larguraPagina: pagina.largura,
      alturaPagina: pagina.altura,
    };
  });
  return { posicoes: ajustadas, mudou };
}

/** Pin centralizado no ponto clicado. */
export function posicionarNoPonto(tipo: TipoPosicao, ponto: { x: number; y: number }, pagina: MedidaPagina) {
  const pin = TAMANHO_PIN[tipo];
  return limitarNaPagina(tipo, { x: ponto.x - pin.largura / 2, y: ponto.y - pin.altura / 2 }, pagina);
}

/** Primeira vaga do rodapé, da direita para a esquerda, que nenhum pin da página ocupa. */
export function vagaLivreNoRodape(ocupados: { x: number; y: number }[], pagina: MedidaPagina) {
  const { largura, altura } = TAMANHO_PIN.rubrica;
  for (let vaga = 0; vaga <= ocupados.length; vaga++) {
    const canto = cantoDaRubricaNoRodape(vaga, pagina);
    if (ocupados.every((o) => Math.abs(o.x - canto.x) >= largura || Math.abs(o.y - canto.y) >= altura)) return canto;
  }
  return cantoDaRubricaNoRodape(0, pagina);
}

/**
 * Canto da vaga `ordem` (a partir de 0) no rodapé: da direita para a esquerda e, sem largura, na
 * linha de cima.
 */
export function cantoDaRubricaNoRodape(ordem: number, pagina: MedidaPagina) {
  const pin = TAMANHO_PIN.rubrica;
  const margem = 24;
  const passo = pin.largura + 8;
  const porLinha = Math.max(1, Math.floor((pagina.largura - 2 * margem) / passo));
  const coluna = ordem % porLinha;
  const linha = Math.floor(ordem / porLinha);
  return limitarNaPagina(
    "rubrica",
    {
      x: pagina.largura - margem - pin.largura - coluna * passo,
      y: pagina.altura - margem - pin.altura - linha * (pin.altura + 8),
    },
    pagina,
  );
}

/** Formato do `addpins` (ver `D4SignPinInput`). */
export function paraPinsD4Sign(posicoes: PosicaoAssinatura[]) {
  return posicoes.map((p) => ({
    email: p.email,
    page: p.pagina,
    position_x: p.x,
    position_y: p.y,
    page_width: p.larguraPagina,
    page_height: p.alturaPagina,
    type: TIPO_D4SIGN[p.tipo],
  }));
}

/** "1 assinatura · 4 rubricas", ou `null` sem nenhuma. */
export function resumoDasPosicoes(posicoes: { tipo: TipoPosicao }[]): string | null {
  const assinaturas = posicoes.filter((p) => p.tipo === "assinatura").length;
  const rubricas = posicoes.length - assinaturas;
  const partes = [
    assinaturas ? `${assinaturas} ${assinaturas === 1 ? "assinatura" : "assinaturas"}` : "",
    rubricas ? `${rubricas} ${rubricas === 1 ? "rubrica" : "rubricas"}` : "",
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}
