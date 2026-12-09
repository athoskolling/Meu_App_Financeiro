// QA independente da #142 (A10, spendingForPeriod). Dados sintéticos.
import { describe, expect, it } from 'vitest';
import type { Cents } from '../../src/domain/money';
import {
  spendingForPeriod,
  type SpendingPeriod,
  type SpendingTransactionInput,
} from '../../src/domain/credit-card';
import type { NormalizedTransaction, TransactionType } from '../../src/domain/transactions';

const c = (n: number): Cents => n as Cents;
const OCT: SpendingPeriod = { from: '2026-10-01', to: '2026-10-31' };

function item(
  type: TransactionType,
  amount: number,
  date: string,
  extra: Partial<NormalizedTransaction> = {},
  flags: Omit<SpendingTransactionInput, 'tx'> = {},
): SpendingTransactionInput {
  return {
    tx: {
      source: 'manual',
      accountRef: 'acc-sintetica',
      date,
      description: 'sintetico',
      amount: c(amount),
      currency: 'BRL',
      type,
      status: 'posted',
      ...extra,
    },
    ...flags,
  };
}
const buy = (amount: number, date: string) => item('credit_card_purchase', amount, date);
const pay = (amount: number, date: string) => item('credit_card_payment', amount, date);

/** Permutação determinística (LCG) para testar ordem de entrada. */
function permute<T>(xs: readonly T[], seed: number): T[] {
  const out = [...xs];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

describe('QA A10 — virada de mês e de ano', () => {
  it('compra em 31/12 e pagamento em 05/01 ⇒ despesa em dezembro, zero em janeiro, sem alerta', () => {
    const txs = [buy(-10000, '2026-12-31'), pay(-10000, '2027-01-05')];
    const dez = spendingForPeriod(txs, { from: '2026-12-01', to: '2026-12-31' });
    const jan = spendingForPeriod(txs, { from: '2027-01-01', to: '2027-01-31' });
    expect(dez.totalExpenses).toBe(10000);
    expect(dez.alerts).toEqual([]);
    expect(jan.totalExpenses).toBe(0);
    expect(jan.alerts).toEqual([]);
  });

  it('período que cruza o ano não duplica a compra nem o pagamento', () => {
    const txs = [buy(-10000, '2026-12-31'), pay(-10000, '2027-01-05')];
    const r = spendingForPeriod(txs, { from: '2026-12-01', to: '2027-01-31' });
    expect(r.totalExpenses).toBe(10000);
    expect(r.alerts).toEqual([]);
  });

  it('fevereiro não bissexto: 2027-02-28 entra e 2027-03-01 sai', () => {
    const txs = [item('expense', -100, '2027-02-28'), item('expense', -200, '2027-03-01')];
    expect(spendingForPeriod(txs, { from: '2027-02-01', to: '2027-02-28' }).totalExpenses).toBe(
      100,
    );
    expect(spendingForPeriod(txs, { from: '2027-03-01', to: '2027-03-31' }).totalExpenses).toBe(
      200,
    );
  });
});

describe('QA A10 — parcelas, estorno, pagamento e caixinha', () => {
  it('parcelas em 3 meses: período de outubro a dezembro soma 30000 sem dupla contagem', () => {
    const txs = [buy(-10000, '2026-10-05'), buy(-10000, '2026-11-05'), buy(-10000, '2026-12-05')];
    const r = spendingForPeriod(txs, { from: '2026-10-01', to: '2026-12-31' });
    expect(r.totalExpenses).toBe(30000);
  });

  it('estorno em mês diferente da compra reduz só o mês do estorno (negativo no mês do estorno)', () => {
    const txs = [buy(-10000, '2026-10-20'), item('refund', 3000, '2026-11-02')];
    expect(spendingForPeriod(txs, OCT).totalExpenses).toBe(10000);
    expect(spendingForPeriod(txs, { from: '2026-11-01', to: '2026-11-30' }).totalExpenses).toBe(
      -3000,
    );
  });

  it('pagamento de fatura com sinal negativo nunca conta como despesa nem receita', () => {
    const r = spendingForPeriod([pay(-50000, '2026-10-10')], OCT);
    expect(r.totalExpenses).toBe(0);
    expect(r.totalIncome).toBe(0);
    expect(r.netCashFlow).toBe(0);
  });

  it('caixinha (investment) nunca vira despesa nem receita, em qualquer sinal e tipo de linha', () => {
    for (const amount of [-1, -400, 400, 1, -123456789]) {
      const r = spendingForPeriod([item('investment', amount, '2026-10-07')], OCT);
      expect(r.totalExpenses).toBe(0);
      expect(r.totalIncome).toBe(0);
      expect(r.netCashFlow).toBe(0);
      expect(r.investmentsNet).toBe(-amount);
    }
  });

  it('transferência sem par: fora de despesa e receita, alerta com valor absoluto (também para valor positivo)', () => {
    const neg = spendingForPeriod(
      [item('transfer', -20000, '2026-10-03', {}, { isMatchedTransfer: false })],
      OCT,
    );
    const pos = spendingForPeriod([item('transfer', 20000, '2026-10-03')], OCT);
    for (const r of [neg, pos]) {
      expect(r.totalExpenses).toBe(0);
      expect(r.totalIncome).toBe(0);
      expect(r.alerts).toEqual([{ code: 'unmatched_transfer', amount: 20000 }]);
    }
  });

  it('transferência casada com isMatchedTransfer e transfer não gera alerta', () => {
    const r = spendingForPeriod(
      [item('transfer', -5000, '2026-10-03', {}, { isMatchedTransfer: true })],
      OCT,
    );
    expect(r.alerts).toEqual([]);
    expect(r.totalExpenses).toBe(0);
  });

  it('sem compras no cartão no período, pagamento nunca gera alerta de sobrepagamento', () => {
    const r = spendingForPeriod([pay(-15000, '2026-10-10')], OCT);
    expect(r.alerts).toEqual([]);
  });

  it('isDeleted = true em compra e pagamento é ignorado, inclusive no alerta', () => {
    const r = spendingForPeriod(
      [buy(-10000, '2026-10-01'), pay(-15000, '2026-10-10')].map((x) => ({
        ...x,
        isDeleted: true,
      })),
      OCT,
    );
    expect(r).toEqual({
      totalExpenses: 0,
      totalIncome: 0,
      netCashFlow: 0,
      investmentsNet: 0,
      alerts: [],
    });
  });
});

describe('QA A10 — valores grandes e precisão', () => {
  it('valor único no limite seguro (2^53 - 1) é devolvido exato', () => {
    const max = Number.MAX_SAFE_INTEGER;
    const r = spendingForPeriod([item('income', max, '2026-10-02')], OCT);
    expect(r.totalIncome).toBe(max);
    expect(Number.isSafeInteger(r.totalIncome)).toBe(true);
  });

  it('soma que ultrapassa o limite seguro lança erro em vez de devolver valor errado', () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(() =>
      spendingForPeriod([item('income', max, '2026-10-02'), item('income', 1, '2026-10-03')], OCT),
    ).toThrow();
  });

  it('passo intermediário acima do limite seguro não perde centavos (resultado exato e igual em qualquer ordem)', () => {
    // Verdadeiro: (2^53-1) + 1 + 1 - 2 = 2^53 - 1. Somas intermediárias em number podem arredondar.
    const max = Number.MAX_SAFE_INTEGER;
    const lista = [
      item('expense', -max, '2026-10-01'),
      item('expense', -1, '2026-10-02'),
      item('expense', -1, '2026-10-03'),
      item('refund', 2, '2026-10-04'),
    ];
    const esperado = max;
    expect(spendingForPeriod(lista, OCT).totalExpenses).toBe(esperado);
    expect(spendingForPeriod([...lista].reverse(), OCT).totalExpenses).toBe(esperado);
  });

  it('soma de muitos centavos pequenos é exata (0,01 × 10.000 = 10000)', () => {
    const txs = Array.from({ length: 10000 }, (_, i) =>
      item('expense', -1, `2026-10-${String((i % 28) + 1).padStart(2, '0')}`),
    );
    expect(spendingForPeriod(txs, OCT).totalExpenses).toBe(10000);
  });
});

describe('QA A10 — ordem, mutação e idempotência', () => {
  const mix: SpendingTransactionInput[] = [
    buy(-10000, '2026-10-01'),
    pay(-15000, '2026-10-10'),
    pay(15000, '2026-10-10'),
    item('income', 5000, '2026-10-02'),
    item('transfer', -300, '2026-10-03'),
    item('transfer', 700, '2026-10-03', {}, { isMatchedTransfer: true }),
    item('investment', -400, '2026-10-04'),
    item('investment', 400, '2026-10-05'),
    item('refund', 3000, '2026-10-06'),
    item('other', -900, '2026-10-07'),
    item('expense', -1234, '2026-09-30'),
  ];

  it('resultado independe da ordem de entrada (20 permutações)', () => {
    const base = spendingForPeriod(mix, OCT);
    for (let seed = 1; seed <= 20; seed++) {
      expect(spendingForPeriod(permute(mix, seed), OCT)).toEqual(base);
    }
  });

  it('não muta a entrada (objetos congelados) e repetir a chamada dá o mesmo resultado', () => {
    const frozen = mix.map((x) => Object.freeze({ ...x, tx: Object.freeze({ ...x.tx }) }));
    const a = spendingForPeriod(frozen, OCT);
    const b = spendingForPeriod(frozen, OCT);
    expect(a).toEqual(b);
    expect(frozen).toHaveLength(mix.length);
  });
});

describe('QA A10 — período inválido', () => {
  const invalidos: SpendingPeriod[] = [
    { from: '2026-10-31', to: '2026-10-01' },
    { from: '2026-02-30', to: '2026-03-01' },
    { from: '2027-02-29', to: '2027-03-31' },
    { from: '2026-13-01', to: '2026-13-31' },
    { from: '2026-10-00', to: '2026-10-31' },
    { from: '2026-1-01', to: '2026-10-31' },
    { from: '', to: '2026-10-31' },
    { from: '2026-10-01', to: 'amanha' },
  ];
  for (const p of invalidos) {
    it(`rejeita ${p.from} .. ${p.to}`, () => {
      expect(() => spendingForPeriod([], p)).toThrow(RangeError);
    });
  }

  it('aceita 2028-02-29 (ano bissexto) e 2000-02-29', () => {
    expect(() => spendingForPeriod([], { from: '2028-02-01', to: '2028-02-29' })).not.toThrow();
    expect(() => spendingForPeriod([], { from: '2000-02-29', to: '2000-02-29' })).not.toThrow();
  });
});
