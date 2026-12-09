// QA da A26 contra Postgres de verdade: concorrência, atomicidade, isolamento entre usuários,
// bordas de data e de valor. Dados sintéticos. Só roda com DATABASE_URL_TEST (descartável).
import { drizzle } from 'drizzle-orm/postgres-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarFonteReal } from '../../src/infrastructure/fonte-real';
import { criarRepositorioTransacoes } from '../../src/infrastructure/database/repositorio-transacoes';
import {
  contar,
  criarBancoTeste,
  EMAIL_DONO,
  MENSAGEM_SKIP,
  URL_TESTE,
  type BancoTeste,
} from '../integration/banco';

describe.skipIf(!URL_TESTE)(
  `QA A26 (Postgres): ${URL_TESTE ? 'concorrência, atomicidade, isolamento' : MENSAGEM_SKIP}`,
  () => {
    let banco: BancoTeste;
    let userId: string;
    let outroId: string;
    let contaId: string;
    let mercado: string;
    let lazer: string;
    let outros: string;
    let contador = 0;

    const fonte = (agora = '2026-10-20T15:00:00Z') =>
      criarFonteReal({
        repositorioTransacoes: () =>
          criarRepositorioTransacoes(drizzle(banco.conectar(undefined, 4)), EMAIL_DONO),
        agora: () => new Date(agora),
      });

    async function inserir(
      data: string,
      descricao: string,
      valor: number,
      extras: {
        estabelecimento?: string;
        tipo?: string;
        categoria?: string;
        usuario?: string;
      } = {},
    ): Promise<string> {
      contador += 1;
      const [r] = await banco.sql<{ id: string }[]>`
        INSERT INTO transactions
          (user_id, account_id, identity_key, source, date, description, merchant_name, amount, type, category_id)
        VALUES (${extras.usuario ?? userId}, ${contaId}, ${`qa-a26-${contador}`}, 'manual', ${data},
                ${descricao}, ${extras.estabelecimento ?? null}, ${valor}, ${extras.tipo ?? 'expense'},
                ${extras.categoria ?? outros})
        RETURNING id`;
      return r!.id;
    }

    beforeAll(async () => {
      banco = await criarBancoTeste();
      const [u] = await banco.sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES (${EMAIL_DONO}) RETURNING id`;
      userId = u!.id;
      const [o] = await banco.sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES ('outra-pessoa@exemplo.test') RETURNING id`;
      outroId = o!.id;
      const [c] = await banco.sql<{ id: string }[]>`
        INSERT INTO accounts (user_id, name, type) VALUES (${userId}, 'Conta QA', 'checking') RETURNING id`;
      contaId = c!.id;
      const cats = await banco.sql<{ id: string; nome: string }[]>`
        INSERT INTO categories (user_id, name) VALUES
          (${userId}, 'Mercado'), (${userId}, 'Lazer'), (${userId}, 'Outros')
        RETURNING id, name AS nome`;
      mercado = cats.find((c) => c.nome === 'Mercado')!.id;
      lazer = cats.find((c) => c.nome === 'Lazer')!.id;
      outros = cats.find((c) => c.nome === 'Outros')!.id;
    }, 60_000);

    afterAll(async () => {
      await banco?.encerrar();
    });

    it('bordas de data: 29/02 de 2028 entra em fevereiro; 01/03 não; 31/12 não vaza para janeiro', async () => {
      const dataIds = {
        bissexto: await inserir('2028-02-29', 'Bissexto QA', -100, {
          estabelecimento: 'Bissexto QA',
        }),
        primeiro: await inserir('2028-02-01', 'Primeiro QA', -200),
        marco: await inserir('2028-03-01', 'Março QA', -300),
        fimDez: await inserir('2026-12-31', 'Fim de ano QA', -400),
        anoNovo: await inserir('2027-01-01', 'Ano novo QA', -500),
      };
      const fev = await fonte('2028-02-15T12:00:00Z').transacoes({ mes: '2028-02' });
      expect(fev.linhas.map((l) => l.id).sort()).toEqual(
        [dataIds.bissexto, dataIds.primeiro].sort(),
      );
      const dez = await fonte().transacoes({ mes: '2026-12' });
      expect(dez.linhas.map((l) => l.id)).toEqual([dataIds.fimDez]);
    });

    it('valores grandes e sinal sobrevivem ao bigint do banco', async () => {
      await inserir('2026-11-03', 'Grande saída QA', -123456789012);
      await inserir('2026-11-04', 'Grande entrada QA', 98765432109, { tipo: 'income' });
      const vm = await fonte('2026-11-20T12:00:00Z').transacoes({ mes: '2026-11' });
      const porDesc = new Map(vm.linhas.map((l) => [l.descricao, l.valorFormatado]));
      expect(porDesc.get('Grande saída QA')).toBe('−R$ 1.234.567.890,12');
      expect(porDesc.get('Grande entrada QA')).toBe('+R$ 987.654.321,09');
      // Total de gastos: só a saída (a entrada é receita).
      expect(vm.gastosFiltroTexto).toBe('R$ 1.234.567.890,12');
    });

    it('excluir a mesma transação em duas chamadas simultâneas: só uma vence', async () => {
      const id = await inserir('2026-10-05', 'Concorrência excluir QA', -700);
      const f = fonte();
      const [a, b] = await Promise.all([
        f.excluirTransacao({ transacaoId: id }),
        f.excluirTransacao({ transacaoId: id }),
      ]);
      expect([a.ok, b.ok].sort()).toEqual([false, true]);
      const [linha] = await banco.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM transactions WHERE id = ${id} AND deleted_at IS NOT NULL`;
      expect(linha?.n).toBe(1);
    });

    it('duas recategorizações "sempre" em sequência para o mesmo padrão: uma regra só, e a segunda vence', async () => {
      const nome = 'Sequencia QA';
      const a = await inserir('2026-09-10', `${nome} A`, -100, { estabelecimento: nome });
      const b = await inserir('2026-09-11', `${nome} B`, -200, { estabelecimento: nome });
      const f = fonte();
      await f.recategorizar({
        transacaoId: a,
        categoriaId: mercado,
        alcance: 'sempre_estabelecimento',
      });
      const r2 = await f.recategorizar({
        transacaoId: b,
        categoriaId: lazer,
        alcance: 'sempre_estabelecimento',
      });
      expect(r2).toMatchObject({ ok: true });
      const n = await contar(
        banco.sql,
        `SELECT id FROM merchant_rules WHERE merchant_pattern = 'sequencia qa' AND user_id = '${userId}'`,
      );
      expect(n).toBe(1);
      const cats = await banco.sql<{ id: string; category_id: string }[]>`
        SELECT id, category_id FROM transactions WHERE id IN (${a}, ${b}) ORDER BY id`;
      expect(cats.map((c) => c.category_id)).toEqual([lazer, lazer]);
    });

    // BUG (QA A26, gravidade média; duplicata na 1ª execução, rodada 4 de 5; deadlock em 4 de 8
    // rodadas numa depuração, o que o torna não determinístico): duas recategorizações "sempre" SIMULTÂNEAS com o mesmo estabelecimento causam
    // (a) deadlock: cada uma trava a própria transação e depois tenta atualizar a outra, que a
    // outra já travou; uma delas volta com erro genérico e nada é gravado; e (b) duplicata em
    // merchant_rules: a tabela não tem UNIQUE (user_id, merchant_pattern) e salvarRegra faz
    // select-depois-insert sem trava. it.fails: passa enquanto o bug existir.
    it.fails(
      'duas regras "sempre" simultâneas no mesmo padrão: as duas dão ok e nasce uma regra só (BUG)',
      async () => {
        for (let rodada = 1; rodada <= 5; rodada += 1) {
          const nome = `Concorrente ${rodada} QA`;
          const a = await inserir('2026-09-10', `${nome} A`, -100, { estabelecimento: nome });
          const b = await inserir('2026-09-11', `${nome} B`, -200, { estabelecimento: nome });
          const f = fonte();
          const [r1, r2] = await Promise.all([
            f.recategorizar({
              transacaoId: a,
              categoriaId: mercado,
              alcance: 'sempre_estabelecimento',
            }),
            f.recategorizar({
              transacaoId: b,
              categoriaId: lazer,
              alcance: 'sempre_estabelecimento',
            }),
          ]);
          expect(r1.ok && r2.ok, `rodada ${rodada}`).toBe(true);
          const padrao = nome.toLowerCase();
          const n = await contar(
            banco.sql,
            `SELECT id FROM merchant_rules WHERE merchant_pattern = '${padrao}' AND user_id = '${userId}'`,
          );
          expect(n, `rodada ${rodada}`).toBe(1);
        }
      },
    );

    it('atomicidade: se a reaplicação falha no meio, a regra e a troca da transação escolhida são desfeitas', async () => {
      await banco.sql.unsafe(`
        CREATE OR REPLACE FUNCTION qa_a26_falha() RETURNS trigger AS $$
        BEGIN
          IF NEW.description = 'Falha Sintética QA' THEN
            RAISE EXCEPTION 'falha de teste QA';
          END IF;
          RETURN NEW;
        END $$ LANGUAGE plpgsql;
        CREATE TRIGGER qa_a26_falha BEFORE UPDATE ON transactions
          FOR EACH ROW EXECUTE FUNCTION qa_a26_falha();`);
      try {
        const alvo = await inserir('2026-08-02', 'Atômica QA', -500, {
          estabelecimento: 'Atomica QA',
        });
        await inserir('2026-08-03', 'Falha Sintética QA', -600, { estabelecimento: 'Atomica QA' });
        const r = await fonte().recategorizar({
          transacaoId: alvo,
          categoriaId: mercado,
          alcance: 'sempre_estabelecimento',
        });
        expect(r.ok).toBe(false);
        const [t] = await banco.sql<{ category_id: string }[]>`
          SELECT category_id FROM transactions WHERE id = ${alvo}`;
        expect(t?.category_id).toBe(outros);
        const n = await contar(
          banco.sql,
          `SELECT id FROM merchant_rules WHERE merchant_pattern = 'atomica qa' AND user_id = '${userId}'`,
        );
        expect(n).toBe(0);
      } finally {
        await banco.sql.unsafe(
          'DROP TRIGGER IF EXISTS qa_a26_falha ON transactions; DROP FUNCTION IF EXISTS qa_a26_falha();',
        );
      }
    });

    it('regra de outra pessoa com o mesmo padrão não muda as transações do dono', async () => {
      const outraCat = await banco.sql<{ id: string }[]>`
        INSERT INTO categories (user_id, name) VALUES (${outroId}, 'Lazer alheio QA') RETURNING id`;
      await banco.sql`
        INSERT INTO merchant_rules (user_id, merchant_pattern, category_id)
        VALUES (${outroId}, 'isolamento qa', ${outraCat[0]!.id})`;
      const minha = await inserir('2026-07-01', 'Isolamento QA compra', -900);
      const vm = await fonte('2026-07-10T12:00:00Z').transacoes({ mes: '2026-07' });
      const linha = vm.linhas.find((l) => l.id === minha);
      expect(linha?.categoria).toBe('Outros');
      // Recategorizar "sempre" com o mesmo padrão cria a regra do dono, sem tocar na da outra pessoa.
      await fonte('2026-07-10T12:00:00Z').recategorizar({
        transacaoId: minha,
        categoriaId: mercado,
        alcance: 'sempre_estabelecimento',
      });
      const [alheia] = await banco.sql<{ category_id: string }[]>`
        SELECT category_id FROM merchant_rules WHERE user_id = ${outroId} AND merchant_pattern = 'isolamento qa'`;
      expect(alheia?.category_id).toBe(outraCat[0]!.id);
    });

    it('transação de outra pessoa não aparece na lista nem pode ser recategorizada ou excluída', async () => {
      const alheia = await inserir('2026-06-15', 'Alheia QA', -1234, { usuario: outroId });
      const f = fonte('2026-06-20T12:00:00Z');
      const vm = await f.transacoes({ mes: '2026-06' });
      expect(vm.linhas.map((l) => l.id)).not.toContain(alheia);
      expect(
        await f.recategorizar({ transacaoId: alheia, categoriaId: mercado, alcance: 'so_esta' }),
      ).toMatchObject({ ok: false });
      expect(await f.excluirTransacao({ transacaoId: alheia })).toMatchObject({ ok: false });
      const [linha] = await banco.sql<{ deleted_at: Date | null }[]>`
        SELECT deleted_at FROM transactions WHERE id = ${alheia}`;
      expect(linha?.deleted_at).toBeNull();
    });
  },
);
