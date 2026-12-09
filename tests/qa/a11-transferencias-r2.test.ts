// QA independente, rodada 2, do detector de transferências (A11, #143).
// Foco: cardinalidade máxima (força bruta), determinismo, desempate, fronteiras, teto de 150 e pureza.
// Dados sintéticos apenas. Sem Date.now() nem Math.random(): gerador mulberry32 com semente fixa.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Cents } from '../../src/domain/money';
import {
  validateTransaction,
  type NormalizedTransaction,
  type TransactionType,
} from '../../src/domain/transactions';
import { detectTransfers, type TransferMatch } from '../../src/domain/transfers';

const c = (n: number): Cents => n as Cents;
const DIA_MS = 86400000;

// ---------- utilitários ----------

function at<T>(arr: readonly T[], i: number): T {
  const v = arr[i];
  if (v === undefined) throw new Error(`índice fora do array: ${i}`);
  return v;
}

function tx(
  amount: number,
  over: Partial<Omit<NormalizedTransaction, 'amount'>> = {},
): NormalizedTransaction {
  return {
    source: 'manual',
    accountRef: 'santander',
    date: '2026-10-10',
    description: 'Movimento',
    currency: 'BRL',
    type: amount < 0 ? 'expense' : 'income',
    status: 'posted',
    ...over,
    amount: c(amount),
  };
}

/** mulberry32: gerador determinístico. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(arr: readonly T[], r: () => number): T {
  return at(arr, Math.floor(r() * arr.length));
}

function shuffle<T>(arr: readonly T[], r: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const x = at(a, i);
    a[i] = at(a, j);
    a[j] = x;
  }
  return a;
}

/** Data civil "YYYY-MM-DD" = base + k dias, calculada por Date.UTC (referência independente). */
function dia(base: string, k: number): string {
  const [y, m, d] = base.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) + k * DIA_MS).toISOString().slice(0, 10);
}

/** Número de dias civis entre duas datas (referência independente, via UTC). */
function diffDias(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / DIA_MS;
}

// ---------- referência: força bruta do ótimo lexicográfico ----------

const EXCLUIDOS: ReadonlySet<string> = new Set([
  'credit_card_purchase',
  'credit_card_payment',
  'investment',
  'refund',
]);
const DICA_FORTE = /\b(transferencia|transf|pix|ted|doc)\b/u;

function normalizaRef(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/gu, ' ').trim();
}

function forte(t: NormalizedTransaction): boolean {
  return t.type === 'transfer' || DICA_FORTE.test(normalizaRef(t.description));
}

function elegivel(t: NormalizedTransaction): boolean {
  return t.amount !== 0 && !EXCLUIDOS.has(t.type);
}

interface Trio {
  card: number;
  soma: number;
  fracos: number;
}

/** Melhor trio (cardinalidade desc, soma de dias asc, pares fracos asc) por enumeração exaustiva. */
function otimoPorForcaBruta(txs: readonly NormalizedTransaction[], w: number): Trio {
  const saidas: number[] = [];
  const entradas: number[] = [];
  txs.forEach((t, i) => {
    if (!elegivel(t)) return;
    if (t.amount < 0) saidas.push(i);
    if (t.amount > 0) entradas.push(i);
  });
  let melhor: Trio | undefined;
  const usadas = new Set<number>();
  const melhorQue = (a: Trio, b: Trio): boolean =>
    a.card !== b.card ? a.card > b.card : a.soma !== b.soma ? a.soma < b.soma : a.fracos < b.fracos;
  const rec = (k: number, atual: Trio): void => {
    if (k === saidas.length) {
      if (melhor === undefined || melhorQue(atual, melhor)) melhor = { ...atual };
      return;
    }
    const oi = at(saidas, k);
    const o = at(txs, oi);
    rec(k + 1, atual); // esta saída fica sem par
    for (const ii of entradas) {
      if (usadas.has(ii)) continue;
      const n = at(txs, ii);
      if (n.amount + o.amount !== 0 || n.accountRef === o.accountRef) continue;
      const d = diffDias(o.date, n.date);
      if (d > w) continue;
      usadas.add(ii);
      rec(k + 1, {
        card: atual.card + 1,
        soma: atual.soma + d,
        fracos: atual.fracos + (forte(o) && forte(n) ? 0 : 1),
      });
      usadas.delete(ii);
    }
  };
  rec(0, { card: 0, soma: 0, fracos: 0 });
  return melhor ?? { card: 0, soma: 0, fracos: 0 };
}

/** Trio do resultado do detector, medido pelos mesmos critérios. Também checa a validade dos pares. */
function trioDoResultado(
  txs: readonly NormalizedTransaction[],
  matches: readonly TransferMatch[],
  w: number,
): Trio {
  const usados = matches.flatMap((m) => [m.outflowIndex, m.inflowIndex]);
  expect(new Set(usados).size, 'índice usado em dois pares').toBe(usados.length);
  let soma = 0;
  let fracos = 0;
  for (const m of matches) {
    const o = at(txs, m.outflowIndex);
    const n = at(txs, m.inflowIndex);
    expect(o.amount, 'saída tem que ser negativa').toBeLessThan(0);
    expect(n.amount, 'entrada tem que ser positiva').toBeGreaterThan(0);
    expect(n.amount + o.amount, 'mesmo módulo').toBe(0);
    expect(o.accountRef, 'contas diferentes').not.toBe(n.accountRef);
    expect(elegivel(o) && elegivel(n), 'tipo elegível').toBe(true);
    const d = diffDias(o.date, n.date);
    expect(d, 'dentro da janela').toBeLessThanOrEqual(w);
    const ambos = forte(o) && forte(n);
    expect(m.confidence, 'confiança alta só com dois lados fortes').toBe(ambos ? 'high' : 'medium');
    soma += d;
    if (!ambos) fracos++;
  }
  return { card: matches.length, soma, fracos };
}

// ---------- geradores de lotes pequenos (válidos pelo validateTransaction) ----------

const CONTAS = ['a', 'b', 'c', 'd'];
const DESCRICOES = [
  'Pix enviado',
  'Pix recebido',
  'Transferência',
  'TED',
  'Compra mercado',
  'Jantar',
  'Doc 12',
  'Entrada',
];
const TIPOS_SAIDA: TransactionType[] = [
  'expense',
  'transfer',
  'other',
  'credit_card_purchase',
  'investment',
  'credit_card_payment',
];
const TIPOS_ENTRADA: TransactionType[] = [
  'income',
  'transfer',
  'other',
  'refund',
  'investment',
  'credit_card_payment',
];
const VALORES = [100, 100, 200, 101];

function lotePequeno(r: () => number): NormalizedTransaction[] {
  const base = pick(['2026-02-26', '2026-12-29', '2028-02-27', '2026-10-10'], r);
  const nOut = 1 + Math.floor(r() * 5);
  const nIn = 1 + Math.floor(r() * 5);
  const out: NormalizedTransaction[] = [];
  for (let i = 0; i < nOut; i++) {
    out.push(
      tx(-pick(VALORES, r), {
        type: pick(TIPOS_SAIDA, r),
        accountRef: pick(CONTAS, r),
        date: dia(base, Math.floor(r() * 5)),
        description: pick(DESCRICOES, r),
      }),
    );
  }
  for (let i = 0; i < nIn; i++) {
    out.push(
      tx(pick(VALORES, r), {
        type: pick(TIPOS_ENTRADA, r),
        accountRef: pick(CONTAS, r),
        date: dia(base, Math.floor(r() * 5)),
        description: pick(DESCRICOES, r),
      }),
    );
  }
  return out;
}

// ---------- guloso ingênuo (só para mostrar que um cenário discrimina) ----------

/** Saídas na ordem do array; cada uma pega a entrada livre mais próxima (empate: primeira no array). */
function gulosoIngenuo(txs: readonly NormalizedTransaction[], w: number): number {
  const usadas = new Set<number>();
  let n = 0;
  for (const o of txs) {
    if (o.amount >= 0) continue;
    let melhor = -1;
    let melhorD = Number.POSITIVE_INFINITY;
    txs.forEach((x, j) => {
      if (x.amount <= 0 || usadas.has(j) || x.accountRef === o.accountRef) return;
      if (x.amount + o.amount !== 0) return;
      const d = diffDias(o.date, x.date);
      if (d <= w && d < melhorD) {
        melhorD = d;
        melhor = j;
      }
    });
    if (melhor >= 0) {
      usadas.add(melhor);
      n++;
    }
  }
  return n;
}

/** Maior emparelhamento bipartito (Kuhn): referência de cardinalidade em lotes grandes. */
function cardinalidadeKuhn(txs: readonly NormalizedTransaction[], w: number): number {
  const saidas: number[] = [];
  const entradas: number[] = [];
  txs.forEach((t, i) => {
    if (!elegivel(t)) return;
    if (t.amount < 0) saidas.push(i);
    if (t.amount > 0) entradas.push(i);
  });
  const adj = new Map<number, number[]>();
  for (const oi of saidas) {
    const o = at(txs, oi);
    adj.set(
      oi,
      entradas.filter((ni) => {
        const n = at(txs, ni);
        return (
          n.amount + o.amount === 0 &&
          n.accountRef !== o.accountRef &&
          diffDias(o.date, n.date) <= w
        );
      }),
    );
  }
  const casadaCom = new Map<number, number>();
  const aumenta = (o: number, visto: Set<number>): boolean => {
    for (const n of adj.get(o) ?? []) {
      if (visto.has(n)) continue;
      visto.add(n);
      const anterior = casadaCom.get(n);
      if (anterior === undefined || aumenta(anterior, visto)) {
        casadaCom.set(n, o);
        return true;
      }
    }
    return false;
  };
  let total = 0;
  for (const o of saidas) if (aumenta(o, new Set())) total++;
  return total;
}

/** Lista de pares em conteúdo ("descrição saída|descrição entrada"), sem índice. */
function paresPorConteudo(txs: readonly NormalizedTransaction[], w: number): string[] {
  return detectTransfers(txs, { windowDays: w })
    .map((m) => `${at(txs, m.outflowIndex).description}|${at(txs, m.inflowIndex).description}`)
    .sort();
}

// ======================================================================================

describe('A11 QA r2 — cardinalidade máxima contra força bruta', () => {
  it('800 lotes pequenos (até 5 saídas e 5 entradas): o resultado atinge o ótimo lexicográfico (cardinalidade, soma de dias, pares fracos)', () => {
    const r = prng(20261209);
    for (let rodada = 0; rodada < 800; rodada++) {
      const txs = lotePequeno(r);
      for (const t of txs)
        expect(validateTransaction(t).ok, 'gerador produz lançamento válido').toBe(true);
      const w = Math.floor(r() * 4); // 0..3
      const resultado = detectTransfers(txs, { windowDays: w });
      const obtido = trioDoResultado(txs, resultado, w);
      const otimo = otimoPorForcaBruta(txs, w);
      expect(obtido, `rodada ${rodada}, janela ${w}`).toEqual(otimo);
    }
  });

  it('cadeia de 4 contas (A→B→C→D, mesmo valor, mesmo dia): em todas as 720 ordens do array o resultado é 3 pares', () => {
    const base = [
      tx(-10000, { accountRef: 'A', description: 'A envia' }),
      tx(10000, { accountRef: 'B', description: 'B recebe' }),
      tx(-10000, { accountRef: 'B', description: 'B envia' }),
      tx(10000, { accountRef: 'C', description: 'C recebe' }),
      tx(-10000, { accountRef: 'C', description: 'C envia' }),
      tx(10000, { accountRef: 'D', description: 'D recebe' }),
    ];
    let algumIngenuoPerde = false;
    for (const ordem of permutacoes(base.length)) {
      const txs = ordem.map((i) => at(base, i));
      expect(detectTransfers(txs, { windowDays: 0 })).toHaveLength(3);
      if (gulosoIngenuo(txs, 0) < 3) algumIngenuoPerde = true;
    }
    expect(algumIngenuoPerde, 'o cenário discrimina: o guloso ingênuo perde em alguma ordem').toBe(
      true,
    );
  });

  it('cadeias e cruzamentos com janela de 1 a 3 dias: em todas as 720 ordens, o resultado iguala a força bruta', () => {
    for (const w of [1, 2, 3]) {
      const base = [
        tx(-10000, { accountRef: 'A', date: dia('2026-12-30', 0), description: 'A1' }),
        tx(10000, { accountRef: 'B', date: dia('2026-12-30', 2), description: 'B1' }),
        tx(-10000, { accountRef: 'B', date: dia('2026-12-30', 1), description: 'B2' }),
        tx(10000, { accountRef: 'C', date: dia('2026-12-30', 3), description: 'C1' }),
        tx(-10000, { accountRef: 'C', date: dia('2026-12-30', 2), description: 'C2' }),
        tx(10000, { accountRef: 'D', date: dia('2026-12-30', 1), description: 'D1' }),
      ];
      const otimo = otimoPorForcaBruta(base, w);
      for (const ordem of permutacoes(base.length)) {
        const txs = ordem.map((i) => at(base, i));
        const obtido = trioDoResultado(txs, detectTransfers(txs, { windowDays: w }), w);
        expect(obtido, `janela ${w}, ordem ${ordem.join(',')}`).toEqual(otimo);
      }
    }
  });
});

describe('A11 QA r2 — determinismo', () => {
  it('embaralhar 200 lotes com descrições únicas 20 vezes cada: o conjunto de pares (com índice mapeado para o lançamento) não muda', () => {
    const r = prng(77);
    for (let rodada = 0; rodada < 200; rodada++) {
      const lote = lotePequeno(r).map((t, i) => ({ ...t, description: `U${rodada}-${i}` }));
      const w = Math.floor(r() * 4);
      const chave = (m: TransferMatch[], txs: readonly NormalizedTransaction[]) =>
        m
          .map(
            (x) =>
              `${at(txs, x.outflowIndex).description}|${at(txs, x.inflowIndex).description}|${x.confidence}`,
          )
          .sort();
      const esperado = chave(detectTransfers(lote, { windowDays: w }), lote);
      for (let k = 0; k < 20; k++) {
        const emb = shuffle(lote, r);
        expect(chave(detectTransfers(emb, { windowDays: w }), emb), `rodada ${rodada}`).toEqual(
          esperado,
        );
      }
    }
  });

  it('entradas idênticas (mesmo conteúdo): o conjunto de pares por conteúdo não muda sob permutação', () => {
    const r = prng(91);
    const base = [
      tx(-10000, { accountRef: 'santander', description: 'Pix enviado', date: '2026-10-10' }),
      tx(-10000, { accountRef: 'santander', description: 'Pix enviado', date: '2026-10-10' }),
      tx(10000, { accountRef: 'nubank', description: 'Pix recebido', date: '2026-10-10' }),
      tx(10000, { accountRef: 'nubank', description: 'Pix recebido', date: '2026-10-10' }),
    ];
    const esperado = paresPorConteudo(base, 0);
    expect(esperado).toHaveLength(2);
    for (let k = 0; k < 30; k++) expect(paresPorConteudo(shuffle(base, r), 0)).toEqual(esperado);
  });
});

describe('A11 QA r2 — desempate', () => {
  it('mesmo número de pares: vence a menor soma de dias (não só o menor dia por par)', () => {
    // O1 d0 e O2 d2 (conta a); I1 d1 (conta b) e I2 d3 (conta c). Janela 3.
    // Pares possíveis: O1-I1 (1) + O2-I2 (1) = soma 2. Alternativa O1-I2 (3) + O2-I1 (1) = soma 4.
    const txs = [
      tx(-10000, { accountRef: 'a', date: '2026-10-10', description: 'O1' }),
      tx(-10000, { accountRef: 'a', date: '2026-10-12', description: 'O2' }),
      tx(10000, { accountRef: 'b', date: '2026-10-11', description: 'I1' }),
      tx(10000, { accountRef: 'c', date: '2026-10-13', description: 'I2' }),
    ];
    const m = detectTransfers(txs, { windowDays: 3 });
    expect(m.map((x) => [x.outflowIndex, x.inflowIndex])).toEqual([
      [0, 2],
      [1, 3],
    ]);
    expect(trioDoResultado(txs, m, 3)).toEqual(otimoPorForcaBruta(txs, 3));
  });

  it('mesmo número de pares e mesma soma de dias: vence o conjunto com mais pares de confiança alta', () => {
    // O_s (Pix, a, d0), O_g (Compra, c, d0); I_s (Pix recebido, b, d1), I_g (Entrada, d, d0).
    // X: O_s-I_s (1 dia, alta) + O_g-I_g (0, média): soma 1, 1 fraco.
    // Y: O_s-I_g (0, média) + O_g-I_s (1, média): soma 1, 2 fracos. X vence.
    const txs = [
      tx(-10000, { accountRef: 'a', date: '2026-10-10', description: 'Pix enviado' }),
      tx(-10000, { accountRef: 'c', date: '2026-10-10', description: 'Compra mercado' }),
      tx(10000, { accountRef: 'b', date: '2026-10-11', description: 'Pix recebido' }),
      tx(10000, { accountRef: 'd', date: '2026-10-10', description: 'Entrada' }),
    ];
    const m = detectTransfers(txs, { windowDays: 1 });
    expect(m).toEqual([
      { outflowIndex: 0, inflowIndex: 2, confidence: 'high' },
      { outflowIndex: 1, inflowIndex: 3, confidence: 'medium' },
    ]);
  });

  it('dias antes de confiança (ordem documentada no cabeçalho): entrada genérica no mesmo dia vence a Pix de 1 dia', () => {
    const txs = [
      tx(-10000, { accountRef: 'a', date: '2026-10-10', description: 'Pix enviado' }),
      tx(10000, { accountRef: 'b', date: '2026-10-10', description: 'Entrada' }),
      tx(10000, { accountRef: 'c', date: '2026-10-11', description: 'Pix recebido' }),
    ];
    expect(detectTransfers(txs, { windowDays: 1 })).toEqual([
      { outflowIndex: 0, inflowIndex: 1, confidence: 'medium' },
    ]);
  });
});

describe('A11 QA r2 — fronteiras', () => {
  const pares = (a: string, b: string, w: number) =>
    detectTransfers(
      [tx(-10000, { date: a, accountRef: 'a' }), tx(10000, { date: b, accountRef: 'b' })],
      {
        windowDays: w,
      },
    ).length;

  it('janela 0 aceita só a mesma data civil, inclusive na virada de ano e de mês', () => {
    expect(pares('2026-12-31', '2026-12-31', 0)).toBe(1);
    expect(pares('2026-12-31', '2027-01-01', 0)).toBe(0);
    expect(pares('2026-02-28', '2026-03-01', 0)).toBe(0);
  });

  it('virada de ano e de mês com janela 1 casa; anos bissextos e não bissextos contam certo', () => {
    expect(pares('2026-12-31', '2027-01-01', 1)).toBe(1);
    expect(pares('2026-02-28', '2026-03-01', 1)).toBe(1); // 2026 não é bissexto: 1 dia
    expect(pares('2028-02-28', '2028-03-01', 1)).toBe(0); // 2028 é bissexto: 2 dias
    expect(pares('2028-02-28', '2028-03-01', 2)).toBe(1);
    expect(pares('2000-02-28', '2000-03-01', 1)).toBe(0); // 2000 é bissexto (divisível por 400)
    expect(pares('2100-02-28', '2100-03-01', 1)).toBe(1); // 2100 não é bissexto (divisível por 100)
    expect(pares('2024-02-29', '2024-03-01', 1)).toBe(1);
    expect(pares('1999-12-31', '2000-01-01', 1)).toBe(1);
  });

  it('propriedade: 500 pares de datas entre 1900 e 2200 têm diferença exata (casa com w = diff, não com w = diff - 1)', () => {
    const r = prng(1900);
    const inicio = Date.UTC(1900, 0, 1) / DIA_MS;
    const fim = Date.UTC(2200, 11, 31) / DIA_MS;
    for (let k = 0; k < 500; k++) {
      const a = dia('1970-01-01', inicio + Math.floor(r() * (fim - inicio)));
      const b = dia('1970-01-01', inicio + Math.floor(r() * (fim - inicio)));
      const d = diffDias(a, b);
      expect(pares(a, b, d), `${a} vs ${b}`).toBe(1);
      if (d >= 1) expect(pares(a, b, d - 1), `${a} vs ${b} com janela ${d - 1}`).toBe(0);
    }
  });

  it('mesma conta nos dois lados nunca pareia, mas não impede o par com uma terceira conta', () => {
    const txs = [
      tx(-10000, { accountRef: 'santander' }),
      tx(10000, { accountRef: 'santander' }),
      tx(10000, { accountRef: 'nubank' }),
    ];
    expect(detectTransfers(txs, { windowDays: 0 })).toEqual([
      { outflowIndex: 0, inflowIndex: 2, confidence: 'medium' },
    ]);
  });

  it('valor zero, zero contra zero e saída zero nunca pareiam', () => {
    expect(detectTransfers([tx(0), tx(0, { accountRef: 'nubank' })], { windowDays: 5 })).toEqual(
      [],
    );
    expect(
      detectTransfers([tx(-10000), tx(0, { accountRef: 'nubank' })], { windowDays: 5 }),
    ).toEqual([]);
  });

  it('valor fracionário, não seguro ou data inexistente são excluídos sem lançar erro', () => {
    const pai = { windowDays: 2 };
    expect(detectTransfers([tx(-100.5), tx(100.5, { accountRef: 'nubank' })], pai)).toEqual([]);
    expect(detectTransfers([tx(-(2 ** 53)), tx(2 ** 53, { accountRef: 'nubank' })], pai)).toEqual(
      [],
    );
    expect(
      detectTransfers(
        [tx(-10000, { date: '2026-02-30' }), tx(10000, { accountRef: 'nubank' })],
        pai,
      ),
    ).toEqual([]);
    expect(
      detectTransfers(
        [tx(-10000, { date: '2026-13-01' }), tx(10000, { accountRef: 'nubank' })],
        pai,
      ),
    ).toEqual([]);
    expect(
      detectTransfers([tx(-10000, { accountRef: '' }), tx(10000, { accountRef: 'nubank' })], pai),
    ).toEqual([]);
  });

  it('sinal que não bate com o tipo é excluído (income com valor negativo não vira saída)', () => {
    const txs = [tx(-10000, { type: 'income' }), tx(10000, { accountRef: 'nubank' })];
    expect(detectTransfers(txs, { windowDays: 2 })).toEqual([]);
  });

  it('tipos excluídos nos dois lados, com valores e datas perfeitamente casados', () => {
    for (const t of [
      'credit_card_purchase',
      'credit_card_payment',
      'investment',
      'refund',
    ] as const) {
      const saida =
        t === 'refund'
          ? tx(-10000, { type: 'other' })
          : tx(-10000, {
              type:
                t === 'credit_card_purchase' || t === 'investment' || t === 'credit_card_payment'
                  ? t
                  : 'expense',
            });
      const entrada =
        t === 'refund'
          ? tx(10000, { accountRef: 'nubank', type: 'refund' })
          : tx(10000, {
              accountRef: 'nubank',
              type: t === 'investment' || t === 'credit_card_payment' ? t : 'income',
            });
      expect(detectTransfers([saida, entrada], { windowDays: 2 }), t).toEqual([]);
    }
  });
});

describe('A11 QA r2 — teto de 150 por lado (MAX_OPTIMAL_COMPONENT_SIDE)', () => {
  /** Lote denso: n saídas e n entradas de 100 em contas distintas, datas espalhadas. */
  function denso(n: number, espalhamento: number, w: number, contas: number, seed: number) {
    const r = prng(seed);
    const txs: NormalizedTransaction[] = [];
    for (let i = 0; i < n; i++) {
      txs.push(
        tx(-10000, {
          accountRef: `o${Math.floor(r() * contas)}`,
          date: dia('2026-03-01', Math.floor(r() * espalhamento)),
          description: `S${i}`,
        }),
      );
      txs.push(
        tx(10000, {
          accountRef: `i${Math.floor(r() * contas)}`,
          date: dia('2026-03-01', Math.floor(r() * espalhamento)),
          description: `E${i}`,
        }),
      );
    }
    return { txs, w };
  }

  it('150 saídas e 150 entradas numa componente (caminho exato): iguala a referência de Kuhn e roda em menos de 2 s', () => {
    for (const [espalhamento, w, contas, seed] of [
      [1, 0, 150, 1],
      [10, 2, 8, 2],
      [30, 3, 5, 3],
      [30, 1, 150, 4],
    ] as const) {
      const { txs } = denso(150, espalhamento, w, contas, seed);
      const t0 = performance.now();
      const m = detectTransfers(txs, { windowDays: w });
      const ms = performance.now() - t0;
      expect(m.length, `espalhamento ${espalhamento}, janela ${w}`).toBe(cardinalidadeKuhn(txs, w));
      expect(ms, `tempo com 150x150 (${espalhamento}d, janela ${w})`).toBeLessThan(2000);
    }
  });

  it('151 saídas e 151 entradas no mesmo dia (acima do teto, guloso): mesmo número de pares, válido e determinístico', () => {
    const { txs } = denso(151, 1, 0, 151, 9);
    const t0 = performance.now();
    const m = detectTransfers(txs, { windowDays: 0 });
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(m).toHaveLength(151);
    const r = prng(5);
    for (let k = 0; k < 5; k++) {
      expect(paresPorConteudo(shuffle(txs, r), 0)).toEqual(paresPorConteudo(txs, 0));
    }
  });

  it('lote de 400 lançamentos (200 saídas e 200 entradas em 180 dias, acima de 150 por lado): roda em menos de 2 s, é válido, não passa do máximo', () => {
    const { txs } = denso(200, 180, 2, 8, 2026);
    const t0 = performance.now();
    const m = detectTransfers(txs, { windowDays: 2 });
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);
    const obtido = trioDoResultado(txs, m, 2);
    expect(obtido.card).toBeLessThanOrEqual(cardinalidadeKuhn(txs, 2));
    const r = prng(6);
    expect(paresPorConteudo(shuffle(txs, r), 2)).toEqual(paresPorConteudo(txs, 2));
  });

  it.fails(
    'KNOWN (A11 r2, gravidade média): a cardinalidade máxima vale também acima do teto de 150 (hoje falha na instância da seed 1..30)',
    () => {
      let achada: { txs: NormalizedTransaction[]; w: number } | undefined;
      for (let seed = 1; seed <= 30 && achada === undefined; seed++) {
        const r = prng(seed);
        const txs: NormalizedTransaction[] = Array.from({ length: 400 }, (_, i) => {
          const sinal = r() < 0.5 ? -1 : 1;
          return tx(sinal * 5000, {
            accountRef: `k${Math.floor(r() * 8)}`,
            date: dia('2026-03-01', Math.floor(r() * 180)),
            description: `P${i}`,
            type: sinal < 0 ? 'expense' : 'income',
          });
        });
        if (detectTransfers(txs, { windowDays: 2 }).length < cardinalidadeKuhn(txs, 2))
          achada = { txs, w: 2 };
      }
      if (achada === undefined) throw new Error('sem instância');
      expect(detectTransfers(achada.txs, { windowDays: achada.w }).length).toBe(
        cardinalidadeKuhn(achada.txs, achada.w),
      );
    },
  );
});

describe('A11 QA r2 — pureza de src/domain/transfers', () => {
  const pasta = join(import.meta.dirname, '..', '..', 'src', 'domain', 'transfers');
  const arquivos = readdirSync(pasta).filter((f) => f.endsWith('.ts'));
  const semComentarios = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\/\/[^\n]*/gu, '');

  it('há arquivos a checar e nenhum importa node:*, fs, fetch, relógio, aleatoriedade ou Date', () => {
    expect(arquivos.length).toBeGreaterThan(0);
    const proibidos: RegExp[] = [
      /from\s+['"]node:/u,
      /from\s+['"](fs|path|crypto|child_process|http|https)['"]/u,
      /\bfetch\s*\(/u,
      /Date\.now/u,
      /Math\.random/u,
      /\bnew\s+Date\b/u,
      /\bDate\b/u,
      /\bprocess\b/u,
      /\bperformance\b/u,
      /require\s*\(/u,
    ];
    for (const f of arquivos) {
      const codigo = semComentarios(readFileSync(join(pasta, f), 'utf8'));
      for (const re of proibidos) expect(re.test(codigo), `${f} casa ${re}`).toBe(false);
    }
  });
});

// ---------- permutações ----------

function* permutacoes(n: number): Generator<number[]> {
  const a = Array.from({ length: n }, (_, i) => i);
  function* gen(k: number): Generator<number[]> {
    if (k === n) {
      yield [...a];
      return;
    }
    for (let i = k; i < n; i++) {
      const ak = at(a, k);
      const ai = at(a, i);
      a[k] = ai;
      a[i] = ak;
      yield* gen(k + 1);
      a[k] = ak;
      a[i] = ai;
    }
  }
  yield* gen(0);
}
