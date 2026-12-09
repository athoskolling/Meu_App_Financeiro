import { describe, expect, it } from 'vitest';
import type { Cents } from '../../../src/domain/money';
import type { NormalizedTransaction } from '../../../src/domain/transactions';
import { detectTransfers, TransferError } from '../../../src/domain/transfers';

/**
 * Issue #141 (A9) — Casos de teste da Tarefa 5 (docs/spec/Fase0_roteiro.md; spec 5.5);
 * implementados na issue #143 (A11) em `src/domain/transfers/`.
 *
 * Critério de desempate determinístico (quando há mais de um candidato válido na janela):
 * 1. Menor diferença absoluta de dias civis (`|dateIn - dateOut|`).
 * 2. Maior confiança: pares onde os dois lados têm sinal forte de transferência
 *    (`type === 'transfer'` ou descrição compatível com transferência/Pix entre contas próprias)
 *    têm `confidence: 'high'` e vencem candidatos `'medium'`.
 * 3. Empate restante: desempate determinístico por ordem canônica dos campos da transação
 *    (`date`, `time ?? ''`, `accountRef`, `description`), nunca pela ordem do array de entrada.
 */

const c = (n: number): Cents => n as Cents;

type Over = Partial<Omit<NormalizedTransaction, 'amount'>> & { amount?: number };

function tx(over: Over & { amount: number }): NormalizedTransaction {
  const { amount, ...rest } = over;
  return {
    source: 'open_finance',
    accountRef: 'santander',
    date: '2026-10-10',
    description: 'Movimento',
    currency: 'BRL',
    type: amount < 0 ? 'expense' : 'income',
    status: 'posted',
    ...rest,
    amount: c(amount),
  };
}

const out = (over: Over = {}): NormalizedTransaction =>
  tx({ amount: -100000, accountRef: 'santander', ...over });
const inn = (over: Over = {}): NormalizedTransaction =>
  tx({ amount: 100000, accountRef: 'nubank', ...over });

const W2 = { windowDays: 2 };

/** Pares como "saida|entrada" por descrição, para comparar sem depender de índices. */
function logical(txs: readonly NormalizedTransaction[]): string[] {
  return detectTransfers(txs, W2)
    .map((m) => `${txs[m.outflowIndex]?.description}|${txs[m.inflowIndex]?.description}`)
    .sort();
}

describe('detectTransfers (A9 → implementação em A11)', () => {
  describe('pareamento básico e janela de datas', () => {
    it('casa par simples no mesmo dia: Santander -R$ 1.000,00 (2026-10-10) e Nubank +R$ 1.000,00 (2026-10-10) com confidence high', () => {
      const txs = [
        out({ type: 'transfer', description: 'Transferência enviada' }),
        inn({ type: 'transfer', description: 'Transferência recebida' }),
      ];
      expect(detectTransfers(txs, W2)).toEqual([
        { outflowIndex: 0, inflowIndex: 1, confidence: 'high' },
      ]);
    });

    it('casa dentro da janela: saída em 2026-10-10 e entrada em 2026-10-11 (1 dia de diferença) com windowDays = 2', () => {
      const m = detectTransfers([out(), inn({ date: '2026-10-11' })], W2);
      expect(m).toEqual([{ outflowIndex: 0, inflowIndex: 1, confidence: 'medium' }]);
    });

    it('casa no limite exato da janela: saída em 2026-10-10 e entrada em 2026-10-12 (2 dias de diferença) com windowDays = 2', () => {
      expect(detectTransfers([out(), inn({ date: '2026-10-12' })], W2)).toHaveLength(1);
    });

    it('casa em virada de mês e ano dentro da janela: 2026-12-31 e 2027-01-01 (1 dia de diferença) com windowDays = 2', () => {
      const txs = [out({ date: '2026-12-31' }), inn({ date: '2027-01-01' })];
      expect(detectTransfers(txs, W2)).toHaveLength(1);
    });

    it('casa quando a data da entrada aparece 1 dia antes da saída por compensação bancária, dentro de |diff| <= windowDays', () => {
      expect(detectTransfers([out(), inn({ date: '2026-10-09' })], W2)).toHaveLength(1);
    });

    it('não casa fora da janela: saída em 2026-10-10 e entrada em 2026-10-15 (5 dias) com windowDays = 2', () => {
      expect(detectTransfers([out(), inn({ date: '2026-10-15' })], W2)).toEqual([]);
    });

    it('com windowDays = 0, casa apenas transações na mesma data civil e rejeita 1 dia', () => {
      const w0 = { windowDays: 0 };
      expect(detectTransfers([out(), inn()], w0)).toHaveLength(1);
      expect(detectTransfers([out(), inn({ date: '2026-10-11' })], w0)).toEqual([]);
    });

    it('rejeita windowDays negativo ou não inteiro seguro (lança erro com código estruturado)', () => {
      for (const windowDays of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
        let caught: unknown;
        try {
          detectTransfers([], { windowDays });
        } catch (e) {
          caught = e;
        }
        expect(caught).toBeInstanceOf(TransferError);
        expect((caught as TransferError).code).toBe('invalid_window_days');
      }
    });
  });

  describe('exclusividade 1:1 e proteção contra falsos pares', () => {
    it('pareia 1:1 sem reutilizar índice: duas saídas de -R$ 100,00 e duas entradas de +R$ 100,00 na mesma janela geram exatamente 2 pares disjuntos', () => {
      const txs = [
        out({ amount: -10000, description: 'S1' }),
        out({ amount: -10000, description: 'S2' }),
        inn({ amount: 10000, description: 'E1' }),
        inn({ amount: 10000, description: 'E2' }),
      ];
      const m = detectTransfers(txs, W2);
      expect(m).toHaveLength(2);
      expect(new Set(m.flatMap((x) => [x.outflowIndex, x.inflowIndex])).size).toBe(4);
    });

    it('quando há duas saídas de -R$ 100,00 e apenas uma entrada de +R$ 100,00, gera exatamente 1 par e deixa a segunda saída sem par', () => {
      const txs = [
        out({ amount: -10000, description: 'S1' }),
        out({ amount: -10000, description: 'S2' }),
        inn({ amount: 10000 }),
      ];
      expect(detectTransfers(txs, W2)).toHaveLength(1);
    });

    it('não casa saída e entrada na mesma conta (mesmo accountRef nos dois lados)', () => {
      expect(detectTransfers([out(), inn({ accountRef: 'santander' })], W2)).toEqual([]);
    });

    it('saída sem par (ex.: transferência de -R$ 300,00 para conta não conectada como Caju) fica fora dos pares e não é reclassificada como despesa', () => {
      const txs = [out({ amount: -30000, type: 'transfer', description: 'Pix Caju' })];
      const before = JSON.stringify(txs);
      expect(detectTransfers(txs, W2)).toEqual([]);
      expect(JSON.stringify(txs)).toBe(before);
      expect(txs[0]?.type).toBe('transfer');
    });

    it('não casa quando valores têm mesmo módulo mas um lado é credit_card_purchase (compra no cartão não é transferência)', () => {
      expect(detectTransfers([out({ type: 'credit_card_purchase' }), inn()], W2)).toEqual([]);
    });

    it('não casa quando um lado é credit_card_payment (pagamento de fatura tem regra própria na Tarefa 6)', () => {
      expect(detectTransfers([out({ type: 'credit_card_payment' }), inn()], W2)).toEqual([]);
      expect(detectTransfers([out(), inn({ type: 'credit_card_payment' })], W2)).toEqual([]);
    });

    it('não casa quando um lado é investment (movimento para caixinha ou resgate tem regra própria) ou refund', () => {
      expect(detectTransfers([out({ type: 'investment' }), inn()], W2)).toEqual([]);
      expect(detectTransfers([out(), inn({ type: 'investment' })], W2)).toEqual([]);
      expect(detectTransfers([out(), inn({ type: 'refund' })], W2)).toEqual([]);
    });

    it('não casa quando ambos têm mesmo sinal (duas saídas -R$ 100,00 ou duas entradas +R$ 100,00)', () => {
      const twoOuts = [out({ amount: -10000 }), out({ amount: -10000, accountRef: 'nubank' })];
      const twoIns = [inn({ amount: 10000 }), inn({ amount: 10000, accountRef: 'santander' })];
      expect(detectTransfers(twoOuts, W2)).toEqual([]);
      expect(detectTransfers(twoIns, W2)).toEqual([]);
    });

    it('não casa quando há diferença de 1 centavo (-R$ 100,00 vs +R$ 100,01)', () => {
      expect(detectTransfers([out({ amount: -10000 }), inn({ amount: 10001 })], W2)).toEqual([]);
    });

    it('não casa transações com valor zero (0 centavos)', () => {
      expect(detectTransfers([out({ amount: 0 }), inn({ amount: 0 })], W2)).toEqual([]);
    });
  });

  describe('desempate determinístico, confiança e imutabilidade', () => {
    it('desempate por proximidade: entre entrada no mesmo dia (0 dias) e entrada 2 dias depois, escolhe a de 0 dias', () => {
      const txs = [
        out(),
        inn({ date: '2026-10-12', description: 'Longe' }),
        inn({ date: '2026-10-10', description: 'Perto' }),
      ];
      expect(detectTransfers(txs, W2)).toEqual([
        { outflowIndex: 0, inflowIndex: 2, confidence: 'medium' },
      ]);
    });

    it('desempate por confiança: na mesma data, par com type transfer / descrição de transferência (high) vence candidato genérico (medium)', () => {
      const txs = [
        out({ type: 'transfer', description: 'Transferência enviada' }),
        inn({ accountRef: 'generica', description: 'Entrada genérica' }),
        inn({ type: 'transfer', description: 'Transferência recebida' }),
      ];
      expect(detectTransfers(txs, W2)).toEqual([
        { outflowIndex: 0, inflowIndex: 2, confidence: 'high' },
      ]);
    });

    it('cardinalidade máxima: dinheiro passando por 3 contas no mesmo dia gera 2 pares, não 1', () => {
      // A -> B e B -> C, mesmo valor e mesmo dia. Casar A com C deixaria B sem par.
      const txs = [
        out({ accountRef: 'A', description: 'A envia' }),
        inn({ accountRef: 'B', description: 'B recebe' }),
        out({ accountRef: 'B', description: 'B envia' }),
        inn({ accountRef: 'C', description: 'C recebe' }),
      ];
      const expected = ['A envia|B recebe', 'B envia|C recebe'];
      expect(logical(txs)).toEqual(expected);
      expect(logical([...txs].reverse())).toEqual(expected);
    });

    it('cardinalidade máxima com janela de 1 dia e 4 lançamentos gera 2 pares, não 1', () => {
      const txs = [
        out({ accountRef: 'santander', date: '2026-10-10', description: 'O1' }),
        out({ accountRef: 'nubank', date: '2026-10-09', description: 'O2' }),
        inn({ accountRef: 'itau', date: '2026-10-10', description: 'I1' }),
        inn({ accountRef: 'caju', date: '2026-10-11', description: 'I2' }),
      ];
      expect(detectTransfers(txs, { windowDays: 1 })).toHaveLength(2);
    });

    it('determinismo sob permutações: embaralhar a ordem do array de entrada produz exatamente o mesmo pareamento lógico', () => {
      const [s1, s2, e1, e2, e3, solta] = [
        out({ amount: -10000, description: 'S1', date: '2026-10-10' }),
        out({ amount: -10000, description: 'S2', date: '2026-10-11', accountRef: 'itau' }),
        inn({ amount: 10000, description: 'E1', date: '2026-10-11' }),
        inn({ amount: 10000, description: 'E2', date: '2026-10-12', accountRef: 'caju' }),
        inn({ amount: 10000, description: 'E3', date: '2026-10-10', accountRef: 'xp' }),
        out({ amount: -777, description: 'Solta' }),
      ] as [
        NormalizedTransaction,
        NormalizedTransaction,
        NormalizedTransaction,
        NormalizedTransaction,
        NormalizedTransaction,
        NormalizedTransaction,
      ];
      const original = [s1, s2, e1, e2, e3, solta];
      const expected = logical(original);
      expect(expected.length).toBe(2);
      expect(logical([...original].reverse())).toEqual(expected);
      expect(logical([e2, s1, solta, e1, e3, s2])).toEqual(expected);
      expect(logical([e3, solta, s2, s1, e2, e1])).toEqual(expected);
    });

    it('não muta o array de entrada nem os objetos NormalizedTransaction; lista vazia retorna []', () => {
      const txs: readonly NormalizedTransaction[] = Object.freeze([
        Object.freeze(out()),
        Object.freeze(inn()),
      ]);
      const before = JSON.stringify(txs);
      expect(detectTransfers(txs, W2)).toHaveLength(1);
      expect(JSON.stringify(txs)).toBe(before);
      expect(detectTransfers([], W2)).toEqual([]);
    });
  });
});
