// Ajudantes de teste compartilhados (A38, #207). Só para tests/: nada aqui vai para src/.
// Dados sintéticos apenas.
import { fileURLToPath } from 'node:url';
import type { Cents } from '../../src/domain/money';
import type { Hash, NormalizedTransaction } from '../../src/domain/transactions';

/** Raiz do repositório (este arquivo está em tests/fixtures/). */
export const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

export const asCents = (n: number): Cents => n as Cents;
export const asCentsBig = (n: bigint): Cents => Number(n) as Cents;

/** Transação válida de referência. Cada teste muda só o campo que estuda. */
export const TRANSACAO_BASE: NormalizedTransaction = Object.freeze({
  source: 'manual',
  accountRef: 'conta-1',
  date: '2026-10-06',
  description: 'Padaria Exemplo',
  amount: asCents(-830),
  currency: 'BRL',
  type: 'expense',
  status: 'posted',
});

/** TRANSACAO_BASE com os campos de `over` sobrescritos (entrada possivelmente hostil). */
export function transacaoCom(
  over: Partial<NormalizedTransaction> | Record<string, unknown> = {},
): NormalizedTransaction {
  return { ...TRANSACAO_BASE, ...over };
}

/** Hash falso e determinístico para os testes de identidade. Não é o hash real. */
export const hashFalso: Hash = (s) => `h(${s})`;

/** mulberry32: gerador determinístico, mesma sequência a cada execução. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** xorshift32: outro gerador determinístico (sequência diferente da mulberry32). */
export function xorshift32(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x1_0000_0000;
  };
}

/** Executa `fn` e devolve o erro lançado, ou undefined se nada foi lançado. */
export function capturar(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
}
