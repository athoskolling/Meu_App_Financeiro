import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

// Schema do MVP (spec 10, ADR-0027). Regras que valem para o arquivo todo:
// - Dinheiro é `bigint` em centavos (nunca numeric/real/float); a borda com o domínio é `fromDb`.
// - Datas civis são `date` em modo string (`YYYY-MM-DD`); auditoria é `timestamptz`.
// - RLS ligado em toda tabela, SEM políticas (spec 6): o navegador não lê nada; só o servidor.
// - Exclusão é lógica (`deleted_at`); a identidade da transação sobrevive à exclusão.

const id = () => uuid('id').primaryKey().defaultRandom();
const criadoEm = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const atualizadoEm = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const centavos = (nome: string) => bigint(nome, { mode: 'bigint' });

export const providerEnum = pgEnum('provider', ['pluggy', 'caju_ocr']);
export const accountTypeEnum = pgEnum('account_type', [
  'checking',
  'savings',
  'credit_card',
  'benefit',
  'investment',
  'other',
]);
export const reconciliationStatusEnum = pgEnum('reconciliation_status', ['ok', 'gap', 'unknown']);
export const transactionSourceEnum = pgEnum('transaction_source', [
  'open_finance',
  'caju_ocr',
  'manual',
]);
export const transactionStatusEnum = pgEnum('transaction_status', ['pending', 'posted']);
export const importItemStatusEnum = pgEnum('import_item_status', [
  'pending',
  'confirmed',
  'edited',
  'rejected',
]);
export const syncStatusEnum = pgEnum('sync_status', ['running', 'ok', 'error']);

export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name'),
  createdAt: criadoEm(),
  updatedAt: atualizadoEm(),
}).enableRLS();

export const institutions = pgTable('institutions', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  type: text('type'),
  logoUrl: text('logo_url'),
  createdAt: criadoEm(),
}).enableRLS();

export const connections = pgTable(
  'connections',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    provider: providerEnum('provider').notNull(),
    institutionId: uuid('institution_id').references(() => institutions.id),
    // SEGREDO: itemId da Pluggy. Quando gravado de verdade, vai criptografado (spec 10, Gate A3);
    // nunca em log.
    externalItemId: text('external_item_id'),
    status: text('status').notNull().default('active'),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: criadoEm(),
    updatedAt: atualizadoEm(),
  },
  (t) => [index('connections_user_id_idx').on(t.userId)],
).enableRLS();

export const accounts = pgTable(
  'accounts',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    connectionId: uuid('connection_id').references(() => connections.id),
    institutionId: uuid('institution_id').references(() => institutions.id),
    externalAccountId: text('external_account_id'),
    name: text('name').notNull(),
    type: accountTypeEnum('type').notNull(),
    currency: text('currency').notNull().default('BRL'),
    balance: centavos('balance'),
    availableBalance: centavos('available_balance'),
    balanceSource: text('balance_source'),
    balanceUpdatedAt: timestamp('balance_updated_at', { withTimezone: true }),
    reconciliationStatus: reconciliationStatusEnum('reconciliation_status')
      .notNull()
      .default('unknown'),
    reconciliationDiff: centavos('reconciliation_diff'),
    maskedNumber: text('masked_number'),
    status: text('status').notNull().default('active'),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: criadoEm(),
    updatedAt: atualizadoEm(),
  },
  (t) => [
    index('accounts_user_id_idx').on(t.userId),
    index('accounts_connection_id_idx').on(t.connectionId),
  ],
).enableRLS();

export const categories = pgTable(
  'categories',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id),
    icon: text('icon'),
    color: text('color'),
    createdAt: criadoEm(),
    updatedAt: atualizadoEm(),
  },
  (t) => [
    // Base da idempotência do seed. NULLS NOT DISTINCT: categoria raiz (parent_id nulo) também
    // não pode repetir o nome.
    unique('categories_user_parent_name_uq').on(t.userId, t.parentId, t.name).nullsNotDistinct(),
    index('categories_parent_id_idx').on(t.parentId),
  ],
).enableRLS();

export const transactions = pgTable(
  'transactions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    externalTransactionId: text('external_transaction_id'),
    // Identidade (ADR-0004/0022): nunca nula. Linha excluída logicamente continua ocupando a chave.
    identityKey: text('identity_key').notNull(),
    source: transactionSourceEnum('source').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    postedAt: date('posted_at', { mode: 'string' }),
    description: text('description').notNull(),
    merchantName: text('merchant_name'),
    // Centavos, com sinal (entrada positiva, saída negativa).
    amount: centavos('amount').notNull(),
    currency: text('currency').notNull().default('BRL'),
    type: text('type'),
    categoryId: uuid('category_id').references(() => categories.id),
    status: transactionStatusEnum('status').notNull().default('posted'),
    isTransfer: boolean('is_transfer').notNull().default(false),
    transferPairId: uuid('transfer_pair_id'),
    isRecurring: boolean('is_recurring').notNull().default(false),
    metadata: jsonb('metadata'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: criadoEm(),
    updatedAt: atualizadoEm(),
  },
  (t) => [
    uniqueIndex('transactions_account_identity_uq').on(t.accountId, t.identityKey),
    index('transactions_user_date_idx').on(t.userId, t.date),
    index('transactions_category_id_idx').on(t.categoryId),
  ],
).enableRLS();

export const merchantRules = pgTable(
  'merchant_rules',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    merchantPattern: text('merchant_pattern').notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    createdAt: criadoEm(),
    updatedAt: atualizadoEm(),
  },
  (t) => [index('merchant_rules_user_id_idx').on(t.userId)],
).enableRLS();

export const imports = pgTable(
  'imports',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    source: transactionSourceEnum('source').notNull(),
    filename: text('filename'),
    fileHash: text('file_hash'),
    imageHashes: text('image_hashes').array(),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    extractor: text('extractor'),
    periodStart: date('period_start', { mode: 'string' }),
    periodEnd: date('period_end', { mode: 'string' }),
    totalRows: integer('total_rows').notNull().default(0),
    importedRows: integer('imported_rows').notNull().default(0),
    duplicateRows: integer('duplicate_rows').notNull().default(0),
    errorRows: integer('error_rows').notNull().default(0),
    createdAt: criadoEm(),
  },
  (t) => [index('imports_user_id_idx').on(t.userId)],
).enableRLS();

export const importItems = pgTable(
  'import_items',
  {
    id: id(),
    importId: uuid('import_id')
      .notNull()
      .references(() => imports.id),
    imageIndex: integer('image_index'),
    rowIndex: integer('row_index'),
    rawText: text('raw_text'),
    parsedDate: date('parsed_date', { mode: 'string' }),
    parsedAmount: centavos('parsed_amount'),
    parsedDescription: text('parsed_description'),
    confidence: real('confidence'),
    status: importItemStatusEnum('status').notNull().default('pending'),
    transactionId: uuid('transaction_id').references(() => transactions.id),
  },
  (t) => [
    index('import_items_import_id_idx').on(t.importId),
    index('import_items_transaction_id_idx').on(t.transactionId),
  ],
).enableRLS();

export const holdings = pgTable(
  'holdings',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    connectionId: uuid('connection_id').references(() => connections.id),
    externalId: text('external_id'),
    name: text('name').notNull(),
    type: text('type'),
    balance: centavos('balance').notNull(),
    currency: text('currency').notNull().default('BRL'),
    balanceUpdatedAt: timestamp('balance_updated_at', { withTimezone: true }),
    createdAt: criadoEm(),
    updatedAt: atualizadoEm(),
  },
  (t) => [index('holdings_user_id_idx').on(t.userId)],
).enableRLS();

export const syncLogs = pgTable(
  'sync_logs',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    connectionId: uuid('connection_id').references(() => connections.id),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    status: syncStatusEnum('status').notNull().default('running'),
    lockExpiresAt: timestamp('lock_expires_at', { withTimezone: true }),
    accountsSynced: integer('accounts_synced').notNull().default(0),
    transactionsSynced: integer('transactions_synced').notNull().default(0),
    // Mensagem sem valores, descrições, tokens ou dados pessoais (CLAUDE.md).
    errorMessage: text('error_message'),
    metadata: jsonb('metadata'),
  },
  (t) => [index('sync_logs_user_started_idx').on(t.userId, t.startedAt)],
).enableRLS();

/** As 11 tabelas do MVP, na ordem de dependência. */
export const TABELAS_MVP = [
  users,
  institutions,
  connections,
  accounts,
  categories,
  transactions,
  merchantRules,
  imports,
  importItems,
  holdings,
  syncLogs,
] as const;
