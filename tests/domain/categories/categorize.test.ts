import { describe, it } from 'vitest';

/**
 * Issue #141 (A9) — Casos de teste da Tarefa 7 (docs/spec/Fase0_roteiro.md; spec 5.7 e 10).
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

describe('categorize e categorias padrão (A9 → implementação em A12)', () => {
  describe('hierarquia de prioridade (spec 5.7)', () => {
    it.todo(
      'nível 1 (user_rule) vence nível 2 (known_merchant), nível 3 (source_category) e heurística',
    );
    it.todo('nível 2 (known_merchant) vence nível 3 (source_category) e nível 4 (heuristic)');
    it.todo('nível 3 (source_category via sourceCategoryMap) vence nível 4 (heuristic)');
    it.todo(
      'quando sourceCategory não consta em sourceCategoryMap, segue para nível 4 (heuristic) e depois Outros (fallback)',
    );
    it.todo(
      'nível 4 (heuristic) categoriza despesas comuns quando níveis 1 a 3 não casam e informa source = heuristic',
    );
    it.todo(
      'sem nenhuma correspondência em despesa, cai em Outros com source = fallback (nível 5)',
    );
    it.todo(
      'resultado inclui o motivo (source + matchedRuleId/matchedPattern quando aplicável) e propaga subcategory da regra vencedora para a UI',
    );
  });

  describe('especificidade de padrões e desempate determinístico', () => {
    it.todo(
      '"UBER *TRIP" casa com regra "uber" (Transporte) e "UBER EATS" casa com regra mais específica "uber eats" (Alimentação), independente da ordem das regras no array',
    );
    it.todo(
      'regra exact vence prefix, que vence contains sobre a mesma descrição (ex.: exact "cafe central" vence contains "cafe")',
    );
    it.todo(
      'entre duas regras contains que casam, o padrão normalizado mais longo vence o mais curto',
    );
    it.todo(
      'em empate de tipo de casamento e comprimento do padrão, maior priority explícita vence',
    );
    it.todo(
      'em empate total (mesmo tipo, comprimento e priority), desempata de forma determinística pelo id, independente da ordem da lista',
    );
    it.todo(
      'regra manual do usuário (user_rule) menos longa ("uber" → Lazer) ainda vence estabelecimento conhecido mais longo ("uber eats" → Alimentação)',
    );
  });

  describe('normalização de texto e uso de merchantName vs description', () => {
    it.todo(
      'ignora diferença de maiúsculas, acentos e espaços extras ao casar padrão (ex.: "PÃO DE AÇÚCAR   LOJA 12" casa com "pao de acucar")',
    );
    it.todo(
      'considera merchantName quando presente além de description ao avaliar regras de estabelecimento',
    );
    it.todo('ignora regras com pattern vazio ou apenas espaços sem lançar erro');
  });

  describe('proteção de tipos não-gasto (nunca distorcem despesas)', () => {
    it.todo(
      'type investment nunca cai em categoria de gasto: retorna Investimentos (source = transaction_type) mesmo com descrição "UBER CAIXINHA" ou regra manual de despesa',
    );
    it.todo(
      'type credit_card_payment nunca cai em categoria de gasto: retorna Transferências (source = transaction_type)',
    );
    it.todo(
      'type transfer nunca cai em categoria de gasto: retorna Transferências (source = transaction_type)',
    );
    it.todo('type income sem regra manual específica retorna Renda (não Outros)');
    it.todo(
      'type refund de estabelecimento conhecido preserva a mesma categoria de gasto do estabelecimento (ex.: estorno Uber Eats → Alimentação)',
    );
  });

  describe('catálogo padrão (spec 10) e imutabilidade', () => {
    it.todo(
      'exporta exatamente as 14 categorias padrão da spec 10 (Alimentação, Transporte, Moradia, Saúde, Educação, Lazer, Compras, Assinaturas, Viagens, Impostos, Investimentos, Renda, Transferências, Outros)',
    );
    it.todo('não muta a transação nem as listas/mapas do contexto');
  });
});
