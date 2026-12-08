import { describe, expect, it } from 'vitest';
import type { Cents } from '../../../src/domain/money';
import {
  spendingForPeriod,
  type SpendingPeriod,
  type SpendingTransactionInput,
} from '../../../src/domain/credit-card';
import type { NormalizedTransaction, TransactionType } from '../../../src/domain/transactions';

/**
 * Issue #141 (A9) — Casos de teste da Tarefa 6 (docs/spec/Fase0_roteiro.md; spec 5.3, 5.5, 5.6, 5.9).
 *
 * Escritos ANTES do código para aprovação do dono; serão implementados na issue #142 (A10)
 * em `src/domain/credit-card/` (função única `spendingForPeriod` usada por todas as consultas/telas).
 *
 * Contrato alvo (TypeScript puro, 100% `Cents` inteiros — nunca `float`):
 * ```ts
 * export interface SpendingPeriod {
 *   // Datas civis inclusivas "YYYY-MM-DD" (ex.: { from: '2026-10-01', to: '2026-10-31' }).
 *   from: string;
 *   to: string;
 * }
 *
 * export interface SpendingTransactionInput {
 *   tx: NormalizedTransaction;
 *   // True quando a transação faz parte de um par de transferência interna casado (A11).
 *   isMatchedTransfer?: boolean;
 *   // True quando foi excluída logicamente (deleted_at preenchido); deve ser ignorada.
 *   isDeleted?: boolean;
 * }
 *
 * export interface SpendingAlert {
 *   code: 'credit_card_overpayment' | 'unmatched_transfer';
 *   // Diferença em centavos quando aplicável (ex.: pagamento de fatura acima das compras).
 *   amount?: Cents;
 * }
 *
 * export interface SpendingSummary {
 *   // Gastos líquidos do período em centavos (>= 0 quando há despesas líquidas; negativo se estornos superarem compras).
 *   totalExpenses: Cents;
 *   // Receitas do período em centavos (income).
 *   totalIncome: Cents;
 *   // Fluxo líquido do período: totalIncome - totalExpenses (em Cents).
 *   netCashFlow: Cents;
 *   // Aporte líquido em caixinhas/investimentos fora dos gastos e receitas, em Cents
 *   // (positivo = guardado em caixinhas, isto é, `-sum(investment.amount)`; negativo = resgate líquido).
 *   investmentsNet: Cents;
 *   // Alertas estruturados (ex.: pagamento maior que a fatura, transferência sem par).
 *   alerts: SpendingAlert[];
 * }
 *
 * export function spendingForPeriod(
 *   items: readonly SpendingTransactionInput[],
 *   period: SpendingPeriod,
 * ): SpendingSummary;
 * ```
 */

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
      accountRef: 'acc-1',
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

const buy = (amount: number, date: string): SpendingTransactionInput =>
  item('credit_card_purchase', amount, date);
const pay = (amount: number, date: string): SpendingTransactionInput =>
  item('credit_card_payment', amount, date);

describe('spendingForPeriod (A9 → implementação em A10)', () => {
  describe('cartão de crédito: compra × pagamento de fatura × estorno × parcelas × pending', () => {
    it('compra de -R$ 100,00 + pagamento da fatura de -R$ 100,00 ⇒ totalExpenses = 10000, nunca 20000', () => {
      const r = spendingForPeriod([buy(-10000, '2026-10-01'), pay(-10000, '2026-10-10')], OCT);
      expect(r.totalExpenses).toBe(10000);
      expect(r.alerts).toEqual([]);
    });
    it('perna positiva de credit_card_payment nunca entra em totalIncome nem duplica o total pago', () => {
      const r = spendingForPeriod(
        [buy(-10000, '2026-10-01'), pay(-10000, '2026-10-10'), pay(10000, '2026-10-10')],
        OCT,
      );
      expect(r.totalIncome).toBe(0);
      expect(r.totalExpenses).toBe(10000);
      expect(r.alerts).toEqual([]);
    });
    it('pagamento parcial: compra -100 + pagamento -50 ⇒ totalExpenses = 10000', () => {
      const r = spendingForPeriod([buy(-10000, '2026-10-01'), pay(-5000, '2026-10-10')], OCT);
      expect(r.totalExpenses).toBe(10000);
      expect(r.alerts).toEqual([]);
    });
    it('pagamento maior que a fatura: compra -100 + pagamento -150 ⇒ 10000 e alerta credit_card_overpayment de 5000', () => {
      const r = spendingForPeriod([buy(-10000, '2026-10-01'), pay(-15000, '2026-10-10')], OCT);
      expect(r.totalExpenses).toBe(10000);
      expect(r.alerts).toEqual([{ code: 'credit_card_overpayment', amount: 5000 }]);
    });
    it('estorno +30 reduz a despesa líquida: ⇒ totalExpenses = 7000 e totalIncome = 0', () => {
      const r = spendingForPeriod(
        [buy(-10000, '2026-10-01'), item('refund', 3000, '2026-10-12')],
        OCT,
      );
      expect(r.totalExpenses).toBe(7000);
      expect(r.totalIncome).toBe(0);
    });
    it('estorno maior que as compras produz totalExpenses = -2000 sem inflar totalIncome', () => {
      const r = spendingForPeriod(
        [buy(-10000, '2026-10-01'), item('refund', 12000, '2026-10-12')],
        OCT,
      );
      expect(r.totalExpenses).toBe(-2000);
      expect(r.totalIncome).toBe(0);
    });
    it('compra parcelada em 3x: cada parcela conta só no mês da própria date', () => {
      const parcelas = [
        buy(-10000, '2026-10-05'),
        buy(-10000, '2026-11-05'),
        buy(-10000, '2026-12-05'),
      ];
      expect(spendingForPeriod(parcelas, OCT).totalExpenses).toBe(10000);
      expect(
        spendingForPeriod(parcelas, { from: '2026-11-01', to: '2026-11-30' }).totalExpenses,
      ).toBe(10000);
      expect(
        spendingForPeriod(parcelas, { from: '2026-12-01', to: '2026-12-31' }).totalExpenses,
      ).toBe(10000);
    });
    it('linha de cartão pending na fatura aberta entra na despesa do mês da sua date', () => {
      const r = spendingForPeriod(
        [item('credit_card_purchase', -2500, '2026-10-20', { status: 'pending' })],
        OCT,
      );
      expect(r.totalExpenses).toBe(2500);
    });
  });

  describe('regra do mês pela própria date e fronteiras de período', () => {
    it('compra em 2026-09-28 e pagamento em 2026-10-05 ⇒ despesa em setembro; outubro 0 e sem alerta', () => {
      const items = [buy(-10000, '2026-09-28'), pay(-10000, '2026-10-05')];
      expect(spendingForPeriod(items, { from: '2026-09-01', to: '2026-09-30' }).totalExpenses).toBe(
        10000,
      );
      const oct = spendingForPeriod(items, OCT);
      expect(oct.totalExpenses).toBe(0);
      expect(oct.alerts).toEqual([]);
    });
    it('ignora postedAt diferente de date: date 2026-09-30 e postedAt 2026-10-02 pertence a setembro', () => {
      const items = [item('expense', -1000, '2026-09-30', { postedAt: '2026-10-02' })];
      expect(spendingForPeriod(items, OCT).totalExpenses).toBe(0);
      expect(spendingForPeriod(items, { from: '2026-09-01', to: '2026-09-30' }).totalExpenses).toBe(
        1000,
      );
    });
    it('fronteiras inclusivas: inclui from e to; exclui 2026-09-30 e 2026-11-01', () => {
      const r = spendingForPeriod(
        [
          item('expense', -100, '2026-09-30'),
          item('expense', -200, '2026-10-01'),
          item('expense', -400, '2026-10-31'),
          item('expense', -800, '2026-11-01'),
        ],
        OCT,
      );
      expect(r.totalExpenses).toBe(600);
    });
    it('suporta fevereiro em ano bissexto (2028-02-01 a 2028-02-29)', () => {
      const r = spendingForPeriod([item('expense', -300, '2028-02-29')], {
        from: '2028-02-01',
        to: '2028-02-29',
      });
      expect(r.totalExpenses).toBe(300);
    });
    it('rejeita período com data civil inválida ou com from > to', () => {
      expect(() => spendingForPeriod([], { from: '2026-02-30', to: '2026-03-01' })).toThrow();
      expect(() => spendingForPeriod([], { from: '2026-10-01', to: '2026-13-01' })).toThrow();
      expect(() => spendingForPeriod([], { from: '2027-02-29', to: '2027-03-01' })).toThrow();
      expect(() => spendingForPeriod([], { from: '2026-10-31', to: '2026-10-01' })).toThrow();
    });
  });

  describe('transferências internas e caixinhas (investment) fora dos gastos e receitas', () => {
    it('transferência interna casada fica fora de totalExpenses e totalIncome mesmo classificada como expense/income', () => {
      const r = spendingForPeriod(
        [
          item('expense', -50000, '2026-10-03', {}, { isMatchedTransfer: true }),
          item('income', 50000, '2026-10-03', {}, { isMatchedTransfer: true }),
        ],
        OCT,
      );
      expect(r.totalExpenses).toBe(0);
      expect(r.totalIncome).toBe(0);
      expect(r.alerts).toEqual([]);
    });
    it('transferência sem par não conta e emite alerta unmatched_transfer', () => {
      const r = spendingForPeriod(
        [item('transfer', -20000, '2026-10-03', {}, { isMatchedTransfer: false })],
        OCT,
      );
      expect(r.totalExpenses).toBe(0);
      expect(r.totalIncome).toBe(0);
      expect(r.alerts).toEqual([{ code: 'unmatched_transfer', amount: 20000 }]);
    });
    it('aplicação em caixinha (-400) fica fora e soma +40000 em investmentsNet', () => {
      const r = spendingForPeriod([item('investment', -40000, '2026-10-03')], OCT);
      expect(r.totalExpenses).toBe(0);
      expect(r.totalIncome).toBe(0);
      expect(r.investmentsNet).toBe(40000);
    });
    it('resgate de caixinha (+400) fica fora e soma -40000 em investmentsNet', () => {
      const r = spendingForPeriod([item('investment', 40000, '2026-10-03')], OCT);
      expect(r.totalExpenses).toBe(0);
      expect(r.totalIncome).toBe(0);
      expect(r.investmentsNet).toBe(-40000);
    });
  });

  describe('receitas, exclusão lógica, precisão em centavos e imutabilidade', () => {
    it('receita 5.000,00 e despesa 1.234,56 ⇒ 500000, 123456 e netCashFlow 376544', () => {
      const r = spendingForPeriod(
        [item('income', 500000, '2026-10-05'), item('expense', -123456, '2026-10-06')],
        OCT,
      );
      expect(r.totalIncome).toBe(500000);
      expect(r.totalExpenses).toBe(123456);
      expect(r.netCashFlow).toBe(376544);
    });
    it('type other negativo é despesa e positivo é receita', () => {
      const r = spendingForPeriod(
        [item('other', -700, '2026-10-05'), item('other', 900, '2026-10-06')],
        OCT,
      );
      expect(r.totalExpenses).toBe(700);
      expect(r.totalIncome).toBe(900);
    });
    it('isDeleted = true é ignorado em tudo, inclusive alertas', () => {
      const d = { isDeleted: true };
      const r = spendingForPeriod(
        [
          item('expense', -100, '2026-10-05', {}, d),
          item('income', 100, '2026-10-05', {}, d),
          item('investment', -100, '2026-10-05', {}, d),
          item('transfer', -100, '2026-10-05', {}, d),
          item('credit_card_purchase', -100, '2026-10-05', {}, d),
          item('credit_card_payment', -900, '2026-10-05', {}, d),
        ],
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
    it('soma exata em centavos: -0,10 + -0,20 = 30', () => {
      const r = spendingForPeriod(
        [item('expense', -10, '2026-10-05'), item('expense', -20, '2026-10-05')],
        OCT,
      );
      expect(r.totalExpenses).toBe(30);
    });
    it('período sem transações retorna tudo zerado e alerts = []', () => {
      expect(spendingForPeriod([], OCT)).toEqual({
        totalExpenses: 0,
        totalIncome: 0,
        netCashFlow: 0,
        investmentsNet: 0,
        alerts: [],
      });
    });
    it('não muta o array de entrada e devolve o mesmo resultado para qualquer ordem', () => {
      const items = [
        buy(-10000, '2026-10-01'),
        pay(-15000, '2026-10-10'),
        item('income', 5000, '2026-10-02'),
        item('transfer', -300, '2026-10-03'),
        item('investment', -400, '2026-10-04'),
      ];
      const snapshot = JSON.stringify(items);
      const a = spendingForPeriod(items, OCT);
      expect(JSON.stringify(items)).toBe(snapshot);
      const b = spendingForPeriod([...items].reverse(), OCT);
      expect(b).toEqual(a);
    });
  });

  describe('validação de entrada (QA #142)', () => {
    it('transação com date malformada ou inexistente lança erro claro', () => {
      for (const date of ['2026-10-5', '2026-02-30', 'abc']) {
        expect(() => spendingForPeriod([item('expense', -100, date)], OCT)).toThrow(RangeError);
      }
    });
    it('total acima do limite seguro lança em vez de devolver valor errado', () => {
      const max = Number.MAX_SAFE_INTEGER;
      expect(() =>
        spendingForPeriod(
          [item('income', max, '2026-10-02'), item('income', 1, '2026-10-03')],
          OCT,
        ),
      ).toThrow(RangeError);
    });
  });
});
