// Spec 5.3, 5.5, 5.6: função única de "quanto gastei no período".
// Fatura (credit_card_payment), transferência casada e caixinha nunca são gasto.
// A transação pertence ao mês da própria `date`; tudo em centavos inteiros.
import { cents, type Cents } from '../money';
import { isCivilDate, type NormalizedTransaction } from '../transactions';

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

function assertPeriod(period: SpendingPeriod): void {
  if (!isCivilDate(period.from) || !isCivilDate(period.to)) {
    throw new RangeError('período com data civil inválida');
  }
  if (period.from > period.to) {
    throw new RangeError('período inválido: from é posterior a to');
  }
}

function toCents(value: bigint): Cents {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('total fora da faixa segura de centavos');
  }
  return cents(Number(value));
}

function alertOrder(a: SpendingAlert, b: SpendingAlert): number {
  if (a.code !== b.code) return a.code < b.code ? -1 : 1;
  return (a.amount ?? 0) - (b.amount ?? 0);
}

/**
 * Premissa: `validateTransaction` roda a montante (inclusive o sinal do `amount` por tipo,
 * que não é checado aqui). Esta função só garante o que o cálculo exige: `date` civil e
 * `amount` inteiro seguro. Os dois são validados no mesmo ponto, antes de qualquer filtro
 * (exclusão lógica, período, transferência casada), então dado inválido lança mesmo fora do
 * período; só itens com `isDeleted` são ignorados sem validação.
 */
export function spendingForPeriod(
  items: readonly SpendingTransactionInput[],
  period: SpendingPeriod,
): SpendingSummary {
  assertPeriod(period);

  // bigint: passos intermediários nunca perdem centavos; a faixa segura é checada no fim.
  let expenses = 0n;
  let income = 0n;
  let invested = 0n;
  let purchases = 0n;
  let payments = 0n;
  const alerts: SpendingAlert[] = [];

  for (const item of items) {
    if (item.isDeleted === true) continue;
    const { tx } = item;
    if (!isCivilDate(tx.date)) throw new RangeError('transação com data civil inválida');
    if (!Number.isSafeInteger(tx.amount)) {
      throw new RangeError('transação com valor fora da faixa de centavos inteiros');
    }
    if (tx.date < period.from || tx.date > period.to) continue;
    if (item.isMatchedTransfer === true) continue;

    const amount = BigInt(tx.amount);
    switch (tx.type) {
      case 'transfer':
        alerts.push({
          code: 'unmatched_transfer',
          amount: cents(Number(amount < 0n ? -amount : amount)),
        });
        break;
      case 'investment':
        invested -= amount;
        break;
      case 'credit_card_payment':
        // Só a perna de saída é pagamento; a perna positiva não é receita.
        if (amount < 0n) payments -= amount;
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
        if (amount < 0n) expenses -= amount;
        else income += amount;
        break;
      default: {
        // Exaustividade: tipo novo em TransactionType quebra o tsc aqui.
        const unknownType: never = tx.type;
        throw new RangeError(`tipo de transação não tratado: ${String(unknownType)}`);
      }
    }
  }

  // Heurística, não certeza: sem o conceito de fatura, pagar em outubro a fatura de setembro
  // com poucas compras em outubro dispara alerta falso. A interface não deve tratá-lo como fato.
  if (purchases > 0n && payments > purchases) {
    alerts.push({ code: 'credit_card_overpayment', amount: toCents(payments - purchases) });
  }
  alerts.sort(alertOrder);

  return {
    totalExpenses: toCents(expenses),
    totalIncome: toCents(income),
    netCashFlow: toCents(income - expenses),
    investmentsNet: toCents(invested),
    alerts,
  };
}
