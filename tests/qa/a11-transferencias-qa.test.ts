// QA independente do detector de transferências (A11, #143). Dados sintéticos apenas.
// Sem Date.now() nem Math.random(): o gerador é mulberry32 com semente fixa.
import { describe, expect, it } from 'vitest';
import type { Cents } from '../../src/domain/money';
import type { NormalizedTransaction, TransactionType } from '../../src/domain/transactions';
import { detectTransfers, TransferError, type TransferMatch } from '../../src/domain/transfers';

const c = (n: number): Cents => n as Cents;
const W = (windowDays: number) => ({ windowDays });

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

const out = (over: Partial<Omit<NormalizedTransaction, 'amount'>> = {}) =>
  tx(-10000, { accountRef: 'santander', ...over });
const inn = (over: Partial<Omit<NormalizedTransaction, 'amount'>> = {}) =>
  tx(10000, { accountRef: 'nubank', ...over });

/** Pares como "descrição da saída|descrição da entrada", independentes de índice. */
function pares(txs: readonly NormalizedTransaction[], windowDays = 2): string[] {
  return detectTransfers(txs, W(windowDays))
    .map((m) => `${txs[m.outflowIndex]?.description}|${txs[m.inflowIndex]?.description}`)
    .sort();
}

/** Gerador determinístico (mulberry32). */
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

function shuffle<T>(arr: readonly T[], rnd: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/** Data civil a partir de um timestamp UTC (referência independente do código sob teste). */
function isoFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Maior emparelhamento bipartito (Kuhn), usado como referência de cardinalidade. */
function maximumMatchingSize(txs: readonly NormalizedTransaction[], windowDays: number): number {
  const outs = txs.flatMap((t, i) => (t.amount < 0 ? [i] : []));
  const ins = txs.flatMap((t, i) => (t.amount > 0 ? [i] : []));
  const adj = new Map<number, number[]>();
  for (const o of outs) {
    const t = txs[o];
    if (!t) continue;
    adj.set(
      o,
      ins.filter((n) => {
        const u = txs[n];
        if (!u || u.accountRef === t.accountRef || u.amount + t.amount !== 0) return false;
        const diff = Math.abs(Date.parse(t.date) - Date.parse(u.date)) / 86400000;
        return diff <= windowDays;
      }),
    );
  }
  const matchIn = new Map<number, number>();
  const tryAug = (o: number, seen: Set<number>): boolean => {
    for (const n of adj.get(o) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      const prev = matchIn.get(n);
      if (prev === undefined || tryAug(prev, seen)) {
        matchIn.set(n, o);
        return true;
      }
    }
    return false;
  };
  let size = 0;
  for (const o of outs) if (tryAug(o, new Set())) size++;
  return size;
}

describe('A11 QA — detectTransfers', () => {
  describe('mesma conta e sinais', () => {
    it('mesma conta nos dois lados não pareia, mas não impede o par com outra conta', () => {
      const txs = [out({ accountRef: 'santander' }), inn({ accountRef: 'santander' }), inn()];
      const m = detectTransfers(txs, W(2));
      expect(m).toEqual([{ outflowIndex: 0, inflowIndex: 2, confidence: 'medium' }]);
    });

    it('valores iguais na mesma direção não pareiam, em nenhum dos dois sentidos', () => {
      expect(detectTransfers([out(), out({ accountRef: 'nubank' })], W(2))).toEqual([]);
      expect(detectTransfers([inn(), inn({ accountRef: 'itau' })], W(2))).toEqual([]);
    });

    it('com duas saídas e uma entrada iguais, sobra exatamente uma saída sem par', () => {
      const txs = [out({ description: 'S1' }), out({ description: 'S2' }), inn()];
      expect(detectTransfers(txs, W(2))).toHaveLength(1);
    });

    it('valor zero nunca pareia, mesmo com outro zero em conta diferente', () => {
      expect(detectTransfers([tx(0), tx(0, { accountRef: 'nubank' })], W(5))).toEqual([]);
    });
  });

  describe('janela de dias (limite incluso e excluso, nos dois sentidos)', () => {
    it('com windowDays = 3, diferença de 3 dias casa e 4 não, com entrada depois e antes', () => {
      expect(detectTransfers([out(), inn({ date: '2026-10-13' })], W(3))).toHaveLength(1);
      expect(detectTransfers([out(), inn({ date: '2026-10-14' })], W(3))).toEqual([]);
      expect(detectTransfers([out(), inn({ date: '2026-10-07' })], W(3))).toHaveLength(1);
      expect(detectTransfers([out(), inn({ date: '2026-10-06' })], W(3))).toEqual([]);
    });

    it('a saída pode vir depois da entrada dentro da janela', () => {
      const m = detectTransfers([out({ date: '2026-10-11' }), inn({ date: '2026-10-10' })], W(1));
      expect(m).toEqual([{ outflowIndex: 0, inflowIndex: 1, confidence: 'medium' }]);
    });

    it('windowDays = 0 aceita só mesma data civil', () => {
      expect(detectTransfers([out(), inn()], W(0))).toHaveLength(1);
      expect(detectTransfers([out(), inn({ date: '2026-10-09' })], W(0))).toEqual([]);
    });

    it('diferença em dias civis é exata em virada de mês, de ano e em anos bissextos e não bissextos', () => {
      const casos: [string, string, number][] = [
        ['2026-12-31', '2027-01-01', 1],
        ['2028-02-28', '2028-02-29', 1],
        ['2028-02-28', '2028-03-01', 2], // 2028 é bissexto
        ['2027-02-28', '2027-03-01', 1], // 2027 não é
        ['2100-02-28', '2100-03-01', 1], // 2100 não é bissexto (múltiplo de 100)
        ['2000-02-28', '2000-03-01', 2], // 2000 é bissexto (múltiplo de 400)
        ['1999-12-31', '2000-01-01', 1],
      ];
      for (const [a, b, dias] of casos) {
        expect(detectTransfers([out({ date: a }), inn({ date: b })], W(dias))).toHaveLength(1);
        expect(detectTransfers([out({ date: a }), inn({ date: b })], W(dias - 1))).toEqual([]);
      }
    });

    it('propriedade: para datas amostradas de 1990 a 2110, a diferença calculada bate com Date.UTC', () => {
      const inicio = Date.UTC(1990, 0, 1);
      const passo = 61 * 86400000;
      let verificados = 0;
      for (let base = inicio; base < Date.UTC(2110, 0, 1); base += passo) {
        const k = (verificados % 9) + 1;
        const a = isoFromMs(base);
        const b = isoFromMs(base + k * 86400000);
        expect(detectTransfers([out({ date: a }), inn({ date: b })], W(k))).toHaveLength(1);
        expect(detectTransfers([out({ date: a }), inn({ date: b })], W(k - 1))).toEqual([]);
        verificados++;
      }
      expect(verificados).toBeGreaterThan(700);
    });
  });

  describe('escolha entre candidatos e exclusividade', () => {
    it('três candidatos para uma saída: escolhe o de menor diferença de dias', () => {
      const txs = [
        out(),
        inn({ accountRef: 'nubank', date: '2026-10-12', description: 'N' }),
        inn({ accountRef: 'itau', date: '2026-10-11', description: 'I' }),
        inn({ accountRef: 'caju', date: '2026-10-10', description: 'C' }),
      ];
      expect(pares(txs)).toEqual(['Movimento|C']);
      expect(detectTransfers(txs, W(2))).toEqual([
        { outflowIndex: 0, inflowIndex: 3, confidence: 'medium' },
      ]);
    });

    it('empate de dias: confiança alta (transfer / "Pix") vence genérico', () => {
      const txs = [
        out({ type: 'transfer', description: 'Pix enviado' }),
        inn({ accountRef: 'itau', description: 'Entrada genérica' }),
        inn({ accountRef: 'nubank', type: 'transfer', description: 'Transferência recebida' }),
      ];
      expect(detectTransfers(txs, W(2))).toEqual([
        { outflowIndex: 0, inflowIndex: 2, confidence: 'high' },
      ]);
    });

    it('empate total de dias e confiança: desempate pela ordem canônica, não pela ordem do array', () => {
      const a = inn({ accountRef: 'nubank', description: 'Dep' });
      const b = inn({ accountRef: 'caju', description: 'Dep' });
      const s = out({ description: 'Saída' });
      const ordem1 = detectTransfers([s, a, b], W(2));
      const ordem2 = detectTransfers([b, s, a], W(2));
      expect(ordem1).toHaveLength(1);
      expect(ordem2).toHaveLength(1);
      // 'caju' < 'nubank' na ordem canônica: a entrada escolhida é sempre a da conta caju.
      const escolhida = (txs: readonly NormalizedTransaction[], m: TransferMatch[]) =>
        txs[m[0]?.inflowIndex ?? -1]?.accountRef;
      expect(escolhida([s, a, b], ordem1)).toBe('caju');
      expect(escolhida([b, s, a], ordem2)).toBe('caju');
    });

    it('nunca reutiliza transação: n saídas e n entradas iguais geram n pares disjuntos', () => {
      const txs: NormalizedTransaction[] = [];
      for (let i = 0; i < 7; i++) {
        txs.push(out({ description: `S${i}`, accountRef: `c${i}` }));
        txs.push(inn({ description: `E${i}`, accountRef: `d${i}` }));
      }
      const m = detectTransfers(txs, W(0));
      expect(m).toHaveLength(7);
      expect(new Set(m.flatMap((x) => [x.outflowIndex, x.inflowIndex])).size).toBe(14);
    });
  });

  describe('tipos excluídos', () => {
    const cenarios: [string, NormalizedTransaction, NormalizedTransaction][] = [
      ['credit_card_purchase do lado da saída', out({ type: 'credit_card_purchase' }), inn()],
      ['credit_card_purchase do lado da entrada (negativo)', out(), tx(10000, { type: 'expense' })],
      ['credit_card_payment da saída', out({ type: 'credit_card_payment' }), inn()],
      ['credit_card_payment da entrada', out(), inn({ type: 'credit_card_payment' })],
      ['investment da saída', out({ type: 'investment' }), inn()],
      ['investment da entrada', out(), inn({ type: 'investment' })],
      ['refund da entrada', out(), inn({ type: 'refund' })],
      ['refund da saída', out({ type: 'refund' }), inn()],
    ];
    for (const [nome, a, b] of cenarios) {
      it(`não pareia: ${nome}`, () => {
        expect(detectTransfers([a, b], W(2))).toEqual([]);
      });
    }

    it('um tipo excluído não impede o par válido vizinho', () => {
      const txs = [
        out({ type: 'credit_card_payment', description: 'Fatura' }),
        out({ description: 'Pix' }),
        inn({ accountRef: 'nubank' }),
      ];
      expect(detectTransfers(txs, W(2))).toEqual([
        { outflowIndex: 1, inflowIndex: 2, confidence: 'medium' },
      ]);
    });
  });

  describe('janela inválida', () => {
    it('rejeita undefined, string, booleano, negativo, fracionário, NaN, Infinity e acima de MAX_SAFE', () => {
      const ruins: unknown[] = [undefined, '2', true, -1, 0.5, Number.NaN, Infinity, 2 ** 53];
      for (const windowDays of ruins) {
        expect(() => detectTransfers([], { windowDays } as never)).toThrow(TransferError);
      }
      expect(() => detectTransfers([], undefined as never)).toThrow(TransferError);
    });

    it('o erro traz o código estruturado invalid_window_days', () => {
      try {
        detectTransfers([], W(-3));
        expect.fail('deveria lançar');
      } catch (e) {
        expect(e).toBeInstanceOf(TransferError);
        expect((e as TransferError).code).toBe('invalid_window_days');
      }
    });

    it('aceita o maior inteiro seguro sem erro', () => {
      expect(detectTransfers([out(), inn()], W(Number.MAX_SAFE_INTEGER))).toHaveLength(1);
    });
  });

  describe('propriedades com entradas embaralhadas (semente fixa)', () => {
    const rnd = prng(20261208);
    const tipos: TransactionType[] = ['expense', 'income', 'transfer', 'other', 'investment'];
    const contas = ['santander', 'nubank', 'itau', 'caju'];
    const valores = [-100, -200, 100, 200, 0];
    const lote: NormalizedTransaction[] = Array.from({ length: 60 }, (_, i) => {
      const amount = valores[Math.floor(rnd() * valores.length)] ?? 0;
      const type = tipos[Math.floor(rnd() * tipos.length)] ?? 'other';
      const dia = 10 + Math.floor(rnd() * 6);
      return tx(amount, {
        type:
          amount < 0 && type === 'income'
            ? 'expense'
            : amount > 0 && type === 'expense'
              ? 'income'
              : type,
        accountRef: contas[Math.floor(rnd() * contas.length)] ?? 'santander',
        date: `2026-10-${String(dia).padStart(2, '0')}`,
        description: `Lançamento ${i}`,
      });
    });

    it('ordem de entrada não muda os pares lógicos nem a quantidade', () => {
      const esperado = pares(lote);
      expect(esperado.length).toBeGreaterThan(0);
      for (let k = 0; k < 25; k++) {
        expect(pares(shuffle(lote, rnd))).toEqual(esperado);
      }
    });

    it('cada par respeita as regras: sinais opostos, mesmo módulo, contas diferentes, janela e tipos elegíveis', () => {
      const janela = 2;
      const excluidos = new Set([
        'credit_card_purchase',
        'credit_card_payment',
        'investment',
        'refund',
      ]);
      for (const m of detectTransfers(lote, W(janela))) {
        const o = lote[m.outflowIndex];
        const n = lote[m.inflowIndex];
        expect(o && n).toBeTruthy();
        if (!o || !n) continue;
        expect(o.amount).toBeLessThan(0);
        expect(n.amount).toBeGreaterThan(0);
        expect(n.amount + o.amount).toBe(0);
        expect(o.accountRef).not.toBe(n.accountRef);
        expect(Math.abs(Date.parse(o.date) - Date.parse(n.date)) / 86400000).toBeLessThanOrEqual(
          janela,
        );
        expect(excluidos.has(o.type) || excluidos.has(n.type)).toBe(false);
        expect(m.outflowIndex).not.toBe(m.inflowIndex);
      }
    });

    it('nenhum índice aparece em dois pares e a entrada não é alterada', () => {
      const copia = JSON.stringify(lote);
      const congelado = lote.map((t) => Object.freeze({ ...t }));
      const m = detectTransfers(congelado, W(2));
      const usados = m.flatMap((x) => [x.outflowIndex, x.inflowIndex]);
      expect(new Set(usados).size).toBe(usados.length);
      expect(JSON.stringify(lote)).toBe(copia);
    });

    it.fails(
      'achado: o pareamento guloso perde um par que existe (caso mínimo, janela 1 dia)',
      () => {
        // O1 (dia 0, santander, -100) e O2 (dia -1, nubank, -100); I1 (dia 0, itau, +100) e I2 (dia +1, caju, +100).
        // Máximo: O1-I2 e O2-I1 (2 pares). O guloso pega O1-I1 (diferença 0) e perde o segundo par.
        const txs = [
          out({ accountRef: 'santander', date: '2026-10-10', description: 'O1' }),
          out({ accountRef: 'nubank', date: '2026-10-09', description: 'O2' }),
          inn({ accountRef: 'itau', date: '2026-10-10', description: 'I1' }),
          inn({ accountRef: 'caju', date: '2026-10-11', description: 'I2' }),
        ];
        expect(detectTransfers(txs, W(1))).toHaveLength(2);
      },
    );

    it.fails(
      'casa o tamanho do maior emparelhamento possível (referência Kuhn) em 150 lotes pequenos',
      () => {
        const r = prng(7);
        let diferencas = 0;
        for (let rodada = 0; rodada < 150; rodada++) {
          const pequeno = Array.from({ length: 8 }, (_, i) =>
            tx(r() < 0.5 ? -100 : 100, {
              accountRef: contas[Math.floor(r() * contas.length)] ?? 'santander',
              date: `2026-10-${String(10 + Math.floor(r() * 4)).padStart(2, '0')}`,
              description: `P${i}`,
            }),
          );
          const feitos = detectTransfers(pequeno, W(1)).length;
          const otimo = maximumMatchingSize(pequeno, 1);
          if (feitos !== otimo) diferencas++;
        }
        // Achado de QA (A11): pareamento guloso não é máximo. Ver o caso mínimo acima; falha esperada até o dev corrigir.
        expect(diferencas).toBe(0);
      },
    );
  });

  describe('volume', () => {
    it('3000 lançamentos de valores distintos rodam rápido e sem pares falsos', () => {
      const txs = Array.from({ length: 3000 }, (_, i) =>
        tx(i % 2 === 0 ? -(i + 1) : i + 1, {
          accountRef: i % 2 === 0 ? 'santander' : 'nubank',
          description: `V${i}`,
        }),
      );
      const t0 = performance.now();
      const m = detectTransfers(txs, W(2));
      const ms = performance.now() - t0;
      expect(m).toEqual([]);
      expect(ms).toBeLessThan(2000);
    });

    it('2000 lançamentos do mesmo valor (1000 saídas, 1000 entradas) não explodem em tempo', () => {
      const txs = Array.from({ length: 2000 }, (_, i) =>
        i % 2 === 0
          ? out({ description: `S${i}`, accountRef: `c${i % 50}` })
          : inn({ description: `E${i}`, accountRef: `d${i % 50}` }),
      );
      const t0 = performance.now();
      const m = detectTransfers(txs, W(30));
      const ms = performance.now() - t0;
      expect(m).toHaveLength(1000);
      expect(ms).toBeLessThan(10000);
    });
  });
});
