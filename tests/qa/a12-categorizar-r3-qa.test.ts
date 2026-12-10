import { describe, expect, it } from 'vitest';
import { categorize, type CategorizeContext, type CategoryRule } from '../../src/domain/categories';
import { HEURISTICS } from '../../src/domain/categories/categorize';
import type { Cents } from '../../src/domain/money';
import type { NormalizedTransaction } from '../../src/domain/transactions';

/**
 * QA rodada 3 da A12 (#144), sobre 304ec15. Dados sintéticos.
 * Oráculos escritos à mão (a partir da spec e do relatório do dev), não copiados do código.
 */

// Tabela esperada da heurística. A ordem importa: em empate de comprimento vence a primeira.
const TABELA_ESPERADA: ReadonlyArray<readonly [string, string]> = [
  ['supermercado', 'Alimentação'],
  ['mercearia', 'Alimentação'],
  ['padaria', 'Alimentação'],
  ['restaurante', 'Alimentação'],
  ['lanchonete', 'Alimentação'],
  ['pizzaria', 'Alimentação'],
  ['ifood', 'Alimentação'],
  ['posto', 'Transporte'],
  ['combustivel', 'Transporte'],
  ['estacionamento', 'Transporte'],
  ['pedagio', 'Transporte'],
  ['farmacia', 'Saúde'],
  ['drogaria', 'Saúde'],
  ['clinica', 'Saúde'],
  ['hospital', 'Saúde'],
  ['escola', 'Educação'],
  ['faculdade', 'Educação'],
  ['cinema', 'Lazer'],
  ['netflix', 'Assinaturas'],
  ['spotify', 'Assinaturas'],
  ['hotel', 'Viagens'],
  ['condominio', 'Moradia'],
  ['iptu', 'Impostos'],
  ['ipva', 'Impostos'],
  ['imposto', 'Impostos'],
];

const base: NormalizedTransaction = {
  source: 'manual',
  accountRef: 'conta-qa',
  date: '2026-12-09',
  description: 'Compra Sintetica',
  amount: -1000 as Cents,
  currency: 'BRL',
  type: 'expense',
  status: 'posted',
};

function tx(over: Partial<NormalizedTransaction>): NormalizedTransaction {
  return { ...base, ...over };
}

function ctx(over: Partial<CategorizeContext> = {}): CategorizeContext {
  return { userRules: [], knownMerchants: [], sourceCategoryMap: new Map(), ...over };
}

function rule(over: Partial<CategoryRule> & { id: string; pattern: string }): CategoryRule {
  return { category: 'Outros', ...over };
}

function permutacoes<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) =>
    permutacoes([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]),
  );
}

/** Gerador determinístico (mulberry32) para testes de propriedade reproduzíveis. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('QA r3: tabela da heurística fixada por valor, ordem e categoria', () => {
  it('HEURISTICS tem as 25 entradas esperadas, na mesma ordem e com as mesmas categorias', () => {
    expect(HEURISTICS.map((h) => [h.word, h.category])).toEqual(TABELA_ESPERADA);
  });

  it.each(TABELA_ESPERADA)('"%s" em caixa alta cai em %s pela heurística', (word, category) => {
    expect(categorize(tx({ description: `COMPRA ${word.toUpperCase()} CENTRO` }), ctx())).toEqual({
      category,
      source: 'heuristic',
      matchedPattern: word,
    });
  });

  it.each([
    ['FARMÁCIA 24H', 'Saúde', 'farmacia'],
    ['POSTO PEDÁGIO SUL', 'Transporte', 'pedagio'],
    ['COMBUSTÍVEL CENTRO', 'Transporte', 'combustivel'],
    ['CLÍNICA SÃO JOSÉ', 'Saúde', 'clinica'],
    ['IPVA 2026', 'Impostos', 'ipva'],
    ['Condomínio Edifício Sintético', 'Moradia', 'condominio'],
  ])('acento e caixa não mudam o casamento: "%s"', (description, category, pattern) => {
    expect(categorize(tx({ description }), ctx())).toMatchObject({
      category,
      source: 'heuristic',
      matchedPattern: pattern,
    });
  });
});

describe('QA r3: "aluguel" saiu da heurística sem quebrar o resto', () => {
  it.each([
    'Aluguel de Carro',
    'ALUGUEL',
    'Aluguel Apto 302',
    'Pagamento aluguel',
    'aluguel - imóvel',
    'aLuGuEl',
  ])('"%s" cai em Outros por fallback, não em Moradia', (description) => {
    expect(categorize(tx({ description }), ctx())).toEqual({
      category: 'Outros',
      source: 'fallback',
    });
  });

  it('aluguel com outra palavra-chave no texto segue a outra palavra-chave', () => {
    expect(categorize(tx({ description: 'Aluguel de Carro Posto Shell' }), ctx())).toEqual({
      category: 'Transporte',
      source: 'heuristic',
      matchedPattern: 'posto',
    });
  });

  it('"aluguel" como regra manual do usuário continua valendo (Moradia, user_rule)', () => {
    expect(
      categorize(
        tx({ description: 'Aluguel Apto 302' }),
        ctx({ userRules: [rule({ id: 'u1', pattern: 'aluguel', category: 'Moradia' })] }),
      ),
    ).toMatchObject({ category: 'Moradia', source: 'user_rule', matchedRuleId: 'u1' });
  });

  it('"aluguel de carro" como estabelecimento conhecido continua valendo (known_merchant)', () => {
    expect(
      categorize(
        tx({ description: 'Aluguel de Carro Centro' }),
        ctx({
          knownMerchants: [rule({ id: 'k1', pattern: 'aluguel de carro', category: 'Transporte' })],
        }),
      ),
    ).toMatchObject({ category: 'Transporte', source: 'known_merchant', matchedRuleId: 'k1' });
  });

  it('"condominio" continua Moradia por heurística', () => {
    expect(categorize(tx({ description: 'Taxa de condominio' }), ctx())).toEqual({
      category: 'Moradia',
      source: 'heuristic',
      matchedPattern: 'condominio',
    });
  });

  it('propriedade: texto sintético com a palavra "aluguel" e nenhuma outra palavra-chave sempre cai em Outros', () => {
    const r = rng(20261209);
    const vocab = [
      'compra',
      'loja',
      'pix',
      'pagamento',
      'sintetica',
      'cartao',
      'alfa',
      'x9',
      'zeta',
    ];
    const variantes = ['aluguel', 'ALUGUEL', 'Aluguel'];
    const seps = [' ', '  ', '\t', ' * ', ', ', '-', '/'];
    for (let i = 0; i < 300; i++) {
      const n = 1 + Math.floor(r() * 4);
      const partes: string[] = [];
      for (let j = 0; j < n; j++) {
        if (j > 0) partes.push(seps[Math.floor(r() * seps.length)] as string);
        const pool = r() < 0.3 ? variantes : vocab;
        partes.push(pool[Math.floor(r() * pool.length)] as string);
      }
      const description = partes.join('');
      expect(categorize(tx({ description }), ctx()), description).toEqual({
        category: 'Outros',
        source: 'fallback',
      });
    }
  });
});

describe('QA r3: priority NaN e Infinity valem 0 e nunca dependem da ordem', () => {
  it('NaN e Infinity empatam com 0: desempate cai no id menor, qualquer que seja a ordem', () => {
    const t = tx({ description: 'loja shop' });
    const nan = rule({ id: 'b', pattern: 'loja', category: 'Compras', priority: Number.NaN });
    const inf = rule({
      id: 'a',
      pattern: 'shop',
      category: 'Lazer',
      priority: Number.POSITIVE_INFINITY,
    });
    for (const userRules of [
      [nan, inf],
      [inf, nan],
    ]) {
      expect(categorize(t, ctx({ userRules }))).toMatchObject({ matchedRuleId: 'a' });
    }
  });

  it('prioridade finita 5 vence NaN, Infinity e -Infinity em qualquer ordem', () => {
    const t = tx({ description: 'loja shop' });
    const cinco = rule({ id: 'z', pattern: 'loja', category: 'Lazer', priority: 5 });
    const outros = [
      rule({ id: 'a', pattern: 'loja', category: 'Compras', priority: Number.NaN }),
      rule({ id: 'b', pattern: 'loja', category: 'Compras', priority: Number.POSITIVE_INFINITY }),
      rule({ id: 'c', pattern: 'loja', category: 'Compras', priority: Number.NEGATIVE_INFINITY }),
    ];
    for (const p of permutacoes([cinco, ...outros])) {
      expect(categorize(t, ctx({ userRules: p }))).toMatchObject({ matchedRuleId: 'z' });
    }
  });

  it('propriedade: com 4 regras de mesmo padrão e prioridades mistas, todas as 24 ordens dão o mesmo vencedor (oráculo: maior prioridade efetiva, depois id menor)', () => {
    const r = rng(144);
    const prios = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, 5, -3, 2];
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    for (let caso = 0; caso < 100; caso++) {
      const embaralhados = [...ids].sort(() => r() - 0.5).slice(0, 4);
      const regras = embaralhados.map((id) =>
        rule({
          id,
          pattern: 'loja',
          category: 'Compras',
          priority: prios[Math.floor(r() * prios.length)],
        }),
      );
      const efetiva = (x: CategoryRule): number =>
        Number.isFinite(x.priority) ? (x.priority as number) : 0;
      const esperado = [...regras].sort(
        (x, y) => efetiva(y) - efetiva(x) || (x.id < y.id ? -1 : 1),
      )[0]?.id;
      const t = tx({ description: 'loja central' });
      for (const p of permutacoes(regras)) {
        expect(categorize(t, ctx({ userRules: p })).matchedRuleId).toBe(esperado);
      }
    }
  });

  it('a regra com priority NaN não é alterada pela categorização', () => {
    const r = rule({ id: 'n', pattern: 'loja', category: 'Compras', priority: Number.NaN });
    const userRules = [r];
    categorize(tx({ description: 'loja' }), ctx({ userRules }));
    expect(Number.isNaN(userRules[0]?.priority)).toBe(true);
    expect(userRules[0]?.id).toBe('n');
  });
});

describe('QA r3: sourceCategory que não é string é tratada como ausente', () => {
  // Mapa com chaves que apareceriam se o valor fosse convertido para texto (42 -> "42", ["Lazer"] -> "Lazer").
  const mapaArmadilha = (): Map<string, string> =>
    new Map([
      ['Lazer', 'Lazer'],
      ['42', 'Lazer'],
      ['null', 'Lazer'],
      ['true', 'Lazer'],
      ['[object Object]', 'Lazer'],
    ]);

  const invalidos: unknown[] = [
    42,
    0,
    Number.NaN,
    null,
    true,
    {},
    { toString: () => 'Lazer' },
    ['Lazer'],
    10n,
    Symbol('Lazer'),
    () => 'Lazer',
    new String('Lazer'),
    '',
    '   ',
  ];

  it.each(invalidos.map((v, i) => [i, v] as const))(
    'valor inválido #%i não lança e não casa a fonte (cai na heurística ou em Outros)',
    (_i, valor) => {
      const c = ctx({ sourceCategoryMap: mapaArmadilha(), sourceCategory: valor as string });
      expect(() => categorize(tx({ description: 'Zzz Qqq' }), c)).not.toThrow();
      expect(categorize(tx({ description: 'Zzz Qqq' }), c)).toEqual({
        category: 'Outros',
        source: 'fallback',
      });
      expect(categorize(tx({ description: 'Padaria Sintetica' }), c)).toMatchObject({
        category: 'Alimentação',
        source: 'heuristic',
      });
    },
  );

  it('controle: string válida na mesma fonte ainda casa source_category', () => {
    expect(
      categorize(
        tx({ description: 'Zzz Qqq' }),
        ctx({ sourceCategoryMap: mapaArmadilha(), sourceCategory: 'Lazer' }),
      ),
    ).toMatchObject({ category: 'Lazer', source: 'source_category' });
  });
});

describe('QA r3: palavra-chave só casa como palavra inteira', () => {
  it.each(TABELA_ESPERADA.map(([w]) => [w] as const))(
    'a palavra "%s" colada em outra letra (início ou fim) não casa a heurística',
    (word) => {
      for (const colado of [`x${word}`, `${word}s`]) {
        const r = categorize(tx({ description: `Compra ${colado} Centro` }), ctx());
        expect(r.source, colado).not.toBe('heuristic');
        expect(r, colado).toEqual({ category: 'Outros', source: 'fallback' });
      }
    },
  );
});

describe('QA r3: pureza da função de domínio', () => {
  it('categorizar não altera a lista de HEURISTICS nem o contexto', () => {
    const antes = JSON.stringify(HEURISTICS);
    const c = ctx({ knownMerchants: [rule({ id: 'k', pattern: 'posto', category: 'Lazer' })] });
    categorize(tx({ description: 'Posto Shell' }), c);
    expect(JSON.stringify(HEURISTICS)).toBe(antes);
    expect(c.knownMerchants[0]?.category).toBe('Lazer');
  });
});
