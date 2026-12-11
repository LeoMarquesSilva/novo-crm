/**
 * Menções (marcar a pessoa) nas mensagens do WhatsApp da DUE (teste com a equipe, 09/12/2026).
 *
 * O WhatsApp só mostra a marcação quando o texto traz "@<número>" e o envio leva o mesmo número em
 * `mentioned` (ver `EvolutionWhatsappConnector.sendText`). O grupo mostra "@Nome" no lugar do número.
 */

/**
 * Celular em número do WhatsApp do Brasil (55 + DDD + número), ou `null` quando não dá para usar.
 * Aceita "(19) 99999-0001", "019999990001", "+55 19 99999-0001"…
 *
 * Segue a regra da Evolution (`createJid`) para números de 13 dígitos: com DDD 31 em diante e
 * número começando em 7, 8 ou 9 depois do nono dígito, o WhatsApp usa o número sem o 9. Assim o
 * "@número" do texto é o mesmo que a Evolution marca.
 */
export function numeroWhatsappBr(raw: string | null | undefined): string | null {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  if (!digits.startsWith("55") || digits.length < 12) digits = digits.replace(/^0+/, "");
  let numero: string;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) numero = digits;
  else if (digits.length === 10 || digits.length === 11) numero = `55${digits}`;
  else return null;

  const ddd = Number(numero.slice(2, 4));
  if (!Number.isFinite(ddd) || ddd < 11) return null;
  if (numero.length === 13) {
    const depoisDoNove = Number(numero[5]);
    if (ddd >= 31 && depoisDoNove >= 7) return `55${numero.slice(2, 4)}${numero.slice(5)}`;
  }
  return numero;
}

/** "@5519999990001": como a pessoa entra no texto para ser marcada. */
export function mencaoWhatsapp(numero: string): string {
  return `@${numero}`;
}

/** A pessoa no texto: marcada quando tem celular; senão o nome; sem ninguém, "sem responsável". */
export function pessoaNoWhatsapp(nome: string | null | undefined, celular: string | null | undefined): string {
  if (celular) return mencaoWhatsapp(celular);
  return nome?.trim() || "sem responsável";
}

/** Só marca quem aparece no texto final (um modelo editado pode ter tirado a lista de pessoas). */
export function mencionadosNoTexto(texto: string, numeros: readonly (string | null | undefined)[]): string[] {
  const unicos = [...new Set(numeros.filter((n): n is string => Boolean(n)))];
  return unicos.filter((numero) => new RegExp(`@${numero}(?!\\d)`).test(texto));
}
