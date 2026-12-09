// QA independente da A41 (#248): propriedades de detectTransfers com exclusão lógica.
// Dados sintéticos gerados por PRNG (mulberry32) com semente fixa. Sem Date.now nem Math.random.
// Propriedades: (1) excluídos = array filtrado, com índices mapeados de volta; (2) nenhum excluído
// no resultado e nenhum índice reutilizado; (3) pares válidos; (4) cardinalidade máxima (força
// bruta); (5) metamórfica: inserir cópia excluída de um item não muda o resultado; (6) idempotência.
import { describe, expect, it } from 'vitest';
import type { Cents } from '../../src/domain/money';
import type { NormalizedTransaction, TransactionType } from '../../src/domain/transactions';
import { detectTransfers, type TransferMatch } from '../../src/domain/transfers';

type Item = NormalizedTransaction & { isDeleted?: boolean };

const DIA_MS = 86400000;
const BASE_MS = Date.UTC(2026, 9, 1); // 2026-10-01
const CONTAS = ['conta-a', 'conta-b', 'cartao-c'] as const;
const DESCRICOES = [
  'Transferência entre contas próprias',
  'Pix enviado',
  'Pix recebido',
  'Compra mercado',
  'Pagamento fatura',
];
const TIPOS_SAIDA: TransactionType[] = [
  'expense',
  'transfer',
  'other',
  'credit_card_payment',
  'investment',
  'credit_card_purchase',
];
const TIPOS_ENTRADA: TransactionType[] = [
  'income',
  'transfer',
  'other',
  'credit_card_payment',
  'investment',
  'refund',
];
const INELEGIVEIS = new Set<string>([
  'credit_card_purchase',
  'credit_card_payment',
  'investment',
  'refund',
]);
const SEMENTES = Array.from({ length: 250 }, (_, i) => 1000 + i * 7919);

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

const pick = <T>(xs: readonly T[], r: () => number): T => xs[Math.floor(r() * xs.length)] as T;

function dia(k: number): string {
  return new Date(BASE_MS + k * DIA_MS).toISOString().slice(0, 10);
}

function diasEntre(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / DIA_MS;
}

/** Gera n itens sintéticos e válidos. Quase metade é saída, quase metade é entrada. */
function gerar(r: () => number, n: number): Item[] {
  const itens: Item[] = [];
  for (let i = 0; i < n; i += 1) {
    const saida = r() < 0.5;
    const abs = pick([100, 250, 1000, 10000], r);
    const amount = saida ? -abs : abs;
    const base: NormalizedTransaction = {
      source: 'manual',
      accountRef: pick(CONTAS, r),
      date: dia(Math.floor(r() * 7)),
      description: pick(DESCRICOES, r),
      currency: 'BRL',
      type: pick(saida ? TIPOS_SAIDA : TIPOS_ENTRADA, r),
      status: 'posted',
      amount: amount as Cents,
    };
    const x = r();
    if (x < 0.35) itens.push({ ...base, isDeleted: true });
    else if (x < 0.55) itens.push({ ...base, isDeleted: false });
    else itens.push(base);
  }
  return itens;
}

/** Força bruta da cardinalidade máxima entre itens vivos e elegíveis (n pequeno). */
function cardinalidadeMaxima(vivos: readonly Item[], windowDays: number): number {
  const elegiveis = vivos.filter((t) => !INELEGIVEIS.has(t.type));
  const outs = elegiveis.filter((t) => t.amount < 0);
  const ins = elegiveis.filter((t) => t.amount > 0);
  const aresta = (o: Item, n: Item): boolean =>
    o.amount + n.amount === 0 &&
    o.accountRef !== n.accountRef &&
    diasEntre(o.date, n.date) <= windowDays;
  const rec = (i: number, usadas: number): number => {
    const o = outs[i];
    if (o === undefined) return 0;
    let melhor = rec(i + 1, usadas);
    ins.forEach((n, j) => {
      if ((usadas & (1 << j)) === 0 && aresta(o, n)) {
        melhor = Math.max(melhor, 1 + rec(i + 1, usadas | (1 << j)));
      }
    });
    return melhor;
  };
  return rec(0, 0);
}

function chaves(ms: readonly TransferMatch[]): string[] {
  return ms.map((m) => `${m.outflowIndex}-${m.inflowIndex}-${m.confidence}`);
}

describe('A41 propriedades: exclusão lógica no pareamento', () => {
  it('(1) resultado com excluídos == resultado do array filtrado, com índices mapeados de volta', () => {
    for (const seed of SEMENTES) {
      const r = prng(seed);
      const txs = gerar(r, 1 + Math.floor(r() * 40));
      const opts = { windowDays: pick([0, 1, 2, 3], r) };
      const vivos = txs.flatMap((t, i) => (t.isDeleted === true ? [] : [i]));
      const real = detectTransfers(txs, opts);
      const esperado = detectTransfers(
        vivos.map((i) => txs[i] as Item),
        opts,
      ).map((m) => ({
        outflowIndex: vivos[m.outflowIndex] as number,
        inflowIndex: vivos[m.inflowIndex] as number,
        confidence: m.confidence,
      }));
      expect(real, `seed ${seed}`).toEqual(esperado);
    }
  });

  it('(2) nenhum excluído no resultado, nenhum índice reutilizado, índices dentro do array', () => {
    for (const seed of SEMENTES) {
      const r = prng(seed);
      const txs = gerar(r, 1 + Math.floor(r() * 40));
      const m = detectTransfers(txs, { windowDays: pick([0, 1, 2, 3], r) });
      const usados: number[] = [];
      for (const p of m) {
        expect(txs[p.outflowIndex]?.isDeleted, `seed ${seed}`).not.toBe(true);
        expect(txs[p.inflowIndex]?.isDeleted, `seed ${seed}`).not.toBe(true);
        usados.push(p.outflowIndex, p.inflowIndex);
      }
      expect(new Set(usados).size, `seed ${seed}`).toBe(usados.length);
    }
  });

  it('(3) cada par é válido: saída < 0, entrada > 0, mesmo valor absoluto, contas diferentes, dentro da janela', () => {
    for (const seed of SEMENTES) {
      const r = prng(seed);
      const txs = gerar(r, 1 + Math.floor(r() * 40));
      const w = pick([0, 1, 2, 3], r);
      for (const p of detectTransfers(txs, { windowDays: w })) {
        const o = txs[p.outflowIndex] as Item;
        const n = txs[p.inflowIndex] as Item;
        expect(o.amount < 0 && n.amount > 0 && o.amount + n.amount === 0, `seed ${seed}`).toBe(
          true,
        );
        expect(o.accountRef !== n.accountRef, `seed ${seed}`).toBe(true);
        expect(diasEntre(o.date, n.date) <= w, `seed ${seed}`).toBe(true);
        expect(INELEGIVEIS.has(o.type) || INELEGIVEIS.has(n.type), `seed ${seed}`).toBe(false);
      }
    }
  });

  it('(4) cardinalidade máxima: igual à força bruta sobre os vivos, com ou sem excluídos no array', () => {
    let casos = 0;
    for (const seed of SEMENTES) {
      const r = prng(seed);
      const txs = gerar(r, 1 + Math.floor(r() * 12));
      const w = pick([0, 1, 2, 3], r);
      const vivos = txs.filter((t) => t.isDeleted !== true);
      const obtido = detectTransfers(txs, { windowDays: w }).length;
      expect(obtido, `seed ${seed}`).toBe(cardinalidadeMaxima(vivos, w));
      casos += 1;
    }
    expect(casos).toBe(SEMENTES.length);
  });

  it('(5) metamórfica: inserir uma cópia excluída de um item em posição aleatória não muda o resultado', () => {
    for (const seed of SEMENTES) {
      const r = prng(seed);
      const txs = gerar(r, 1 + Math.floor(r() * 40));
      const opts = { windowDays: pick([0, 1, 2, 3], r) };
      const antes = detectTransfers(txs, opts);

      const origem = Math.floor(r() * txs.length);
      const posicao = Math.floor(r() * (txs.length + 1));
      const copia: Item = { ...(txs[origem] as Item), isDeleted: true };
      const novos = [...txs.slice(0, posicao), copia, ...txs.slice(posicao)];
      // Índice antigo -> novo: itens a partir de `posicao` deslocam uma casa.
      const novoIndice = (i: number): number => (i < posicao ? i : i + 1);
      const esperado = antes.map((m) => ({
        outflowIndex: novoIndice(m.outflowIndex),
        inflowIndex: novoIndice(m.inflowIndex),
        confidence: m.confidence,
      }));
      expect(detectTransfers(novos, opts), `seed ${seed}`).toEqual(esperado);
    }
  });

  it('(6) idempotência: duas chamadas com a mesma entrada dão o mesmo resultado, sem mutar a entrada', () => {
    for (const seed of SEMENTES.slice(0, 80)) {
      const r = prng(seed);
      const txs = gerar(r, 1 + Math.floor(r() * 30));
      const opts = { windowDays: pick([0, 1, 2, 3], r) };
      const antes = JSON.stringify(txs);
      const a = detectTransfers(txs, opts);
      const b = detectTransfers(txs, opts);
      expect(chaves(b), `seed ${seed}`).toEqual(chaves(a));
      expect(JSON.stringify(txs), `seed ${seed}`).toBe(antes);
    }
  });
});
