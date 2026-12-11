// ADR-0018: dinheiro em centavos inteiros, sem float e sem Intl/locale.
// Erros nunca ecoam a entrada (acabam em log).

export type Cents = number & { readonly __brand: 'Cents' };

export type MoneyErrorCode =
  'empty' | 'invalid_format' | 'ambiguous_format' | 'out_of_range' | 'not_integer';

export class MoneyError extends Error {
  readonly code: MoneyErrorCode;

  constructor(code: MoneyErrorCode, message: string) {
    super(message);
    this.name = 'MoneyError';
    this.code = code;
  }
}

const MAX_SAFE_DIGITS = String(Number.MAX_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export function cents(value: number): Cents {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new MoneyError('not_integer', 'o valor em centavos precisa ser um número inteiro');
  }
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError('out_of_range', 'o valor em centavos está fora da faixa suportada');
  }
  return (value === 0 ? 0 : value) as Cents;
}

function digitsToNumber(digits: string): number {
  const trimmed = digits.replace(/^0+(?=\d)/, '');
  const outOfRange =
    trimmed.length > MAX_SAFE_DIGITS.length ||
    (trimmed.length === MAX_SAFE_DIGITS.length && trimmed > MAX_SAFE_DIGITS);
  if (outOfRange) {
    throw new MoneyError('out_of_range', 'o valor está fora da faixa suportada');
  }
  return Number(trimmed);
}

const SPACE = '[ \\u00a0\\u202f]*';
// Aceita o hífen do teclado e o sinal de menos U+2212 que a tela exibe (ADR-0032).
const SIGN_PREFIX = new RegExp(
  `^(?:([+\\-\\u2212])${SPACE})?(?:R\\$${SPACE})?(?:([+\\-\\u2212])${SPACE})?([\\s\\S]*)$`,
);
// Prefixo `R$` opcional dentro dos parênteses; âncora única, sem `.*` depois, para manter o tempo linear.
const PAREN_RS = new RegExp(`^R\\$${SPACE}`);
const BODY = /^(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/;
const BODY_CHARS = /^[\d.,]+$/;

function invalidFormat(): MoneyError {
  return new MoneyError(
    'invalid_format',
    'formato inválido; use o formato brasileiro, com ponto no milhar e vírgula nos centavos',
  );
}

function convertBody(body: string): number {
  if (BODY_CHARS.test(body)) {
    const lastComma = body.lastIndexOf(',');
    const lastDot = body.lastIndexOf('.');
    if (lastComma !== -1 && lastDot > lastComma) {
      throw new MoneyError(
        'ambiguous_format',
        'formato americano não é aceito; use ponto no milhar e vírgula nos centavos',
      );
    }
  }
  const match = BODY.exec(body);
  if (match === null) throw invalidFormat();
  const whole = (match[1] ?? '').replaceAll('.', '');
  const fraction = (match[2] ?? '').padEnd(2, '0');
  return digitsToNumber(whole + fraction);
}

export function parseBRL(input: string): Cents {
  if (typeof input !== 'string') {
    throw new MoneyError('invalid_format', 'o valor precisa ser um texto');
  }
  const text = input.trim();
  if (text === '') {
    throw new MoneyError('empty', 'o valor está vazio');
  }

  if (text.length >= 2 && text.startsWith('(') && text.endsWith(')')) {
    return cents(-convertBody(text.slice(1, -1).replace(PAREN_RS, '')));
  }

  const match = SIGN_PREFIX.exec(text);
  const sign1 = match?.[1];
  const sign2 = match?.[2];
  if (match === null || (sign1 !== undefined && sign2 !== undefined)) {
    throw invalidFormat();
  }
  const magnitude = convertBody(match[3] ?? '');
  const sign = sign1 ?? sign2;
  const negative = sign === '-' || sign === '−';
  return cents(negative ? -magnitude : magnitude);
}

function groupThousands(digits: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += '.';
    out += digits[i];
  }
  return out;
}

export function formatBRL(value: Cents): string {
  const safe = cents(value);
  const digits = String(safe < 0 ? 0 - safe : safe).padStart(3, '0');
  const whole = digits.slice(0, -2);
  const fraction = digits.slice(-2);
  return `${safe < 0 ? '-' : ''}R$ ${groupThousands(whole)},${fraction}`;
}

// Texto de dinheiro dos ViewModels (ADR-0032): saída `−R$ 12,80` (U+2212), entrada `+R$ 3.200,00`,
// zero `R$ 0,00`. Único lugar que monta esse texto; `formatBRL` fica para totais sem sinal de direção.
export function exibirBRL(value: Cents): string {
  const texto = formatBRL(value);
  if (value < 0) return `−${texto.slice(1)}`;
  return value > 0 ? `+${texto}` : texto;
}

export function fromDb(value: string | number | bigint): Cents {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') {
    throw new MoneyError('invalid_format', 'o valor do banco precisa ser texto, número ou bigint');
  }
  if (typeof value === 'number') return cents(value);

  if (typeof value === 'bigint') {
    if (value > MAX_SAFE_BIGINT || value < -MAX_SAFE_BIGINT) {
      throw new MoneyError('out_of_range', 'o valor do banco está fora da faixa suportada');
    }
    return cents(Number(value));
  }

  const match = /^(-?)(\d+)$/.exec(value);
  if (match === null) {
    throw new MoneyError('invalid_format', 'o valor do banco precisa ser um inteiro em texto');
  }
  const magnitude = digitsToNumber(match[2] ?? '');
  return cents(match[1] === '-' ? -magnitude : magnitude);
}

export function add(a: Cents, b: Cents): Cents {
  return cents(cents(a) + cents(b));
}

export function sum(values: readonly Cents[]): Cents {
  const list: unknown = values;
  if (!Array.isArray(list)) {
    throw new MoneyError('invalid_format', 'a lista de valores precisa ser um array');
  }
  let total = cents(0);
  for (const value of values) {
    total = add(total, value);
  }
  return total;
}

export function negate(value: Cents): Cents {
  return cents(0 - cents(value));
}
