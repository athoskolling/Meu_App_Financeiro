import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  contar,
  criarBancoTeste,
  criarUsuarioEConta,
  MENSAGEM_SKIP,
  URL_TESTE,
  type BancoTeste,
} from './banco';

describe.skipIf(!URL_TESTE)(
  `identidade da transação (${URL_TESTE ? 'Postgres' : MENSAGEM_SKIP})`,
  () => {
    let banco: BancoTeste;
    let userId: string;
    let accountId: string;

    beforeAll(async () => {
      banco = await criarBancoTeste();
      ({ userId, accountId } = await criarUsuarioEConta(banco.sql));
    }, 60_000);
    afterAll(async () => {
      await banco?.encerrar();
    });

    const inserir = (sql: postgres.Sql | postgres.TransactionSql, conta: string, chave: string) =>
      sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
      VALUES (${userId}, ${conta}, ${chave}, 'manual', '2026-01-15', 'Compra sintética', -1050)`;

    it('índice único: (account_id, identity_key) repetido é recusado', async () => {
      await inserir(banco.sql, accountId, 'repetida#1');
      await expect(inserir(banco.sql, accountId, 'repetida#1')).rejects.toMatchObject({
        code: '23505',
        constraint_name: 'transactions_account_identity_uq',
      });
      expect(
        await contar(banco.sql, `SELECT 1 FROM transactions WHERE identity_key = 'repetida#1'`),
      ).toBe(1);
    });

    it('a mesma identidade em outra conta é aceita (a chave é por conta)', async () => {
      const [outra] = await banco.sql<{ id: string }[]>`
      INSERT INTO accounts (user_id, name, type) VALUES (${userId}, 'Outra conta', 'savings') RETURNING id`;
      await inserir(banco.sql, accountId, 'por-conta#1');
      await inserir(banco.sql, outra!.id, 'por-conta#1');
    });

    it('exclusão lógica: a linha excluída continua ocupando a identidade', async () => {
      await inserir(banco.sql, accountId, 'excluida#1');
      await banco.sql`UPDATE transactions SET deleted_at = now() WHERE identity_key = 'excluida#1'`;
      await expect(inserir(banco.sql, accountId, 'excluida#1')).rejects.toMatchObject({
        code: '23505',
      });
    });

    it('identity_key nula é recusada', async () => {
      await expect(
        banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
        VALUES (${userId}, ${accountId}, NULL, 'manual', '2026-01-15', 'x', 1)`,
      ).rejects.toMatchObject({ code: '23502' });
    });

    it('duas transações concorrentes com a mesma identidade: só uma grava', async () => {
      const chave = 'concorrente#1';
      const a = banco.conectar(undefined, 1);
      const b = banco.conectar(undefined, 1);

      let aGravou!: () => void;
      const aviso = new Promise<void>((r) => (aGravou = r));
      let confirmarA!: () => void;
      const portao = new Promise<void>((r) => (confirmarA = r));

      const txA = a.begin(async (tx) => {
        await inserir(tx, accountId, chave);
        aGravou();
        await portao;
      });
      await aviso;

      // B tenta a mesma identidade com A ainda sem confirmar: tem de ficar bloqueada em lock.
      const resultadoB = b
        .begin(async (tx) => {
          await inserir(tx, accountId, chave);
        })
        .then(
          () => 'gravou',
          (e: { code?: string }) => e.code ?? 'erro',
        );

      const limite = Date.now() + 10_000;
      let bloqueada = false;
      while (!bloqueada && Date.now() < limite) {
        bloqueada =
          (await contar(
            banco.sql,
            `SELECT 1 FROM pg_stat_activity WHERE datname = '${banco.nome}'
             AND wait_event_type = 'Lock' AND query ILIKE '%INSERT INTO transactions%'`,
          )) > 0;
        if (!bloqueada) await new Promise((r) => setTimeout(r, 50));
      }
      expect(bloqueada, 'B deveria estar esperando o lock de A').toBe(true);

      confirmarA();
      await txA;
      expect(await resultadoB).toBe('23505');
      expect(
        await contar(banco.sql, `SELECT 1 FROM transactions WHERE identity_key = '${chave}'`),
      ).toBe(1);
    }, 30_000);

    it('corrida de 12 gravações com ON CONFLICT DO NOTHING: exatamente uma entra', async () => {
      const chave = 'corrida#1';
      const conexoes = Array.from({ length: 12 }, () => banco.conectar(undefined, 1));
      const resultados = await Promise.all(
        conexoes.map(
          (
            c,
          ) => c`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
          VALUES (${userId}, ${accountId}, ${chave}, 'manual', '2026-01-16', 'Corrida sintética', -500)
          ON CONFLICT (account_id, identity_key) DO NOTHING RETURNING id`,
        ),
      );
      expect(resultados.reduce((n, r) => n + r.length, 0)).toBe(1);
      expect(
        await contar(banco.sql, `SELECT 1 FROM transactions WHERE identity_key = '${chave}'`),
      ).toBe(1);
    }, 30_000);
  },
);
