import { describe, expect, it } from 'vitest';
import {
  excluirTransacaoLogica,
  listarTransacoes,
  recategorizarTransacao,
  type CategoriaSimples,
  type RegraEstabelecimento,
  type RepositorioTransacoes,
  type TransacaoArmazenada,
} from '../../src/application/transacoes';
import { cents } from '../../src/domain/money';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CAT_MERCADO = uuid(901);
const CAT_LAZER = uuid(902);
const CAT_OUTROS = uuid(903);
const CATEGORIAS: CategoriaSimples[] = [
  { id: CAT_LAZER, nome: 'Lazer' },
  { id: CAT_MERCADO, nome: 'Mercado' },
  { id: CAT_OUTROS, nome: 'Outros' },
];
const NOME_CAT = new Map(CATEGORIAS.map((c) => [c.id, c.nome]));

const CONTAS = [
  { id: 'conta-a', nome: 'Conta A' },
  { id: 'conta-b', nome: 'Conta B' },
];
const ID_CONTA = new Map(CONTAS.map((c) => [c.nome, c.id]));

interface Linha extends TransacaoArmazenada {
  excluida?: boolean;
}

function tx(n: number, parcial: Partial<Linha> = {}): Linha {
  const contaNome = parcial.contaNome ?? 'Conta A';
  return {
    id: uuid(n),
    data: '2026-10-10',
    descricao: `Compra ${n}`,
    valor: cents(-1000),
    tipo: 'expense',
    contaId: ID_CONTA.get(contaNome) ?? 'conta-x',
    contaNome,
    categoriaId: CAT_OUTROS,
    categoriaNome: 'Outros',
    transferenciaCasada: false,
    categoriaManual: false,
    ...parcial,
  };
}

function repoFalso(linhas: Linha[]) {
  const regras: RegraEstabelecimento[] = [];
  const vivas = () => linhas.filter((l) => l.excluida !== true);
  const repo: RepositorioTransacoes = {
    listarContas: () => Promise.resolve(CONTAS),
    listarCategorias: () => Promise.resolve(CATEGORIAS),
    listarPeriodo: (de, ate) =>
      Promise.resolve(vivas().filter((l) => l.data >= de && l.data <= ate)),
    listarTodas: () => Promise.resolve(vivas()),
    obter: (id) => Promise.resolve(vivas().find((l) => l.id === id)),
    definirCategoria: (id, categoriaId, manual) => {
      const l = linhas.find((x) => x.id === id);
      if (l) {
        l.categoriaId = categoriaId;
        l.categoriaNome = NOME_CAT.get(categoriaId) ?? '';
        l.categoriaManual = manual;
      }
      return Promise.resolve();
    },
    salvarRegra: (padrao, categoriaId) => {
      const ex = regras.find((r) => r.padrao === padrao);
      if (ex) {
        ex.categoriaId = categoriaId;
        return Promise.resolve(ex);
      }
      const nova = { id: `regra-${regras.length + 1}`, padrao, categoriaId };
      regras.push(nova);
      return Promise.resolve(nova);
    },
    listarRegras: () => Promise.resolve(regras),
    excluir: (id) => {
      const l = vivas().find((x) => x.id === id);
      if (!l) return Promise.resolve(false);
      l.excluida = true;
      return Promise.resolve(true);
    },
    emTransacao: (fn) => fn(repo),
  };
  return { repo, regras };
}

const HOJE = '2026-10-20';

describe('listarTransacoes', () => {
  const linhas = () => [
    tx(1, { descricao: 'Padaria Pão Quente', categoriaId: CAT_MERCADO, categoriaNome: 'Mercado' }),
    tx(2, { descricao: 'Cinema', contaNome: 'Conta B', valor: cents(-5000) }),
    tx(3, { descricao: 'Salário', tipo: 'income', valor: cents(300000) }),
    tx(4, { descricao: 'Aplicação', tipo: 'investment', valor: cents(-20000) }),
    tx(5, { descricao: 'Fatura', tipo: 'credit_card_payment', valor: cents(-70000) }),
    tx(6, { descricao: 'Mês passado', data: '2026-09-30' }),
    tx(7, { descricao: 'Excluída', excluida: true }),
  ];

  it('mostra só o mês, sem excluídas, com valor formatado e total sem fora dos gastos', async () => {
    const { repo } = repoFalso(linhas());
    const vm = await listarTransacoes({ repositorio: repo, hoje: HOJE }, {});
    expect(vm.mesTitulo).toBe('Outubro de 2026');
    expect(vm.linhas.map((l) => l.descricao)).toEqual([
      'Padaria Pão Quente',
      'Cinema',
      'Salário',
      'Aplicação',
      'Fatura',
    ]);
    expect(vm.contagemTexto).toBe('5 lançamentos');
    // 10,00 + 50,00; salário, caixinha e fatura ficam de fora.
    expect(vm.gastosFiltroTexto).toBe('−R$ 60,00');
    const salario = vm.linhas.find((l) => l.descricao === 'Salário');
    expect(salario).toMatchObject({ valorFormatado: '+R$ 3.000,00', tipo: 'receita' });
    expect(vm.linhas.find((l) => l.descricao === 'Cinema')).toMatchObject({
      valorFormatado: '−R$ 50,00',
      tipo: 'despesa',
      dataCurta: '10 out',
      podeExcluir: true,
    });
    expect(vm.linhas.find((l) => l.descricao === 'Aplicação')?.tipo).toBe('fora_dos_gastos');
    expect(vm.linhas.find((l) => l.descricao === 'Fatura')?.tipo).toBe('fora_dos_gastos');
    expect(vm.opcoesConta).toEqual([
      { valor: 'conta-a', rotulo: 'Conta A' },
      { valor: 'conta-b', rotulo: 'Conta B' },
    ]);
    expect(vm.opcoesCategoria.map((o) => o.rotulo)).toEqual(['Lazer', 'Mercado', 'Outros']);
    expect(vm.categoriasEditaveis).toContainEqual({ valor: CAT_MERCADO, rotulo: 'Mercado' });
    expect(vm.mesAnterior).toBe('2026-09');
    expect(vm.mesSeguinte).toBeUndefined();
  });

  it('filtra por mês (e oferece o seguinte quando já passou)', async () => {
    const { repo } = repoFalso(linhas());
    const vm = await listarTransacoes({ repositorio: repo, hoje: HOJE }, { mes: '2026-09' });
    expect(vm.mesTitulo).toBe('Setembro de 2026');
    expect(vm.linhas.map((l) => l.descricao)).toEqual(['Mês passado']);
    expect(vm.mesSeguinte).toBe('2026-10');
    expect(vm.mesAnterior).toBe('2026-08');
  });

  it('mês inválido cai no mês atual', async () => {
    const { repo } = repoFalso(linhas());
    const vm = await listarTransacoes({ repositorio: repo, hoje: HOJE }, { mes: '2026-13' });
    expect(vm.mesTitulo).toBe('Outubro de 2026');
  });

  it('filtra por conta, por categoria e por busca (sem acento e sem caixa)', async () => {
    const { repo } = repoFalso(linhas());
    const deps = { repositorio: repo, hoje: HOJE };
    const porConta = await listarTransacoes(deps, { conta: 'conta-b' });
    expect(porConta.linhas.map((l) => l.descricao)).toEqual(['Cinema']);
    expect(porConta.filtroConta).toBe('conta-b');
    expect(porConta.contagemTexto).toBe('1 lançamento');
    expect(porConta.gastosFiltroTexto).toBe('−R$ 50,00');

    const porCategoria = await listarTransacoes(deps, { categoria: CAT_MERCADO });
    expect(porCategoria.linhas.map((l) => l.descricao)).toEqual(['Padaria Pão Quente']);

    const porBusca = await listarTransacoes(deps, { busca: 'PAO quente' });
    expect(porBusca.linhas.map((l) => l.descricao)).toEqual(['Padaria Pão Quente']);
    expect(porBusca.filtroBusca).toBe('PAO quente');

    const combinado = await listarTransacoes(deps, { conta: 'conta-b', categoria: CAT_MERCADO });
    expect(combinado.linhas).toEqual([]);
    expect(combinado.gastosFiltroTexto).toBe('R$ 0,00');
    expect(combinado.contagemTexto).toBe('0 lançamentos');
  });

  it('conta ou categoria desconhecidas viram "sem filtro"', async () => {
    const { repo } = repoFalso(linhas());
    const vm = await listarTransacoes(
      { repositorio: repo, hoje: HOJE },
      { conta: 'Inexistente', categoria: 'Nada' },
    );
    expect(vm.filtroConta).toBeUndefined();
    expect(vm.filtroCategoria).toBeUndefined();
    expect(vm.linhas).toHaveLength(5);
  });

  it('transferência casada não conta como gasto', async () => {
    const { repo } = repoFalso([
      tx(1, { tipo: 'transfer', valor: cents(-9000), transferenciaCasada: true }),
      tx(2, { valor: cents(-1234) }),
    ]);
    const vm = await listarTransacoes({ repositorio: repo, hoje: HOJE }, {});
    expect(vm.gastosFiltroTexto).toBe('−R$ 12,34');
  });
});

describe('recategorizarTransacao', () => {
  const dados = () => [
    tx(1, { descricao: 'PADARIA CENTRAL', estabelecimento: 'Padaria Central' }),
    tx(2, {
      descricao: 'PADARIA CENTRAL 2',
      estabelecimento: 'Padaria Central',
      data: '2026-09-02',
    }),
    tx(3, { descricao: 'Padaria Central filial', categoriaManual: true }),
    tx(4, { descricao: 'Outro lugar' }),
    tx(5, { descricao: 'Padaria Central velha', excluida: true }),
    tx(6, { descricao: 'Pagto Padaria Central', tipo: 'investment' }),
  ];
  const entrada = (n: number, alcance: 'so_esta' | 'sempre_estabelecimento') => ({
    transacaoId: uuid(n),
    categoriaId: CAT_MERCADO,
    alcance,
  });

  it('"só esta" muda apenas a transação e marca como manual, sem criar regra', async () => {
    const f = repoFalso(dados());
    const r = await recategorizarTransacao(
      { repositorio: f.repo, hoje: HOJE },
      entrada(1, 'so_esta'),
    );
    expect(r.ok).toBe(true);
    const todas = await f.repo.listarTodas();
    expect(todas.find((l) => l.id === uuid(1))).toMatchObject({
      categoriaId: CAT_MERCADO,
      categoriaManual: true,
    });
    expect(todas.find((l) => l.id === uuid(2))?.categoriaId).toBe(CAT_OUTROS);
    expect(f.regras).toHaveLength(0);
  });

  it('"sempre este estabelecimento" cria a regra e reaplica nas do mesmo estabelecimento', async () => {
    const f = repoFalso(dados());
    const r = await recategorizarTransacao(
      { repositorio: f.repo, hoje: HOJE },
      entrada(1, 'sempre_estabelecimento'),
    );
    expect(r).toMatchObject({ ok: true });
    expect(f.regras).toEqual([
      { id: 'regra-1', padrao: 'padaria central', categoriaId: CAT_MERCADO },
    ]);
    const todas = await f.repo.listarTodas();
    const cat = (n: number) => todas.find((l) => l.id === uuid(n))?.categoriaId;
    expect(cat(1)).toBe(CAT_MERCADO);
    expect(cat(2)).toBe(CAT_MERCADO); // mesmo estabelecimento, outro mês
    expect(cat(3)).toBe(CAT_OUTROS); // escolhida à mão antes: preservada
    expect(cat(4)).toBe(CAT_OUTROS); // outro estabelecimento
    expect(cat(6)).toBe(CAT_OUTROS); // caixinha nunca é recategorizada por regra
    if (r.ok) expect(r.mensagem).toContain('mais 1');
  });

  it('repetir a regra para o mesmo padrão atualiza em vez de duplicar', async () => {
    const f = repoFalso(dados());
    const deps = { repositorio: f.repo, hoje: HOJE };
    await recategorizarTransacao(deps, entrada(1, 'sempre_estabelecimento'));
    await recategorizarTransacao(deps, {
      transacaoId: uuid(1),
      categoriaId: CAT_LAZER,
      alcance: 'sempre_estabelecimento',
    });
    expect(f.regras).toHaveLength(1);
    expect(f.regras[0]?.categoriaId).toBe(CAT_LAZER);
    const todas = await f.repo.listarTodas();
    expect(todas.find((l) => l.id === uuid(2))?.categoriaId).toBe(CAT_LAZER);
  });

  it('sem estabelecimento, usa a descrição como padrão', async () => {
    const f = repoFalso([tx(1, { descricao: 'Café do Zé' }), tx(2, { descricao: 'CAFE DO ZE' })]);
    await recategorizarTransacao(
      { repositorio: f.repo, hoje: HOJE },
      entrada(1, 'sempre_estabelecimento'),
    );
    expect(f.regras[0]?.padrao).toBe('cafe do ze');
    expect((await f.repo.listarTodas()).find((l) => l.id === uuid(2))?.categoriaId).toBe(
      CAT_MERCADO,
    );
  });

  it('erros viram resultado com mensagem, sem alterar nada', async () => {
    const f = repoFalso(dados());
    const deps = { repositorio: f.repo, hoje: HOJE };
    const naoAchou = await recategorizarTransacao(deps, { ...entrada(99, 'so_esta') });
    expect(naoAchou).toMatchObject({ ok: false });
    const excluida = await recategorizarTransacao(deps, entrada(5, 'so_esta'));
    expect(excluida).toMatchObject({ ok: false });
    const catRuim = await recategorizarTransacao(deps, {
      ...entrada(1, 'so_esta'),
      categoriaId: uuid(777),
    });
    expect(catRuim).toEqual({
      ok: false,
      mensagem: 'Escolha uma categoria da lista.',
      campos: { categoriaId: 'Categoria não encontrada.' },
    });
    const idRuim = await recategorizarTransacao(deps, {
      ...entrada(1, 'so_esta'),
      transacaoId: 'x',
    });
    expect(idRuim).toMatchObject({ ok: false });
    const alcanceRuim = await recategorizarTransacao(deps, {
      ...entrada(1, 'so_esta'),
      alcance: 'tudo' as 'so_esta',
    });
    expect(alcanceRuim).toMatchObject({ ok: false });
    expect(f.regras).toHaveLength(0);
    expect((await f.repo.listarTodas()).every((l) => l.categoriaId === CAT_OUTROS)).toBe(true);
  });
});

describe('excluirTransacaoLogica', () => {
  it('exclui e a transação some da lista e do total', async () => {
    const f = repoFalso([tx(1, { valor: cents(-1000) }), tx(2, { valor: cents(-2500) })]);
    const deps = { repositorio: f.repo, hoje: HOJE };
    expect((await listarTransacoes(deps, {})).gastosFiltroTexto).toBe('−R$ 35,00');
    const r = await excluirTransacaoLogica(deps, { transacaoId: uuid(1) });
    expect(r).toMatchObject({ ok: true });
    const vm = await listarTransacoes(deps, {});
    expect(vm.linhas.map((l) => l.id)).toEqual([uuid(2)]);
    expect(vm.gastosFiltroTexto).toBe('−R$ 25,00');
  });

  it('excluir de novo, id desconhecido ou inválido devolve erro de negócio', async () => {
    const f = repoFalso([tx(1)]);
    const deps = { repositorio: f.repo, hoje: HOJE };
    await excluirTransacaoLogica(deps, { transacaoId: uuid(1) });
    expect(await excluirTransacaoLogica(deps, { transacaoId: uuid(1) })).toMatchObject({
      ok: false,
    });
    expect(await excluirTransacaoLogica(deps, { transacaoId: uuid(50) })).toMatchObject({
      ok: false,
    });
    expect(await excluirTransacaoLogica(deps, { transacaoId: 'abc' })).toMatchObject({ ok: false });
  });
});
