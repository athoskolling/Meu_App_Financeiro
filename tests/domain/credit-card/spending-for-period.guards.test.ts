import { describe, expect, it } from 'vitest';
import { cents } from '../../../src/domain/money';
import { spendingForPeriod } from '../../../src/domain/credit-card/spending-for-period';
import type { NormalizedTransaction } from '../../../src/domain/transactions';

const period = { from: '2026-10-01', to: '2026-10-31' };

function tx(over: Partial<NormalizedTransaction>): NormalizedTransaction {
  return {
    source: 'pluggy',
    accountRef: 'conta-sintetica',
    date: '2026-10-10',
    description: 'Teste sintético',
    amount: cents(-1000),
    currency: 'BRL',
    type: 'expense',
    status: 'posted',
    ...over,
  } as NormalizedTransaction;
}

describe('spendingForPeriod: guardas de validação', () => {
  it('lança erro para tipo de transação desconhecido (default exaustivo)', () => {
    const bad = tx({ type: 'tipo_novo' as unknown as NormalizedTransaction['type'] });
    expect(() => spendingForPeriod([{ tx: bad }], period)).toThrow(/não tratado/);
  });

  it('valida amount antes do filtro de período (inválido fora do período também lança)', () => {
    const bad = tx({ date: '2026-09-10', amount: 1.5 as never });
    expect(() => spendingForPeriod([{ tx: bad }], period)).toThrow(RangeError);
  });

  it('item excluído logicamente não é validado', () => {
    const bad = tx({ date: 'x', amount: 1.5 as never });
    expect(spendingForPeriod([{ tx: bad, isDeleted: true }], period).alerts).toEqual([]);
  });
});
