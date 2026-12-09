import { describe, expect, it } from 'vitest';
import type { Cents } from '../../../src/domain/money';
import type { NormalizedTransaction } from '../../../src/domain/transactions';
import { MAX_OPTIMAL_COMPONENT_SIDE } from '../../../src/domain/transfers/detect-transfers';
import { detectTransfers } from '../../../src/domain/transfers';

/**
 * A11 r3 — componentes acima de MAX_OPTIMAL_COMPONENT_SIDE usam Hopcroft-Karp: cardinalidade
 * máxima e determinismo (o ótimo do critério secundário não é garantido nesse caminho).
 */

function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function dia(base: number): string {
  const d = new Date(Date.UTC(2026, 0, 1 + base));
  return d.toISOString().slice(0, 10);
}

function gerar(seed: number, n: number): NormalizedTransaction[] {
  const r = prng(seed);
  return Array.from({ length: n }, (_, i) => {
    const sinal = r() < 0.5 ? -1 : 1;
    return {
      source: 'open_finance',
      accountRef: `k${Math.floor(r() * 8)}`,
      date: dia(Math.floor(r() * 180)),
      description: `P${i}`,
      currency: 'BRL',
      type: sinal < 0 ? 'expense' : 'income',
      status: 'posted',
      amount: (sinal * 5000) as Cents,
    };
  });
}

/** Referência simples: caminhos aumentantes recursivos (Kuhn) sobre o grafo de valor único. */
function cardinalidadeReferencia(txs: NormalizedTransaction[], w: number): number {
  const day = (t: NormalizedTransaction) => Date.parse(`${t.date}T00:00:00Z`) / 86400000;
  const outs = txs.filter((t) => t.amount < 0);
  const ins = txs.filter((t) => t.amount > 0);
  const dono: number[] = new Array<number>(ins.length).fill(-1);
  const tenta = (u: number, vistos: Set<number>): boolean => {
    const o = outs[u];
    if (o === undefined) return false;
    for (let j = 0; j < ins.length; j += 1) {
      const n = ins[j];
      if (n === undefined || vistos.has(j)) continue;
      if (o.accountRef === n.accountRef || Math.abs(day(o) - day(n)) > w) continue;
      vistos.add(j);
      const d = dono[j] ?? -1;
      if (d === -1 || tenta(d, vistos)) {
        dono[j] = u;
        return true;
      }
    }
    return false;
  };
  let total = 0;
  for (let u = 0; u < outs.length; u += 1) if (tenta(u, new Set())) total += 1;
  return total;
}

describe('A11 r3 — detectTransfers acima do teto de componente', () => {
  it('a instância densa realmente passa do teto', () => {
    const txs = gerar(4, 400);
    expect(txs.filter((t) => t.amount < 0).length).toBeGreaterThan(MAX_OPTIMAL_COMPONENT_SIDE);
    expect(txs.filter((t) => t.amount > 0).length).toBeGreaterThan(MAX_OPTIMAL_COMPONENT_SIDE);
  });

  it.each([1, 4, 7, 11])('cardinalidade igual à referência (seed %i)', (seed) => {
    const txs = gerar(seed, 400);
    expect(detectTransfers(txs, { windowDays: 2 }).length).toBe(cardinalidadeReferencia(txs, 2));
  });

  it('sem reuso: cada transação aparece em no máximo um par', () => {
    const pares = detectTransfers(gerar(4, 400), { windowDays: 2 });
    const usados = pares.flatMap((p) => [p.outflowIndex, p.inflowIndex]);
    expect(new Set(usados).size).toBe(usados.length);
  });

  it('determinismo sob embaralhamento da entrada', () => {
    const txs = gerar(4, 400);
    const base = detectTransfers(txs, { windowDays: 2 });
    const r = prng(99);
    const ordem = txs.map((_, i) => i);
    for (let i = ordem.length - 1; i > 0; i -= 1) {
      const j = Math.floor(r() * (i + 1));
      [ordem[i], ordem[j]] = [ordem[j] as number, ordem[i] as number];
    }
    const embaralhado = ordem.map((i) => txs[i] as NormalizedTransaction);
    const outro = detectTransfers(embaralhado, { windowDays: 2 });
    const ident = (lista: NormalizedTransaction[], ps: typeof base) =>
      ps.map((p) => [lista[p.outflowIndex]?.description, lista[p.inflowIndex]?.description]);
    expect(outro.length).toBe(base.length);
    expect(ident(embaralhado, outro)).toEqual(ident(txs, base));
  });
});
