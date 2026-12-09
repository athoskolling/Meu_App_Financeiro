// QA independente, rodada 3, do detector de transferências (A11, #143).
// Foco: acima do teto de componente (Hopcroft-Karp). Cardinalidade contra Kuhn, reuso, determinismo,
// tempo, estruturas adversariais e regressão do campo `type` na chave canônica.
// Dados sintéticos apenas. Sem Date.now() nem Math.random(): mulberry32 com semente fixa.
import { describe, expect, it } from 'vitest';
import type { Cents } from '../../src/domain/money';
import type { NormalizedTransaction, TransactionType } from '../../src/domain/transactions';
import { detectTransfers, type TransferMatch } from '../../src/domain/transfers';
import { MAX_OPTIMAL_COMPONENT_SIDE } from '../../src/domain/transfers/detect-transfers';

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

/** Data civil "YYYY-MM-DD" = base + k dias (referência via Date.UTC). */
function dia(base: string, k: number): string {
  const [y, m, d] = base.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) + k * DIA_MS).toISOString().slice(0, 10);
}

function diffDias(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / DIA_MS;
}

function permutacoes(n: number): number[][] {
  const out: number[][] = [];
  const a = Array.from({ length: n }, (_, i) => i);
  const gen = (k: number): void => {
    if (k === n) {
      out.push([...a]);
      return;
    }
    for (let i = k; i < n; i++) {
      const ak = at(a, k);
      const ai = at(a, i);
      a[k] = ai;
      a[i] = ak;
      gen(k + 1);
      a[k] = ak;
      a[i] = ai;
    }
  };
  gen(0);
  return out;
}

// ---------- regras de elegibilidade (espelham a spec 5.5 e a r2) ----------

const EXCLUIDOS: ReadonlySet<string> = new Set([
  'credit_card_purchase',
  'credit_card_payment',
  'investment',
  'refund',
]);
const DICA_FORTE = /\b(transferencia|transf|pix|ted|doc)\b/u;

function normaliza(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/gu, ' ').trim();
}

function forte(t: NormalizedTransaction): boolean {
  return t.type === 'transfer' || DICA_FORTE.test(normaliza(t.description));
}

function elegivel(t: NormalizedTransaction): boolean {
  return t.amount !== 0 && !EXCLUIDOS.has(t.type);
}

// ---------- referências e lotes ----------

/** Maior emparelhamento bipartito (Kuhn, recursivo): referência de cardinalidade. */
function kuhn(txs: readonly NormalizedTransaction[], w: number): number {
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

/**
 * Maior lado (saídas ou entradas) de uma componente, medido como o detector mede: por valor
 * absoluto, cadeia de datas com lacuna > w corta. Serve para garantir que o teste de fato passa
 * pelo caminho acima do teto.
 */
function ladoMaximoDeComponente(txs: readonly NormalizedTransaction[], w: number): number {
  const grupos = new Map<number, { day: number; isOut: boolean }[]>();
  txs.forEach((t) => {
    if (!elegivel(t)) return;
    const day = Date.parse(t.date) / DIA_MS;
    const lista = grupos.get(Math.abs(t.amount)) ?? [];
    lista.push({ day, isOut: t.amount < 0 });
    grupos.set(Math.abs(t.amount), lista);
  });
  let maximo = 0;
  for (const lista of grupos.values()) {
    lista.sort((a, b) => a.day - b.day);
    let i = 0;
    while (i < lista.length) {
      let j = i + 1;
      while (j < lista.length && at(lista, j).day - at(lista, j - 1).day <= w) j++;
      let outs = 0;
      let ins = 0;
      for (let k = i; k < j; k++) {
        if (at(lista, k).isOut) outs++;
        else ins++;
      }
      maximo = Math.max(maximo, outs, ins);
      i = j;
    }
  }
  return maximo;
}

/** Checa validade de cada par e que nenhum índice aparece em dois pares. */
function validarPares(
  txs: readonly NormalizedTransaction[],
  matches: readonly TransferMatch[],
  w: number,
): void {
  const usados = matches.flatMap((m) => [m.outflowIndex, m.inflowIndex]);
  expect(new Set(usados).size, 'índice reutilizado em dois pares').toBe(usados.length);
  for (const m of matches) {
    const o = at(txs, m.outflowIndex);
    const n = at(txs, m.inflowIndex);
    expect(o.amount < 0 && n.amount > 0, 'sinais opostos').toBe(true);
    expect(n.amount + o.amount, 'mesmo módulo').toBe(0);
    expect(o.accountRef !== n.accountRef, 'contas diferentes').toBe(true);
    expect(elegivel(o) && elegivel(n), 'tipo elegível').toBe(true);
    expect(diffDias(o.date, n.date) <= w, 'dentro da janela').toBe(true);
    expect(m.confidence, 'confiança').toBe(forte(o) && forte(n) ? 'high' : 'medium');
  }
}

/** Conteúdo de cada par (sem índice): sob permutação, deve ser idêntico. */
function conteudo(
  txs: readonly NormalizedTransaction[],
  matches: readonly TransferMatch[],
): string[] {
  const chave = (t: NormalizedTransaction) =>
    JSON.stringify([t.date, t.time ?? '', t.accountRef, t.description, t.type, t.amount]);
  return matches
    .map(
      (m) => `${chave(at(txs, m.outflowIndex))}|${chave(at(txs, m.inflowIndex))}|${m.confidence}`,
    )
    .sort();
}

/** Lote denso: n lançamentos, sinal e conta sorteados, datas espalhadas em `espalhamento` dias. */
function loteDenso(
  r: () => number,
  n: number,
  espalhamento: number,
  contas: number,
  valores: readonly number[],
): NormalizedTransaction[] {
  const txs: NormalizedTransaction[] = [];
  for (let i = 0; i < n; i++) {
    const sinal = r() < 0.5 ? -1 : 1;
    const valor = valores.length === 1 ? (valores[0] ?? 5000) : pick(valores, r);
    txs.push(
      tx(sinal * valor, {
        accountRef: `k${Math.floor(r() * contas)}`,
        date: dia('2026-03-01', Math.floor(r() * espalhamento)),
        description: `P${i}`,
        type: (sinal < 0 ? 'expense' : 'income') as TransactionType,
      }),
    );
  }
  return txs;
}

// ======================================================================================

describe('A11 QA r3 — acima do teto: cardinalidade contra Kuhn', () => {
  it('instância da seed 4 da r2 (400 lançamentos, janela 2; o guloso dava 162): Kuhn dá 166 e o detector dá 166', () => {
    const r = prng(4);
    const txs: NormalizedTransaction[] = Array.from({ length: 400 }, (_, i) => {
      const sinal = r() < 0.5 ? -1 : 1;
      return tx(sinal * 5000, {
        accountRef: `k${Math.floor(r() * 8)}`,
        date: dia('2026-03-01', Math.floor(r() * 180)),
        description: `P${i}`,
        type: sinal < 0 ? 'expense' : 'income',
      });
    });
    expect(ladoMaximoDeComponente(txs, 2)).toBeGreaterThan(MAX_OPTIMAL_COMPONENT_SIDE);
    expect(kuhn(txs, 2)).toBe(166);
    const m = detectTransfers(txs, { windowDays: 2 });
    validarPares(txs, m, 2);
    expect(m).toHaveLength(166);
  });

  it('200 lotes densos de 320 a 400 lançamentos (janela 0 a 3, 2 a 8 contas, valores mistos): zero perdas contra Kuhn', () => {
    const r = prng(3203);
    let acimaDoTeto = 0;
    for (let k = 0; k < 200; k++) {
      const n = 320 + Math.floor(r() * 81);
      const espalhamento = pick([1, 2, 5, 30, 180], r);
      const contas = 2 + Math.floor(r() * 7);
      const w = Math.floor(r() * 4);
      const valores = r() < 0.5 ? [5000] : [5000, 3300];
      const txs = loteDenso(r, n, espalhamento, contas, valores);
      if (ladoMaximoDeComponente(txs, w) > MAX_OPTIMAL_COMPONENT_SIDE) acimaDoTeto++;
      const m = detectTransfers(txs, { windowDays: w });
      validarPares(txs, m, w);
      expect(
        m.length,
        `lote ${k}: n=${n}, espalhamento=${espalhamento}, janela=${w}, contas=${contas}`,
      ).toBe(kuhn(txs, w));
    }
    // Cobertura: quantos lotes de fato passaram pelo caminho acima do teto (medido: ~61 de 200).
    expect(acimaDoTeto).toBeGreaterThanOrEqual(50);
  }, 120000);

  it('60 lotes de 320 a 400 numa única componente gigante (espalhamento 60 dias, janela 2): lado da componente acima do teto e zero perdas', () => {
    const r = prng(6060);
    for (let k = 0; k < 60; k++) {
      const n = 320 + Math.floor(r() * 81);
      const contas = 2 + Math.floor(r() * 7);
      const txs = loteDenso(r, n, 60, contas, [5000]);
      expect(ladoMaximoDeComponente(txs, 2), `lote ${k}`).toBeGreaterThan(
        MAX_OPTIMAL_COMPONENT_SIDE,
      );
      const m = detectTransfers(txs, { windowDays: 2 });
      validarPares(txs, m, 2);
      expect(m.length, `lote ${k}: n=${n}, contas=${contas}`).toBe(kuhn(txs, 2));
    }
  }, 120000);

  it('limite do teto: 150 por lado (Hungarian) e 151 por lado (Hopcroft-Karp) iguais a Kuhn, com e sem reuso', () => {
    for (const lado of [150, 151]) {
      const txs: NormalizedTransaction[] = [];
      for (let i = 0; i < lado; i++) {
        txs.push(tx(-10000, { accountRef: `o${i}`, description: `S${i}` }));
        txs.push(tx(10000, { accountRef: `i${i}`, description: `E${i}` }));
      }
      const m = detectTransfers(txs, { windowDays: 0 });
      validarPares(txs, m, 0);
      expect(m, `lado ${lado}`).toHaveLength(lado);
      expect(kuhn(txs, 0)).toBe(lado);
    }
  });

  it('estrutura adversária acima do teto: K(151,151) no mesmo dia, saídas em excesso (300 x 5) e cadeia com emparelhamento perfeito', () => {
    // K(151,151): todas as saídas casam com todas as entradas (contas distintas, mesmo dia).
    const kn: NormalizedTransaction[] = [];
    for (let i = 0; i < 151; i++) {
      kn.push(tx(-10000, { accountRef: `o${i}`, description: `S${i}` }));
      kn.push(tx(10000, { accountRef: `i${i}`, description: `E${i}` }));
    }
    expect(detectTransfers(kn, { windowDays: 0 })).toHaveLength(151);

    // Excesso de saídas: só 5 entradas podem casar.
    const excesso: NormalizedTransaction[] = [];
    for (let i = 0; i < 300; i++)
      excesso.push(tx(-10000, { accountRef: `o${i}`, description: `S${i}` }));
    for (let i = 0; i < 5; i++)
      excesso.push(tx(10000, { accountRef: `i${i}`, description: `E${i}` }));
    const mExc = detectTransfers(excesso, { windowDays: 0 });
    validarPares(excesso, mExc, 0);
    expect(mExc).toHaveLength(5);
    expect(detectTransfers(excesso.slice(0, 300), { windowDays: 0 })).toEqual([]);

    // Cadeia: saída k casa com entrada k (mesmo dia) e com entrada k+1 (1 dia). Há emparelhamento
    // perfeito de 200; o resultado tem que atingi-lo em qualquer ordem do array.
    const base = '2026-12-30';
    const cadeia: NormalizedTransaction[] = [];
    for (let k = 0; k < 200; k++) {
      cadeia.push(tx(-10000, { accountRef: `a${k}`, date: dia(base, k), description: `S${k}` }));
      cadeia.push(tx(10000, { accountRef: `b${k}`, date: dia(base, k), description: `E${k}` }));
    }
    expect(kuhn(cadeia, 1)).toBe(200);
    const r = prng(42);
    for (let e = 0; e < 10; e++) {
      const emb = shuffle(cadeia, r);
      const m = detectTransfers(emb, { windowDays: 1 });
      validarPares(emb, m, 1);
      expect(m).toHaveLength(200);
    }
  });
});

describe('A11 QA r3 — acima do teto: determinismo, reuso e entrada', () => {
  it('determinismo acima do teto: 12 embaralhamentos de 8 lotes densos dão o mesmo conteúdo de pares', () => {
    const r = prng(5150);
    let acimaDoTeto = 0;
    for (let k = 0; k < 8; k++) {
      const w = 1 + (k % 2);
      const txs = loteDenso(r, 360 + k * 5, 60, 6, [5000]);
      if (ladoMaximoDeComponente(txs, w) > MAX_OPTIMAL_COMPONENT_SIDE) acimaDoTeto++;
      const base = conteudo(txs, detectTransfers(txs, { windowDays: w }));
      for (let e = 0; e < 12; e++) {
        const emb = shuffle(txs, r);
        expect(
          conteudo(emb, detectTransfers(emb, { windowDays: w })),
          `lote ${k}, embaralhamento ${e}`,
        ).toEqual(base);
      }
    }
    expect(acimaDoTeto).toBeGreaterThanOrEqual(6);
  });

  it('transações idênticas acima do teto (mesma data, conta, descrição e tipo): conteúdo invariante sob permutação', () => {
    const r = prng(7);
    // 160 saídas e 160 entradas em um único dia: todas as de um lado são idênticas entre si.
    const txs: NormalizedTransaction[] = [];
    for (let i = 0; i < 160; i++) {
      txs.push(
        tx(-10000, { accountRef: 'santander', description: 'Pix enviado', date: '2026-10-10' }),
      );
      txs.push(
        tx(10000, { accountRef: 'nubank', description: 'Pix recebido', date: '2026-10-10' }),
      );
    }
    const m = detectTransfers(txs, { windowDays: 0 });
    validarPares(txs, m, 0);
    expect(m).toHaveLength(160);
    const base = conteudo(txs, m);
    for (let e = 0; e < 5; e++) {
      const emb = shuffle(txs, r);
      expect(conteudo(emb, detectTransfers(emb, { windowDays: 0 }))).toEqual(base);
    }
  });

  it('não muta a entrada e reexecutar dá o mesmo resultado (lote de 400)', () => {
    const txs = loteDenso(prng(88), 400, 180, 8, [5000]);
    const antes = JSON.stringify(txs);
    const m1 = detectTransfers(txs, { windowDays: 2 });
    const m2 = detectTransfers(txs, { windowDays: 2 });
    expect(JSON.stringify(txs)).toBe(antes);
    expect(m2).toEqual(m1);
  });

  it('entrada só de um lado acima do teto retorna [] e lote vazio retorna []', () => {
    const soSaidas = Array.from({ length: 300 }, (_, i) => tx(-10000, { accountRef: `o${i}` }));
    expect(detectTransfers(soSaidas, { windowDays: 5 })).toEqual([]);
    expect(detectTransfers([], { windowDays: 5 })).toEqual([]);
  });
});

describe('A11 QA r3 — tempo', () => {
  function medianaMs(f: () => void, vezes: number): number {
    const t: number[] = [];
    for (let i = 0; i < vezes; i++) {
      const t0 = performance.now();
      f();
      t.push(performance.now() - t0);
    }
    t.sort((a, b) => a - b);
    return at(t, Math.floor(t.length / 2));
  }

  it('400 lançamentos densos com componente acima do teto: mediana de 5 execuções abaixo de 1000 ms', () => {
    const txs = loteDenso(prng(2026), 400, 60, 8, [5000]);
    expect(ladoMaximoDeComponente(txs, 2)).toBeGreaterThan(MAX_OPTIMAL_COMPONENT_SIDE);
    const ms = medianaMs(() => detectTransfers(txs, { windowDays: 2 }), 5);
    expect(ms, `mediana ${ms.toFixed(1)} ms`).toBeLessThan(1000);
  });

  it('1000 lançamentos densos: termina em menos de 3 s e iguala Kuhn', () => {
    const txs = loteDenso(prng(1000), 1000, 180, 8, [5000]);
    expect(ladoMaximoDeComponente(txs, 2)).toBeGreaterThan(MAX_OPTIMAL_COMPONENT_SIDE);
    const t0 = performance.now();
    const m = detectTransfers(txs, { windowDays: 2 });
    const ms = performance.now() - t0;
    expect(ms, `tempo ${ms.toFixed(1)} ms`).toBeLessThan(3000);
    validarPares(txs, m, 2);
    expect(m.length).toBe(kuhn(txs, 2));
  }, 120000);
});

describe('A11 QA r3 — regressão do `type` na chave canônica', () => {
  it('mesma data, conta e descrição com tipos diferentes: a saída escolhida não depende da ordem do array', () => {
    // Duas saídas idênticas exceto pelo tipo (expense e other), uma entrada. Só uma sai pareada.
    const base = [
      tx(-10000, {
        accountRef: 'a',
        date: '2026-10-10',
        description: 'Movimento',
        type: 'expense',
      }),
      tx(-10000, { accountRef: 'a', date: '2026-10-10', description: 'Movimento', type: 'other' }),
      tx(10000, { accountRef: 'b', date: '2026-10-10', description: 'Entrada', type: 'income' }),
    ];
    const tipos = new Set<string>();
    for (const ordem of permutacoes(base.length)) {
      const txs = ordem.map((i) => at(base, i));
      const m = detectTransfers(txs, { windowDays: 0 });
      expect(m).toHaveLength(1);
      tipos.add(at(txs, at(m, 0).outflowIndex).type);
    }
    expect(tipos.size, `tipos pareados: ${[...tipos].join(', ')}`).toBe(1);
  });
});
