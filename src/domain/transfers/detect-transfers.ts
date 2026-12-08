// Spec 5.5: transferência interna = valores opostos, mesmo módulo, contas diferentes,
// janela curta de datas. Cada transação entra em no máximo um par.
// Puro e determinístico: não lê relógio e não depende da ordem do array de entrada.

import { normalizeText, validateTransaction, type NormalizedTransaction } from '../transactions';

export interface DetectTransfersOptions {
  /** Janela máxima, em dias corridos, entre a data da saída e a da entrada (inteiro >= 0). */
  windowDays: number;
}

export interface TransferMatch {
  outflowIndex: number;
  inflowIndex: number;
  confidence: 'high' | 'medium';
}

export type TransferErrorCode = 'invalid_window_days';

export class TransferError extends Error {
  readonly code: TransferErrorCode;

  constructor(code: TransferErrorCode, message: string) {
    super(message);
    this.name = 'TransferError';
    this.code = code;
  }
}

/** Tipos com regra própria (cartão, caixinha/investimento, estorno): nunca viram par. */
const INELIGIBLE_TYPES: ReadonlySet<string> = new Set([
  'credit_card_purchase',
  'credit_card_payment',
  'investment',
  'refund',
]);

const TRANSFER_HINT = /\b(transferencia|transf|pix|ted|doc)\b/u;

interface Candidate {
  outflow: number;
  inflow: number;
  dayDiff: number;
  strong: boolean;
  outKey: string;
  inKey: string;
}

/** Dias desde 1970-01-01 para uma data civil válida (algoritmo de Hinnant, sem Date). */
function epochDay(date: string): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Ordem canônica dos campos: (date, time ?? '', accountRef, description). */
function canonicalKey(t: NormalizedTransaction): string {
  return JSON.stringify([t.date, t.time ?? '', t.accountRef, t.description]);
}

function isStrongSignal(t: NormalizedTransaction): boolean {
  return t.type === 'transfer' || TRANSFER_HINT.test(normalizeText(t.description));
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Pareia saídas e entradas. Desempate: menor diferença de dias; depois confiança alta;
 * depois ordem canônica dos campos (nunca a ordem do array). Só o índice desempata
 * transações idênticas entre si. O resultado sai ordenado de forma canônica.
 */
export function detectTransfers(
  txs: readonly NormalizedTransaction[],
  opts: DetectTransfersOptions,
): TransferMatch[] {
  const windowDays: unknown = opts?.windowDays;
  if (typeof windowDays !== 'number' || !Number.isSafeInteger(windowDays) || windowDays < 0) {
    throw new TransferError(
      'invalid_window_days',
      'windowDays precisa ser um inteiro seguro maior ou igual a zero',
    );
  }

  const days = new Map<number, number>();
  const keys = new Map<number, string>();
  const byAbsAmount = new Map<number, { outs: number[]; ins: number[] }>();
  txs.forEach((t, i) => {
    if (!validateTransaction(t).ok || t.amount === 0 || INELIGIBLE_TYPES.has(t.type)) return;
    days.set(i, epochDay(t.date));
    keys.set(i, canonicalKey(t));
    const abs = Math.abs(t.amount);
    const bucket = byAbsAmount.get(abs) ?? { outs: [], ins: [] };
    (t.amount < 0 ? bucket.outs : bucket.ins).push(i);
    byAbsAmount.set(abs, bucket);
  });

  const candidates: Candidate[] = [];
  for (const { outs, ins } of byAbsAmount.values()) {
    for (const o of outs) {
      const out = txs[o];
      if (out === undefined) continue;
      for (const n of ins) {
        const inn = txs[n];
        if (inn === undefined || inn.accountRef === out.accountRef) continue;
        const dayDiff = Math.abs((days.get(o) ?? 0) - (days.get(n) ?? 0));
        if (dayDiff > windowDays) continue;
        candidates.push({
          outflow: o,
          inflow: n,
          dayDiff,
          strong: isStrongSignal(out) && isStrongSignal(inn),
          outKey: keys.get(o) ?? '',
          inKey: keys.get(n) ?? '',
        });
      }
    }
  }

  candidates.sort(
    (a, b) =>
      a.dayDiff - b.dayDiff ||
      Number(b.strong) - Number(a.strong) ||
      compareText(a.outKey, b.outKey) ||
      compareText(a.inKey, b.inKey) ||
      a.outflow - b.outflow ||
      a.inflow - b.inflow,
  );

  const used = new Set<number>();
  const chosen: Candidate[] = [];
  for (const c of candidates) {
    if (used.has(c.outflow) || used.has(c.inflow)) continue;
    used.add(c.outflow);
    used.add(c.inflow);
    chosen.push(c);
  }

  chosen.sort(
    (a, b) =>
      compareText(a.outKey, b.outKey) ||
      compareText(a.inKey, b.inKey) ||
      a.outflow - b.outflow ||
      a.inflow - b.inflow,
  );

  return chosen.map((c) => ({
    outflowIndex: c.outflow,
    inflowIndex: c.inflow,
    confidence: c.strong ? 'high' : 'medium',
  }));
}
