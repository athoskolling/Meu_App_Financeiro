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
 * janela) com mais de 150 saídas ou 150 entradas usa Hopcroft-Karp em vez do Hungarian (custo
 * O(n^3)). Acima do teto continuam garantidos: número
 * máximo de pares, determinismo (independe da ordem do array) e nenhuma transação reutilizada. NÃO
 * é garantido acima do teto o ótimo do critério secundário (menor soma de dias, depois confiança
 * alta): é só melhor esforço, pois as arestas entram em ordem de preferência.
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

/** Ordem canônica dos campos: (date, time ?? '', accountRef, description, type). */
function canonicalKey(t: NormalizedTransaction): string {
  return JSON.stringify([t.date, t.time ?? '', t.accountRef, t.description, t.type]);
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

/**
 * Acima do teto: Hopcroft-Karp (O(E·raiz(V))), cardinalidade máxima em qualquer tamanho. A lista
 * de adjacência de cada saída segue (dias, confiança alta primeiro, ordem canônica) e as saídas
 * entram em ordem canônica, então o algoritmo prefere as melhores arestas; o critério secundário
 * (soma mínima de dias) é só de melhor esforço aqui. Determinístico, sem recursão.
 */
function maxCardinalityPairs(outs: Leg[], ins: Leg[], windowDays: number): Pair[] {
  const nOut = outs.length;
  const nIn = ins.length;
  const adj: number[][] = outs.map((o) => {
    const list: { j: number; days: number; weak: number }[] = [];
    ins.forEach((n, j) => {
      if (isEdge(o, n, windowDays)) {
        list.push({ j, days: Math.abs(o.day - n.day), weak: o.strong && n.strong ? 0 : 1 });
      }
    });
    list.sort((x, y) => x.days - y.days || x.weak - y.weak || x.j - y.j);
    return list.map((e) => e.j);
  });
  const matchOut: number[] = new Array<number>(nOut).fill(-1);
  const matchIn: number[] = new Array<number>(nIn).fill(-1);
  const INF = Number.MAX_SAFE_INTEGER;
  const dist: number[] = new Array<number>(nOut).fill(INF);

  const bfs = (): boolean => {
    const queue: number[] = [];
    for (let u = 0; u < nOut; u += 1) {
      if (matchOut[u] === -1) {
        dist[u] = 0;
        queue.push(u);
      } else dist[u] = INF;
    }
    let found = false;
    for (let head = 0; head < queue.length; head += 1) {
      const u = queue[head] ?? 0;
      for (const j of adj[u] ?? []) {
        const w = matchIn[j] ?? -1;
        if (w === -1) found = true;
        else if (dist[w] === INF) {
          dist[w] = (dist[u] ?? 0) + 1;
          queue.push(w);
        }
      }
    }
    return found;
  };

  const ptr: number[] = new Array<number>(nOut).fill(0);
  const augment = (root: number): boolean => {
    const stack: number[] = [root];
    const via: number[] = []; // via[k]: entrada escolhida a partir de stack[k]
    while (stack.length > 0) {
      const u = stack[stack.length - 1] ?? 0;
      const list = adj[u] ?? [];
      let advanced = false;
      while ((ptr[u] ?? 0) < list.length) {
        const j = list[ptr[u] ?? 0] ?? 0;
        const w = matchIn[j] ?? -1;
        if (w === -1) {
          via[stack.length - 1] = j;
          // Caminho aumentante achado: inverte as arestas ao longo da pilha.
          for (let k = stack.length - 1; k >= 0; k -= 1) {
            const uu = stack[k] ?? 0;
            const jj = via[k] ?? 0;
            matchOut[uu] = jj;
            matchIn[jj] = uu;
          }
          return true;
        }
        if (dist[w] === (dist[u] ?? 0) + 1) {
          via[stack.length - 1] = j;
          stack.push(w);
          advanced = true;
          break;
        }
        ptr[u] = (ptr[u] ?? 0) + 1;
      }
      if (!advanced) {
        dist[u] = INF;
        stack.pop();
        via.length = stack.length;
        const parent = stack[stack.length - 1];
        if (parent !== undefined) ptr[parent] = (ptr[parent] ?? 0) + 1;
      }
    }
    return false;
  };

  while (bfs()) {
    ptr.fill(0);
    for (let u = 0; u < nOut; u += 1) {
      if (matchOut[u] === -1) augment(u);
    }
  }

  const pairs: Pair[] = [];
  outs.forEach((o, u) => {
    const n = ins[matchOut[u] ?? -1];
    if (n !== undefined) pairs.push({ out: o, inn: n, strong: o.strong && n.strong });
  });
  return pairs;
}

/**
 * Pareia saídas e entradas de valor oposto. Resolve por grupo de valor absoluto e, dentro dele,
 * por componentes de datas encadeadas (lacuna > windowDays separa). Em cada componente: máxima
 * cardinalidade; entre os máximos, menor soma de dias, depois mais pares de confiança alta, depois
 * ordem canônica dos campos (nunca a ordem do array; só o índice separa transações idênticas).
 * Acima de MAX_OPTIMAL_COMPONENT_SIDE por lado, a cardinalidade continua máxima, mas esse critério
 * secundário é só melhor esforço.
 * O resultado sai ordenado de forma canônica.
 * Exclusão lógica: itens com `isDeleted === true` são ignorados no pareamento (nunca viram perna
 * de par); os índices devolvidos continuam sendo os do array original.
 */
export function detectTransfers(
  txs: readonly (NormalizedTransaction & { isDeleted?: boolean })[],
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
    if (t.isDeleted === true) return;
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
        ...(tooBig
          ? maxCardinalityPairs(cOuts, cIns, windowDays)
          : optimalPairs(cOuts, cIns, windowDays)),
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
