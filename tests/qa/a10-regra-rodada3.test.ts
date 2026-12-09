// QA rodada 3 da #142 (A10): oráculo independente da regra, propriedades e contrato de b28b620.
// Dados 100% sintéticos. Sementes fixas: a execução é reprodutível.
import { describe, expect, it } from 'vitest';
import type { Cents } from '../../src/domain/money';
import {
  spendingForPeriod,
  type SpendingAlert,
  type SpendingPeriod,
  type SpendingTransactionInput,
} from '../../src/domain/credit-card';
import {
  validateTransaction,
  type NormalizedTransaction,
  type TransactionType,
} from '../../src/domain/transactions';

const TYPES: readonly TransactionType[] = [
  'income',
  'expense',
  'transfer',
  'credit_card_purchase',
  'credit_card_payment',
  'refund',
  'investment',
  'other',
];
// Mesma convenção de sinal que validateTransaction (entrada +, saída -).
const SIGN: Record<TransactionType, 'pos' | 'neg' | 'any'> = {
  income: 'pos',
  expense: 'neg',
  transfer: 'any',
  credit_card_purchase: 'neg',
  credit_card_payment: 'any',
  refund: 'pos',
  investment: 'any',
  other: 'any',
};
// Datas de fronteira: fim de mês, virada de ano, fevereiro em ano comum e bissexto.
const DATES = [
  '2026-08-31',
  '2026-09-30',
  '2026-10-01',
  '2026-10-15',
  '2026-10-31',
  '2026-11-01',
  '2026-12-31',
  '2027-01-01',
  '2027-02-28',
  '2027-03-01',
  '2028-02-29',
];
const PERIODS: SpendingPeriod[] = [
  { from: '2026-10-01', to: '2026-10-31' },
  { from: '2026-09-01', to: '2026-09-30' },
  { from: '2026-12-01', to: '2027-01-31' },
  { from: '2027-02-28', to: '2027-03-01' },
  { from: '2026-10-15', to: '2026-10-15' },
  { from: '2026-01-01', to: '2028-12-31' },
];

/** LCG determinístico: mesma semente, mesma sequência. */
function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function mk(
  type: TransactionType,
  amount: number,
  date: string,
  flags: Omit<SpendingTransactionInput, 'tx'> = {},
): SpendingTransactionInput {
  const tx: NormalizedTransaction = {
    source: 'manual',
    accountRef: 'acc-sintetica',
    date,
    description: 'sintetico',
    amount: amount as Cents,
    currency: 'BRL',
    type,
    status: 'posted',
  };
  return { tx, ...flags };
}

function genItem(rnd: () => number): SpendingTransactionInput {
  const type = TYPES[Math.floor(rnd() * TYPES.length)]!;
  const mag = 1 + Math.floor(rnd() * 1_000_000);
  const s = SIGN[type];
  const amount = s === 'pos' ? mag : s === 'neg' ? -mag : rnd() < 0.5 ? -mag : mag;
  const date = DATES[Math.floor(rnd() * DATES.length)]!;
  const flags: Omit<SpendingTransactionInput, 'tx'> = {};
  if (rnd() < 0.15) flags.isMatchedTransfer = true;
  else if (rnd() < 0.05) flags.isMatchedTransfer = false;
  if (rnd() < 0.1) flags.isDeleted = true;
  return mk(type, amount, date, flags);
}

function genList(rnd: () => number): SpendingTransactionInput[] {
  const n = Math.floor(rnd() * 15);
  return Array.from({ length: n }, () => genItem(rnd));
}

interface Esperado {
  totalExpenses: number;
  totalIncome: number;
  netCashFlow: number;
  investmentsNet: number;
  alerts: SpendingAlert[];
}

/**
 * Oráculo: a regra escrita de novo, por filtros e somas separadas, sem reaproveitar o switch
 * do código sob teste. Só serve para entradas válidas e com somas dentro da faixa segura.
 */
function oraculo(items: readonly SpendingTransactionInput[], p: SpendingPeriod): Esperado {
  const vivos = items.filter(
    (x) =>
      x.isDeleted !== true &&
      x.isMatchedTransfer !== true &&
      x.tx.date >= p.from &&
      x.tx.date <= p.to,
  );
  const tipo =
    (...ts: TransactionType[]) =>
    (x: SpendingTransactionInput) =>
      ts.includes(x.tx.type);
  const soma = (f: (x: SpendingTransactionInput) => boolean, v: (a: bigint) => bigint): bigint =>
    vivos.filter(f).reduce((acc, x) => acc + v(BigInt(x.tx.amount)), 0n);

  const expenses =
    soma(tipo('expense', 'refund'), (a) => -a) +
    soma(tipo('credit_card_purchase'), (a) => -a) +
    soma(tipo('other'), (a) => (a < 0n ? -a : 0n));
  const income = soma(tipo('income'), (a) => a) + soma(tipo('other'), (a) => (a > 0n ? a : 0n));
  const invested = soma(tipo('investment'), (a) => -a);
  const purchases = soma(tipo('credit_card_purchase'), (a) => -a);
  // Só a perna de saída do pagamento conta.
  const payments = soma(tipo('credit_card_payment'), (a) => (a < 0n ? -a : 0n));

  const alerts: SpendingAlert[] = [];
  if (purchases > 0n && payments > purchases) {
    alerts.push({
      code: 'credit_card_overpayment',
      amount: Number(payments - purchases) as Cents,
    });
  }
  for (const x of vivos.filter(tipo('transfer'))) {
    const a = BigInt(x.tx.amount);
    alerts.push({ code: 'unmatched_transfer', amount: Number(a < 0n ? -a : a) as Cents });
  }
  alerts.sort((a, b) =>
    a.code === b.code ? (a.amount as number) - (b.amount as number) : a.code < b.code ? -1 : 1,
  );

  return {
    totalExpenses: Number(expenses),
    totalIncome: Number(income),
    netCashFlow: Number(income - expenses),
    investmentsNet: Number(invested),
    alerts,
  };
}

describe('QA rodada 3 (A10) — oráculo independente e propriedades da regra', () => {
  it('entradas geradas são válidas segundo validateTransaction (pré-condição dos cenários)', () => {
    const rnd = prng(1);
    for (let k = 0; k < 500; k++) {
      for (const x of genList(rnd)) {
        expect(validateTransaction(x.tx).ok).toBe(true);
      }
    }
  });

  it('oráculo independente concorda com spendingForPeriod em 4000 cenários válidos', () => {
    const rnd = prng(20261209);
    for (let k = 0; k < 4000; k++) {
      const items = genList(rnd);
      const p = PERIODS[Math.floor(rnd() * PERIODS.length)]!;
      expect(spendingForPeriod(items, p)).toEqual(oraculo(items, p));
    }
  });

  it('duplicar a lista dobra os totais e os valores dos alertas (linearidade)', () => {
    const rnd = prng(7);
    for (let k = 0; k < 2000; k++) {
      const items = genList(rnd);
      const p = PERIODS[Math.floor(rnd() * PERIODS.length)]!;
      const a = spendingForPeriod(items, p);
      const b = spendingForPeriod([...items, ...items], p);
      expect(b.totalExpenses).toBe(2 * a.totalExpenses);
      expect(b.totalIncome).toBe(2 * a.totalIncome);
      expect(b.netCashFlow).toBe(2 * a.netCashFlow);
      expect(b.investmentsNet).toBe(2 * a.investmentsNet);
      const over = (r: typeof a) => r.alerts.filter((x) => x.code === 'credit_card_overpayment');
      const unm = (r: typeof a) => r.alerts.filter((x) => x.code === 'unmatched_transfer');
      expect(over(b).map((x) => x.amount)).toEqual(over(a).map((x) => (x.amount as number) * 2));
      expect(unm(b)).toHaveLength(2 * unm(a).length);
    }
  });

  it('caixinha (investment) acrescentada não muda despesa, receita, saldo nem alertas', () => {
    const rnd = prng(99);
    for (let k = 0; k < 2000; k++) {
      const base = genList(rnd);
      const p = PERIODS[Math.floor(rnd() * PERIODS.length)]!;
      const extra = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () =>
        mk(
          'investment',
          (rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd() * 900_000)),
          DATES[Math.floor(rnd() * DATES.length)]!,
        ),
      );
      const a = spendingForPeriod(base, p);
      const b = spendingForPeriod([...base, ...extra], p);
      expect(b.totalExpenses).toBe(a.totalExpenses);
      expect(b.totalIncome).toBe(a.totalIncome);
      expect(b.netCashFlow).toBe(a.netCashFlow);
      expect(b.alerts).toEqual(a.alerts);
    }
  });

  it('pagamento de fatura acrescentado (qualquer sinal) não muda despesa nem receita', () => {
    const rnd = prng(314);
    for (let k = 0; k < 2000; k++) {
      const base = genList(rnd);
      const p = PERIODS[Math.floor(rnd() * PERIODS.length)]!;
      const extra = mk(
        'credit_card_payment',
        (rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd() * 900_000)),
        DATES[Math.floor(rnd() * DATES.length)]!,
      );
      const a = spendingForPeriod(base, p);
      const b = spendingForPeriod([...base, extra], p);
      expect(b.totalExpenses).toBe(a.totalExpenses);
      expect(b.totalIncome).toBe(a.totalIncome);
      expect(b.netCashFlow).toBe(a.netCashFlow);
      expect(b.investmentsNet).toBe(a.investmentsNet);
    }
  });
});

describe('QA rodada 3 (A10) — contrato da validação antes dos filtros (b28b620)', () => {
  const OCT: SpendingPeriod = { from: '2026-10-01', to: '2026-10-31' };

  it('valor inválido (não inteiro) numa transferência casada dentro do período lança RangeError', () => {
    const items = [mk('transfer', 1.5, '2026-10-03', { isMatchedTransfer: true })];
    expect(() => spendingForPeriod(items, OCT)).toThrow(RangeError);
  });

  it('valor não-inteiro fora do período lança RangeError (mudança declarada da b28b620)', () => {
    const items = [mk('expense', 1.5, '2026-09-10')];
    expect(() => spendingForPeriod(items, OCT)).toThrow(RangeError);
  });

  it('valor em string fora do período lança RangeError (antes era ignorado silenciosamente)', () => {
    const bad = {
      ...mk('expense', 0, '2026-09-10'),
      tx: { ...mk('expense', 0, '2026-09-10').tx, amount: '100' as never },
    };
    expect(() => spendingForPeriod([bad], OCT)).toThrow(RangeError);
  });

  it('item excluído logicamente com valor inválido é ignorado (não é validado)', () => {
    const items = [{ ...mk('expense', 1.5, '2026-10-03'), isDeleted: true }];
    expect(spendingForPeriod(items, OCT).totalExpenses).toBe(0);
  });

  it('data inválida em item casado lança RangeError (date é validada antes do filtro de transferência)', () => {
    const items = [mk('transfer', -100, '2026-02-30', { isMatchedTransfer: true })];
    expect(() => spendingForPeriod(items, OCT)).toThrow(RangeError);
  });

  it('resultado para entradas válidas é idêntico com ou sem itens inválidos excluídos', () => {
    const validos = [mk('expense', -1000, '2026-10-05'), mk('income', 2000, '2026-10-06')];
    const invalidoExcluido = { ...mk('expense', 1.5, '2026-10-07'), isDeleted: true };
    expect(spendingForPeriod([...validos, invalidoExcluido], OCT)).toEqual(
      spendingForPeriod(validos, OCT),
    );
  });
});
