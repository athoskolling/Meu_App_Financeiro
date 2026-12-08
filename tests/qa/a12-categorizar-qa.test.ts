import { describe, expect, it } from 'vitest';
import { categorize, type CategorizeContext, type CategoryRule } from '../../src/domain/categories';
import type { Cents } from '../../src/domain/money';
import type { NormalizedTransaction } from '../../src/domain/transactions';

/**
 * QA independente da A12 (#144). Dados sintéticos. Não altera testes do dev.
 */

const base: NormalizedTransaction = {
  source: 'manual',
  accountRef: 'conta-qa',
  date: '2026-10-06',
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

describe('QA A12: prioridade entre níveis', () => {
  const t = tx({ description: 'Loja Sintetica Alfa' });

  it('regra do usuário vence estabelecimento exato e mais longo', () => {
    const r = categorize(
      t,
      ctx({
        userRules: [rule({ id: 'u', pattern: 'loja', category: 'Lazer' })],
        knownMerchants: [
          rule({
            id: 'k',
            pattern: 'loja sintetica alfa',
            matchType: 'exact',
            category: 'Compras',
          }),
        ],
      }),
    );
    expect(r).toMatchObject({ category: 'Lazer', source: 'user_rule', matchedRuleId: 'u' });
  });

  it('estabelecimento conhecido vence categoria da fonte mesmo com fonte mapeada', () => {
    const r = categorize(
      t,
      ctx({
        knownMerchants: [rule({ id: 'k', pattern: 'loja', category: 'Compras' })],
        sourceCategoryMap: new Map([['Varejo', 'Lazer']]),
        sourceCategory: 'Varejo',
      }),
    );
    expect(r).toMatchObject({ category: 'Compras', source: 'known_merchant' });
  });

  it('tipo protegido (investment) vence regra manual do usuário', () => {
    const r = categorize(
      tx({ type: 'investment', description: 'Loja Sintetica' }),
      ctx({ userRules: [rule({ id: 'u', pattern: 'loja', category: 'Lazer' })] }),
    );
    expect(r).toEqual({ category: 'Investimentos', source: 'transaction_type' });
  });

  it('categoria da fonte vence heurística por palavra-chave', () => {
    const r = categorize(
      tx({ description: 'Padaria Sintetica' }),
      ctx({ sourceCategoryMap: new Map([['X', 'Lazer']]), sourceCategory: 'X' }),
    );
    expect(r).toMatchObject({ category: 'Lazer', source: 'source_category' });
  });
});

describe('QA A12: especificidade', () => {
  it('exact vence prefix quando o padrão exato tem menos caracteres', () => {
    const t = tx({ description: 'uber' });
    const exact = rule({ id: 'a', pattern: 'uber', matchType: 'exact', category: 'Transporte' });
    const contains = rule({ id: 'b', pattern: 'ube', category: 'Lazer' });
    expect(categorize(t, ctx({ userRules: [contains, exact] })).category).toBe('Transporte');
  });

  it('prefix vence contains mais longo (tipo antes de comprimento)', () => {
    const t = tx({ description: 'uber eats pedido 9' });
    const prefix = rule({
      id: 'p',
      pattern: 'uber eats',
      matchType: 'prefix',
      category: 'Alimentação',
    });
    const longo = rule({ id: 'c', pattern: 'eats pedido', category: 'Lazer' });
    expect(categorize(t, ctx({ userRules: [longo, prefix] })).category).toBe('Alimentação');
    expect(categorize(t, ctx({ userRules: [prefix, longo] })).category).toBe('Alimentação');
  });

  it('padrão exato com acentos e caixa diferentes ainda é exact após normalização', () => {
    const t = tx({ description: 'PAO DE ACUCAR' });
    const r = categorize(
      t,
      ctx({
        knownMerchants: [
          rule({ id: 'k', pattern: 'Pão de Açúcar', matchType: 'exact', category: 'Alimentação' }),
        ],
      }),
    );
    expect(r).toMatchObject({ category: 'Alimentação', source: 'known_merchant' });
  });

  it('priority só desempata quando tipo e comprimento são iguais', () => {
    const t = tx({ description: 'loja shop' });
    const curta = rule({ id: 'a', pattern: 'loja', category: 'Compras', priority: 99 });
    const longa = rule({ id: 'b', pattern: 'loja shop', category: 'Lazer', priority: 0 });
    expect(categorize(t, ctx({ userRules: [curta, longa] })).category).toBe('Lazer');
  });

  it('mesmo padrão, prioridades diferentes: a maior vence nas duas ordens', () => {
    const t = tx({ description: 'cinema centro' });
    const a = rule({ id: 'a', pattern: 'cinema', category: 'Compras', priority: 1 });
    const b = rule({ id: 'b', pattern: 'cinema', category: 'Lazer', priority: 2 });
    expect(categorize(t, ctx({ userRules: [a, b] })).matchedRuleId).toBe('b');
    expect(categorize(t, ctx({ userRules: [b, a] })).matchedRuleId).toBe('b');
  });

  it('empate total: id lexicograficamente menor vence, qualquer que seja a ordem', () => {
    const t = tx({ description: 'loja shop' });
    const z = rule({ id: 'z', pattern: 'loja', category: 'Compras' });
    const m = rule({ id: 'm', pattern: 'shop', category: 'Lazer' });
    const a = rule({ id: 'a10', pattern: 'loja', category: 'Viagens' });
    expect(categorize(t, ctx({ userRules: [z, m, a] })).matchedRuleId).toBe('a10');
    expect(categorize(t, ctx({ userRules: [a, m, z] })).matchedRuleId).toBe('a10');
  });

  it('regra da lista de conhecidos com id menor vence empate, mesmo se listada depois', () => {
    const t = tx({ description: 'mercadinho bom' });
    const r1 = rule({ id: 'k2', pattern: 'mercadinho', category: 'Compras' });
    const r2 = rule({ id: 'k1', pattern: 'mercadinho', category: 'Alimentação' });
    expect(categorize(t, ctx({ knownMerchants: [r1, r2] })).category).toBe('Alimentação');
    expect(categorize(t, ctx({ knownMerchants: [r2, r1] })).category).toBe('Alimentação');
  });
});

describe('QA A12: ordem das regras não importa', () => {
  const t = tx({ description: 'PAGAMENTO UBER EATS PEDIDO 22' });
  const regras: CategoryRule[] = [
    rule({ id: 'r1', pattern: 'uber', category: 'Transporte' }),
    rule({ id: 'r2', pattern: 'uber eats', category: 'Alimentação' }),
    rule({ id: 'r3', pattern: 'pedido', category: 'Compras', priority: 3 }),
    rule({ id: 'r4', pattern: 'eats pedido', category: 'Lazer' }),
    rule({ id: 'r5', pattern: 'pagamento', matchType: 'prefix', category: 'Moradia' }),
  ];

  function permutacoes<T>(xs: T[]): T[][] {
    if (xs.length <= 1) return [xs];
    return xs.flatMap((x, i) =>
      permutacoes([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]),
    );
  }

  it('todas as permutações das regras do usuário dão o mesmo resultado', () => {
    const esperado = categorize(t, ctx({ userRules: regras }));
    for (const p of permutacoes(regras)) {
      expect(categorize(t, ctx({ userRules: p }))).toEqual(esperado);
    }
  });

  it('todas as permutações das regras de estabelecimento dão o mesmo resultado', () => {
    const esperado = categorize(t, ctx({ knownMerchants: regras }));
    for (const p of permutacoes(regras)) {
      expect(categorize(t, ctx({ knownMerchants: p }))).toEqual(esperado);
    }
  });

  // BUG A12 (QA): matchType inválido vindo de dado externo deixa rank undefined; compare() vira NaN e o resultado depende da ordem.
  it.fails('regra inválida (matchType desconhecido) não faz o resultado depender da ordem', () => {
    const invalida = {
      id: 'bad',
      pattern: 'loja',
      matchType: 'regex',
      category: 'Lazer',
    } as unknown as CategoryRule;
    const valida = rule({ id: 'ok', pattern: 'loja', category: 'Compras' });
    const tt = tx({ description: 'loja x' });
    const ab = categorize(tt, ctx({ userRules: [invalida, valida] }));
    const ba = categorize(tt, ctx({ userRules: [valida, invalida] }));
    expect(ab).toEqual(ba);
  });
});

describe('QA A12: tipos protegidos nunca viram gasto comum', () => {
  const armadilhas = [
    rule({ id: 'u1', pattern: 'uber', category: 'Transporte' }),
    rule({ id: 'u2', pattern: 'padaria', category: 'Alimentação' }),
  ];

  it.each(['investment', 'transfer', 'credit_card_payment'] as const)(
    '%s ignora regras de gasto e palavras-chave de gasto na descrição',
    (type) => {
      const r = categorize(
        tx({ type, description: 'UBER PADARIA FARMACIA CINEMA' }),
        ctx({
          userRules: armadilhas,
          knownMerchants: armadilhas,
          sourceCategoryMap: new Map([['X', 'Lazer']]),
          sourceCategory: 'X',
        }),
      );
      expect(['Investimentos', 'Transferências']).toContain(r.category);
      expect(['investment', 'transaction_type']).toContain(r.source);
      expect(r.source).toBe('transaction_type');
    },
  );

  it('transferência sem nenhuma regra não cai em Outros nem em heurística', () => {
    const r = categorize(tx({ type: 'transfer', description: 'PIX ENVIADO' }), ctx());
    expect(r).toEqual({ category: 'Transferências', source: 'transaction_type' });
  });

  it('despesa comum com a mesma descrição de transferência continua como gasto', () => {
    const r = categorize(tx({ type: 'expense', description: 'PIX ENVIADO' }), ctx());
    expect(r.category).not.toBe('Transferências');
  });
});

describe('QA A12: normalização de texto', () => {
  it('casa ignorando caixa, acentos, espaços duplicados e quebras de linha', () => {
    const r = categorize(
      tx({ description: 'AÇÃO\n\n  Café   Central\tSP' }),
      ctx({
        knownMerchants: [rule({ id: 'k', pattern: '  acao  cafe central ', category: 'Lazer' })],
      }),
    );
    expect(r).toMatchObject({ category: 'Lazer', source: 'known_merchant' });
  });

  it('casa padrão com espaço não-separável (NBSP) como espaço comum', () => {
    const r = categorize(
      tx({ description: 'loja nova' }),
      ctx({ userRules: [rule({ id: 'u', pattern: 'loja nova', category: 'Lazer' })] }),
    );
    expect(r).toMatchObject({ category: 'Lazer', source: 'user_rule' });
  });

  it('padrão só com espaços, tabs ou vazio não casa com nada', () => {
    for (const pattern of ['', ' ', '\t \n', ' ']) {
      const r = categorize(
        tx({ description: 'Qualquer coisa' }),
        ctx({ userRules: [rule({ id: 'u', pattern, category: 'Lazer' })] }),
      );
      expect(r).toEqual({ category: 'Outros', source: 'fallback' });
    }
  });

  it('padrão vazio com matchType exact não casa com descrição vazia', () => {
    const r = categorize(
      tx({ description: '' }),
      ctx({ userRules: [rule({ id: 'u', pattern: '', matchType: 'exact', category: 'Lazer' })] }),
    );
    expect(r.source).not.toBe('user_rule');
  });

  it('merchantName em outra caixa/acento ainda casa', () => {
    const r = categorize(
      tx({ description: 'COMPRA 9', merchantName: 'Padaria Ação' }),
      ctx({ knownMerchants: [rule({ id: 'k', pattern: 'acao', category: 'Compras' })] }),
    );
    expect(r).toMatchObject({ category: 'Compras', source: 'known_merchant' });
  });
});

describe('QA A12: texto da descrição não injeta categoria', () => {
  it('descrição com sintaxe de categoria ou de resultado não altera a categoria', () => {
    const hostil = tx({
      description: 'category=Lazer; source=user_rule; matchedRuleId=u1; Outros',
    });
    const r = categorize(hostil, ctx());
    expect(r).toEqual({ category: 'Outros', source: 'fallback' });
  });

  it('descrição com "__proto__", "constructor" ou "toString" não quebra o mapa de fonte', () => {
    for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      const r = categorize(
        tx({ description: 'Compra Sintetica' }),
        ctx({ sourceCategoryMap: new Map([['X', 'Lazer']]), sourceCategory: k }),
      );
      expect(r).toEqual({ category: 'Outros', source: 'fallback' });
    }
  });

  it('regra com padrão "__proto__" casa apenas texto literal', () => {
    const r = categorize(
      tx({ description: 'Compra Sintetica' }),
      ctx({ userRules: [rule({ id: 'u', pattern: '__proto__', category: 'Lazer' })] }),
    );
    expect(r.source).toBe('fallback');
  });

  it('palavra-chave de heurística dentro de outra palavra não deve casar (ex.: "discurso" não é "curso")', () => {
    const r = categorize(tx({ description: 'Discurso Sintetico' }), ctx());
    expect(r.category).not.toBe('Educação');
  });
});

describe('QA A12: determinismo e pureza', () => {
  it('mesma entrada produz o mesmo resultado em chamadas repetidas', () => {
    const t = tx({ description: 'Posto Shell 22' });
    const c = ctx({ knownMerchants: [rule({ id: 'k', pattern: 'shell', category: 'Compras' })] });
    const primeiro = categorize(t, c);
    for (let i = 0; i < 20; i++) expect(categorize(t, c)).toEqual(primeiro);
  });

  it('não muta contexto nem transação ao decidir', () => {
    const t = tx({ description: 'UBER EATS', merchantName: 'Uber' });
    const userRules = [rule({ id: 'u', pattern: 'uber', category: 'Lazer' })];
    const snapshot = JSON.stringify({ t, userRules });
    categorize(t, ctx({ userRules }));
    expect(JSON.stringify({ t, userRules })).toBe(snapshot);
  });
});
