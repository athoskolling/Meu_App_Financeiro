// Repositório Drizzle do lançamento manual (A5). Só no servidor. A prova em Postgres real é da A6.
// Dono único: as consultas filtram pelo usuário cujo e-mail é OWNER_EMAIL.

import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { fromDb } from '../../domain/money';
import type {
  LancamentoGravado,
  LancamentoParaGravar,
  OpcaoSimples,
  RepositorioLancamentos,
} from '../../application/lancamento-manual';
import { accounts, categories, transactions, users } from './schema';

export function criarRepositorioLancamentos(
  db: PostgresJsDatabase,
  donoEmail: string,
): RepositorioLancamentos {
  let userId: Promise<string> | undefined;
  // Garante a linha do dono (banco novo) e devolve o id. Falha não fica em cache.
  const dono = (): Promise<string> => {
    const email = donoEmail.toLowerCase();
    userId ??= (async () => {
      try {
        await db.insert(users).values({ email }).onConflictDoNothing({ target: users.email });
        const linhas = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, email))
          .limit(1);
        const linha = linhas[0];
        if (linha === undefined) throw new Error('Usuário dono não encontrado no banco.');
        return linha.id;
      } catch (e) {
        userId = undefined;
        throw e;
      }
    })();
    return userId;
  };

  return {
    async listarContas(): Promise<OpcaoSimples[]> {
      return db
        .select({ id: accounts.id, nome: accounts.name })
        .from(accounts)
        .where(eq(accounts.userId, await dono()))
        .orderBy(accounts.name);
    },

    async listarCategorias(): Promise<OpcaoSimples[]> {
      return db
        .select({ id: categories.id, nome: categories.name })
        .from(categories)
        .where(eq(categories.userId, await dono()))
        .orderBy(categories.name);
    },

    async ultimosLancamentos(limite: number): Promise<LancamentoGravado[]> {
      const linhas = await db
        .select({
          id: transactions.id,
          data: transactions.date,
          descricao: transactions.description,
          valor: transactions.amount,
          contaNome: accounts.name,
          categoriaId: transactions.categoryId,
          categoriaNome: categories.name,
        })
        .from(transactions)
        .innerJoin(accounts, eq(accounts.id, transactions.accountId))
        .leftJoin(categories, eq(categories.id, transactions.categoryId))
        .where(
          and(
            eq(transactions.userId, await dono()),
            eq(transactions.source, 'manual'),
            isNull(transactions.deletedAt),
          ),
        )
        .orderBy(desc(transactions.date), desc(transactions.createdAt))
        .limit(limite);
      return linhas.map((l) => ({
        id: l.id,
        data: l.data,
        descricao: l.descricao,
        valor: fromDb(l.valor),
        contaNome: l.contaNome,
        ...(l.categoriaId !== null ? { categoriaId: l.categoriaId } : {}),
        ...(l.categoriaNome !== null ? { categoriaNome: l.categoriaNome } : {}),
      }));
    },

    async contarPorBaseKey(contaId, baseKeys) {
      const contagens = new Map<string, number>();
      if (baseKeys.length === 0) return contagens;
      const baseKey = sql<string>`${transactions.metadata}->>'baseKey'`;
      // Linhas excluídas logicamente continuam contando: a identidade sobrevive à exclusão.
      const linhas = await db
        .select({ baseKey, total: sql<number>`count(*)::int` })
        .from(transactions)
        .where(and(eq(transactions.accountId, contaId), inArray(baseKey, [...baseKeys])))
        .groupBy(baseKey);
      for (const l of linhas) contagens.set(l.baseKey, l.total);
      return contagens;
    },

    async inserir(l: LancamentoParaGravar) {
      const criadas = await db
        .insert(transactions)
        .values({
          userId: await dono(),
          accountId: l.contaId,
          identityKey: l.identityKey,
          source: l.tx.source,
          date: l.tx.date,
          description: l.tx.description,
          amount: BigInt(l.tx.amount),
          currency: l.tx.currency,
          type: l.tx.type,
          categoryId: l.categoriaId ?? null,
          status: l.tx.status,
          metadata: { baseKey: l.baseKey },
        })
        .onConflictDoNothing({ target: [transactions.accountId, transactions.identityKey] })
        .returning({ id: transactions.id });
      const criada = criadas[0];
      return criada === undefined ? ('ja_existia' as const) : { id: criada.id };
    },
  };
}
