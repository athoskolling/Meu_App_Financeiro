import { normalizeText } from '../transactions/identity';
import type { NormalizedTransaction } from '../transactions/transaction';

/** Categorias padrão (spec 10). */
export const DEFAULT_CATEGORIES: readonly string[] = Object.freeze([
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

export type CategoryMatchSource =
  | 'transaction_type'
  | 'user_rule'
  | 'known_merchant'
  | 'source_category'
  | 'heuristic'
  | 'fallback';

export type CategoryMatchType = 'exact' | 'prefix' | 'contains';

export interface CategoryRule {
  id: string;
  pattern: string;
  /** Padrão quando ausente: `contains`. */
  matchType?: CategoryMatchType;
  category: string;
  subcategory?: string;
  /** Desempate quando tipo e comprimento são iguais (maior vence). */
  priority?: number;
}

export interface CategorizeContext {
  userRules: readonly CategoryRule[];
  knownMerchants: readonly CategoryRule[];
  sourceCategoryMap: ReadonlyMap<string, string>;
  sourceCategory?: string;
}

export interface CategoryResult {
  category: string;
  subcategory?: string;
  source: CategoryMatchSource;
  matchedRuleId?: string;
  matchedPattern?: string;
}

const MATCH_RANK: Readonly<Record<CategoryMatchType, number>> = {
  exact: 3,
  prefix: 2,
  contains: 1,
};

interface Candidate {
  rule: CategoryRule;
  pattern: string;
  rank: number;
  priority: number;
}

function matches(text: string, pattern: string, type: CategoryMatchType): boolean {
  if (type === 'exact') return text === pattern;
  if (type === 'prefix') return text.startsWith(pattern);
  return text.includes(pattern);
}

/** Positivo se `a` é mais específica que `b`. Nunca depende da ordem do array. */
function compare(a: Candidate, b: Candidate): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.pattern.length !== b.pattern.length) return a.pattern.length - b.pattern.length;
  const pa = Number.isFinite(a.priority) ? a.priority : 0;
  const pb = Number.isFinite(b.priority) ? b.priority : 0;
  if (pa !== pb) return pa - pb;
  if (a.rule.id === b.rule.id) return 0;
  return a.rule.id < b.rule.id ? 1 : -1; // id menor vence
}

function bestRule(rules: readonly CategoryRule[], texts: readonly string[]): Candidate | undefined {
  let best: Candidate | undefined;
  for (const rule of rules) {
    if (typeof rule.pattern !== 'string') continue;
    const pattern = normalizeText(rule.pattern);
    if (pattern === '') continue;
    const type = rule.matchType ?? 'contains';
    // Dado externo: matchType desconhecido é ignorado (fail-closed, determinístico).
    if (!Object.hasOwn(MATCH_RANK, type)) continue;
    if (!texts.some((t) => matches(t, pattern, type))) continue;
    const candidate: Candidate = {
      rule,
      pattern,
      rank: MATCH_RANK[type],
      priority: rule.priority ?? 0,
    };
    if (best === undefined || compare(candidate, best) > 0) best = candidate;
  }
  return best;
}

function fromRule(c: Candidate, source: CategoryMatchSource): CategoryResult {
  const result: CategoryResult = {
    category: c.rule.category,
    source,
    matchedRuleId: c.rule.id,
    matchedPattern: c.rule.pattern,
  };
  if (c.rule.subcategory !== undefined) result.subcategory = c.rule.subcategory;
  return result;
}

interface HeuristicEntry {
  word: string;
  category: string;
}

/**
 * Palavras-chave do nível 4. Palavra mais longa vence; com palavras de mesmo comprimento,
 * vence a que vem primeiro na tabela. "aluguel" fica de fora de propósito (ambíguo: "Aluguel
 * de Carro"); esses casos ficam para estabelecimento conhecido e regra do usuário.
 */
export const HEURISTICS: readonly HeuristicEntry[] = [
  { word: 'supermercado', category: 'Alimentação' },
  { word: 'mercearia', category: 'Alimentação' },
  { word: 'padaria', category: 'Alimentação' },
  { word: 'restaurante', category: 'Alimentação' },
  { word: 'lanchonete', category: 'Alimentação' },
  { word: 'pizzaria', category: 'Alimentação' },
  { word: 'ifood', category: 'Alimentação' },
  { word: 'posto', category: 'Transporte' },
  { word: 'combustivel', category: 'Transporte' },
  { word: 'estacionamento', category: 'Transporte' },
  { word: 'pedagio', category: 'Transporte' },
  { word: 'farmacia', category: 'Saúde' },
  { word: 'drogaria', category: 'Saúde' },
  { word: 'clinica', category: 'Saúde' },
  { word: 'hospital', category: 'Saúde' },
  { word: 'escola', category: 'Educação' },
  { word: 'faculdade', category: 'Educação' },
  { word: 'cinema', category: 'Lazer' },
  { word: 'netflix', category: 'Assinaturas' },
  { word: 'spotify', category: 'Assinaturas' },
  { word: 'hotel', category: 'Viagens' },
  { word: 'condominio', category: 'Moradia' },
  { word: 'iptu', category: 'Impostos' },
  { word: 'ipva', category: 'Impostos' },
  { word: 'imposto', category: 'Impostos' },
];

/** Texto normalizado reduzido a palavras separadas por um espaço, com espaço nas pontas. */
function asWords(text: string): string {
  const words = text.split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '');
  return ` ${words.join(' ')} `;
}

function heuristic(texts: readonly string[]): CategoryResult | undefined {
  let best: HeuristicEntry | undefined;
  const wordTexts = texts.map(asWords);
  for (const entry of HEURISTICS) {
    // Só palavra inteira (ou sequência inteira de palavras): "composto" não casa "posto".
    const needle = ` ${entry.word} `;
    if (!wordTexts.some((t) => t.includes(needle))) continue;
    if (best === undefined || entry.word.length > best.word.length) best = entry;
  }
  if (best === undefined) return undefined;
  return { category: best.category, source: 'heuristic', matchedPattern: best.word };
}

function fromSource(map: ReadonlyMap<string, string>, raw: unknown): CategoryResult | undefined {
  // Dado externo: só string conta; qualquer outra coisa é tratada como ausente.
  if (typeof raw !== 'string') return undefined;
  let key: string | undefined = map.has(raw) ? raw : undefined;
  if (key === undefined) {
    const wanted = normalizeText(raw);
    if (wanted === '') return undefined;
    for (const k of map.keys()) {
      if (normalizeText(k) === wanted && (key === undefined || k < key)) key = k;
    }
  }
  const category = key === undefined ? undefined : map.get(key);
  if (key === undefined || category === undefined) return undefined;
  return { category, source: 'source_category', matchedPattern: key };
}

/** Determinística e pura: não muta a transação nem o contexto. */
export function categorize(tx: NormalizedTransaction, ctx: CategorizeContext): CategoryResult {
  if (tx.type === 'investment') {
    return { category: 'Investimentos', source: 'transaction_type' };
  }
  if (tx.type === 'credit_card_payment' || tx.type === 'transfer') {
    return { category: 'Transferências', source: 'transaction_type' };
  }

  const texts: string[] = [normalizeText(tx.description)];
  if (tx.merchantName !== undefined) texts.push(normalizeText(tx.merchantName));

  const user = bestRule(ctx.userRules, texts);
  if (user !== undefined) return fromRule(user, 'user_rule');

  if (tx.type === 'income') return { category: 'Renda', source: 'transaction_type' };

  const known = bestRule(ctx.knownMerchants, texts);
  if (known !== undefined) return fromRule(known, 'known_merchant');

  const fromFonte = fromSource(ctx.sourceCategoryMap, ctx.sourceCategory);
  if (fromFonte !== undefined) return fromFonte;

  return heuristic(texts) ?? { category: 'Outros', source: 'fallback' };
}
