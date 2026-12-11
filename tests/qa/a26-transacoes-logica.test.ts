// QA da A26 (QA independente): lista, recategorizar e exclusão lógica, com repositório falso.
// Dados sintéticos. Bugs reais ficam como `it.fails` com comentário (ver o relatório do QA).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  excluirTransacaoLogica,
  listarTransacoes,
  recategorizarTransacao,
  type CategoriaSimples,
  type DependenciasTransacoes,
  type RegraEstabelecimento,
  type RepositorioTransacoes,
  type TransacaoArmazenada,
} from '../../src/application/transacoes';
import { cents } from '../../src/domain/money';
import { criarMetodosTransacoes } from '../../src/infrastructure/fonte-transacoes';
import { criarFonteReal, hojeSaoPaulo } from '../../src/infrastructure/fonte-real';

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
    data: '2026-03-10',
    descricao: `Compra sintética ${n}`,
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

/** Repositório falso fiel ao contrato da porta; registra cada escrita para conferir efeitos. */
function repoFalso(linhas: Linha[], regrasIniciais: RegraEstabelecimento[] = []) {
  const regras: RegraEstabelecimento[] = [...regrasIniciais];
  const escritas = {
    definirCategoria: [] as [string, string, boolean][],
    excluir: [] as string[],
    periodo: [] as [string, string][],
  };
  const vivas = () => linhas.filter((l) => l.excluida !== true);
  const repo: RepositorioTransacoes = {
    listarContas: () => Promise.resolve(CONTAS),
    listarCategorias: () => Promise.resolve(CATEGORIAS),
    listarPeriodo: (de, ate) => {
      escritas.periodo.push([de, ate]);
      return Promise.resolve(vivas().filter((l) => l.data >= de && l.data <= ate));
    },
    listarTodas: () => Promise.resolve(vivas()),
    obter: (id) => Promise.resolve(vivas().find((l) => l.id === id)),
    definirCategoria: (id, categoriaId, manual) => {
      escritas.definirCategoria.push([id, categoriaId, manual]);
      const l = linhas.find((x) => x.id === id);
      if (l) {
        l.categoriaId = categoriaId;
        l.categoriaNome = NOME_CAT.get(categoriaId) ?? '';
        l.categoriaManual = manual;
      }
      return Promise.resolve();
    },
    salvarRegra: (padrao, categoriaId) => {
      const existente = regras.find((r) => r.padrao === padrao);
      if (existente) {
        existente.categoriaId = categoriaId;
        return Promise.resolve(existente);
      }
      const nova = { id: uuid(5000 + regras.length), padrao, categoriaId };
      regras.push(nova);
      return Promise.resolve(nova);
    },
    listarRegras: () => Promise.resolve([...regras]),
    excluir: (id) => {
      escritas.excluir.push(id);
      const l = linhas.find((x) => x.id === id && x.excluida !== true);
      if (!l) return Promise.resolve(false);
      l.excluida = true;
      return Promise.resolve(true);
    },
    emTransacao: <T>(fn: (r: RepositorioTransacoes) => Promise<T>) => fn(repo),
  };
  return { repo, linhas, regras, escritas };
}

function deps(repo: RepositorioTransacoes, hoje = '2026-03-15'): DependenciasTransacoes {
  return { repositorio: repo, hoje };
}

const SEM_ESCRITAS = (escritas: ReturnType<typeof repoFalso>['escritas']) =>
  expect(escritas.definirCategoria).toEqual([]);

describe('QA A26: mês, virada e fuso', () => {
  it.each([
    ['2026-01', '2026-01-31'],
    ['2026-02', '2026-02-28'],
    ['2026-04', '2026-04-30'],
    ['2026-12', '2026-12-31'],
    ['2024-02', '2024-02-29'],
    ['2028-02', '2028-02-29'],
    ['2000-02', '2000-02-29'],
    ['2100-02', '2100-02-28'],
  ])('filtro do mês %s vai de dia 1 a %s', async (mes, ultimo) => {
    const { repo, escritas } = repoFalso([]);
    await listarTransacoes(deps(repo), { mes });
    expect(escritas.periodo).toEqual([[`${mes}-01`, ultimo]]);
  });

  it('transação do dia 1 entra no mês e a do último dia também; a do dia seguinte fica de fora', async () => {
    const linhas = [
      tx(1, { data: '2026-02-28', descricao: 'Último de fevereiro' }),
      tx(2, { data: '2026-03-01', descricao: 'Primeiro de março' }),
      tx(3, { data: '2026-03-31', descricao: 'Último de março' }),
      tx(4, { data: '2026-04-01', descricao: 'Primeiro de abril' }),
    ];
    const { repo } = repoFalso(linhas);
    const mar = await listarTransacoes(deps(repo), { mes: '2026-03' });
    expect(mar.linhas.map((l) => l.descricao).sort()).toEqual([
      'Primeiro de março',
      'Último de março',
    ]);
    const fev = await listarTransacoes(deps(repo), { mes: '2026-02' });
    expect(fev.linhas.map((l) => l.descricao)).toEqual(['Último de fevereiro']);
  });

  it('29 de fevereiro existe em 2028 e não existe em 2026', async () => {
    const { repo } = repoFalso([tx(1, { data: '2028-02-29', descricao: 'Bissexto' })]);
    const vm = await listarTransacoes(deps(repo), { mes: '2028-02' });
    expect(vm.linhas).toHaveLength(1);
    const outro = await listarTransacoes(deps(repo), { mes: '2028-03' });
    expect(outro.linhas).toHaveLength(0);
  });

  it.each([
    '2026-13',
    '2026-00',
    '2026-1',
    '26-01',
    '2026-01-01',
    '2026-1A',
    ' 2026-01',
    '2026-01 ',
    '',
    'x',
  ])('mês inválido %j cai no mês atual (março de 2026, hoje 15/03)', async (mes) => {
    const { repo, escritas } = repoFalso([]);
    const vm = await listarTransacoes(deps(repo), { mes });
    expect(escritas.periodo).toEqual([['2026-03-01', '2026-03-31']]);
    expect(vm.mesTitulo).toBe('Março de 2026');
  });

  it('mês com tipo não-texto cai no mês atual (sem lançar)', async () => {
    const { repo, escritas } = repoFalso([]);
    const vm = await listarTransacoes(deps(repo), { mes: 202601 as unknown as string });
    expect(escritas.periodo).toEqual([['2026-03-01', '2026-03-31']]);
    expect(vm.mesTitulo).toBe('Março de 2026');
  });

  it('sem mês, usa o mês de hoje; no dia 1 e no último dia também', async () => {
    for (const hoje of ['2026-03-01', '2026-03-31']) {
      const { repo, escritas } = repoFalso([]);
      await listarTransacoes(deps(repo, hoje), {});
      expect(escritas.periodo).toEqual([['2026-03-01', '2026-03-31']]);
    }
  });

  it('virada de ano nos links: janeiro aponta para dezembro do ano anterior', async () => {
    const { repo } = repoFalso([]);
    const vm = await listarTransacoes(deps(repo, '2026-01-31'), { mes: '2026-01' });
    expect(vm.mesAnterior).toBe('2025-12');
    expect(vm.mesSeguinte).toBeUndefined();
  });

  it('mesSeguinte não aponta para mês futuro (hoje 09/12/2026)', async () => {
    const { repo } = repoFalso([]);
    const dez = await listarTransacoes(deps(repo, '2026-12-09'), { mes: '2026-12' });
    expect(dez.mesSeguinte).toBeUndefined();
    const nov = await listarTransacoes(deps(repo, '2026-12-09'), { mes: '2026-11' });
    expect(nov.mesSeguinte).toBe('2026-12');
    const futuro = await listarTransacoes(deps(repo, '2026-12-09'), { mes: '2027-06' });
    expect(futuro.mesSeguinte).toBeUndefined();
    expect(futuro.mesAnterior).toBe('2027-05');
  });

  it('a 1 de março em São Paulo ainda é fevereiro (UTC já é março); a 0h de março em SP é março', () => {
    expect(hojeSaoPaulo(new Date('2026-03-01T02:59:59Z'))).toBe('2026-02-28');
    expect(hojeSaoPaulo(new Date('2026-03-01T03:00:00Z'))).toBe('2026-03-01');
    expect(hojeSaoPaulo(new Date('2027-01-01T02:30:00Z'))).toBe('2026-12-31');
    expect(hojeSaoPaulo(new Date('2028-02-29T23:59:59-03:00'))).toBe('2028-02-29');
    expect(hojeSaoPaulo(new Date('2028-03-01T02:59:59Z'))).toBe('2028-02-29');
  });

  it('fonte real: o mês padrão segue o fuso de São Paulo na virada', async () => {
    const { repo } = repoFalso([]);
    const fonte = criarFonteReal({
      repositorioTransacoes: () => repo,
      agora: () => new Date('2026-03-01T02:30:00Z'),
    });
    const vm = await fonte.transacoes({});
    expect(vm.mesTitulo).toBe('Fevereiro de 2026');
  });
});

describe('QA A26: busca', () => {
  const linhas = () => [
    tx(1, { descricao: 'Padaria São João', estabelecimento: undefined }),
    tx(2, { descricao: 'PGTO 4421 XPTO', estabelecimento: 'Livraria Sol' }),
    tx(3, { descricao: 'Café Bom Dia' }),
    tx(4, { descricao: 'Ação Solidária' }),
    tx(5, { descricao: 'Mercado Central.' }),
  ];

  const achar = async (busca: string) => {
    const { repo } = repoFalso(linhas());
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03', busca });
    return vm.linhas.map((l) => l.descricao);
  };

  it('ignora caixa e acento nos dois lados', async () => {
    expect(await achar('PADARIA SAO joao')).toEqual(['Padaria São João']);
    expect(await achar('padária sao')).toEqual(['Padaria São João']);
    expect(await achar('cafe')).toEqual(['Café Bom Dia']);
    expect(await achar('CAFÉ')).toEqual(['Café Bom Dia']);
    expect(await achar('acao')).toEqual(['Ação Solidária']);
  });

  it('acento na consulta em forma decomposta (NFD) também casa', async () => {
    expect(await achar('Café')).toEqual(['Café Bom Dia']);
  });

  it('busca pelo estabelecimento quando a descrição não tem o nome', async () => {
    expect(await achar('livraria')).toEqual(['PGTO 4421 XPTO']);
  });

  it('espaços repetidos e tabulação não atrapalham', async () => {
    expect(await achar('  padaria\t  sao   ')).toEqual(['Padaria São João']);
  });

  it('caracteres de regex são texto comum (sem exceção, sem curinga)', async () => {
    for (const busca of ['(', '[', '*', 'a.b', 'a+', '\\', '%', '_', '^$']) {
      expect(await achar(busca)).toEqual([]);
    }
    expect(await achar('central.')).toEqual(['Mercado Central.']);
  });

  it('busca vazia ou só de espaços lista tudo', async () => {
    expect(await achar('')).toHaveLength(5);
    expect(await achar('   ')).toHaveLength(5);
  });

  it('busca não é usada como SQL nem como nome de conta (apóstrofo, aspas, ponto e vírgula)', async () => {
    expect(await achar("' OR 1=1 --")).toEqual([]);
    expect(await achar('"; DROP TABLE transactions; --')).toEqual([]);
  });
});

describe('QA A26: filtros de conta e categoria', () => {
  it('conta e categoria desconhecidas viram "sem filtro" e não filtram', async () => {
    const linhas = [
      tx(1),
      tx(2, { contaNome: 'Conta B', categoriaId: CAT_LAZER, categoriaNome: 'Lazer' }),
    ];
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), {
      mes: '2026-03',
      conta: 'Conta Inexistente',
      categoria: 'Viagens',
    });
    expect(vm.filtroConta).toBeUndefined();
    expect(vm.filtroCategoria).toBeUndefined();
    expect(vm.linhas).toHaveLength(2);
  });

  it('id de conta com caixa diferente não casa (é comparação exata)', async () => {
    const { repo } = repoFalso([tx(1)]);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03', conta: 'CONTA-A' });
    expect(vm.filtroConta).toBeUndefined();
  });

  it('filtro de conta e de categoria combinados com a busca', async () => {
    const linhas = [
      tx(1, {
        descricao: 'Padaria A',
        contaNome: 'Conta A',
        categoriaId: CAT_MERCADO,
        categoriaNome: 'Mercado',
      }),
      tx(2, {
        descricao: 'Padaria B',
        contaNome: 'Conta B',
        categoriaId: CAT_MERCADO,
        categoriaNome: 'Mercado',
      }),
      tx(3, {
        descricao: 'Padaria C',
        contaNome: 'Conta A',
        categoriaId: CAT_LAZER,
        categoriaNome: 'Lazer',
      }),
    ];
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), {
      mes: '2026-03',
      conta: 'conta-a',
      categoria: CAT_MERCADO,
      busca: 'padaria',
    });
    expect(vm.linhas.map((l) => l.descricao)).toEqual(['Padaria A']);
    expect(vm.contagemTexto).toBe('1 lançamento');
  });

  it('transação sem categoria aparece como "Sem categoria" e com "Todas" continua na lista', async () => {
    const { repo } = repoFalso([tx(1, { categoriaId: undefined, categoriaNome: undefined })]);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    expect(vm.linhas[0]).toMatchObject({ categoria: 'Sem categoria' });
    expect(vm.linhas[0]?.categoriaId).toBeUndefined();
  });
});

describe('QA A26: total do filtro (gasto de verdade)', () => {
  it('soma só o que é gasto: fatura, caixinha, transferência casada e transferência solta ficam de fora', async () => {
    const linhas = [
      tx(1, { valor: cents(-1000), tipo: 'expense', descricao: 'Mercado' }),
      tx(2, { valor: cents(-2000), tipo: 'credit_card_purchase', descricao: 'Compra cartão' }),
      tx(3, { valor: cents(-300), tipo: 'other', descricao: 'Outro saída' }),
      tx(4, { valor: cents(500), tipo: 'refund', descricao: 'Estorno' }),
      tx(5, { valor: cents(100000), tipo: 'income', descricao: 'Salário' }),
      tx(6, { valor: cents(-500000), tipo: 'credit_card_payment', descricao: 'Pagamento fatura' }),
      tx(7, {
        valor: cents(500000),
        tipo: 'credit_card_payment',
        descricao: 'Pagamento fatura (entrada)',
      }),
      tx(8, { valor: cents(-30000), tipo: 'investment', descricao: 'Caixinha' }),
      tx(9, {
        valor: cents(-20000),
        tipo: 'transfer',
        transferenciaCasada: true,
        descricao: 'Transf casada',
      }),
      tx(10, {
        valor: cents(-7000),
        tipo: 'transfer',
        transferenciaCasada: false,
        descricao: 'Transf solta',
      }),
      tx(11, { valor: cents(-9999), tipo: 'expense', descricao: 'Excluída', excluida: true }),
    ];
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    // Em centavos: 1000 + 2000 + 300 - 500 (estorno) = 2800 = R$ 28,00
    expect(vm.gastosFiltroTexto).toBe('−R$ 28,00');
    expect(vm.contagemTexto).toBe('10 lançamentos');
  });

  it('o total respeita o filtro de conta', async () => {
    const linhas = [
      tx(1, { valor: cents(-1000), contaNome: 'Conta A' }),
      tx(2, { valor: cents(-5000), contaNome: 'Conta B' }),
    ];
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03', conta: 'conta-b' });
    expect(vm.gastosFiltroTexto).toBe('−R$ 50,00');
  });

  it('total com centavos é exato (sem erro de ponto flutuante)', async () => {
    const linhas = Array.from({ length: 10 }, (_, i) => tx(i + 1, { valor: cents(-10) }));
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    expect(vm.gastosFiltroTexto).toBe('−R$ 1,00');
  });

  it('transferência casada que é só a perna de entrada nunca vira receita nem gasto', async () => {
    const linhas = [tx(1, { valor: cents(20000), tipo: 'transfer', transferenciaCasada: true })];
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    expect(vm.gastosFiltroTexto).toBe('R$ 0,00');
    expect(vm.linhas[0]).toMatchObject({ tipo: 'fora_dos_gastos' });
  });
});

describe('QA A26: sinal e formatação do dinheiro', () => {
  it('entrada positiva e saída negativa, com sinal visível na lista', async () => {
    const linhas = [tx(1, { valor: cents(-1000) }), tx(2, { valor: cents(1000), tipo: 'income' })];
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    const porId = new Map(vm.linhas.map((l) => [l.id, l]));
    expect(porId.get(uuid(1))).toMatchObject({ tipo: 'despesa', valorFormatado: '−R$ 10,00' });
    expect(porId.get(uuid(2))).toMatchObject({ tipo: 'receita', valorFormatado: '+R$ 10,00' });
  });

  it('centavos mínimos e milhares', async () => {
    const casos: [number, string][] = [
      [-1, '−R$ 0,01'],
      [1, '+R$ 0,01'],
      [-100, '−R$ 1,00'],
      [-100000, '−R$ 1.000,00'],
      [-123456789, '−R$ 1.234.567,89'],
      [99999999999999, '+R$ 999.999.999.999,99'],
    ];
    for (const [valor, esperado] of casos) {
      const { repo } = repoFalso([tx(1, { valor: cents(valor) })]);
      const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
      expect(vm.linhas[0]?.valorFormatado).toBe(esperado);
    }
  });

  it('propriedade: o valor formatado volta ao mesmo número de centavos (semente fixa, 400 casos)', async () => {
    let semente = 20261209;
    const prox = () => {
      semente = (semente * 1103515245 + 12345) & 0x7fffffff;
      return semente;
    };
    for (let i = 0; i < 400; i += 1) {
      const magnitude = (prox() * 1000003 + prox()) % 1_000_000_000_000;
      const valor = prox() % 2 === 0 ? -magnitude : magnitude;
      const { repo } = repoFalso([tx(1, { valor: cents(valor) })]);
      const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
      const texto = vm.linhas[0]?.valorFormatado ?? '';
      const sinal = texto.startsWith('−') ? -1 : texto.startsWith('+') ? 1 : 0;
      const digitos = texto
        .replace(/^[−+]?R\$ /, '')
        .replace(/\./g, '')
        .replace(',', '');
      expect(sinal * Number(digitos)).toBe(valor);
    }
  });

  it('data curta do dia 1 e do último dia', async () => {
    const linhas = [tx(1, { data: '2026-02-01' }), tx(2, { data: '2026-02-28' })];
    const { repo } = repoFalso(linhas);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-02' });
    expect(vm.linhas.map((l) => l.dataCurta).sort()).toEqual(['1 fev', '28 fev']);
  });

  it('contagem no singular e no plural, inclusive zero', async () => {
    const vazio = await listarTransacoes(deps(repoFalso([]).repo), { mes: '2026-03' });
    expect(vazio.contagemTexto).toBe('0 lançamentos');
    expect(vazio.gastosFiltroTexto).toBe('R$ 0,00');
    const um = await listarTransacoes(deps(repoFalso([tx(1)]).repo), { mes: '2026-03' });
    expect(um.contagemTexto).toBe('1 lançamento');
  });

  it('pagamento de fatura com valor positivo fica "fora dos gastos", sem sinal de receita', async () => {
    const { repo } = repoFalso([
      tx(1, { valor: cents(50000), tipo: 'credit_card_payment', descricao: 'Pgto' }),
    ]);
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    expect(vm.linhas[0]).toMatchObject({
      tipo: 'fora_dos_gastos',
      badge: 'Pagamento de fatura, fora dos gastos',
    });
  });
});

describe('QA A26: recategorizar', () => {
  it('transação excluída não é recategorizada e nada é gravado', async () => {
    const { repo, escritas, regras } = repoFalso([tx(1, { excluida: true })]);
    const r = await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(r.ok).toBe(false);
    SEM_ESCRITAS(escritas);
    expect(regras).toEqual([]);
  });

  it('transação inexistente, categoria desconhecida, id inválido: nada é gravado', async () => {
    const { repo, escritas, regras, linhas } = repoFalso([
      tx(1, { descricao: 'Padaria X', estabelecimento: 'Padaria X' }),
    ]);
    const casos = [
      {
        transacaoId: uuid(99),
        categoriaId: CAT_MERCADO,
        alcance: 'sempre_estabelecimento' as const,
      },
      { transacaoId: uuid(1), categoriaId: uuid(777), alcance: 'sempre_estabelecimento' as const },
      { transacaoId: uuid(1), categoriaId: 'Mercado', alcance: 'so_esta' as const },
      { transacaoId: 'não-é-uuid', categoriaId: CAT_MERCADO, alcance: 'so_esta' as const },
      { transacaoId: '', categoriaId: CAT_MERCADO, alcance: 'so_esta' as const },
      { transacaoId: uuid(1), categoriaId: CAT_MERCADO, alcance: 'todas' as unknown as 'so_esta' },
      {
        transacaoId: uuid(1),
        categoriaId: CAT_MERCADO,
        alcance: undefined as unknown as 'so_esta',
      },
    ];
    for (const entrada of casos) {
      const r = await recategorizarTransacao(deps(repo), entrada);
      expect(r.ok).toBe(false);
    }
    SEM_ESCRITAS(escritas);
    expect(regras).toEqual([]);
    expect(linhas[0]?.categoriaId).toBe(CAT_OUTROS);
  });

  it('entrada nula, indefinida ou de tipo errado não lança exceção', async () => {
    const { repo, escritas } = repoFalso([tx(1)]);
    for (const entrada of [null, undefined, 42, 'texto', []]) {
      const r = await recategorizarTransacao(deps(repo), entrada as never);
      expect(r.ok).toBe(false);
    }
    SEM_ESCRITAS(escritas);
  });

  it('"só esta" marca como manual e não cria regra', async () => {
    const { repo, linhas, regras } = repoFalso([tx(1, { descricao: 'Padaria Y' })]);
    const r = await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_LAZER,
      alcance: 'so_esta',
    });
    expect(r).toMatchObject({ ok: true });
    expect(linhas[0]).toMatchObject({ categoriaId: CAT_LAZER, categoriaManual: true });
    expect(regras).toEqual([]);
  });

  it('"sempre" grava o padrão normalizado (sem caixa, sem acento, espaços colapsados)', async () => {
    const { repo, regras } = repoFalso([tx(1, { estabelecimento: '  PADARIA   São  João ' })]);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(regras).toEqual([
      expect.objectContaining({ padrao: 'padaria sao joao', categoriaId: CAT_MERCADO }),
    ]);
  });

  it('"sempre" sem estabelecimento usa a descrição; descrição só de espaços é recusada sem gravar', async () => {
    const { repo, regras, escritas } = repoFalso([
      tx(1, { descricao: 'Farmácia Sol', estabelecimento: undefined }),
    ]);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(regras[0]?.padrao).toBe('farmacia sol');

    const sem = repoFalso([tx(2, { descricao: '   ', estabelecimento: undefined })]);
    const r = await recategorizarTransacao(deps(sem.repo), {
      transacaoId: uuid(2),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(r.ok).toBe(false);
    expect(sem.regras).toEqual([]);
    expect(escritas.definirCategoria).toHaveLength(1);
  });

  it('merchantName nulo: a regra usa a descrição e não quebra', async () => {
    const { repo, regras } = repoFalso([
      tx(1, { descricao: 'Padaria Nula', estabelecimento: undefined }),
    ]);
    const r = await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(r.ok).toBe(true);
    expect(regras[0]?.padrao).toBe('padaria nula');
  });

  // BUG (QA A26, gravidade baixa): `padraoDoEstabelecimento` usa `??`, então um merchantName ''
  // (string vazia, não nula) não cai para a descrição. Resultado: a recategorização
  // "sempre este estabelecimento" falha com "não tem estabelecimento identificável" mesmo
  // com descrição preenchida. Corrigido na correção da A26.
  it('merchantName vazio cai para a descrição, como o nulo', async () => {
    const { repo, regras } = repoFalso([
      tx(1, { descricao: 'Padaria Vazia', estabelecimento: '' }),
    ]);
    const r = await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(r.ok).toBe(true);
    expect(regras[0]?.padrao).toBe('padaria vazia');
  });

  it('"sempre" reaplica nas do mesmo estabelecimento e não toca nas de outros', async () => {
    const linhas = [
      tx(1, { descricao: 'Padaria Alfa', estabelecimento: 'Padaria Alfa' }),
      tx(2, { descricao: 'PADARIA ALFA 2', estabelecimento: undefined }),
      tx(3, { descricao: 'Mercado Beta' }),
    ];
    const { repo } = repoFalso(linhas);
    const r = await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(r).toMatchObject({ ok: true });
    expect(linhas[1]?.categoriaId).toBe(CAT_MERCADO);
    expect(linhas[2]?.categoriaId).toBe(CAT_OUTROS);
    expect(r.ok && r.mensagem).toContain('mais 1');
  });

  it('"sempre" não sobrescreve categoria escolhida à mão', async () => {
    const linhas = [
      tx(1, { descricao: 'Padaria Gama', estabelecimento: 'Padaria Gama' }),
      tx(2, {
        descricao: 'Padaria Gama fim',
        categoriaId: CAT_LAZER,
        categoriaNome: 'Lazer',
        categoriaManual: true,
      }),
    ];
    const { repo } = repoFalso(linhas);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(linhas[1]).toMatchObject({ categoriaId: CAT_LAZER, categoriaManual: true });
  });

  it('"sempre" não sobrescreve quando outra regra mais específica vence', async () => {
    const linhas = [
      tx(1, { descricao: 'Padaria', estabelecimento: 'Padaria' }),
      tx(2, { descricao: 'PADARIA DO BAIRRO 123', categoriaId: CAT_LAZER, categoriaNome: 'Lazer' }),
      tx(3, { descricao: 'Padaria Centro' }),
    ];
    const regraEspecifica: RegraEstabelecimento = {
      id: uuid(4000),
      padrao: 'padaria do bairro',
      categoriaId: CAT_LAZER,
    };
    const { repo } = repoFalso(linhas, [regraEspecifica]);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(linhas[1]?.categoriaId).toBe(CAT_LAZER);
    expect(linhas[2]?.categoriaId).toBe(CAT_MERCADO);
  });

  it('"sempre" não mexe em investimento, fatura ou transferência com o mesmo nome', async () => {
    const linhas = [
      tx(1, { descricao: 'Padaria Delta', estabelecimento: 'Padaria Delta' }),
      tx(2, { descricao: 'Padaria Delta caixinha', tipo: 'investment', valor: cents(-100) }),
      tx(3, { descricao: 'Padaria Delta fatura', tipo: 'credit_card_payment', valor: cents(-100) }),
      tx(4, { descricao: 'Padaria Delta transf', tipo: 'transfer', valor: cents(-100) }),
    ];
    const { repo } = repoFalso(linhas);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(linhas[1]?.categoriaId).toBe(CAT_OUTROS);
    expect(linhas[2]?.categoriaId).toBe(CAT_OUTROS);
    expect(linhas[3]?.categoriaId).toBe(CAT_OUTROS);
  });

  it('"sempre" não reaplica em transação excluída', async () => {
    const linhas = [
      tx(1, { descricao: 'Padaria Épsilon', estabelecimento: 'Padaria Épsilon' }),
      tx(2, { descricao: 'Padaria Épsilon velha', excluida: true }),
    ];
    const { repo } = repoFalso(linhas);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    expect(linhas[1]?.categoriaId).toBe(CAT_OUTROS);
  });

  it('repetir a mesma ação não duplica regra e não muda mais nada', async () => {
    const linhas = [
      tx(1, { descricao: 'Padaria Zeta', estabelecimento: 'Padaria Zeta' }),
      tx(2, { descricao: 'Padaria Zeta 2' }),
    ];
    const { repo, regras, escritas } = repoFalso(linhas);
    const entrada = {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento' as const,
    };
    await recategorizarTransacao(deps(repo), entrada);
    const depois1 = escritas.definirCategoria.length;
    const r2 = await recategorizarTransacao(deps(repo), entrada);
    expect(r2).toMatchObject({ ok: true });
    expect(regras).toHaveLength(1);
    expect(escritas.definirCategoria.length - depois1).toBe(1); // só a própria transação de novo
    expect(linhas[1]?.categoriaId).toBe(CAT_MERCADO);
  });

  it('trocar a categoria da regra migra as que a regra já tinha categorizado', async () => {
    const linhas = [
      tx(1, { descricao: 'Padaria Eta', estabelecimento: 'Padaria Eta' }),
      tx(2, { descricao: 'Padaria Eta 2' }),
    ];
    const { repo, regras } = repoFalso(linhas);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_MERCADO,
      alcance: 'sempre_estabelecimento',
    });
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_LAZER,
      alcance: 'sempre_estabelecimento',
    });
    expect(regras).toHaveLength(1);
    expect(linhas.map((l) => l.categoriaId)).toEqual([CAT_LAZER, CAT_LAZER]);
  });

  it('recategorizar sem regra nova não muda o total de transações (só categoria)', async () => {
    const linhas = [tx(1, { valor: cents(-4321) })];
    const { repo } = repoFalso(linhas);
    await recategorizarTransacao(deps(repo), {
      transacaoId: uuid(1),
      categoriaId: CAT_LAZER,
      alcance: 'so_esta',
    });
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    expect(vm.gastosFiltroTexto).toBe('−R$ 43,21');
    expect(vm.linhas[0]).toMatchObject({ categoria: 'Lazer', valorFormatado: '−R$ 43,21' });
  });

  it('a fonte real expõe o redirecionamento para /transacoes', async () => {
    const { repo } = repoFalso([tx(1)]);
    const fonte = criarFonteReal({
      repositorioTransacoes: () => repo,
      agora: () => new Date('2026-03-15T12:00:00Z'),
    });
    const r = await fonte.recategorizar({
      transacaoId: uuid(1),
      categoriaId: CAT_LAZER,
      alcance: 'so_esta',
    });
    expect(r).toEqual({
      ok: true,
      mensagem: 'Categoria atualizada nesta transação.',
      redirecionarPara: '/transacoes',
    });
  });
});

describe('QA A26: exclusão lógica', () => {
  it('excluir duas vezes: a segunda é recusa de negócio e não lança', async () => {
    const { repo, linhas, escritas } = repoFalso([tx(1)]);
    const primeira = await excluirTransacaoLogica(deps(repo), { transacaoId: uuid(1) });
    const segunda = await excluirTransacaoLogica(deps(repo), { transacaoId: uuid(1) });
    expect(primeira.ok).toBe(true);
    expect(segunda.ok).toBe(false);
    expect(linhas[0]?.excluida).toBe(true);
    expect(escritas.excluir).toEqual([uuid(1), uuid(1)]);
  });

  it('excluir não afeta as outras transações nem o total', async () => {
    const linhas = [tx(1, { valor: cents(-1000) }), tx(2, { valor: cents(-500) })];
    const { repo } = repoFalso(linhas);
    await excluirTransacaoLogica(deps(repo), { transacaoId: uuid(1) });
    const vm = await listarTransacoes(deps(repo), { mes: '2026-03' });
    expect(vm.linhas.map((l) => l.id)).toEqual([uuid(2)]);
    expect(vm.gastosFiltroTexto).toBe('−R$ 5,00');
  });

  it('id inexistente, id inválido, nulo ou não-texto: recusa sem chamar o banco', async () => {
    const { repo, escritas } = repoFalso([tx(1)]);
    for (const entrada of [
      { transacaoId: uuid(99) },
      { transacaoId: 'x' },
      { transacaoId: '' },
      { transacaoId: 123 },
      { transacaoId: null },
      {},
    ]) {
      const r = await excluirTransacaoLogica(deps(repo), entrada as never);
      expect(r.ok).toBe(false);
    }
    expect(await excluirTransacaoLogica(deps(repo), null as never)).toMatchObject({ ok: false });
    expect(escritas.excluir).toEqual([uuid(99)]);
  });

  it('id com espaços nas pontas é aceito (é o mesmo id)', async () => {
    const { repo, linhas } = repoFalso([tx(1)]);
    const r = await excluirTransacaoLogica(deps(repo), { transacaoId: `  ${uuid(1)} ` });
    expect(r.ok).toBe(true);
    expect(linhas[0]?.excluida).toBe(true);
  });

  it('a fonte real trata excluir igual ao caso de uso', async () => {
    const { repo } = repoFalso([tx(1)]);
    const fonte = criarFonteReal({ repositorioTransacoes: () => repo });
    expect(await fonte.excluirTransacao({ transacaoId: uuid(1) })).toMatchObject({
      ok: true,
      redirecionarPara: '/transacoes',
    });
    expect(await fonte.excluirTransacao({ transacaoId: uuid(1) })).toMatchObject({ ok: false });
  });
});

/** Tira o carimbo de tempo (dígitos ao acaso) antes de procurar valores no log. */
const semCarimbo = (linhas: string[]) =>
  linhas.map((l) => l.replace(/"ts":"[^"]*"/, '')).join('\n');

describe('QA A26: logs sem valores nem descrições', () => {
  const SEGREDO = 'Padaria Secreta Sintética 987';
  let linhasLog: string[];

  beforeEach(() => {
    linhasLog = [];
    vi.spyOn(console, 'error').mockImplementation((l: unknown) => {
      linhasLog.push(String(l));
    });
    vi.spyOn(console, 'log').mockImplementation((l: unknown) => {
      linhasLog.push(String(l));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('erro na lista: o log não tem descrição, valor nem mensagem do erro', async () => {
    const repo: RepositorioTransacoes = {
      ...repoFalso([]).repo,
      listarPeriodo: () => {
        const erro = Object.assign(new Error(`falha ao ler ${SEGREDO} valor -123,45`), {
          code: '08006',
        });
        return Promise.reject(erro);
      },
    };
    const metodos = criarMetodosTransacoes({
      repositorioTransacoes: () => repo,
      hoje: () => '2026-03-15',
    });
    await expect(metodos.transacoes({ mes: '2026-03' })).rejects.toThrow();
    const todas = semCarimbo(linhasLog);
    expect(todas).toContain('transacoes_falhou');
    expect(todas).not.toContain('Secreta');
    expect(todas).not.toContain('123');
    expect(todas).not.toContain('falha ao ler');
  });

  it('erro na recategorização e na exclusão: resposta genérica e log sem valores', async () => {
    const repo: RepositorioTransacoes = {
      ...repoFalso([tx(1)]).repo,
      emTransacao: () => Promise.reject(new Error(`bloqueio em ${SEGREDO}`)),
      excluir: () => Promise.reject(new Error(`bloqueio em ${SEGREDO}`)),
    };
    const metodos = criarMetodosTransacoes({
      repositorioTransacoes: () => repo,
      hoje: () => '2026-03-15',
    });
    const a = await metodos.recategorizar({
      transacaoId: uuid(1),
      categoriaId: CAT_LAZER,
      alcance: 'so_esta',
    });
    const b = await metodos.excluirTransacao({ transacaoId: uuid(1) });
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(false);
    expect(a.mensagem).not.toContain('Secreta');
    expect(b.mensagem).not.toContain('Secreta');
    const todas = semCarimbo(linhasLog);
    expect(todas).not.toContain('Secreta');
    expect(todas).not.toContain('987');
    expect(todas).toContain('recategorizar_falhou');
    expect(todas).toContain('excluir_transacao_falhou');
    for (const l of linhasLog) {
      const obj = JSON.parse(l) as Record<string, unknown>;
      for (const chave of Object.keys(obj)) {
        expect(['ts', 'level', 'event', 'errorName', 'errorCode', 'droppedKeys']).toContain(chave);
      }
    }
  });
});
