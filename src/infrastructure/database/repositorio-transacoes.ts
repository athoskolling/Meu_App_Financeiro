// Repositório Drizzle da lista de transações, recategorização e exclusão lógica (A26). Só no servidor.
// Dono único: toda consulta e toda escrita filtram pelo usuário cujo e-mail é OWNER_EMAIL.
// Linhas com `deleted_at` preenchido nunca aparecem aqui (nem na lista, nem nos totais).

import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { fromDb } from '../../domain/money';
import type {
  CategoriaSimples,
  ContaSimples,
  RegraEstabelecimento,
  RepositorioTransacoes,
  TransacaoArmazenada,
} from '../../application/transacoes';
import { accounts, categories, merchantRules, transactions, users } from './schema';

type Transacao = Parameters<Parameters<PostgresJsDatabase['transaction']>[0]>[0];
type Executor = PostgresJsDatabase | Transacao;

export function criarRepositorioTransacoes(
  db: PostgresJsDatabase,
  donoEmail: string,
): RepositorioTransacoes {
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

  const campos = {
    id: transactions.id,
    data: transactions.date,
    descricao: transactions.description,
    estabelecimento: transactions.merchantName,
    valor: transactions.amount,
    tipo: transactions.type,
    contaId: accounts.id,
    contaNome: accounts.name,
    categoriaId: transactions.categoryId,
    categoriaNome: categories.name,
    ehTransferencia: transactions.isTransfer,
    parId: transactions.transferPairId,
    manual: sql<string | null>`${transactions.metadata}->>'categoriaManual'`,
  };

  type Linha = {
    id: string;
    data: string;
    descricao: string;
    estabelecimento: string | null;
    valor: bigint;
    tipo: string | null;
    contaId: string;
    contaNome: string;
    categoriaId: string | null;
    categoriaNome: string | null;
    ehTransferencia: boolean;
    parId: string | null;
    manual: string | null;
  };

  const paraArmazenada = (l: Linha): TransacaoArmazenada => ({
    id: l.id,
    data: l.data,
    descricao: l.descricao,
    ...(l.estabelecimento !== null ? { estabelecimento: l.estabelecimento } : {}),
    valor: fromDb(l.valor),
    ...(l.tipo !== null ? { tipo: l.tipo } : {}),
    contaId: l.contaId,
    contaNome: l.contaNome,
    ...(l.categoriaId !== null ? { categoriaId: l.categoriaId } : {}),
    ...(l.categoriaNome !== null ? { categoriaNome: l.categoriaNome } : {}),
    transferenciaCasada: l.ehTransferencia && l.parId !== null,
    categoriaManual: l.manual === 'true',
  });

  const montar = (ex: Executor): RepositorioTransacoes => {
    const base = () =>
      ex
        .select(campos)
        .from(transactions)
        .innerJoin(accounts, eq(accounts.id, transactions.accountId))
        .leftJoin(categories, eq(categories.id, transactions.categoryId));

    return {
      async listarContas(): Promise<ContaSimples[]> {
        const linhas = await ex
          .select({ id: accounts.id, nome: accounts.name })
          .from(accounts)
          .where(eq(accounts.userId, await dono()))
          .orderBy(asc(accounts.name));
        return linhas;
      },

      async listarCategorias(): Promise<CategoriaSimples[]> {
        return ex
          .select({ id: categories.id, nome: categories.name })
          .from(categories)
          .where(eq(categories.userId, await dono()))
          .orderBy(asc(categories.name));
      },

      async listarPeriodo(de, ate) {
        const linhas = await base()
          .where(
            and(
              eq(transactions.userId, await dono()),
              isNull(transactions.deletedAt),
              gte(transactions.date, de),
              lte(transactions.date, ate),
            ),
          )
          .orderBy(desc(transactions.date), desc(transactions.createdAt), asc(transactions.id));
        return linhas.map(paraArmazenada);
      },

      async listarTodas() {
        const linhas = await base().where(
          and(eq(transactions.userId, await dono()), isNull(transactions.deletedAt)),
        );
        return linhas.map(paraArmazenada);
      },

      async obter(id) {
        const linhas = await base()
          .where(
            and(
              eq(transactions.id, id),
              eq(transactions.userId, await dono()),
              isNull(transactions.deletedAt),
            ),
          )
          .limit(1);
        const linha = linhas[0];
        return linha === undefined ? undefined : paraArmazenada(linha);
      },

      async definirCategoria(id, categoriaId, manual) {
        const marca = JSON.stringify({ categoriaManual: manual });
        await ex
          .update(transactions)
          .set({
            categoryId: categoriaId,
            metadata: sql`coalesce(${transactions.metadata}, '{}'::jsonb) || ${marca}::jsonb`,
          })
          .where(
            and(
              eq(transactions.id, id),
              eq(transactions.userId, await dono()),
              isNull(transactions.deletedAt),
            ),
          );
      },

      async salvarRegra(padrao, categoriaId): Promise<RegraEstabelecimento> {
        const usuario = await dono();
        // Trava de transação por (usuário, padrão): serializa recategorizações simultâneas do
        // mesmo estabelecimento (evita regra duplicada e deadlock). Some no commit/rollback.
        await ex.execute(
          sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${usuario}:${padrao}`}, 0))`,
        );
        const existentes = await ex
          .select({ id: merchantRules.id })
          .from(merchantRules)
          .where(and(eq(merchantRules.userId, usuario), eq(merchantRules.merchantPattern, padrao)))
          .orderBy(asc(merchantRules.createdAt), asc(merchantRules.id))
          .limit(1);
        const existente = existentes[0];
        if (existente !== undefined) {
          await ex
            .update(merchantRules)
            .set({ categoryId: categoriaId })
            .where(eq(merchantRules.id, existente.id));
          return { id: existente.id, padrao, categoriaId };
        }
        const criadas = await ex
          .insert(merchantRules)
          .values({ userId: usuario, merchantPattern: padrao, categoryId: categoriaId })
          .returning({ id: merchantRules.id });
        const criada = criadas[0];
        if (criada === undefined) throw new Error('Regra de estabelecimento não gravada.');
        return { id: criada.id, padrao, categoriaId };
      },

      async listarRegras() {
        const linhas = await ex
          .select({
            id: merchantRules.id,
            padrao: merchantRules.merchantPattern,
            categoriaId: merchantRules.categoryId,
          })
          .from(merchantRules)
          .where(eq(merchantRules.userId, await dono()));
        return linhas;
      },

      async excluir(id) {
        const linhas = await ex
          .update(transactions)
          .set({ deletedAt: new Date() })
          .where(
            and(
              eq(transactions.id, id),
              eq(transactions.userId, await dono()),
              isNull(transactions.deletedAt),
            ),
          )
          .returning({ id: transactions.id });
        return linhas.length > 0;
      },

      async emTransacao(fn) {
        // Resolve o dono antes de abrir a transação (a linha do dono nasce fora dela).
        await dono();
        if (ex !== db) return fn(this);
        return db.transaction((tx) => fn(montar(tx)));
      },
    };
  };

  return montar(db);
}
