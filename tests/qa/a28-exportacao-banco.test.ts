// QA da A28 em Postgres real: as 11 tabelas, isolamento entre donos, segredos em jsonb,
// bordas de bigint no banco, e exportações concorrentes com escritas.
// Precisa de DATABASE_URL_TEST (Postgres descartável). Sem ela, fica `skip`, como os demais.
import { getTableName } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportarDados, type RepositorioExportacao } from '../../src/application/exportar';
import { criarRepositorioExportacao } from '../../src/infrastructure/database/exportacao';
import { TABELAS_MVP } from '../../src/infrastructure/database/schema';
import {
  criarBancoTeste,
  criarUsuarioEConta,
  MENSAGEM_SKIP,
  URL_TESTE,
  type BancoTeste,
} from '../integration/banco';

const DONO = 'dono-a28@exemplo.test';
const OUTRO = 'outro-a28@exemplo.test';
const agora = () => new Date('2026-12-08T12:00:00Z');

describe.skipIf(!URL_TESTE)(
  `QA A28 em Postgres (${URL_TESTE ? 'Postgres' : MENSAGEM_SKIP})`,
  () => {
    let banco: BancoTeste;
    let totalInstituicoes = 0;

    /** Semeia as 11 tabelas para um dono. `marca` aparece em textos e em segredos sintéticos. */
    async function semear(email: string, marca: string) {
      const sql = banco.sql;
      const { userId, accountId } = await criarUsuarioEConta(sql, email);
      const [conn] = await sql<{ id: string }[]>`
      INSERT INTO connections (user_id, provider, external_item_id)
      VALUES (${userId}, 'pluggy', ${`ITEM-${marca}`}) RETURNING id`;
      const [cat] = await sql<{ id: string }[]>`
      INSERT INTO categories (user_id, name) VALUES (${userId}, ${`Cat ${marca}`}) RETURNING id`;
      await sql`
      INSERT INTO transactions (user_id, account_id, identity_key, source, date, description,
                                amount, category_id, metadata)
      VALUES (${userId}, ${accountId}, ${`${marca}#1`}, 'manual', '2026-03-01', ${`Compra ${marca}`},
              -2500, ${cat!.id},
              ${sql.json({ lista: [{ ItemID: `ITEM-${marca}` }], ok: 1 })})`;
      await sql`
      INSERT INTO transactions (user_id, account_id, identity_key, source, date, description,
                                amount, deleted_at)
      VALUES (${userId}, ${accountId}, ${`${marca}#2`}, 'manual', '2026-03-02', ${`Excluida ${marca}`},
              100, now())`;
      await sql`
      INSERT INTO merchant_rules (user_id, merchant_pattern, category_id)
      VALUES (${userId}, ${`padaria ${marca}`}, ${cat!.id})`;
      const [imp] = await sql<{ id: string }[]>`
      INSERT INTO imports (user_id, source, filename) VALUES (${userId}, 'caju_ocr', ${`${marca}.jpg`})
      RETURNING id`;
      await sql`INSERT INTO import_items (import_id, raw_text, parsed_description, parsed_amount)
      VALUES (${imp!.id}, ${`linha ${marca}`}, ${`item ${marca}`}, -900)`;
      await sql`INSERT INTO holdings (user_id, name, balance) VALUES (${userId}, ${`Caixinha ${marca}`}, 7000)`;
      await sql`INSERT INTO sync_logs (user_id, connection_id, error_message, metadata)
      VALUES (${userId}, ${conn!.id}, 'erro sintetico', ${sql.json({ accessToken: `TOK-${marca}`, n: 2 })})`;
      return { userId, accountId };
    }

    const repo = (email: string): RepositorioExportacao =>
      criarRepositorioExportacao(drizzle(banco.sql), email);

    beforeAll(async () => {
      banco = await criarBancoTeste();
      await banco.sql`INSERT INTO institutions (name, slug) VALUES ('Instituição sintética', 'qa-a28-inst')`;
      totalInstituicoes = 1;
      await semear(DONO, 'DONO-A28');
      await semear(OUTRO, 'OUTRO-A28');
    }, 60_000);

    afterAll(async () => {
      await banco?.encerrar();
    });

    it('JSON traz exatamente as 11 tabelas do MVP (nenhuma faltando, nenhuma extra)', async () => {
      const a = await exportarDados({ repositorio: repo(DONO), agora }, 'json');
      const j = JSON.parse(a.conteudo) as { tabelas: Record<string, unknown[]> };
      expect(Object.keys(j.tabelas).sort()).toEqual(TABELAS_MVP.map((t) => getTableName(t)).sort());
    });

    it('colunas exportadas = colunas do banco, menos a do segredo (connections.external_item_id)', async () => {
      const a = await exportarDados({ repositorio: repo(DONO), agora }, 'json');
      const j = JSON.parse(a.conteudo) as { tabelas: Record<string, Record<string, unknown>[]> };
      const colunasBanco = await banco.sql<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY(${TABELAS_MVP.map((t) => getTableName(t))})`;
      for (const t of TABELAS_MVP.map((x) => getTableName(x))) {
        const doBanco = colunasBanco
          .filter((c) => c.table_name === t)
          .map((c) => c.column_name)
          .filter((c) => !(t === 'connections' && c === 'external_item_id'));
        const exportadas = Object.keys(j.tabelas[t]?.[0] ?? {});
        if (j.tabelas[t]!.length === 0) continue;
        expect(exportadas.sort(), `tabela ${t}`).toEqual(doBanco.sort());
      }
      expect(colunasBanco.some((c) => c.column_name === 'external_item_id')).toBe(true);
    });

    it('contagens por tabela: só as linhas do dono (e o catálogo inteiro em institutions)', async () => {
      const a = await exportarDados({ repositorio: repo(DONO), agora }, 'json');
      const j = JSON.parse(a.conteudo) as { tabelas: Record<string, unknown[]> };
      expect(Object.fromEntries(Object.entries(j.tabelas).map(([k, v]) => [k, v.length]))).toEqual({
        users: 1,
        institutions: totalInstituicoes,
        connections: 1,
        accounts: 1,
        categories: 1,
        transactions: 2,
        merchant_rules: 1,
        imports: 1,
        import_items: 1,
        holdings: 1,
        sync_logs: 1,
      });
    });

    it('nada do outro dono sai em JSON nem CSV (nem o e-mail dele)', async () => {
      const json = (await exportarDados({ repositorio: repo(DONO), agora }, 'json')).conteudo;
      const csv = (await exportarDados({ repositorio: repo(DONO), agora }, 'csv')).conteudo;
      for (const texto of [json, csv]) {
        expect(texto).not.toMatch(/OUTRO-A28|outro-a28/i);
        expect(texto).toContain('DONO-A28');
      }
    });

    it('segredos em jsonb (ItemID aninhado, accessToken) e em connections nunca saem', async () => {
      const json = (await exportarDados({ repositorio: repo(DONO), agora }, 'json')).conteudo;
      const csv = (await exportarDados({ repositorio: repo(DONO), agora }, 'csv')).conteudo;
      for (const texto of [json, csv]) {
        expect(texto).not.toMatch(/ITEM-(DONO|OUTRO)-A28|TOK-(DONO|OUTRO)-A28|external_item_id/);
      }
    });

    it('exportações concorrentes com escritas: cada uma responde, e a contagem fica entre antes e depois', async () => {
      const contar = async () =>
        Number(
          (
            await banco.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM transactions t
          JOIN users u ON u.id = t.user_id WHERE u.email = ${DONO} AND t.deleted_at IS NULL`
          )[0]!.n,
        );
      const antes = await contar();
      const [dono] = await banco.sql<{ user_id: string; account_id: string }[]>`
      SELECT u.id AS user_id, a.id AS account_id FROM users u
      JOIN accounts a ON a.user_id = u.id WHERE u.email = ${DONO} LIMIT 1`;
      const escritas = Promise.all(
        [1, 2, 3].map(
          (i) =>
            banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
          VALUES (${dono!.user_id}, ${dono!.account_id}, ${`CONC-${i}`}, 'manual', '2026-04-01', ${`Conc ${i}`}, ${i})`,
        ),
      );
      const exportacoes = Promise.all(
        [0, 1, 2].map(() => exportarDados({ repositorio: repo(DONO), agora }, 'json')),
      );
      const [, arquivos] = await Promise.all([escritas, exportacoes]);
      const depois = await contar();
      for (const arq of arquivos) {
        const j = JSON.parse(arq.conteudo) as {
          tabelas: { transactions: { deleted_at: unknown }[] };
        };
        const vivas = j.tabelas.transactions.filter((t) => t.deleted_at === null).length;
        expect(vivas).toBeGreaterThanOrEqual(antes);
        expect(vivas).toBeLessThanOrEqual(depois);
      }
    });

    it('dono em caixa alta na configuração encontra a linha (e-mail é normalizado)', async () => {
      const a = await exportarDados(
        { repositorio: criarRepositorioExportacao(drizzle(banco.sql), DONO.toUpperCase()), agora },
        'json',
      );
      const j = JSON.parse(a.conteudo) as { tabelas: { users: { email: string }[] } };
      expect(j.tabelas.users.map((u) => u.email)).toEqual([DONO]);
    });

    it('bigint no limite seguro sai exato do banco; acima dele, a exportação falha (não arredonda)', async () => {
      const borda = await criarUsuarioEConta(banco.sql, 'borda-a28@exemplo.test');
      await banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
      VALUES (${borda.userId}, ${borda.accountId}, 'B#1', 'manual', '2026-05-01', 'Borda', 9007199254740991)`;
      const jb = JSON.parse(
        (await exportarDados({ repositorio: repo('borda-a28@exemplo.test'), agora }, 'json'))
          .conteudo,
      ) as { tabelas: { transactions: { amount: number }[] } };
      expect(jb.tabelas.transactions[0]!.amount).toBe(9007199254740991);

      const limite = await criarUsuarioEConta(banco.sql, 'limite-a28@exemplo.test');
      // 2^60: cabe no bigint do Postgres, mas não no inteiro seguro do JSON
      await banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
      VALUES (${limite.userId}, ${limite.accountId}, 'L#1', 'manual', '2026-05-02', 'Limite', 1152921504606846976)`;
      await expect(
        exportarDados({ repositorio: repo('limite-a28@exemplo.test'), agora }, 'json'),
      ).rejects.toThrow(/intervalo seguro/);
    });
  },
);
