import { randomBytes } from 'node:crypto';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TABELAS_MVP } from '../../src/infrastructure/database/schema';
import {
  criarBancoTeste,
  criarUsuarioEConta,
  MENSAGEM_SKIP,
  removerPapeis,
  URL_TESTE,
  type BancoTeste,
} from './banco';

const NOMES = TABELAS_MVP.map((t) => getTableConfig(t).name);

describe.skipIf(!URL_TESTE)(
  `RLS ligado sem políticas (${URL_TESTE ? 'Postgres' : MENSAGEM_SKIP})`,
  () => {
    let banco: BancoTeste;
    // Papéis são globais no cluster: sufixo aleatório evita colisão entre arquivos de teste.
    const sufixo = randomBytes(4).toString('hex');
    const senha = randomBytes(12).toString('hex');
    const todos = [`anon_t_${sufixo}`, `authenticated_t_${sufixo}`, `sem_bypass_${sufixo}`];
    let clientes: { papel: string; sql: postgres.Sql }[] = [];

    beforeAll(async () => {
      banco = await criarBancoTeste();
      const { userId, accountId } = await criarUsuarioEConta(banco.sql);
      await banco.sql`INSERT INTO categories (user_id, name) VALUES (${userId}, 'Categoria sintética')`;
      await banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
      VALUES (${userId}, ${accountId}, 'rls#1', 'manual', '2026-01-15', 'x', -100)`;
      await banco.sql`INSERT INTO institutions (name, slug) VALUES ('Banco sintético', ${'banco-' + sufixo})`;

      // Papéis como os do Supabase: login, sem superuser, sem BYPASSRLS, com TODOS os privilégios de
      // tabela. Assim a recusa só pode vir do RLS, nunca de falta de GRANT.
      for (const papel of todos) {
        await banco.sql.unsafe(
          `CREATE ROLE "${papel}" LOGIN PASSWORD '${senha}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
        );
        await banco.sql.unsafe(`GRANT CONNECT ON DATABASE "${banco.nome}" TO "${papel}"`);
        await banco.sql.unsafe(`GRANT USAGE ON SCHEMA public TO "${papel}"`);
        await banco.sql.unsafe(`GRANT ALL ON ALL TABLES IN SCHEMA public TO "${papel}"`);
      }
      clientes = todos.map((papel) => ({
        papel,
        sql: banco.conectar(banco.urlDe(papel, senha), 1),
      }));
    }, 60_000);

    afterAll(async () => {
      await banco?.encerrar();
      await removerPapeis(todos);
    });

    it('as 11 tabelas têm RLS ligado e nenhuma política existe', async () => {
      const tabelas = await banco.sql<{ relname: string; relrowsecurity: boolean }[]>`
      SELECT c.relname, c.relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`;
      expect(tabelas.map((t) => t.relname)).toEqual([...NOMES].sort());
      for (const t of tabelas) expect(t.relrowsecurity, `RLS em ${t.relname}`).toBe(true);
      expect(await banco.sql`SELECT 1 FROM pg_policies WHERE schemaname = 'public'`).toHaveLength(
        0,
      );
    });

    it('os papéis de teste não são superuser nem têm BYPASSRLS (a prova vale)', async () => {
      const linhas = await banco.sql<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = ANY(${todos})`;
      expect(linhas).toHaveLength(3);
      for (const l of linhas) {
        expect(l.rolsuper).toBe(false);
        expect(l.rolbypassrls).toBe(false);
      }
    });

    it('controle: o papel do servidor enxerga as linhas que os outros não veem', async () => {
      for (const tabela of ['users', 'categories', 'transactions', 'institutions']) {
        const linhas = await banco.sql.unsafe(`SELECT 1 FROM "${tabela}"`);
        expect(linhas.length, tabela).toBeGreaterThan(0);
      }
    });

    it.each(NOMES)(
      'anon, authenticated e papel sem BYPASSRLS não leem nada de %s',
      async (tabela) => {
        for (const { papel, sql } of clientes) {
          const linhas = await sql.unsafe(`SELECT * FROM "${tabela}"`);
          expect(linhas, `${papel} em ${tabela}`).toHaveLength(0);
        }
      },
    );

    it('papéis sem BYPASSRLS não inserem, atualizam nem apagam', async () => {
      const [dono] = await banco.sql<{ id: string }[]>`SELECT id FROM users LIMIT 1`;
      for (const { papel, sql } of clientes) {
        await expect(
          sql`INSERT INTO categories (user_id, name) VALUES (${dono!.id}, ${'invasora-' + papel})`,
          `INSERT por ${papel}`,
        ).rejects.toMatchObject({ code: '42501' });
        expect(await sql`UPDATE users SET name = 'x' RETURNING id`, `UPDATE ${papel}`).toHaveLength(
          0,
        );
        expect(await sql`DELETE FROM users RETURNING id`, `DELETE ${papel}`).toHaveLength(0);
      }
      expect(await banco.sql`SELECT 1 FROM users WHERE name IS NOT NULL`).toHaveLength(0);
      expect(await banco.sql`SELECT 1 FROM categories WHERE name LIKE 'invasora-%'`).toHaveLength(
        0,
      );
    });
  },
);
