import { describe, expect, it } from 'vitest';
import {
  categorize,
  DEFAULT_CATEGORIES,
  type CategorizeContext,
  type CategoryRule,
} from '../../../src/domain/categories';
import { HEURISTICS } from '../../../src/domain/categories/categorize';
import type { Cents } from '../../../src/domain/money';
import type { NormalizedTransaction } from '../../../src/domain/transactions';

/**
 * Issue #141 (A9) — Casos de teste da Tarefa 7 (docs/spec/Fase0_roteiro.md; spec 5.7 e 10).
 *
 * (A12: os casos abaixo agora rodam como `it`; os esperados não mudaram.)
 *
 * Escritos ANTES do código para aprovação do dono; serão implementados na issue #144 (A12)
 * em `src/domain/categories/`.
 *
 * Contrato alvo (TypeScript puro em `src/domain/categories/`):
 * ```ts
 * export type CategoryMatchSource =
 *   | 'transaction_type' // proteção de tipos não-gasto (investment, credit_card_payment, transfer, income)
 *   | 'user_rule'        // 1. regra manual do usuário (merchant_rules)
 *   | 'known_merchant'   // 2. estabelecimento conhecido
 *   | 'source_category'  // 3. categoria fornecida pela fonte (Pluggy/Caju)
 *   | 'heuristic'        // 4. heurística por palavra-chave
 *   | 'fallback';        // 5. Outros
 *
 * export interface CategoryRule {
 *   id: string;
 *   pattern: string;
 *   matchType?: 'exact' | 'prefix' | 'contains';
 *   category: string;
 *   subcategory?: string;
 *   // Prioridade opcional para desempate quando a especificidade é igual (maior vence).
 *   priority?: number;
 * }
 *
 * export interface CategorizeContext {
 *   userRules: readonly CategoryRule[];
 *   knownMerchants: readonly CategoryRule[];
 *   sourceCategoryMap: ReadonlyMap<string, string>;
 *   // Categoria bruta vinda da fonte (quando existir na integração).
 *   sourceCategory?: string;
 * }
 *
 * export interface CategoryResult {
 *   category: string;
 *   subcategory?: string;
 *   source: CategoryMatchSource;
 *   // Identificador ou padrão da regra que decidiu, para a UI explicar "por que caiu aqui".
 *   matchedRuleId?: string;
 *   matchedPattern?: string;
 * }
 *
 * export const DEFAULT_CATEGORIES: readonly string[]; // 14 categorias padrão da spec seção 10
 * export function categorize(tx: NormalizedTransaction, ctx: CategorizeContext): CategoryResult;
 * ```
 *
 * Regra de especificidade dentro do mesmo nível (ex.: `userRules` ou `knownMerchants`):
 * 1. Tipo de casamento: `exact` vence `prefix`, que vence `contains`.
 * 2. Comprimento do padrão normalizado (ex.: `"uber eats"` tem 9 chars e vence `"uber"` com 4 chars).
 * 3. `priority` explícita (maior número vence).
 * 4. Desempate final determinístico por `id` (ordem lexicográfica crescente) — nunca pela ordem do array.
 */

const base: NormalizedTransaction = {
  source: 'manual',
  accountRef: 'conta-1',
  date: '2026-10-06',
  description: 'Compra Qualquer',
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

describe('categorize e categorias padrão (A9 → implementação em A12)', () => {
  describe('hierarquia de prioridade (spec 5.7)', () => {
    const t = tx({ description: 'Farmacia Exemplo' });
    const user = rule({ id: 'u1', pattern: 'farmacia', category: 'Lazer' });
    const known = rule({ id: 'k1', pattern: 'farmacia', category: 'Compras' });
    const map = new Map([['Pharmacy', 'Educação']]);

    it('nível 1 (user_rule) vence nível 2 (known_merchant), nível 3 (source_category) e heurística', () => {
      const r = categorize(
        t,
        ctx({
          userRules: [user],
          knownMerchants: [known],
          sourceCategoryMap: map,
          sourceCategory: 'Pharmacy',
        }),
      );
      expect(r).toMatchObject({ category: 'Lazer', source: 'user_rule', matchedRuleId: 'u1' });
    });

    it('nível 2 (known_merchant) vence nível 3 (source_category) e nível 4 (heuristic)', () => {
      const r = categorize(
        t,
        ctx({ knownMerchants: [known], sourceCategoryMap: map, sourceCategory: 'Pharmacy' }),
      );
      expect(r).toMatchObject({ category: 'Compras', source: 'known_merchant' });
    });

    it('nível 3 (source_category via sourceCategoryMap) vence nível 4 (heuristic)', () => {
      const r = categorize(t, ctx({ sourceCategoryMap: map, sourceCategory: 'Pharmacy' }));
      expect(r).toMatchObject({ category: 'Educação', source: 'source_category' });
    });

    it('quando sourceCategory não consta em sourceCategoryMap, segue para nível 4 (heuristic) e depois Outros (fallback)', () => {
      const c = ctx({ sourceCategoryMap: map, sourceCategory: 'Desconhecida' });
      expect(categorize(t, c)).toMatchObject({ category: 'Saúde', source: 'heuristic' });
      expect(categorize(tx({ description: 'Xyz 123' }), c)).toMatchObject({
        category: 'Outros',
        source: 'fallback',
      });
    });

    it('nível 4 (heuristic) categoriza despesas comuns quando níveis 1 a 3 não casam e informa source = heuristic', () => {
      expect(categorize(tx({ description: 'Padaria do Bairro' }), ctx())).toMatchObject({
        category: 'Alimentação',
        source: 'heuristic',
      });
      expect(categorize(tx({ description: 'Posto Shell 22' }), ctx())).toMatchObject({
        category: 'Transporte',
        source: 'heuristic',
      });
    });

    it('sem nenhuma correspondência em despesa, cai em Outros com source = fallback (nível 5)', () => {
      expect(categorize(tx({ description: 'Zzz Qqq' }), ctx())).toEqual({
        category: 'Outros',
        source: 'fallback',
      });
    });

    it('resultado inclui o motivo (source + matchedRuleId/matchedPattern quando aplicável) e propaga subcategory da regra vencedora para a UI', () => {
      const r = categorize(
        tx({ description: 'Cafe Central' }),
        ctx({
          knownMerchants: [
            rule({ id: 'k9', pattern: 'Cafe', category: 'Alimentação', subcategory: 'Café' }),
          ],
        }),
      );
      expect(r).toEqual({
        category: 'Alimentação',
        subcategory: 'Café',
        source: 'known_merchant',
        matchedRuleId: 'k9',
        matchedPattern: 'Cafe',
      });
    });
  });

  describe('especificidade de padrões e desempate determinístico', () => {
    const uber = rule({ id: 'a', pattern: 'uber', category: 'Transporte' });
    const eats = rule({ id: 'b', pattern: 'uber eats', category: 'Alimentação' });

    it('"UBER *TRIP" casa com regra "uber" (Transporte) e "UBER EATS" casa com regra mais específica "uber eats" (Alimentação), independente da ordem das regras no array', () => {
      for (const list of [
        [uber, eats],
        [eats, uber],
      ]) {
        const c = ctx({ knownMerchants: list });
        expect(categorize(tx({ description: 'UBER *TRIP' }), c).category).toBe('Transporte');
        expect(categorize(tx({ description: 'UBER EATS' }), c).category).toBe('Alimentação');
      }
    });

    it('regra exact vence prefix, que vence contains sobre a mesma descrição (ex.: exact "cafe central" vence contains "cafe")', () => {
      const contains = rule({ id: 'a', pattern: 'cafe central', category: 'Compras' });
      const prefix = rule({ id: 'b', pattern: 'cafe', matchType: 'prefix', category: 'Lazer' });
      const exact = rule({
        id: 'c',
        pattern: 'cafe central',
        matchType: 'exact',
        category: 'Alimentação',
      });
      const cafe = rule({ id: 'd', pattern: 'cafe', category: 'Outros' });
      const t = tx({ description: 'Cafe Central' });
      expect(categorize(t, ctx({ userRules: [cafe, exact] })).category).toBe('Alimentação');
      expect(categorize(t, ctx({ userRules: [exact, prefix, contains] })).category).toBe(
        'Alimentação',
      );
      expect(categorize(t, ctx({ userRules: [contains, prefix] })).category).toBe('Lazer');
    });

    it('entre duas regras contains que casam, o padrão normalizado mais longo vence o mais curto', () => {
      const curta = rule({ id: 'a', pattern: 'loja', category: 'Compras' });
      const longa = rule({ id: 'z', pattern: 'loja  Nova', category: 'Lazer' });
      const t = tx({ description: 'LOJA NOVA 3' });
      expect(categorize(t, ctx({ userRules: [curta, longa] })).category).toBe('Lazer');
      expect(categorize(t, ctx({ userRules: [longa, curta] })).category).toBe('Lazer');
    });

    it('em empate de tipo de casamento e comprimento do padrão, maior priority explícita vence', () => {
      const a = rule({ id: 'a', pattern: 'loja', category: 'Compras', priority: 1 });
      const b = rule({ id: 'b', pattern: 'shop', category: 'Lazer', priority: 5 });
      const t = tx({ description: 'loja shop' });
      expect(categorize(t, ctx({ userRules: [a, b] })).category).toBe('Lazer');
      expect(categorize(t, ctx({ userRules: [b, a] })).category).toBe('Lazer');
    });

    it('em empate total (mesmo tipo, comprimento e priority), desempata de forma determinística pelo id, independente da ordem da lista', () => {
      const a = rule({ id: 'a', pattern: 'loja', category: 'Compras' });
      const b = rule({ id: 'b', pattern: 'shop', category: 'Lazer' });
      const t = tx({ description: 'loja shop' });
      expect(categorize(t, ctx({ userRules: [a, b] })).matchedRuleId).toBe('a');
      expect(categorize(t, ctx({ userRules: [b, a] })).matchedRuleId).toBe('a');
    });

    it('regra manual do usuário (user_rule) menos longa ("uber" → Lazer) ainda vence estabelecimento conhecido mais longo ("uber eats" → Alimentação)', () => {
      const r = categorize(
        tx({ description: 'UBER EATS' }),
        ctx({
          userRules: [rule({ id: 'u', pattern: 'uber', category: 'Lazer' })],
          knownMerchants: [eats],
        }),
      );
      expect(r).toMatchObject({ category: 'Lazer', source: 'user_rule' });
    });
  });

  describe('normalização de texto e uso de merchantName vs description', () => {
    it('ignora diferença de maiúsculas, acentos e espaços extras ao casar padrão (ex.: "PÃO DE AÇÚCAR   LOJA 12" casa com "pao de acucar")', () => {
      const r = categorize(
        tx({ description: 'PÃO DE AÇÚCAR   LOJA 12' }),
        ctx({
          knownMerchants: [rule({ id: 'k', pattern: 'pao de acucar', category: 'Alimentação' })],
        }),
      );
      expect(r).toMatchObject({ category: 'Alimentação', source: 'known_merchant' });
    });

    it('considera merchantName quando presente além de description ao avaliar regras de estabelecimento', () => {
      const r = categorize(
        tx({ description: 'COMPRA 123', merchantName: 'Livraria Exemplo' }),
        ctx({
          knownMerchants: [rule({ id: 'k', pattern: 'livraria', category: 'Educação' })],
        }),
      );
      expect(r).toMatchObject({ category: 'Educação', source: 'known_merchant' });
    });

    it('ignora regras com pattern vazio ou apenas espaços sem lançar erro', () => {
      const r = categorize(
        tx({ description: 'Zzz' }),
        ctx({
          userRules: [rule({ id: 'a', pattern: '', category: 'Lazer' })],
          knownMerchants: [rule({ id: 'b', pattern: '   ', category: 'Compras' })],
        }),
      );
      expect(r).toMatchObject({ category: 'Outros', source: 'fallback' });
    });
  });

  describe('proteção de tipos não-gasto (nunca distorcem despesas)', () => {
    const guarded = ctx({
      userRules: [rule({ id: 'u', pattern: 'uber', category: 'Transporte' })],
      knownMerchants: [rule({ id: 'k', pattern: 'uber', category: 'Transporte' })],
    });

    it('type investment nunca cai em categoria de gasto: retorna Investimentos (source = transaction_type) mesmo com descrição "UBER CAIXINHA" ou regra manual de despesa', () => {
      expect(categorize(tx({ type: 'investment', description: 'UBER CAIXINHA' }), guarded)).toEqual(
        { category: 'Investimentos', source: 'transaction_type' },
      );
    });

    it('type credit_card_payment nunca cai em categoria de gasto: retorna Transferências (source = transaction_type)', () => {
      expect(
        categorize(tx({ type: 'credit_card_payment', description: 'UBER FATURA' }), guarded),
      ).toEqual({ category: 'Transferências', source: 'transaction_type' });
    });

    it('type transfer nunca cai em categoria de gasto: retorna Transferências (source = transaction_type)', () => {
      expect(categorize(tx({ type: 'transfer', description: 'PIX UBER' }), guarded)).toEqual({
        category: 'Transferências',
        source: 'transaction_type',
      });
    });

    it('type income sem regra manual específica retorna Renda (não Outros)', () => {
      expect(
        categorize(tx({ type: 'income', amount: 1000 as Cents, description: 'Salario' }), ctx()),
      ).toEqual({ category: 'Renda', source: 'transaction_type' });
    });

    it('type refund de estabelecimento conhecido preserva a mesma categoria de gasto do estabelecimento (ex.: estorno Uber Eats → Alimentação)', () => {
      const r = categorize(
        tx({ type: 'refund', amount: 1000 as Cents, description: 'ESTORNO UBER EATS' }),
        ctx({
          knownMerchants: [rule({ id: 'k', pattern: 'uber eats', category: 'Alimentação' })],
        }),
      );
      expect(r).toMatchObject({ category: 'Alimentação', source: 'known_merchant' });
    });
  });

  describe('catálogo padrão (spec 10) e imutabilidade', () => {
    it('exporta exatamente as 14 categorias padrão da spec 10 (Alimentação, Transporte, Moradia, Saúde, Educação, Lazer, Compras, Assinaturas, Viagens, Impostos, Investimentos, Renda, Transferências, Outros)', () => {
      expect([...DEFAULT_CATEGORIES]).toEqual([
        'Alimentação',
        'Transporte',
        'Moradia',
        'Saúde',
        'Educação',
        'Lazer',
        'Compras',
        'Assinaturas',
        'Viagens',
        'Impostos',
        'Investimentos',
        'Renda',
        'Transferências',
        'Outros',
      ]);
    });

    it('não muta a transação nem as listas/mapas do contexto', () => {
      const t = tx({ description: 'UBER EATS', merchantName: 'Uber' });
      const c = ctx({
        userRules: [rule({ id: 'u', pattern: 'uber', category: 'Lazer' })],
        knownMerchants: [rule({ id: 'k', pattern: 'eats', category: 'Alimentação' })],
        sourceCategoryMap: new Map([['x', 'Compras']]),
        sourceCategory: 'x',
      });
      const before = JSON.stringify([t, c.userRules, c.knownMerchants, [...c.sourceCategoryMap]]);
      categorize(t, c);
      expect(JSON.stringify([t, c.userRules, c.knownMerchants, [...c.sourceCategoryMap]])).toBe(
        before,
      );
    });
  });
  // ===== Casos acrescentados na A12 (não fazem parte dos casos aprovados da A9) =====
  describe('casos acrescentados na A12: heurística só palavra inteira e matchType inválido', () => {
    it.each([
      'MERCADO PAGO',
      'MERCADO LIVRE',
      'COMPOSTO LTDA',
      'PERCURSO 10',
      'Hoteleira Sul',
      'Aluguelzinho',
    ])('"%s" não casa palavra-chave por pedaço e cai em Outros', (description) => {
      expect(categorize(tx({ description }), ctx())).toEqual({
        category: 'Outros',
        source: 'fallback',
      });
    });

    it('casa palavra inteira com pontuação, acento e caixa diferentes', () => {
      expect(categorize(tx({ description: 'PADARIA, CENTRAL' }), ctx())).toMatchObject({
        category: 'Alimentação',
        source: 'heuristic',
        matchedPattern: 'padaria',
      });
      expect(categorize(tx({ description: 'FARMÁCIA*24H' }), ctx())).toMatchObject({
        category: 'Saúde',
        source: 'heuristic',
      });
      expect(categorize(tx({ description: 'Super Mercearia Boa' }), ctx())).toMatchObject({
        category: 'Alimentação',
      });
    });

    it('com duas palavras-chave, vence a mais longa, independente da posição', () => {
      expect(categorize(tx({ description: 'hotel padaria' }), ctx()).matchedPattern).toBe(
        'padaria',
      );
      expect(categorize(tx({ description: 'padaria hotel' }), ctx()).matchedPattern).toBe(
        'padaria',
      );
    });

    it('heurística também usa merchantName inteiro, sem casar por pedaço', () => {
      expect(
        categorize(tx({ description: 'COMPRA 1', merchantName: 'Drogaria Bom' }), ctx()),
      ).toMatchObject({ category: 'Saúde', source: 'heuristic' });
      expect(
        categorize(tx({ description: 'COMPRA 1', merchantName: 'Mercado Pago' }), ctx()),
      ).toMatchObject({ source: 'fallback' });
    });
  });
});

// ===== Casos acrescentados na A12 =====
describe('casos acrescentados na A12: regra com matchType desconhecido', () => {
  it('é ignorada (não casa), com resultado independente da ordem', () => {
    const invalida = {
      id: 'bad',
      pattern: 'loja',
      matchType: 'regex',
      category: 'Lazer',
    } as unknown as CategoryRule;
    const valida = rule({ id: 'ok', pattern: 'loja', category: 'Compras' });
    const t = tx({ description: 'loja x' });
    expect(categorize(t, ctx({ userRules: [invalida, valida] }))).toMatchObject({
      category: 'Compras',
      matchedRuleId: 'ok',
    });
    expect(categorize(t, ctx({ userRules: [valida, invalida] }))).toMatchObject({
      category: 'Compras',
      matchedRuleId: 'ok',
    });
  });
});

describe('casos acrescentados na A12 (rodada 3): tabela da heurística, priority e sourceCategory inválidos', () => {
  it.each(HEURISTICS.map((h) => [h.word, h.category] as const))(
    'heurística: "%s" categoriza como %s',
    (word, category) => {
      const result = categorize(tx({ description: `Compra ${word} Centro` }), ctx());
      expect(result).toMatchObject({ category, source: 'heuristic', matchedPattern: word });
    },
  );

  it('a tabela da heurística tem exatamente as 25 palavras esperadas, sem "aluguel"', () => {
    expect(HEURISTICS).toHaveLength(25);
    expect(HEURISTICS.map((h) => h.word)).not.toContain('aluguel');
  });

  it('"Aluguel de Carro" não é Moradia: cai em Outros', () => {
    expect(categorize(tx({ description: 'Aluguel de Carro' }), ctx())).toEqual({
      category: 'Outros',
      source: 'fallback',
    });
  });

  it('priority NaN ou Infinity vale 0 e o desempate não depende da ordem', () => {
    const t = tx({ description: 'loja shop' });
    const nan = rule({ id: 'a', pattern: 'loja', category: 'Lazer', priority: Number.NaN });
    const zero = rule({ id: 'b', pattern: 'shop', category: 'Compras', priority: 0 });
    for (const userRules of [
      [nan, zero],
      [zero, nan],
    ]) {
      expect(categorize(t, ctx({ userRules }))).toMatchObject({ matchedRuleId: 'a' });
    }
    const inf = rule({
      id: 'a',
      pattern: 'loja',
      category: 'Lazer',
      priority: Number.POSITIVE_INFINITY,
    });
    const cinco = rule({ id: 'b', pattern: 'shop', category: 'Compras', priority: 5 });
    for (const userRules of [
      [inf, cinco],
      [cinco, inf],
    ]) {
      expect(categorize(t, ctx({ userRules }))).toMatchObject({ matchedRuleId: 'b' });
    }
  });

  it.each([42, null, {}, ['Lazer'], true])(
    'sourceCategory que não é string (%j) é tratada como ausente, sem lançar',
    (bad) => {
      const c = ctx({
        sourceCategoryMap: new Map([['Lazer', 'Lazer']]),
        sourceCategory: bad as unknown as string,
      });
      expect(categorize(tx({ description: 'Zzz Qqq' }), c)).toEqual({
        category: 'Outros',
        source: 'fallback',
      });
    },
  );
});
