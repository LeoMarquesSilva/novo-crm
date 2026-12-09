/**
 * Nome de pessoa enquanto digita (09/11/2026): primeira letra de cada nome maiúscula e o resto minúsculo
 * ("LUCAS DOURADO" → "Lucas Dourado"). Partículas depois do primeiro nome ficam minúsculas
 * ("Maria Da Silva" → "Maria da Silva"); depois de hífen ou apóstrofo também vira maiúscula
 * ("ana-maria d'avila" → "Ana-Maria D'Avila"). Os espaços ficam como foram digitados, para não
 * atrapalhar quem está no meio da palavra.
 */
const PARTICULAS = new Set(["da", "das", "de", "do", "dos", "e", "di", "du", "del", "van", "von"]);

/** Sigla: 2 ou 3 letras ("UX", "TI", "CEO"); sobrenome maior em maiúsculas ("SILVA") é corrigido. */
function siglaComTamanho(palavra: string): boolean {
  const letras = palavra.match(/\p{L}/gu)?.length ?? 0;
  return letras >= 2 && letras <= 3;
}

export function maskNomePessoa(value: string): string {
  let indice = 0;
  // Sigla digitada de propósito ("Carla Teste UX", "João TI"): num nome que não está todo em
  // maiúsculas, a palavra toda em maiúsculas de 2 ou 3 letras fica como veio. Nome todo em maiúsculas
  // (caps lock) continua virando "Lucas Dourado". Teste de usabilidade de 08/12/2026.
  const tudoMaiusculo = value === value.toLocaleUpperCase("pt-BR");
  return value.replace(/\S+/g, (palavra) => {
    const atual = indice++;
    const minuscula = palavra.toLocaleLowerCase("pt-BR");
    if (atual > 0 && PARTICULAS.has(minuscula)) return minuscula;
    if (!tudoMaiusculo && siglaComTamanho(palavra) && palavra === palavra.toLocaleUpperCase("pt-BR")) {
      return palavra;
    }
    return minuscula.replace(/(^|[-'’])(\p{L})/gu, (_, separador: string, letra: string) =>
      separador + letra.toLocaleUpperCase("pt-BR"),
    );
  });
}

/** Telefone BR com DDD: 10 (fixo) ou 11 (celular) dígitos, sem o +55. */
export function isTelefoneBrValido(value: string): boolean {
  let digits = value.replace(/\D/g, "");
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  return digits.length === 10 || digits.length === 11;
}

export function isEmailValido(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
