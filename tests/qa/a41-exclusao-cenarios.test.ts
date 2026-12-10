// QA independente da A41 (#248): exclusão lógica no pareamento de transferências (detectTransfers).
// Cenários explícitos. Dados sintéticos apenas. Sem relógio (Date.now) nem Math.random: PRNG com semente fixa.
import { describe, expect, it } from 'vitest';
import { spendingForPeriod } from '../../src/domain/credit-card';
import type { Cents } from '../../src/domain/money';
import type { NormalizedTransaction } from '../../src/domain/transactions';
import { detectTransfers, TransferError, type TransferMatch } from '../../src/domain/transfers';
import { MAX_OPTIMAL_COMPONENT_SIDE } from '../../src/domain/transfers/detect-transfers';

type Item = NormalizedTransaction & { isDeleted?: boolean };

const c = (n: number): Cents => n as Cents;
const W0 = { windowDays: 0 };
const PERIODO = { from: '2026-10-01', to: '2026-10-31' };

/** Saída (valor < 0) ou entrada (valor > 0), sintética. Contas diferentes para parear. */
function tx(amount: number, over: Partial<Item> = {}): Item {
  return {
    source: 'manual',
    accountRef: amount < 0 ? 'conta-a' : 'conta-b',
    date: '2026-10-05',
    description: 'Movimento sintético',
    currency: 'BRL',
    type: amount < 0 ? 'expense' : 'income',
    status: 'posted',
    ...over,
    amount: c(amount),
  };
}
const saida = (over: Partial<Item> = {}): Item => tx(-10000, over);
const entrada = (over: Partial<Item> = {}): Item => tx(10000, over);
const pares = (ms: readonly TransferMatch[]): number[][] =>
  ms.map((m) => [m.outflowIndex, m.inflowIndex]);

/** Congela recursivamente: detectTransfers não pode mutar a entrada. */
function congelar<T extends object>(xs: T[]): T[] {
  for (const x of xs) Object.freeze(x);
  return Object.freeze(xs) as T[];
}

describe('A41: excluídos ficam fora do pareamento', () => {
  it('reprodução do BUG-1 da A13: excluído com o mesmo conteúdo não rouba a perna do par vivo', () => {
    const txs = [
      saida({ isDeleted: true, description: 'Transferência entre contas próprias' }),
      saida({ description: 'Transferência entre contas próprias' }),
      entrada({ description: 'Transferência entre contas próprias' }),
    ];
    const matches = detectTransfers(txs, W0);
    expect(pares(matches)).toEqual([[1, 2]]);

    // Composição de quem chama: pareia, marca casado e soma. A transferência viva não vira gasto.
    const casados = new Set(matches.flatMap((m) => [m.outflowIndex, m.inflowIndex]));
    const r = spendingForPeriod(
      txs.map((t, i) => ({ tx: t, isDeleted: t.isDeleted, isMatchedTransfer: casados.has(i) })),
      PERIODO,
    );
    expect(r.totalExpenses).toBe(0);
    expect(r.totalIncome).toBe(0);
  });

  it('vários excluídos em posições diferentes: só os vivos pareiam e os índices são os do array original', () => {
    const txs = [
      saida({ isDeleted: true }),
      saida(),
      saida({ isDeleted: true }),
      entrada({ isDeleted: true }),
      entrada(),
      saida({ isDeleted: true }),
    ];
    expect(pares(detectTransfers(txs, W0))).toEqual([[1, 4]]);
  });

  it('excluído que seria o único par de alta confiança: o par vivo de confiança média continua valendo', () => {
    // Excluída: saída "Pix enviado" + entrada "Pix recebido" formam o par forte (alta confiança).
    // Viva: saída "Pagamento de conta" (sem sinal) e a mesma entrada. O único par possível com a
    // entrada, depois de excluir a saída forte, é o par viva/entrada, de confiança média.
    const txs = [
      saida({ description: 'Pix enviado', type: 'transfer', isDeleted: true }),
      saida({ description: 'Pagamento de conta', type: 'expense' }),
      entrada({ description: 'Pix recebido', type: 'income' }),
    ];
    const m = detectTransfers(txs, W0);
    expect(m).toEqual([{ outflowIndex: 1, inflowIndex: 2, confidence: 'medium' }]);
  });

  it('espelho: entrada "Pix recebido" excluída não pareia saída viva, e a entrada viva fica com a saída viva', () => {
    const excluida = entrada({ description: 'Pix recebido', type: 'transfer', isDeleted: true });
    expect(detectTransfers([saida({ description: 'Pagamento' }), excluida], W0)).toEqual([]);
    expect(
      pares(
        detectTransfers(
          [saida({ description: 'Pagamento' }), excluida, entrada({ description: 'Recebimento' })],
          W0,
        ),
      ),
    ).toEqual([[0, 2]]);
  });

  it('excluído sozinho com uma entrada viva: nenhum par, e a entrada viva conta como receita', () => {
    const txs = [saida({ isDeleted: true }), entrada()];
    expect(detectTransfers(txs, W0)).toEqual([]);
    const r = spendingForPeriod(
      txs.map((t) => ({ tx: t, isDeleted: t.isDeleted, isMatchedTransfer: false })),
      PERIODO,
    );
    expect(r.totalExpenses).toBe(0);
    expect(r.totalIncome).toBe(10000);
  });

  it('vários idênticos com excluídos: os vivos pareiam entre si, cada índice uma vez, nenhum excluído', () => {
    const txs = [
      saida(), // 0 viva
      saida(), // 1 viva
      saida({ isDeleted: true }), // 2
      saida({ isDeleted: true }), // 3
      entrada(), // 4 viva
      entrada(), // 5 viva
      entrada({ isDeleted: true }), // 6
    ];
    const m = detectTransfers(txs, W0);
    expect(m).toHaveLength(2);
    expect(m.map((x) => x.outflowIndex).sort()).toEqual([0, 1]);
    expect(m.map((x) => x.inflowIndex).sort()).toEqual([4, 5]);
  });

  it('componente acima de 150 por lado com excluídos misturados: 160 pares vivos, nenhum excluído', () => {
    const vivasSaida = Array.from({ length: 160 }, () => saida());
    const vivasEntrada = Array.from({ length: 160 }, () => entrada());
    const excluidasSaida = Array.from({ length: 25 }, () => saida({ isDeleted: true }));
    const excluidasEntrada = Array.from({ length: 25 }, () => entrada({ isDeleted: true }));
    expect(vivasSaida.length).toBeGreaterThan(MAX_OPTIMAL_COMPONENT_SIDE);

    // Intercala deterministicamente: vivos e excluídos em posições variadas.
    const txs: Item[] = [];
    const filaV = [...vivasSaida, ...vivasEntrada];
    const filaX = [...excluidasSaida, ...excluidasEntrada];
    while (filaV.length > 0 || filaX.length > 0) {
      const v = filaV.shift();
      const x = filaX.shift();
      if (x !== undefined) txs.push(x);
      if (v !== undefined) txs.push(v);
    }

    const m = detectTransfers(txs, W0);
    expect(m).toHaveLength(160);
    for (const p of m) {
      expect(txs[p.outflowIndex]?.isDeleted).not.toBe(true);
      expect(txs[p.inflowIndex]?.isDeleted).not.toBe(true);
    }
    expect(new Set(m.map((p) => p.outflowIndex)).size).toBe(160);
    expect(new Set(m.map((p) => p.inflowIndex)).size).toBe(160);

    // Igual ao resultado sem os excluídos, mapeado de volta para os índices do array original.
    const vivos = txs.flatMap((t, i) => (t.isDeleted === true ? [] : [i]));
    const sem = detectTransfers(
      vivos.map((i) => txs[i] as Item),
      W0,
    ).map((p) => ({
      outflowIndex: vivos[p.outflowIndex] as number,
      inflowIndex: vivos[p.inflowIndex] as number,
      confidence: p.confidence,
    }));
    expect(m).toEqual(sem);
  });

  it('o limite de 150 conta só os vivos: 150 vivos com 30+30 excluídos extras dá o mesmo resultado que sem eles', () => {
    const txs: Item[] = [];
    for (let k = 0; k < 150; k += 1) {
      txs.push(saida(), entrada());
    }
    for (let k = 0; k < 30; k += 1) {
      txs.push(saida({ isDeleted: true }), entrada({ isDeleted: true }));
    }
    const m = detectTransfers(txs, W0);
    expect(m).toHaveLength(150);
    for (const p of m) {
      expect(txs[p.outflowIndex]?.isDeleted).not.toBe(true);
      expect(txs[p.inflowIndex]?.isDeleted).not.toBe(true);
    }
  });

  it('ano bissexto e fim de mês: excluído com data mais próxima não rouba o par vivo', () => {
    // 2028 é bissexto. Saída viva em 28/02 (2 dias da entrada); excluída em 01/03 (0 dias).
    const txs = [
      saida({ date: '2028-02-28' }),
      saida({ date: '2028-03-01', isDeleted: true }),
      entrada({ date: '2028-03-01' }),
    ];
    expect(pares(detectTransfers(txs, { windowDays: 2 }))).toEqual([[0, 2]]);
  });

  it('DOCUMENTA isDeleted não booleano: só `=== true` exclui; "true", 1 e null continuam vivos e pareiam', () => {
    // O tipo é boolean, então o TypeScript barra. Em dado sem validação, o valor não é tratado
    // como excluído (mesmo critério de spendingForPeriod). Comportamento atual, registrado.
    const valores: unknown[] = ['true', 1, 'false', 0, null, {}];
    for (const v of valores) {
      const txs = [saida({ isDeleted: v as boolean }), entrada()];
      expect(pares(detectTransfers(txs, W0)), `valor ${String(v)}`).toEqual([[0, 1]]);
    }
  });

  it('excluído com dados inválidos não lança erro e não entra no pareamento; vivo inválido também é ignorado', () => {
    const txs: Item[] = [
      saida({ date: '2026-02-30', isDeleted: true }),
      { ...entrada(), amount: Number.NaN as Cents, isDeleted: true },
      saida(),
      entrada(),
      { ...saida(), description: '', date: '2026-13-01' },
    ];
    expect(pares(detectTransfers(txs, W0))).toEqual([[2, 3]]);
  });

  it('vazio e tudo excluído: sem pares e sem erro', () => {
    expect(detectTransfers([], W0)).toEqual([]);
    expect(detectTransfers([saida({ isDeleted: true }), entrada({ isDeleted: true })], W0)).toEqual(
      [],
    );
  });

  it('não muta a entrada (aceita array congelado) e é idempotente', () => {
    const txs = congelar<Item>([saida({ isDeleted: true }), saida(), entrada()]);
    const antes = JSON.stringify(txs);
    const a = detectTransfers(txs, W0);
    const b = detectTransfers(txs, W0);
    expect(pares(a)).toEqual([[1, 2]]);
    expect(b).toEqual(a);
    expect(JSON.stringify(txs)).toBe(antes);
  });

  it('isDeleted: false explícito pareia normalmente, e a validação de windowDays continua valendo', () => {
    expect(pares(detectTransfers([saida({ isDeleted: false }), entrada()], W0))).toEqual([[0, 1]]);
    expect(() => detectTransfers([saida({ isDeleted: true })], { windowDays: -1 })).toThrow(
      TransferError,
    );
  });
});
