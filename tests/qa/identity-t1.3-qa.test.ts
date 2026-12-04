// QA independente da T1.3 (identidade e dedup com existingCounts em domain/transactions/identity.ts).
// Dados sintéticos. Sem Date.now(), sem Math.random() e sem editar domain/ ou tests/domain/.
import { describe, expect, it } from 'vitest';
import type { Cents } from '../../domain/money';
import {
  assignIdentities,
  baseKey,
  baseKeyInput,
  identityKey,
  normalizeText,
  type Hash,
  type IdentifiedTransaction,
  type Mode,
  type NormalizedTransaction,
} from '../../domain/transactions';

const h: Hash = (s) => `h(${s})`;
const asCents = (n: number): Cents => n as Cents;

const BASE: NormalizedTransaction = {
  source: 'manual',
  accountRef: 'conta-1',
  date: '2026-10-06',
  description: 'Padaria Exemplo',
  amount: asCents(-830),
  currency: 'BRL',
  type: 'expense',
  status: 'posted',
};

function makeTx(over: Record<string, unknown>): NormalizedTransaction {
  return { ...BASE, ...over } as NormalizedTransaction;
}

function countByBaseKey(items: readonly IdentifiedTransaction[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.baseKey, (counts.get(item.baseKey) ?? 0) + 1);
  }
  return counts;
}

function mergeCounts(
  base: ReadonlyMap<string, number>,
  delta: ReadonlyMap<string, number>,
): Map<string, number> {
  const merged = new Map(base);
  for (const [key, count] of delta) {
    merged.set(key, (merged.get(key) ?? 0) + count);
  }
  return merged;
}

describe('normalizeText — bordas Unicode', () => {
  it('remove múltiplos diacríticos combinantes seguidos e normaliza I pontuado turco', () => {
    expect(normalizeText('e\u0301\u0302 a\u0303\u0327 O\u0302\u0301 \u0130')).toBe('e a o i');
  });

  it('converte todos os caracteres Unicode White_Space para espaço comum e colapsa', () => {
    const unicodeSpaces = [
      '\u0009',
      '\u000a',
      '\u000b',
      '\u000c',
      '\u000d',
      '\u0020',
      '\u0085',
      '\u00a0',
      '\u1680',
      '\u2000',
      '\u2001',
      '\u2002',
      '\u2003',
      '\u2004',
      '\u2005',
      '\u2006',
      '\u2007',
      '\u2008',
      '\u2009',
      '\u200a',
      '\u2028',
      '\u2029',
      '\u202f',
      '\u205f',
      '\u3000',
    ];

    for (const space of unicodeSpaces) {
      expect(normalizeText(`${space}Loja${space}${space}Um${space}`)).toBe('loja um');
    }
  });

  it('preserva U+200B e U+FEFF intactos por não serem White_Space na Unicode (ADR-0022)', () => {
    expect(normalizeText('a\u200bb')).toBe('a\u200bb');
    expect(normalizeText('a\ufeffb')).toBe('a\ufeffb');
    expect(normalizeText('\ufeff a\u200b\u00a0b \u200b')).toBe('\ufeff a\u200b b \u200b');
  });

  it('devolve string vazia para entrada vazia ou só com espaços Unicode', () => {
    expect(normalizeText('')).toBe('');
    expect(normalizeText('\u0085\u00a0\u1680\u2003\u2028\u202f\u205f\u3000\t\r\n')).toBe('');
  });
});

describe('baseKeyInput e baseKey — fronteiras e invariantes', () => {
  it('JSON evita colisão de fronteira entre campos adjacentes', () => {
    const tx1 = makeTx({ accountRef: 'a","b', description: 'c' });
    const tx2 = makeTx({ accountRef: 'a', description: 'b","c' });
    expect(baseKeyInput(tx1)).not.toBe(baseKeyInput(tx2));
    expect(baseKey(tx1, h)).not.toBe(baseKey(tx2, h));
  });

  it('time undefined e time null em runtime geram a mesma baseKey, distinta de 00:00', () => {
    const semHora = makeTx({ time: undefined });
    const horaNull = makeTx({ time: null });
    const meiaNoite = makeTx({ time: '00:00' });
    expect(baseKeyInput(semHora)).toBe(baseKeyInput(horaNull));
    expect(baseKey(semHora, h)).toBe(baseKey(horaNull, h));
    expect(baseKey(meiaNoite, h)).not.toBe(baseKey(semHora, h));
  });

  it('description vazia e só com espaços produzem a mesma baseKeyInput', () => {
    const vazia = makeTx({ description: '' });
    const soEspacos = makeTx({ description: '\u0085 \u00a0\t' });
    expect(baseKeyInput(vazia)).toBe(baseKeyInput(soEspacos));
  });

  it('mantém baseKey idêntica ao variar todos os campos fora da identidade juntos', () => {
    const outra = makeTx({
      externalId: 'pluggy-999',
      status: 'pending',
      type: 'transfer',
      postedAt: '2026-10-09',
      merchantName: 'Nome Enriquecido',
      itemId: 'item-recriado',
    });
    expect(baseKeyInput(outra)).toBe(baseKeyInput(BASE));
    expect(baseKey(outra, h)).toBe(baseKey(BASE, h));
  });
});

describe('assignIdentities — propriedades, imutabilidade e segurança', () => {
  const txA = BASE;
  const txANfd = makeTx({
    description: '  PADARIA\u0085Exemplo  ',
    externalId: 'ext-2',
    status: 'pending',
  });
  const txB = makeTx({ description: 'Mercado Central', amount: asCents(-4590) });
  const txC = makeTx({ accountRef: 'conta-2', time: '14:30' });

  it('propriedade de reimportação (complete): reimportar o mesmo lote gera zero isNew e mesmas identityKeys', () => {
    const lote = [txA, txB, txANfd, txC, txA];
    const primeira = assignIdentities(lote, new Map(), 'complete', h);
    expect(primeira.every((item) => item.isNew)).toBe(true);

    const counts = countByBaseKey(primeira);
    const reimportacao = assignIdentities(lote, counts, 'complete', h);

    expect(reimportacao.filter((item) => item.isNew)).toHaveLength(0);
    expect(
      reimportacao.map((item) => ({
        baseKey: item.baseKey,
        occurrence: item.occurrence,
        identityKey: item.identityKey,
      })),
    ).toEqual(
      primeira.map((item) => ({
        baseKey: item.baseKey,
        occurrence: item.occurrence,
        identityKey: item.identityKey,
      })),
    );
    reimportacao.forEach((item, index) => {
      expect(item.tx).toBe(lote[index]);
    });
  });

  it('propriedade de lote incremental fatiado: processar junto equivale a fatiar somando contagens', () => {
    const inicial = new Map<string, number>([
      [baseKey(txA, h), 2],
      [baseKey(txC, h), 1],
    ]);
    const lote = [txA, txB, txANfd, txC, txA, txB];

    const inteiro = assignIdentities(lote, inicial, 'incremental', h);

    const fatia1 = assignIdentities(lote.slice(0, 2), inicial, 'incremental', h);
    const aposFatia1 = mergeCounts(inicial, countByBaseKey(fatia1));
    const fatia2 = assignIdentities(lote.slice(2), aposFatia1, 'incremental', h);
    const combinado = [...fatia1, ...fatia2];

    expect(
      combinado.map((x) => [x.baseKey, x.occurrence, x.identityKey, x.isNew]),
    ).toEqual(inteiro.map((x) => [x.baseKey, x.occurrence, x.identityKey, x.isNew]));
    expect(combinado.every((x) => x.isNew)).toBe(true);
  });

  it('unicidade de identityKey em lote com 50 compras idênticas na mesma conta e dia', () => {
    const lote = Array.from({ length: 50 }, (_, i) => makeTx({ externalId: `id-${i}` }));

    const completo = assignIdentities(lote, new Map(), 'complete', h);
    expect(new Set(completo.map((x) => x.identityKey)).size).toBe(50);
    expect(completo.map((x) => x.occurrence)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 1),
    );

    const kA = baseKey(BASE, h);
    const incremental = assignIdentities(lote, new Map([[kA, 10]]), 'incremental', h);
    expect(new Set(incremental.map((x) => x.identityKey)).size).toBe(50);
    expect(incremental.map((x) => x.occurrence)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 11),
    );
  });

  it('imutabilidade profunda: Object.freeze em lote, transações e mapa não falha e preserva referência', () => {
    const loteCongelado = Object.freeze([
      Object.freeze({ ...txA }),
      Object.freeze({ ...txB }),
      Object.freeze({ ...txC }),
    ]);
    const proibido = (): never => {
      throw new Error('mutação detectada');
    };
    const mapaCongelado = Object.freeze(
      Object.assign(new Map([[baseKey(txA, h), 1]]), {
        set: proibido,
        delete: proibido,
        clear: proibido,
      }),
    );

    const saidaComplete = assignIdentities(loteCongelado, mapaCongelado, 'complete', h);
    const saidaIncremental = assignIdentities(loteCongelado, mapaCongelado, 'incremental', h);

    saidaComplete.forEach((item, i) => expect(item.tx).toBe(loteCongelado[i]));
    saidaIncremental.forEach((item, i) => expect(item.tx).toBe(loteCongelado[i]));
  });

  it('chaves iguais a propriedades de Object.prototype e mapas de Object.create(null) não contaminam contagens', () => {
    for (const protoKey of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
      const hashColisao: Hash = () => protoKey;
      const objSemProto = Object.create(null) as Record<string, number>;
      const objComProtoHerdado = Object.create({ [protoKey]: 99 }) as Record<string, number>;
      const objSemProtoComChave = Object.assign(Object.create(null) as Record<string, number>, {
        [protoKey]: 1,
      });

      const mapaNulo = new Map(Object.entries(objSemProto));
      const mapaObjeto = new Map(Object.entries(objComProtoHerdado));
      const mapaComChave = new Map(Object.entries(objSemProtoComChave));

      const r1 = assignIdentities([txA, txB], mapaNulo, 'complete', hashColisao);
      const r2 = assignIdentities([txA, txB], mapaObjeto, 'incremental', hashColisao);
      const r3 = assignIdentities([txA, txB], mapaComChave, 'complete', hashColisao);

      expect(r1.map((x) => [x.occurrence, x.isNew])).toEqual([
        [1, true],
        [2, true],
      ]);
      expect(r2.map((x) => [x.occurrence, x.isNew])).toEqual([
        [1, true],
        [2, true],
      ]);
      expect(r3.map((x) => [x.occurrence, x.isNew])).toEqual([
        [1, false],
        [2, true],
      ]);
    }
  });

  it('aceita -0 em existingCounts como 0 e produz occurrence +1 sem vazar -0', () => {
    const kA = baseKey(txA, h);
    const mapaNegZero = new Map([
      [kA, -0],
      ['nao-usada', -0],
    ]);

    const c = assignIdentities([txA], mapaNegZero, 'complete', h);
    const i = assignIdentities([txA], mapaNegZero, 'incremental', h);

    expect(Object.is(c[0]?.occurrence, 1)).toBe(true);
    expect(c[0]?.isNew).toBe(true);
    expect(Object.is(i[0]?.occurrence, 1)).toBe(true);
    expect(i[0]?.isNew).toBe(true);
  });

  it('MAX_SAFE_INTEGER em existingCounts funciona em complete e falha em incremental sem retorno parcial', () => {
    const kA = baseKey(txA, h);
    const mapaLimite = new Map([[kA, Number.MAX_SAFE_INTEGER]]);

    const c = assignIdentities([txA], mapaLimite, 'complete', h);
    expect(c[0]?.occurrence).toBe(1);
    expect(c[0]?.isNew).toBe(false);

    expect(() => assignIdentities([txA], mapaLimite, 'incremental', h)).toThrow(Error);
  });

  it('rejeita contagens, ocorrências e modos inválidos sem vazar descrição, valor ou baseKey na mensagem', () => {
    const kA = baseKey(txA, h);
    const kNaoUsada = 'chave-nao-usada-padaria';
    const invalidCounts = [
      NaN,
      -Infinity,
      Infinity,
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      2 ** 60,
    ];

    const calls: Array<() => unknown> = [];
    for (const badCount of invalidCounts) {
      for (const key of [kA, kNaoUsada]) {
        for (const mode of ['complete', 'incremental'] as const) {
          calls.push(() => assignIdentities([txA], new Map([[key, badCount]]), mode, h));
        }
      }
    }
    for (const badOcc of [-0, 0, -1, 1.5, NaN, -Infinity, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      calls.push(() => identityKey(kA, badOcc, h));
    }
    calls.push(() => assignIdentities([txA], new Map(), 'INVALID' as Mode, h));

    for (const call of calls) {
      let err: unknown;
      try {
        call();
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(Error);
      const msg = (err as Error).message;
      const lower = msg.toLowerCase();
      expect(lower).not.toContain('padaria');
      expect(lower).not.toContain('infinity');
      expect(msg).not.toContain('-830');
      expect(msg).not.toContain('830');
      expect(msg).not.toContain(kA);
      expect(msg).not.toContain(kNaoUsada);
      expect(msg).not.toContain('9007199254740992');
      expect(msg).not.toContain('1152921504606846976');
    }
  });
});
