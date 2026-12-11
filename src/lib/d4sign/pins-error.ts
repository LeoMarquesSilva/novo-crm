/** `addpins` falhou: o documento foi criado na D4Sign, mas não foi enviado a ninguém. */
export class D4SignPinsError extends Error {
  constructor(
    readonly documentUuid: string,
    readonly detail: string,
    /** Explicação que pode ir para a tela (ex.: limite de chamadas por hora). */
    readonly motivoParaTela: string | null = null,
  ) {
    super(`A D4Sign não gravou as posições de assinatura: ${detail}`);
    this.name = "D4SignPinsError";
  }
}
