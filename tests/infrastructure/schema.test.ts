import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { CATEGORIAS_PADRAO } from '../../src/infrastructure/database/categorias-padrao';
import { TABELAS_MVP, transactions } from '../../src/infrastructure/database/schema';

const sqlMigracoes = readdirSync('drizzle')
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(`drizzle/${f}`, 'utf8'))
  .join('\n');

const NOMES = [
  'users',
  'institutions',
  'connections',
  'accounts',
  'transactions',
  'categories',
  'merchant_rules',
  'imports',
  'import_items',
  'holdings',
  'sync_logs',
];

describe('schema do MVP (spec 10)', () => {
  it('tem as 11 tabelas do MVP', () => {
    const nomes = TABELAS_MVP.map((t) => getTableConfig(t).name).sort();
    expect(nomes).toEqual([...NOMES].sort());
  });

  it('liga RLS em todas as tabelas, no schema e no SQL gerado, sem nenhuma política', () => {
    for (const t of TABELAS_MVP) {
      const cfg = getTableConfig(t);
      expect(cfg.enableRLS, cfg.name).toBe(true);
      expect(sqlMigracoes).toContain(`ALTER TABLE "${cfg.name}" ENABLE ROW LEVEL SECURITY;`);
    }
    expect(sqlMigracoes).not.toMatch(/CREATE POLICY/i);
  });

  it('dinheiro é bigint e nunca float/numeric', () => {
    const colunasDinheiro = [
      'accounts.balance',
      'accounts.available_balance',
      'accounts.reconciliation_diff',
      'transactions.amount',
      'import_items.parsed_amount',
      'holdings.balance',
    ];
    for (const ref of colunasDinheiro) {
      const [tabela, coluna] = ref.split('.');
      const t = TABELAS_MVP.find((x) => getTableConfig(x).name === tabela);
      const col = getTableConfig(t!).columns.find((c) => c.name === coluna);
      expect(col?.getSQLType(), ref).toBe('bigint');
    }
    expect(sqlMigracoes).not.toMatch(/\b(numeric|decimal|double precision|float)\b/i);
    // `real` só é aceito na confiança do OCR (não é dinheiro).
    const reais = sqlMigracoes.match(/"(\w+)" real/g) ?? [];
    expect(reais).toEqual(['"confidence" real']);
  });

  it('identity_key é NOT NULL e há índice único (account_id, identity_key)', () => {
    const cfg = getTableConfig(transactions);
    const col = cfg.columns.find((c) => c.name === 'identity_key');
    expect(col?.notNull).toBe(true);
    expect(sqlMigracoes).toMatch(/"identity_key" text NOT NULL/);
    expect(sqlMigracoes).toContain(
      'CREATE UNIQUE INDEX "transactions_account_identity_uq" ON "transactions" USING btree ("account_id","identity_key");',
    );
  });

  it('tem exclusão lógica em transactions e user_id nas tabelas de dados', () => {
    const cols = getTableConfig(transactions).columns.map((c) => c.name);
    expect(cols).toContain('deleted_at');
    for (const nome of ['connections', 'accounts', 'transactions', 'categories', 'holdings']) {
      const t = TABELAS_MVP.find((x) => getTableConfig(x).name === nome)!;
      const col = getTableConfig(t).columns.find((c) => c.name === 'user_id');
      expect(col?.notNull, nome).toBe(true);
    }
  });

  it('categorias padrão não repetem nome dentro do mesmo pai (base do seed idempotente)', () => {
    const raizes = CATEGORIAS_PADRAO.map((c) => c.nome);
    expect(new Set(raizes).size).toBe(raizes.length);
    expect(raizes).toHaveLength(14);
    for (const c of CATEGORIAS_PADRAO) expect(new Set(c.filhas).size).toBe(c.filhas.length);
    expect(sqlMigracoes).toContain('UNIQUE NULLS NOT DISTINCT("user_id","parent_id","name")');
  });
});
