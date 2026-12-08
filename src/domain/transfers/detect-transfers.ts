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

/**
 * Teto de segurança do pareamento ótimo: componente (mesmo valor, datas encadeadas dentro da
 * janela) com mais de 150 saídas ou 150 entradas usa o pareamento guloso por proximidade em vez
 * do Hungarian (custo O(n^3)). Acima do teto o resultado continua determinístico e sem reuso,
 * mas deixa de garantir cardinalidade máxima. Valores iguais em tal volume são improváveis.
 */
export const MAX_OPTIMAL_COMPONENT_SIDE = 150;

interface Leg {
  index: number;
  day: number;
  key: string;
  strong: boolean;
  account: string;
}

interface Pair {
  out: Leg;
  inn: Leg;
  strong: boolean;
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

function compareLegs(a: Leg, b: Leg): number {
  return compareText(a.key, b.key) || a.index - b.index;
}

function isEdge(o: Leg, n: Leg, windowDays: number): boolean {
  return o.account !== n.account && Math.abs(o.day - n.day) <= windowDays;
}

/**
 * Hungarian (matriz quadrada, custos BigInt). Células sem aresta custam `penalty`, maior que a
 * soma de qualquer conjunto de arestas reais: minimizar o total maximiza o nº de pares e, entre
 * os máximos, minimiza o custo real.
 */
function optimalPairs(outs: Leg[], ins: Leg[], windowDays: number): Pair[] {
  const nOut = outs.length;
  const nIn = ins.length;
  const size = Math.max(nOut, nIn);
  const k = BigInt(Math.min(nOut, nIn));
  // Custo lexicográfico: soma de dias, depois nº de pares fracos, depois desempate canônico.
  const weakBase = k + 1n;
  const tieBase = k * BigInt(nOut) * BigInt(nIn) + 1n;
  const penalty = (BigInt(windowDays) * weakBase + weakBase) * tieBase * k + 1n;

  const cost = (i: number, j: number): bigint => {
    const o = outs[i];
    const n = ins[j];
    if (o === undefined || n === undefined || !isEdge(o, n, windowDays)) return penalty;
    const days = BigInt(Math.abs(o.day - n.day));
    const weak = o.strong && n.strong ? 0n : 1n;
    return (days * weakBase + weak) * tieBase + BigInt(i * nIn + j);
  };

  const u: bigint[] = new Array<bigint>(size + 1).fill(0n);
  const v: bigint[] = new Array<bigint>(size + 1).fill(0n);
  const p: number[] = new Array<number>(size + 1).fill(0);
  const way: number[] = new Array<number>(size + 1).fill(0);

  for (let i = 1; i <= size; i += 1) {
    p[0] = i;
    let j0 = 0;
    const minv: bigint[] = new Array<bigint>(size + 1).fill(-1n);
    const used: boolean[] = new Array<boolean>(size + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0] ?? 0;
      let delta = -1n;
      let j1 = 0;
      for (let j = 1; j <= size; j += 1) {
        if (used[j]) continue;
        const cur = cost(i0 - 1, j - 1) - (u[i0] ?? 0n) - (v[j] ?? 0n);
        const m = minv[j] ?? -1n;
        if (m === -1n || cur < m) {
          minv[j] = cur;
          way[j] = j0;
        }
        const mj = minv[j] ?? 0n;
        if (delta === -1n || mj < delta) {
          delta = mj;
          j1 = j;
        }
      }
      for (let j = 0; j <= size; j += 1) {
        if (used[j]) {
          const pj = p[j] ?? 0;
          u[pj] = (u[pj] ?? 0n) + delta;
          v[j] = (v[j] ?? 0n) - delta;
        } else {
          minv[j] = (minv[j] ?? 0n) - delta;
        }
      }
      j0 = j1;
    } while ((p[j0] ?? 0) !== 0);
    do {
      const j1 = way[j0] ?? 0;
      p[j0] = p[j1] ?? 0;
      j0 = j1;
    } while (j0 !== 0);
  }

  const pairs: Pair[] = [];
  for (let j = 1; j <= size; j += 1) {
    const o = outs[(p[j] ?? 0) - 1];
    const n = ins[j - 1];
    if (o !== undefined && n !== undefined && isEdge(o, n, windowDays)) {
      pairs.push({ out: o, inn: n, strong: o.strong && n.strong });
    }
  }
  return pairs;
}

/** Acima do teto: para cada saída (ordem canônica), a melhor entrada livre. Sem alocar arestas. */
function greedyPairs(outs: Leg[], ins: Leg[], windowDays: number): Pair[] {
  const taken = new Set<Leg>();
  const pairs: Pair[] = [];
  for (const o of outs) {
    let best: Leg | undefined;
    let bestDiff = 0;
    let bestStrong = false;
    for (const n of ins) {
      if (taken.has(n) || !isEdge(o, n, windowDays)) continue;
      const diff = Math.abs(o.day - n.day);
      const strong = o.strong && n.strong;
      if (best === undefined || diff < bestDiff || (diff === bestDiff && strong && !bestStrong)) {
        best = n;
        bestDiff = diff;
        bestStrong = strong;
      }
    }
    if (best !== undefined) {
      taken.add(best);
      pairs.push({ out: o, inn: best, strong: bestStrong });
    }
  }
  return pairs;
}

/**
 * Pareia saídas e entradas de valor oposto. Resolve por grupo de valor absoluto e, dentro dele,
 * por componentes de datas encadeadas (lacuna > windowDays separa). Em cada componente: máxima
 * cardinalidade; entre os máximos, menor soma de dias, depois mais pares de confiança alta, depois
 * ordem canônica dos campos (nunca a ordem do array; só o índice separa transações idênticas).
 * O resultado sai ordenado de forma canônica.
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

  const groups = new Map<number, { outs: Leg[]; ins: Leg[] }>();
  txs.forEach((t, index) => {
    if (!validateTransaction(t).ok || t.amount === 0 || INELIGIBLE_TYPES.has(t.type)) return;
    const leg: Leg = {
      index,
      day: epochDay(t.date),
      key: canonicalKey(t),
      strong: isStrongSignal(t),
      account: t.accountRef,
    };
    const abs = Math.abs(t.amount);
    const group = groups.get(abs) ?? { outs: [], ins: [] };
    (t.amount < 0 ? group.outs : group.ins).push(leg);
    groups.set(abs, group);
  });

  const chosen: Pair[] = [];
  for (const { outs, ins } of groups.values()) {
    if (outs.length === 0 || ins.length === 0) continue;
    // Componentes por data: ordena por dia e corta onde a lacuna passa da janela.
    const all = [
      ...outs.map((leg) => ({ leg, isOut: true })),
      ...ins.map((leg) => ({ leg, isOut: false })),
    ].sort((a, b) => a.leg.day - b.leg.day);
    let start = 0;
    for (let i = 1; i <= all.length; i += 1) {
      const prev = all[i - 1];
      const cur = all[i];
      if (cur !== undefined && prev !== undefined && cur.leg.day - prev.leg.day <= windowDays) {
        continue;
      }
      const part = all.slice(start, i);
      start = i;
      const cOuts = part.filter((x) => x.isOut).map((x) => x.leg);
      const cIns = part.filter((x) => !x.isOut).map((x) => x.leg);
      if (cOuts.length === 0 || cIns.length === 0) continue;
      cOuts.sort(compareLegs);
      cIns.sort(compareLegs);
      const tooBig =
        cOuts.length > MAX_OPTIMAL_COMPONENT_SIDE || cIns.length > MAX_OPTIMAL_COMPONENT_SIDE;
      chosen.push(
        ...(tooBig ? greedyPairs(cOuts, cIns, windowDays) : optimalPairs(cOuts, cIns, windowDays)),
      );
    }
  }

  chosen.sort(
    (a, b) =>
      compareText(a.out.key, b.out.key) ||
      compareText(a.inn.key, b.inn.key) ||
      a.out.index - b.out.index ||
      a.inn.index - b.inn.index,
  );

  return chosen.map((c) => ({
    outflowIndex: c.out.index,
    inflowIndex: c.inn.index,
    confidence: c.strong ? 'high' : 'medium',
  }));
}
