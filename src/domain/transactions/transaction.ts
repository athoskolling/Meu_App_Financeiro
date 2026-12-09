import type { Cents } from '../money';

const SOURCES = ['open_finance', 'caju_ocr', 'manual'] as const;
export type TransactionSource = (typeof SOURCES)[number];
const VALID_SOURCES: ReadonlySet<unknown> = new Set(SOURCES);

const SIGN_BY_TYPE = {
  income: 'positive',
  expense: 'negative',
  transfer: 'any',
  credit_card_purchase: 'negative',
  credit_card_payment: 'any',
  refund: 'positive',
  investment: 'any',
  other: 'any',
} as const;
export type TransactionType = keyof typeof SIGN_BY_TYPE;
type SignRule = (typeof SIGN_BY_TYPE)[TransactionType];
const SIGN_RULE_BY_TYPE: ReadonlyMap<unknown, SignRule> = new Map(Object.entries(SIGN_BY_TYPE));

const STATUSES = ['pending', 'posted'] as const;
export type TransactionStatus = (typeof STATUSES)[number];
const VALID_STATUSES: ReadonlySet<unknown> = new Set(STATUSES);

export interface NormalizedTransaction {
  source: TransactionSource;
  /** Identificador estável da conta (string opaca). */
  accountRef: string;
  /** Só uma dica; nunca a identidade sozinha. */
  externalId?: string;
  /** Data civil "YYYY-MM-DD", sem fuso. */
  date: string;
  /** "HH:mm" quando existir. */
  time?: string;
  postedAt?: string;
  description: string;
  merchantName?: string;
  /** Com sinal: entrada positiva, saída negativa. */
  amount: Cents;
  currency: 'BRL';
  type: TransactionType;
  status: TransactionStatus;
}

export type ProblemCode =
  | 'invalid_source'
  | 'empty_account_ref'
  | 'invalid_date'
  | 'invalid_time'
  | 'invalid_posted_at'
  | 'empty_description'
  | 'invalid_amount'
  | 'zero_amount'
  | 'sign_mismatch'
  | 'invalid_currency'
  | 'invalid_type'
  | 'invalid_status';

/** (logs sem dados) */
export interface Problem {
  code: ProblemCode;
  field: keyof NormalizedTransaction;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  ok: boolean;
  problems: Problem[];
}

const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_SHAPE = /^(\d{2}):(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** Data civil real `YYYY-MM-DD` (calendário gregoriano, ano bissexto incluso). */
export function isCivilDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_SHAPE.exec(value);
  if (m === null) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

function isTime(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const m = TIME_SHAPE.exec(value);
  if (m === null) return false;
  return Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === '';
}

/** A entrada pode vir de fonte não confiável; não lança por regra de negócio nem muta o objeto. */
export function validateTransaction(t: NormalizedTransaction): ValidationResult {
  const problems: Problem[] = [];
  const error = (code: ProblemCode, field: Problem['field']): void => {
    problems.push({ code, field, severity: 'error' });
  };

  const input: unknown = t;
  const src: Partial<Record<keyof NormalizedTransaction, unknown>> =
    typeof input === 'object' && input !== null && !Array.isArray(input) ? input : {};

  const source = src.source;
  const accountRef = src.accountRef;
  const date = src.date;
  const time = src.time;
  const postedAt = src.postedAt;
  const description = src.description;
  const amount = src.amount;
  const currency = src.currency;
  const type = src.type;
  const status = src.status;

  if (!VALID_SOURCES.has(source)) error('invalid_source', 'source');
  if (isBlank(accountRef)) error('empty_account_ref', 'accountRef');
  if (!isCivilDate(date)) error('invalid_date', 'date');
  if (time !== undefined && !isTime(time)) error('invalid_time', 'time');
  if (postedAt !== undefined && !isCivilDate(postedAt)) {
    error('invalid_posted_at', 'postedAt');
  }
  if (isBlank(description)) error('empty_description', 'description');

  const signRule = SIGN_RULE_BY_TYPE.get(type);

  if (typeof amount !== 'number' || !Number.isSafeInteger(amount)) {
    error('invalid_amount', 'amount');
  } else if (amount === 0) {
    problems.push({ code: 'zero_amount', field: 'amount', severity: 'warning' });
  } else if ((amount > 0 && signRule === 'negative') || (amount < 0 && signRule === 'positive')) {
    error('sign_mismatch', 'amount');
  }

  if (currency !== 'BRL') error('invalid_currency', 'currency');
  if (signRule === undefined) error('invalid_type', 'type');
  if (!VALID_STATUSES.has(status)) error('invalid_status', 'status');

  return { ok: !problems.some((p) => p.severity === 'error'), problems };
}
