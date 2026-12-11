// A26: lista, recategorizar e exclusão lógica contra Postgres de verdade (dados sintéticos).
import { drizzle } from 'drizzle-orm/postgres-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarFonteReal } from '../../src/infrastructure/fonte-real';
import { criarRepositorioTransacoes } from '../../src/infrastructure/database/repositorio-transacoes';
import { criarBancoTeste, EMAIL_DONO, MENSAGEM_SKIP, URL_TESTE, type BancoTeste } from './banco';

describe.skipIf(!URL_TESTE)(
  `transações: lista, recategorizar, excluir (${URL_TESTE ? 'Postgres' : MENSAGEM_SKIP})`,
  () => {
    let banco: BancoTeste;
    let userId: string;
    let contaA: string;
    let contaB: string;
    let mercado: string;
    let lazer: string;
    const ids: Record<string, string> = {};

    const fonte = () =>
      criarFonteReal({
        repositorioTransacoes: () =>
          criarRepositorioTransacoes(drizzle(banco.conectar(undefined, 3)), EMAIL_DONO),
        agora: () => new Date('2026-10-20T15:00:00Z'),
      });

    async function nova(
      chave: string,
      conta: string,
      data: string,
      descricao: string,
      valor: number,
      extras: { tipo?: string; estabelecimento?: string; categoria?: string } = {},
    ) {
      const [r] = await banco.sql<{ id: string }[]>`
        INSERT INTO transactions
          (user_id, account_id, identity_key, source, date, description, merchant_name, amount, type, category_id)
        VALUES (${userId}, ${conta}, ${chave}, 'manual', ${data}, ${descricao},
                ${extras.estabelecimento ?? null}, ${valor}, ${extras.tipo ?? 'expense'}, ${extras.categoria ?? null})
        RETURNING id`;
      ids[chave] = r!.id;
    }

    beforeAll(async () => {
      banco = await criarBancoTeste();
      const [u] = await banco.sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES (${EMAIL_DONO}) RETURNING id`;
      userId = u!.id;
      const [a] = await banco.sql<{ id: string }[]>`
        INSERT INTO accounts (user_id, name, type) VALUES (${userId}, 'Conta A', 'checking') RETURNING id`;
      const [b] = await banco.sql<{ id: string }[]>`
        INSERT INTO accounts (user_id, name, type) VALUES (${userId}, 'Conta B', 'credit_card') RETURNING id`;
      contaA = a!.id;
      contaB = b!.id;
      const [m] = await banco.sql<{ id: string }[]>`
        INSERT INTO categories (user_id, name) VALUES (${userId}, 'Mercado') RETURNING id`;
      const [l] = await banco.sql<{ id: string }[]>`
        INSERT INTO categories (user_id, name) VALUES (${userId}, 'Lazer') RETURNING id`;
      mercado = m!.id;
      lazer = l!.id;
      // Outro usuário: nada dele pode aparecer nem ser mexido.
      const [o] = await banco.sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES ('outro@exemplo.test') RETURNING id`;
      const [oc] = await banco.sql<{ id: string }[]>`
        INSERT INTO accounts (user_id, name, type) VALUES (${o!.id}, 'Conta Alheia', 'checking') RETURNING id`;
      const [ot] = await banco.sql<{ id: string }[]>`
        INSERT INTO transactions (user_id, account_id, identity_key, source, date, description, amount, type)
        VALUES (${o!.id}, ${oc!.id}, 'alheia#1', 'manual', '2026-10-05', 'Padaria Central', -999, 'expense')
        RETURNING id`;
      ids.alheia = ot!.id;

      await nova('t1', contaA, '2026-10-12', 'PADARIA CENTRAL', -1500, {
        estabelecimento: 'Padaria Central',
      });
      await nova('t2', contaA, '2026-10-03', 'PADARIA CENTRAL FILIAL', -2500, {
        estabelecimento: 'Padaria Central',
      });
      await nova('t3', contaB, '2026-09-28', 'PADARIA CENTRAL', -700, {
        estabelecimento: 'Padaria Central',
      });
      await nova('t4', contaB, '2026-10-15', 'Cinema Sintético', -4000, { categoria: lazer });
      await nova('t5', contaA, '2026-10-20', 'Salário Sintético', 500000, { tipo: 'income' });
      await nova('t6', contaA, '2026-10-21', 'Aplicação caixinha', -10000, { tipo: 'investment' });
    }, 60_000);
    afterAll(async () => {
      await banco?.encerrar();
    });

    it('lista o mês atual, formatada, só do dono, com total sem caixinha', async () => {
      const vm = await fonte().transacoes({});
      expect(vm.mesTitulo).toBe('Outubro de 2026');
      expect(vm.linhas.map((l) => l.descricao)).toEqual([
        'Aplicação caixinha',
        'Salário Sintético',
        'Cinema Sintético',
        'PADARIA CENTRAL',
        'PADARIA CENTRAL FILIAL',
      ]);
      expect(vm.gastosFiltroTexto).toBe('−R$ 80,00');
      expect(vm.linhas[1]).toMatchObject({
        valorFormatado: '+R$ 5.000,00',
        tipo: 'receita',
        conta: 'Conta A',
      });
      expect(vm.linhas[0]).toMatchObject({ tipo: 'fora_dos_gastos', categoria: 'Sem categoria' });
      expect(vm.linhas[2]).toMatchObject({ categoria: 'Lazer', categoriaId: lazer });
      expect(vm.opcoesConta).toEqual([
        { valor: contaA, rotulo: 'Conta A' },
        { valor: contaB, rotulo: 'Conta B' },
      ]);
      expect(vm.opcoesCategoria).toEqual([
        { valor: lazer, rotulo: 'Lazer' },
        { valor: mercado, rotulo: 'Mercado' },
      ]);
    });

    it('filtra por mês, conta, categoria e busca', async () => {
      const f = fonte();
      expect((await f.transacoes({ mes: '2026-09' })).linhas.map((l) => l.descricao)).toEqual([
        'PADARIA CENTRAL',
      ]);
      expect((await f.transacoes({ conta: contaB })).linhas.map((l) => l.descricao)).toEqual([
        'Cinema Sintético',
      ]);
      expect((await f.transacoes({ categoria: lazer })).linhas.map((l) => l.descricao)).toEqual([
        'Cinema Sintético',
      ]);
      const busca = await f.transacoes({ busca: 'padaria' });
      expect(busca.linhas).toHaveLength(2);
      expect(busca.gastosFiltroTexto).toBe('−R$ 40,00');
    });

    it('"só esta" muda só a transação', async () => {
      const f = fonte();
      const r = await f.recategorizar({
        transacaoId: ids.t2!,
        categoriaId: mercado,
        alcance: 'so_esta',
      });
      expect(r).toMatchObject({ ok: true });
      const cats = await banco.sql<{ identity_key: string; category_id: string | null }[]>`
        SELECT identity_key, category_id FROM transactions WHERE identity_key IN ('t1','t2','t3')`;
      const mapa = Object.fromEntries(cats.map((c) => [c.identity_key, c.category_id]));
      expect(mapa).toEqual({ t1: null, t2: mercado, t3: null });
      expect(await banco.sql`SELECT 1 FROM merchant_rules WHERE user_id = ${userId}`).toHaveLength(
        0,
      );
    });

    it('"sempre este estabelecimento" cria a regra e reaplica (menos a escolhida à mão e a de outro usuário)', async () => {
      const f = fonte();
      const r = await f.recategorizar({
        transacaoId: ids.t1!,
        categoriaId: lazer,
        alcance: 'sempre_estabelecimento',
      });
      expect(r).toMatchObject({ ok: true });
      const regras = await banco.sql<{ merchant_pattern: string; category_id: string }[]>`
        SELECT merchant_pattern, category_id FROM merchant_rules WHERE user_id = ${userId}`;
      expect(regras).toEqual([{ merchant_pattern: 'padaria central', category_id: lazer }]);
      const cats = await banco.sql<{ identity_key: string; category_id: string | null }[]>`
        SELECT identity_key, category_id FROM transactions
        WHERE identity_key IN ('t1','t2','t3','t4','alheia#1')`;
      const mapa = Object.fromEntries(cats.map((c) => [c.identity_key, c.category_id]));
      expect(mapa).toEqual({ t1: lazer, t2: mercado, t3: lazer, t4: lazer, 'alheia#1': null });

      // Repetir com outra categoria atualiza a mesma regra, sem duplicar.
      await f.recategorizar({
        transacaoId: ids.t1!,
        categoriaId: mercado,
        alcance: 'sempre_estabelecimento',
      });
      expect(await banco.sql`SELECT 1 FROM merchant_rules WHERE user_id = ${userId}`).toHaveLength(
        1,
      );
      const [t3] = await banco.sql<{ category_id: string }[]>`
        SELECT category_id FROM transactions WHERE identity_key = 't3'`;
      expect(t3?.category_id).toBe(mercado);
    });

    it('recusa categoria ou transação inexistente e não mexe em transação de outro usuário', async () => {
      const f = fonte();
      expect(
        await f.recategorizar({
          transacaoId: ids.alheia!,
          categoriaId: mercado,
          alcance: 'so_esta',
        }),
      ).toMatchObject({ ok: false });
      expect(await f.excluirTransacao({ transacaoId: ids.alheia! })).toMatchObject({ ok: false });
      const [a] = await banco.sql<{ deleted_at: Date | null }[]>`
        SELECT deleted_at FROM transactions WHERE identity_key = 'alheia#1'`;
      expect(a?.deleted_at).toBeNull();
      expect(
        await f.recategorizar({
          transacaoId: ids.t4!,
          categoriaId: '99999999-9999-4999-8999-999999999999',
          alcance: 'so_esta',
        }),
      ).toMatchObject({ ok: false });
    });

    it('excluir marca deleted_at; a linha some da lista e do total, e a identidade continua ocupada', async () => {
      const f = fonte();
      const antes = await f.transacoes({ conta: contaB });
      expect(antes.gastosFiltroTexto).toBe('−R$ 40,00');
      const r = await f.excluirTransacao({ transacaoId: ids.t4! });
      expect(r).toMatchObject({ ok: true });
      const [linha] = await banco.sql<{ deleted_at: Date | null }[]>`
        SELECT deleted_at FROM transactions WHERE identity_key = 't4'`;
      expect(linha?.deleted_at).not.toBeNull();
      const depois = await f.transacoes({ conta: contaB });
      expect(depois.linhas).toEqual([]);
      expect(depois.gastosFiltroTexto).toBe('R$ 0,00');
      expect((await f.transacoes({})).linhas.map((l) => l.id)).not.toContain(ids.t4);
      // Excluída não é recategorizada nem excluída outra vez.
      expect(await f.excluirTransacao({ transacaoId: ids.t4! })).toMatchObject({ ok: false });
      expect(
        await f.recategorizar({ transacaoId: ids.t4!, categoriaId: mercado, alcance: 'so_esta' }),
      ).toMatchObject({ ok: false });
    });
  },
);
