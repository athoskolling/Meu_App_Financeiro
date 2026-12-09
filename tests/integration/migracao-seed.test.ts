import { execFileSync } from 'node:child_process';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CATEGORIAS_PADRAO } from '../../src/infrastructure/database/categorias-padrao';
import { TABELAS_MVP } from '../../src/infrastructure/database/schema';
import { criarBancoTeste, EMAIL_DONO, MENSAGEM_SKIP, URL_TESTE, type BancoTeste } from './banco';

describe.skipIf(!URL_TESTE)(
  `migração do zero e seed (${URL_TESTE ? 'Postgres' : MENSAGEM_SKIP})`,
  () => {
    let banco: BancoTeste;
    beforeAll(async () => {
      banco = await criarBancoTeste();
    }, 60_000);
    afterAll(async () => {
      await banco?.encerrar();
    });

    const rodarSeed = () =>
      execFileSync('node', ['scripts/seed.ts'], {
        env: {
          ...process.env,
          DATABASE_URL_MIGRATIONS: banco.urlPrivilegiada,
          OWNER_EMAIL: EMAIL_DONO,
        },
        stdio: 'pipe',
      });

    const contagens = async () => {
      const [r] = await banco.sql<{ users: number; cats: number; filhas: number }[]>`
      SELECT (SELECT count(*) FROM users)::int AS users,
             (SELECT count(*) FROM categories)::int AS cats,
             (SELECT count(*) FROM categories WHERE parent_id IS NOT NULL)::int AS filhas`;
      return r;
    };

    it('aplica as migrações em banco vazio e cria as 11 tabelas do MVP', async () => {
      const esperadas = TABELAS_MVP.map((t) => getTableConfig(t).name).sort();
      const reais = await banco.sql<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;
      expect(reais.map((r) => r.tablename)).toEqual(esperadas);
      expect(esperadas).toHaveLength(11);
    });

    it('dinheiro é bigint no banco (nunca numeric/real/float)', async () => {
      const colunas = await banco.sql<
        { table_name: string; column_name: string; data_type: string }[]
      >`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name, column_name) IN (
          ('accounts','balance'), ('accounts','available_balance'), ('accounts','reconciliation_diff'),
          ('transactions','amount'), ('import_items','parsed_amount'), ('holdings','balance'))`;
      expect(colunas).toHaveLength(6);
      for (const c of colunas)
        expect(c.data_type, `${c.table_name}.${c.column_name}`).toBe('bigint');
    });

    it('seed duas vezes não duplica usuário nem categorias', async () => {
      const total = CATEGORIAS_PADRAO.reduce((n, r) => n + 1 + r.filhas.length, 0);
      const filhas = CATEGORIAS_PADRAO.reduce((n, r) => n + r.filhas.length, 0);
      rodarSeed();
      expect(await contagens()).toEqual({ users: 1, cats: total, filhas });
      rodarSeed();
      expect(await contagens()).toEqual({ users: 1, cats: total, filhas });
    });

    it('auth no banco: o seed cria só o dono e o e-mail é único', async () => {
      const usuarios = await banco.sql<{ email: string }[]>`SELECT email FROM users`;
      expect(usuarios.map((u) => u.email)).toEqual([EMAIL_DONO]);
      await expect(
        banco.sql`INSERT INTO users (email) VALUES (${EMAIL_DONO})`,
      ).rejects.toMatchObject({ code: '23505' });
    });

    it('categoria raiz repetida é recusada (NULLS NOT DISTINCT)', async () => {
      const [dono] = await banco.sql<{ id: string }[]>`SELECT id FROM users LIMIT 1`;
      await expect(
        banco.sql`INSERT INTO categories (user_id, name) VALUES (${dono!.id}, 'Saúde')`,
      ).rejects.toMatchObject({ code: '23505', constraint_name: 'categories_user_parent_name_uq' });
    });

    // [VERIFICAR] A4 (src/proxy.ts, src/infrastructure/auth/) ainda não está na main: "rota protegida
    // recusa sessão de outro e-mail" não é testável no banco e vira teste de rota depois do merge da A4.
    it.todo('rota protegida recusa sessão de outro e-mail (depende da A4)');
  },
);
