// Spec 5.3, 5.5, 5.6: função única de "quanto gastei no período".
// Fatura (credit_card_payment), transferência casada e caixinha nunca são gasto.
// A transação pertence ao mês da própria `date`; tudo em centavos inteiros.
import { cents, type Cents } from '../money';
import type { NormalizedTransaction } from '../transactions';

export interface SpendingPeriod {
  /** Datas civis inclusivas "YYYY-MM-DD". */
  from: string;
  to: string;
}

export interface SpendingTransactionInput {
  tx: NormalizedTransaction;
  /** Faz parte de um par de transferência interna casado (A11). */
  isMatchedTransfer?: boolean;
  /** Exclusão lógica: ignorada. */
  isDeleted?: boolean;
}

export interface SpendingAlert {
  code: 'credit_card_overpayment' | 'unmatched_transfer';
  amount?: Cents;
}

export interface SpendingSummary {
  totalExpenses: Cents;
  totalIncome: Cents;
  netCashFlow: Cents;
  /** Positivo = guardado em caixinhas (-sum(investment.amount)). */
  investmentsNet: Cents;
  alerts: SpendingAlert[];
}

const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isCivilDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_SHAPE.exec(value);
  if (m === null) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  let last = 31;
  if (month === 2) last = leap ? 29 : 28;
  else if (month === 4 || month === 6 || month === 9 || month === 11) last = 30;
  return day <= last;
}

function assertPeriod(period: SpendingPeriod): void {
  if (!isCivilDate(period.from) || !isCivilDate(period.to)) {
    throw new RangeError('período com data civil inválida');
  }
  if (period.from > period.to) {
    throw new RangeError('período inválido: from é posterior a to');
  }
}

function alertOrder(a: SpendingAlert, b: SpendingAlert): number {
  if (a.code !== b.code) return a.code < b.code ? -1 : 1;
  return (a.amount ?? 0) - (b.amount ?? 0);
}

export function spendingForPeriod(
  items: readonly SpendingTransactionInput[],
  period: SpendingPeriod,
): SpendingSummary {
  assertPeriod(period);

  let expenses = 0;
  let income = 0;
  let invested = 0;
  let purchases = 0;
  let payments = 0;
  const alerts: SpendingAlert[] = [];

  for (const item of items) {
    if (item.isDeleted === true) continue;
    const { tx } = item;
    if (tx.date < period.from || tx.date > period.to) continue;
    if (item.isMatchedTransfer === true) continue;

    const amount: number = tx.amount;
    switch (tx.type) {
      case 'transfer':
        alerts.push({ code: 'unmatched_transfer', amount: cents(Math.abs(amount)) });
        break;
      case 'investment':
        invested -= amount;
        break;
      case 'credit_card_payment':
        // Só a perna de saída é pagamento; a perna positiva não é receita.
        if (amount < 0) payments -= amount;
        break;
      case 'credit_card_purchase':
        purchases -= amount;
        expenses -= amount;
        break;
      case 'expense':
      case 'refund':
        expenses -= amount;
        break;
      case 'income':
        income += amount;
        break;
      case 'other':
        if (amount < 0) expenses -= amount;
        else income += amount;
        break;
    }
  }

  if (purchases > 0 && payments > purchases) {
    alerts.push({ code: 'credit_card_overpayment', amount: cents(payments - purchases) });
  }
  alerts.sort(alertOrder);

  return {
    totalExpenses: cents(expenses),
    totalIncome: cents(income),
    netCashFlow: cents(income - expenses),
    investmentsNet: cents(invested),
    alerts,
  };
}
