import { drizzle } from 'drizzle-orm/postgres-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportarDados } from '../../src/application/exportar';
import { criarRepositorioExportacao } from '../../src/infrastructure/database/exportacao';
import {
  criarBancoTeste,
  criarUsuarioEConta,
  EMAIL_DONO,
  MENSAGEM_SKIP,
  URL_TESTE,
  type BancoTeste,
} from './banco';

describe.skipIf(!URL_TESTE)(
  `exportação em Postgres (${URL_TESTE ? 'Postgres' : MENSAGEM_SKIP})`,
  () => {
    let banco: BancoTeste;

    beforeAll(async () => {
      banco = await criarBancoTeste();
      const { userId, accountId } = await criarUsuarioEConta(banco.sql);
      await banco.sql`INSERT INTO connections (user_id, provider, external_item_id)
        VALUES (${userId}, 'pluggy', 'ITEM-SINTETICO-SECRETO')`;
      await banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount, metadata)
        VALUES (${userId}, ${accountId}, 'k#1', 'manual', '2026-01-15', 'Compra', -1050, ${banco.sql.json({ itemId: 'ITEM-SINTETICO-SECRETO', obs: 'ref ITEM-SINTETICO-SECRETO', ok: 1 })})`;
      await banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount, deleted_at)
        VALUES (${userId}, ${accountId}, 'k#2', 'manual', '2026-01-16', 'Excluída', 500, now())`;
      // Outro usuário: não pode aparecer na exportação do dono.
      const outro = await criarUsuarioEConta(banco.sql, 'outro@exemplo.test');
      await banco.sql`INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount)
        VALUES (${outro.userId}, ${outro.accountId}, 'k#3', 'manual', '2026-01-17', 'DeOutro', 1)`;
    }, 60_000);
    afterAll(async () => {
      await banco?.encerrar();
    });

    const exportar = (formato: 'json' | 'csv') =>
      exportarDados(
        {
          repositorio: criarRepositorioExportacao(drizzle(banco.sql), EMAIL_DONO),
          agora: () => new Date('2026-12-08T12:00:00Z'),
        },
        formato,
      );

    it('JSON: todas as 11 tabelas, excluídas com a marca, sem segredos nem dados de outro usuário', async () => {
      const a = await exportar('json');
      const j = JSON.parse(a.conteudo) as { tabelas: Record<string, Record<string, unknown>[]> };
      expect(Object.keys(j.tabelas)).toHaveLength(11);
      const t = j.tabelas.transactions!;
      expect(t.map((x) => x.description).sort()).toEqual(['Compra', 'Excluída']);
      expect(t.find((x) => x.description === 'Excluída')!.deleted_at).not.toBeNull();
      expect(t.find((x) => x.description === 'Compra')!.amount).toBe(-1050);
      expect(t.find((x) => x.description === 'Compra')!.date).toBe('2026-01-15');
      expect(j.tabelas.connections).toHaveLength(1);
      expect(a.conteudo).not.toMatch(/ITEM-SINTETICO-SECRETO|external_item_id|DeOutro/);
      expect(j.tabelas.users).toHaveLength(1);
    });

    it('CSV: sem segredos e com todas as seções', async () => {
      const a = await exportar('csv');
      expect(a.conteudo.match(/#tabela,/g)).toHaveLength(11);
      expect(a.conteudo).not.toMatch(/ITEM-SINTETICO-SECRETO|external_item_id|DeOutro/);
    });

    it('dono ainda sem linha no banco: exporta vazio e não cria usuário', async () => {
      const a = await exportarDados(
        {
          repositorio: criarRepositorioExportacao(drizzle(banco.sql), 'ninguem@exemplo.test'),
        },
        'json',
      );
      const j = JSON.parse(a.conteudo) as { tabelas: Record<string, unknown[]> };
      expect(j.tabelas.transactions).toHaveLength(0);
      const n = await banco.sql`SELECT 1 FROM users WHERE email = 'ninguem@exemplo.test'`;
      expect(n).toHaveLength(0);
    });
  },
);
