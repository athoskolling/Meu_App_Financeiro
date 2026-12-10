// Leitura de todas as tabelas de dados do dono para a exportação (A28). Só no servidor.
// Um instantâneo (transação somente leitura, REPEATABLE READ). Inclui transações excluídas
// logicamente (com `deleted_at`). `connections.external_item_id` nunca é exportado; ele só é lido
// por `lerValoresSecretos`, para a barreira por valor (nunca vai ao arquivo nem ao log).
import { eq, getTableColumns, inArray, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { RepositorioExportacao, TabelaBruta } from '../../application/exportar';
import {
  accounts,
  categories,
  connections,
  holdings,
  importItems,
  imports,
  merchantRules,
  syncLogs,
  transactions,
  users,
  institutions,
} from './schema';

/** Colunas que nunca são lidas (chave do Drizzle). */
const COLUNAS_SECRETAS: Readonly<Record<string, readonly string[]>> = {
  connections: ['externalItemId'],
};

async function ler(
  tx: PostgresJsDatabase,
  nome: string,
  tabela: PgTable,
  filtro: SQL | undefined,
): Promise<TabelaBruta> {
  const secretas = COLUNAS_SECRETAS[nome] ?? [];
  const todas = Object.entries(getTableColumns(tabela)).filter(
    ([chave]) => !secretas.includes(chave),
  );
  const base = tx.select(Object.fromEntries(todas)).from(tabela);
  const linhas = (await (filtro ? base.where(filtro) : base)) as Record<string, unknown>[];
  return {
    nome,
    colunas: todas.map(([, c]) => c.name),
    linhas: linhas.map((l) =>
      Object.fromEntries(todas.map(([chave, c]) => [c.name, l[chave]])),
    ) as TabelaBruta['linhas'],
  };
}

export function criarRepositorioExportacao(
  db: PostgresJsDatabase,
  donoEmail: string,
): RepositorioExportacao {
  return {
    async lerValoresSecretos() {
      const dono = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, donoEmail.toLowerCase()))
        .limit(1);
      const userId = dono[0]?.id;
      if (userId === undefined) return [];
      const linhas = await db
        .select({ v: connections.externalItemId })
        .from(connections)
        .where(eq(connections.userId, userId));
      return linhas
        .map((l) => l.v)
        .filter((v): v is string => typeof v === 'string' && v.length > 0);
    },
    async lerTudo() {
      return db.transaction(
        async (tx) => {
          const dono = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, donoEmail.toLowerCase()))
            .limit(1);
          const userId = dono[0]?.id;
          // Sem o dono no banco ainda: exporta tabelas vazias (não cria nada).
          const por = (col: PgColumn): SQL => (userId === undefined ? sql`false` : eq(col, userId));
          return [
            await ler(tx, 'users', users, por(users.id)),
            // Catálogo compartilhado, sem dado pessoal.
            await ler(tx, 'institutions', institutions, undefined),
            await ler(tx, 'connections', connections, por(connections.userId)),
            await ler(tx, 'accounts', accounts, por(accounts.userId)),
            await ler(tx, 'categories', categories, por(categories.userId)),
            await ler(tx, 'transactions', transactions, por(transactions.userId)),
            await ler(tx, 'merchant_rules', merchantRules, por(merchantRules.userId)),
            await ler(tx, 'imports', imports, por(imports.userId)),
            await ler(
              tx,
              'import_items',
              importItems,
              inArray(
                importItems.importId,
                tx.select({ id: imports.id }).from(imports).where(por(imports.userId)),
              ),
            ),
            await ler(tx, 'holdings', holdings, por(holdings.userId)),
            await ler(tx, 'sync_logs', syncLogs, por(syncLogs.userId)),
          ];
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
  };
}
