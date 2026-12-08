const MES_ISO = /^\d{4}-(0[1-9]|1[0-2])$/;

export type ValorParametro = string | string[] | undefined;

/** Aceita somente string exata `YYYY-MM` (mês 01..12); qualquer outro valor cai em undefined. */
export function lerMesParametro(valor: ValorParametro): string | undefined {
  return typeof valor === 'string' && MES_ISO.test(valor) ? valor : undefined;
}

/** Extrai string única de `searchParams`, descartando arrays. */
export function lerTextoParametro(valor: ValorParametro): string | undefined {
  return typeof valor === 'string' ? valor : undefined;
}

/** Extrai identificador não-vazio de `searchParams`, descartando arrays e string vazia. */
export function lerIdParametro(valor: ValorParametro): string | undefined {
  return typeof valor === 'string' && valor.length > 0 ? valor : undefined;
}
