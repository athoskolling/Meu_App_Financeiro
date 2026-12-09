import { describe, expect, it } from 'vitest';
import { spendingForPeriod } from '../../../src/domain/credit-card';
import type { Cents } from '../../../src/domain/money';
import type { NormalizedTransaction } from '../../../src/domain/transactions';
import { detectTransfers } from '../../../src/domain/transfers';

// A41 (#248): exclusão lógica no pareamento. Dados sintéticos.
type Item = NormalizedTransaction & { isDeleted?: boolean };

const base: NormalizedTransaction = {
  source: 'open_finance',
  accountRef: 'conta-a',
  date: '2026-10-05',
  description: 'Transferência entre contas próprias',
  currency: 'BRL',
  type: 'expense',
  status: 'posted',
  amount: -10000 as Cents,
};
const saida = (extra: Partial<Item> = {}): Item => ({ ...base, ...extra });
const entrada = (): Item => ({
  ...base,
  accountRef: 'conta-b',
  type: 'income',
  amount: 10000 as Cents,
});
const opts = { windowDays: 0 };

describe('detectTransfers com exclusão lógica', () => {
  it('excluído antes da perna viva: par é (1, 2) e o gasto fica 0', () => {
    const itens = [saida({ isDeleted: true }), saida(), entrada()];
    const matches = detectTransfers(itens, opts);
    expect(matches.map((m) => [m.outflowIndex, m.inflowIndex])).toEqual([[1, 2]]);

    const marcados = itens.map((it, i) => ({
      tx: it,
      isDeleted: it.isDeleted,
      isMatchedTransfer: i === 1 || i === 2,
    }));
    const r = spendingForPeriod(marcados, { from: '2026-10-01', to: '2026-10-31' });
    expect(r.totalExpenses).toBe(0);
    expect(r.totalIncome).toBe(0);
  });

  it('ordem invertida (excluído depois): par é (0, 2)', () => {
    const matches = detectTransfers([saida(), saida({ isDeleted: true }), entrada()], opts);
    expect(matches.map((m) => [m.outflowIndex, m.inflowIndex])).toEqual([[0, 2]]);
  });

  it('excluído sozinho não pareia', () => {
    expect(detectTransfers([saida({ isDeleted: true }), entrada()], opts)).toEqual([]);
    expect(detectTransfers([saida(), { ...entrada(), isDeleted: true }], opts)).toEqual([]);
  });

  it('isDeleted: false pareia normalmente', () => {
    const matches = detectTransfers([saida({ isDeleted: false }), entrada()], opts);
    expect(matches.map((m) => [m.outflowIndex, m.inflowIndex])).toEqual([[0, 1]]);
  });
});
