// QA da issue #203 (A37): exibirBRL, parseBRL com U+2212 e texto de dinheiro único (ADR-0032 a).
// Dados sintéticos apenas. Sem fast-check (não é dependência do projeto): gerador mulberry32 com
// semente fixa e oráculo em BigInt (exato para inteiros). Não altera testes existentes.
import { describe, expect, it } from 'vitest';
import {
  listarTransacoes,
  type CategoriaSimples,
  type DependenciasTransacoes,
  type RepositorioTransacoes,
  type TransacaoArmazenada,
} from '../../src/application/transacoes';
import {
  MoneyError,
  cents,
  exibirBRL,
  formatBRL,
  parseBRL,
  type Cents,
} from '../../src/domain/money';
import { formatarMoedaPrevia } from '../../src/components/previa/formatar';
import { FILTRO_TODAS_PREVIA, GASTOS_FILTRO_DADOS } from '../../src/components/previa/dados';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { asCents, mulberry32 } from '../fixtures/helpers';

const MAX = Number.MAX_SAFE_INTEGER;
const MENOS = '−';
const NBSP = ' ';
const NNBSP = ' ';
const RE_EXIBIDO = /^([+−]?)R\$ (\d{1,3}(?:\.\d{3})*),(\d{2})$/;
const INTL_BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const EDGES: readonly number[] = [
  0,
  1,
  -1,
  9,
  -9,
  10,
  -10,
  11,
  -11,
  99,
  -99,
  100,
  -100,
  101,
  -101,
  999,
  -999,
  1000,
  -1000,
  99999,
  -99999,
  100000,
  -100000,
  999999,
  -999999,
  1000000,
  -1000000,
  9999999,
  -9999999,
  10000000,
  -10000000,
  100000000,
  -100000000,
  123456789,
  -123456789,
  MAX,
  -MAX,
];

/** Oráculo independente: BigInt, sem Number nem regex de produção. */
function oraculo(n: bigint): string {
  const abs = n < 0n ? -n : n;
  const digitos = abs.toString().padStart(3, '0');
  const inteiro = digitos.slice(0, -2);
  const fracao = digitos.slice(-2);
  let milhar = '';
  for (let i = 0; i < inteiro.length; i += 1) {
    if (i > 0 && (inteiro.length - i) % 3 === 0) milhar += '.';
    milhar += inteiro[i];
  }
  const prefixo = n < 0n ? MENOS : n > 0n ? '+' : '';
  return `${prefixo}R$ ${milhar},${fracao}`;
}

/** Decodifica o texto exibido de volta para BigInt, sem passar por parseBRL. */
function decodificar(texto: string): bigint {
  const m = RE_EXIBIDO.exec(texto);
  if (m === null) throw new Error('texto fora do formato exibido');
  const valor = BigInt((m[2] ?? '').replaceAll('.', '')) * 100n + BigInt(m[3] ?? '0');
  return m[1] === MENOS ? -valor : valor;
}

function codigoDeErro(fn: () => unknown): string {
  try {
    fn();
    return 'ok';
  } catch (e) {
    return e instanceof MoneyError ? e.code : `nao-MoneyError:${String(e)}`;
  }
}

const rng = mulberry32(37);

/** Inteiro seguro com 1 a 16 dígitos, com sinal, sorteado de forma uniforme em ordem de grandeza. */
function aleatorioSeguro(): number {
  const ordem = Math.floor(rng() * 16) + 1;
  const n = Math.min(MAX, Math.floor(rng() * 10 ** ordem));
  return rng() < 0.5 ? -n : n;
}

function amostra(tamanho: number): number[] {
  const valores: number[] = [...EDGES];
  for (let i = 0; i < tamanho; i += 1) valores.push(aleatorioSeguro());
  return valores;
}

describe('A37 (QA): exibirBRL, bordas exatas', () => {
  it.each([
    [0, 'R$ 0,00'],
    [1, '+R$ 0,01'],
    [-1, `${MENOS}R$ 0,01`],
    [9, '+R$ 0,09'],
    [10, '+R$ 0,10'],
    [99, '+R$ 0,99'],
    [100, '+R$ 1,00'],
    [-100, `${MENOS}R$ 1,00`],
    [101, '+R$ 1,01'],
    [999, '+R$ 9,99'],
    [1000, '+R$ 10,00'],
    [99999, '+R$ 999,99'],
    [100000, '+R$ 1.000,00'],
    [999999, '+R$ 9.999,99'],
    [1000000, '+R$ 10.000,00'],
    [9999999, '+R$ 99.999,99'],
    [10000000, '+R$ 100.000,00'],
    [100000000, '+R$ 1.000.000,00'],
    [123456789, '+R$ 1.234.567,89'],
    [-123456789, `${MENOS}R$ 1.234.567,89`],
    [MAX, '+R$ 90.071.992.547.409,91'],
    [-MAX, `${MENOS}R$ 90.071.992.547.409,91`],
  ])('exibe %d como %s', (valor, esperado) => {
    expect(exibirBRL(asCents(valor))).toBe(esperado);
  });

  it('zero negativo (-0) sai como zero sem sinal, nunca como saída', () => {
    expect(exibirBRL(asCents(-0))).toBe('R$ 0,00');
  });

  it('zero nunca leva sinal, nem + nem U+2212', () => {
    expect(exibirBRL(cents(0))).not.toMatch(/[+−]/);
  });

  it('saída usa U+2212 e nunca o hífen do teclado; entrada usa + ASCII', () => {
    for (const v of amostra(2000)) {
      const texto = exibirBRL(asCents(v));
      expect(texto.includes('-'), `hífen em ${v}`).toBe(false);
      if (v < 0) expect(texto.startsWith(MENOS), `sinal de ${v}`).toBe(true);
      if (v > 0) expect(texto.startsWith('+'), `sinal de ${v}`).toBe(true);
    }
  });

  it('o texto exibido usa só ASCII, U+2212 e espaço comum (sem NBSP nem U+202F)', () => {
    for (const v of amostra(2000)) {
      const texto = exibirBRL(asCents(v));
      expect(texto).toMatch(/^[+−]?R\$ [0-9.,]+$/);
      expect(texto).not.toContain(NBSP);
      expect(texto).not.toContain(NNBSP);
    }
  });
});

describe('A37 (QA): exibirBRL, oráculo BigInt e decodificação independente', () => {
  it('5000 aleatórios + bordas batem com o oráculo e decodificam para o mesmo valor', () => {
    const problemas: string[] = [];
    for (const v of amostra(5000)) {
      const texto = exibirBRL(asCents(v));
      if (texto !== oraculo(BigInt(v))) problemas.push(`texto ${v}: ${texto}`);
      if (decodificar(texto) !== BigInt(v)) problemas.push(`decodifica ${v}`);
    }
    expect(problemas).toEqual([]);
  });

  it('milhar com 7 ou mais dígitos: todo ponto cai a cada 3 dígitos, nunca sobra ou falta', () => {
    for (let n = 1000000; n < 1000000000; n += 9176543) {
      const texto = exibirBRL(asCents(n));
      const inteiro = texto.replace(/^[+−]?R\$ /, '').split(',')[0] ?? '';
      const grupos = inteiro.split('.');
      expect(grupos[0]!.length).toBeGreaterThanOrEqual(1);
      expect(grupos[0]!.length).toBeLessThanOrEqual(3);
      for (const g of grupos.slice(1)) expect(g).toHaveLength(3);
    }
  });

  it('valores fora de Cents válidos são recusados com código de MoneyError', () => {
    expect(codigoDeErro(() => exibirBRL(asCents(Number.NaN)))).toBe('not_integer');
    expect(codigoDeErro(() => exibirBRL(asCents(1.5)))).toBe('not_integer');
    expect(codigoDeErro(() => exibirBRL(asCents(Number.POSITIVE_INFINITY)))).toBe('not_integer');
    expect(codigoDeErro(() => exibirBRL(asCents(MAX + 1)))).toBe('out_of_range');
    expect(codigoDeErro(() => exibirBRL(asCents(-(MAX + 1))))).toBe('out_of_range');
  });

  it('não coage entrada de outro tipo (texto, null, bigint) para número', () => {
    expect(codigoDeErro(() => exibirBRL('100' as unknown as Cents))).toBe('not_integer');
    expect(codigoDeErro(() => exibirBRL(null as unknown as Cents))).toBe('not_integer');
    expect(codigoDeErro(() => exibirBRL(0n as unknown as Cents))).toBe('not_integer');
  });
});

describe('A37 (QA): ida e volta exibirBRL -> parseBRL', () => {
  it('parseBRL(exibirBRL(x)) === x para bordas e 10000 aleatórios', () => {
    const falhas: string[] = [];
    for (const v of amostra(10000)) {
      const r = parseBRL(exibirBRL(asCents(v)));
      if (r !== v || Object.is(r, -0)) falhas.push(`${v} -> ${String(r)}`);
    }
    expect(falhas).toEqual([]);
  });

  it('varredura exaustiva de -100000 a 100000 centavos, nos dois sinais', () => {
    let falhas = 0;
    for (let v = -100000; v <= 100000; v += 1) {
      if (parseBRL(exibirBRL(asCents(v))) !== v) falhas += 1;
    }
    expect(falhas).toBe(0);
  });

  it('zero volta como +0 (Object.is), inclusive de -0', () => {
    expect(Object.is(parseBRL(exibirBRL(asCents(0))), 0)).toBe(true);
    expect(Object.is(parseBRL(exibirBRL(asCents(-0))), 0)).toBe(true);
    expect(Object.is(parseBRL(`${MENOS}0,00`), 0)).toBe(true);
  });

  it('o texto exibido volta igual com espaço NBSP ou U+202F no lugar do espaço', () => {
    const falhas: string[] = [];
    for (const v of amostra(1000)) {
      const texto = exibirBRL(asCents(v));
      for (const sep of [NBSP, NNBSP]) {
        if (parseBRL(texto.replace(' ', sep)) !== v) falhas.push(`${v} sep=${sep.charCodeAt(0)}`);
      }
    }
    expect(falhas).toEqual([]);
  });

  it('o texto exibido com U+2212 trocado pelo hífen ASCII volta igual (formato antigo)', () => {
    const falhas: string[] = [];
    for (const v of amostra(1000)) {
      const texto = exibirBRL(asCents(v)).replace(MENOS, '-');
      if (parseBRL(texto) !== v) falhas.push(`${v}`);
    }
    expect(falhas).toEqual([]);
  });

  it('texto de Intl pt-BR (hífen e NBSP) volta igual, por ponto flutuante só até 1e12 centavos', () => {
    const falhas: string[] = [];
    const valores = [0, 1, -1, 99, -99, 100, 1280, -1280, 320000, -123456789, 1e12, -1e12];
    for (const v of valores) {
      const texto = INTL_BRL.format(v / 100);
      if (parseBRL(texto) !== v) falhas.push(`${JSON.stringify(texto)} ${v}`);
    }
    expect(falhas).toEqual([]);
  });
});

describe('A37 (QA): parseBRL aceita variações de sinal, espaço e U+2212', () => {
  it.each([
    [`${MENOS}R$ 12,80`, -1280],
    [`${MENOS}R$${NBSP}12,80`, -1280],
    [`R$${NBSP}${MENOS}12,80`, -1280],
    [`R$ ${MENOS}12,80`, -1280],
    [`R$${MENOS}12,80`, -1280],
    [`${MENOS}${NBSP}R$${NBSP}12,80`, -1280],
    [`${MENOS}${NNBSP}12,80`, -1280],
    [`${MENOS}12,80`, -1280],
    [`${MENOS} 12,80`, -1280],
    [`  ${MENOS}R$ 12,80  `, -1280],
    [`${MENOS}12,8`, -1280],
    [`${MENOS}1.234.567,89`, -123456789],
    [`+R$ 3.200,00`, 320000],
    [`+R$${NBSP}3.200,00`, 320000],
    [`+3.200,00`, 320000],
    [`(R$ 12,80)`, -1280],
    [`R$ 12,80`, 1280],
    [`-R$ 12,80`, -1280],
  ])('%j vale %d', (texto, esperado) => {
    expect(parseBRL(texto)).toBe(esperado);
  });
});

describe('A37 (QA): parseBRL recusa sinais duplicados, mal posicionados e hífens parecidos', () => {
  const invalidos = [
    `${MENOS}-12,80`,
    `${MENOS}+12,80`,
    `+${MENOS}12,80`,
    `--12,80`,
    `${MENOS}${MENOS}12,80`,
    `12,80${MENOS}`,
    `12,80-`,
    `${MENOS}R$${MENOS}12,80`,
    `${MENOS}(12,80)`,
    `(${MENOS}12,80)`,
    `(R$ ${MENOS}12,80)`,
    `${MENOS}`,
    `${MENOS}R$`,
    `R$ ${MENOS}`,
    `${MENOS},80`,
    `${MENOS}.80`,
    `${MENOS}12,800`,
    `${MENOS}12,`,
    `${MENOS}\n12,80`,
    `1${MENOS}12,80`,
    `${MENOS}${MENOS}${MENOS}`,
  ];

  it.each(invalidos)('%j é recusado com invalid_format', (texto) => {
    expect(codigoDeErro(() => parseBRL(texto))).toBe('invalid_format');
  });

  // Caracteres que parecem menos e NÃO são U+2212. A ADR-0032 aceita só o hífen do teclado e U+2212.
  const parecidos: [string, string][] = [
    ['U+2010 hífen', '‐'],
    ['U+2011 hífen sem quebra', '‑'],
    ['U+2012 traço de figura', '‒'],
    ['U+2013 meia-risca', '–'],
    ['U+2014 travessão', '—'],
    ['U+FE63 hífen-menos pequeno', '﹣'],
    ['U+FF0D hífen-menos de largura cheia', '－'],
    ['U+207B sobrescrito', '⁻'],
    ['U+208B subscrito', '₋'],
    ['U+02D7 modificador', '˗'],
    ['U+2796 sinal pesado (emoji)', '➖'],
  ];

  it.each(parecidos)('%s antes do número é recusado', (_nome, caractere) => {
    expect(codigoDeErro(() => parseBRL(`${caractere}12,80`))).toBe('invalid_format');
    expect(codigoDeErro(() => parseBRL(`${caractere}R$ 12,80`))).toBe('invalid_format');
  });
});

describe('A37 (QA): parseBRL, entradas hostis e tamanho', () => {
  it('entrada longa com sinal, espaços e quebra de linha termina em tempo razoável (20 mil caracteres)', () => {
    const entradas = [
      `${MENOS}${' '.repeat(20000)}x\ny`,
      `${MENOS}${NBSP.repeat(20000)}x\ny`,
      `(${' '.repeat(20000)}x`,
      `1.`.repeat(10000) + 'x',
      `R$ `.repeat(5000) + 'x',
      `${MENOS}R$ `.repeat(5000) + '1',
    ];
    for (const texto of entradas) {
      const t0 = performance.now();
      codigoDeErro(() => parseBRL(texto));
      expect(performance.now() - t0).toBeLessThan(2000);
    }
  });

  it('nada além de MoneyError escapa, para entradas aleatórias com U+2212 e sinais', () => {
    const alfabeto = [
      '0',
      '1',
      '9',
      '.',
      ',',
      'R',
      '$',
      ' ',
      NBSP,
      NNBSP,
      '-',
      '+',
      MENOS,
      '(',
      ')',
      '‐',
      '\n',
    ];
    const r = mulberry32(3737);
    const escapou: string[] = [];
    for (let i = 0; i < 20000; i += 1) {
      const len = Math.floor(r() * 12);
      let s = '';
      for (let j = 0; j < len; j += 1) s += alfabeto[Math.floor(r() * alfabeto.length)];
      try {
        const v = parseBRL(s);
        if (!Number.isSafeInteger(v) || Object.is(v, -0))
          escapou.push(`valor ${JSON.stringify(s)}`);
        if (v !== 0 && parseBRL(exibirBRL(asCents(v))) !== v)
          escapou.push(`volta ${JSON.stringify(s)}`);
      } catch (e) {
        if (!(e instanceof MoneyError)) escapou.push(`erro ${JSON.stringify(s)}`);
      }
    }
    expect(escapou).toEqual([]);
  });
});

describe('A37 (QA): exibirBRL é o mesmo texto da prévia (components/previa/formatar.ts)', () => {
  it('exibirBRL(x) === formatarMoedaPrevia(x, { comSinal: true }) para bordas e 5000 aleatórios', () => {
    const diferencas: string[] = [];
    for (const v of amostra(5000)) {
      const real = exibirBRL(asCents(v));
      const previa = formatarMoedaPrevia(v, { comSinal: true });
      if (real !== previa) diferencas.push(`${v}: real=${real} previa=${previa}`);
    }
    expect(diferencas).toEqual([]);
  });

  it('formatBRL(x) com o hífen trocado por U+2212 === formatarMoedaPrevia(x) (sem sinal de entrada)', () => {
    const diferencas: string[] = [];
    for (const v of amostra(5000)) {
      const real = formatBRL(asCents(v)).replace('-', MENOS);
      const previa = formatarMoedaPrevia(v);
      if (real !== previa) diferencas.push(`${v}: real=${real} previa=${previa}`);
    }
    expect(diferencas).toEqual([]);
  });

  it('zero: prévia e fonte real escrevem R$ 0,00 sem sinal', () => {
    expect(exibirBRL(cents(0))).toBe(formatarMoedaPrevia(0, { comSinal: true }));
    expect(exibirBRL(cents(0))).toBe('R$ 0,00');
  });
});

describe('A37 (QA): VM real (listarTransacoes) usa o mesmo texto da prévia nas linhas', () => {
  const CATEGORIA: CategoriaSimples = {
    id: '00000000-0000-4000-8000-000000000901',
    nome: 'Sintética',
  };
  const CONTA = { id: 'conta-sintetica', nome: 'Conta sintética' };

  function linha(n: number, valor: number): TransacaoArmazenada {
    return {
      id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      data: '2026-03-10',
      descricao: `Lançamento sintético ${n}`,
      valor: asCents(valor),
      tipo: valor < 0 ? 'expense' : 'income',
      contaId: CONTA.id,
      contaNome: CONTA.nome,
      categoriaId: CATEGORIA.id,
      categoriaNome: CATEGORIA.nome,
      transferenciaCasada: false,
      categoriaManual: false,
    };
  }

  function dependencias(linhas: TransacaoArmazenada[]): DependenciasTransacoes {
    const repositorio: RepositorioTransacoes = {
      listarContas: () => Promise.resolve([CONTA]),
      listarCategorias: () => Promise.resolve([CATEGORIA]),
      listarPeriodo: () => Promise.resolve(linhas),
      listarTodas: () => Promise.resolve(linhas),
      obter: () => Promise.resolve(undefined),
      definirCategoria: () => Promise.resolve(),
      salvarRegra: () => Promise.reject(new Error('não usado')),
      listarRegras: () => Promise.resolve([]),
      excluir: () => Promise.resolve(false),
      emTransacao: <T>(fn: (r: RepositorioTransacoes) => Promise<T>) => fn(repositorio),
    };
    return { repositorio, hoje: '2026-03-15' };
  }

  it('valorFormatado de cada linha bate com a prévia para saída, entrada e zero', async () => {
    const valores = [-1280, 320000, 0, -123456789, 1, -1];
    const vm = await listarTransacoes(dependencias(valores.map((v, i) => linha(i + 1, v))), {
      mes: '2026-03',
    });
    expect(vm.linhas.map((l) => l.valorFormatado)).toEqual(
      valores.map((v) => formatarMoedaPrevia(v, { comSinal: true })),
    );
  });

  it('gastosFiltroTexto da fonte real bate com a prévia (gasto como saída, F1)', async () => {
    const vm = await listarTransacoes(dependencias([linha(1, -1280)]), { mes: '2026-03' });
    expect(vm.gastosFiltroTexto).toBe('\u2212R$ 12,80');
    expect(vm.gastosFiltroTexto).toBe(formatarMoedaPrevia(-1280, { comSinal: true }));
  });
});

describe('A37 (QA) rodada 2: F1 é igual à prévia filtro a filtro (valores da própria tabela da prévia)', () => {
  const MESES = Object.keys(GASTOS_FILTRO_DADOS);

  function lancamento(
    n: number,
    valor: number,
    conta: { id: string; nome: string },
    data = '2026-10-13',
  ): TransacaoArmazenada {
    return {
      id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      data,
      descricao: `Lançamento sintético ${n}`,
      valor: asCents(valor),
      tipo: 'expense',
      contaId: conta.id,
      contaNome: conta.nome,
      categoriaId: '00000000-0000-4000-8000-000000000901',
      categoriaNome: 'Sintética',
      transferenciaCasada: false,
      categoriaManual: false,
    };
  }

  function depsComContas(
    linhas: TransacaoArmazenada[],
    contas: { id: string; nome: string }[],
  ): DependenciasTransacoes {
    const repositorio: RepositorioTransacoes = {
      listarContas: () => Promise.resolve(contas),
      listarCategorias: () =>
        Promise.resolve([{ id: '00000000-0000-4000-8000-000000000901', nome: 'Sintética' }]),
      listarPeriodo: () => Promise.resolve(linhas),
      listarTodas: () => Promise.resolve(linhas),
      obter: () => Promise.resolve(undefined),
      definirCategoria: () => Promise.resolve(),
      salvarRegra: () => Promise.reject(new Error('não usado')),
      listarRegras: () => Promise.resolve([]),
      excluir: () => Promise.resolve(false),
      emTransacao: <T>(fn: (r: RepositorioTransacoes) => Promise<T>) => fn(repositorio),
    };
    return { repositorio, hoje: '2026-10-15' };
  }

  it('cada conta da tabela de prévia: fonte real (um lançamento do mesmo valor) = prévia', async () => {
    const comparados: string[] = [];
    for (const mes of MESES) {
      const base = await fontePrevia.transacoes({ mes });
      const tabela = GASTOS_FILTRO_DADOS[mes];
      for (const op of base.opcoesConta) {
        const valor = tabela?.conta[op.rotulo];
        if (valor === undefined) continue;
        const conta = { id: op.valor, nome: op.rotulo };
        const previa = (await fontePrevia.transacoes({ mes, conta: op.valor })).gastosFiltroTexto;
        const real = await listarTransacoes(
          depsComContas([lancamento(1, valor, conta, `${mes}-13`)], [conta]),
          { mes, conta: op.valor },
        );
        comparados.push(`${mes}/${op.rotulo}`);
        expect(real.gastosFiltroTexto, `${mes} ${op.rotulo} (valor ${valor})`).toBe(previa);
      }
    }
    expect(comparados.length).toBeGreaterThan(0);
  });

  it('sem filtro (TODAS): fonte real = prévia para o total da tabela', async () => {
    for (const mes of MESES) {
      const valor = GASTOS_FILTRO_DADOS[mes]?.conta[FILTRO_TODAS_PREVIA];
      if (valor === undefined) continue;
      const conta = { id: 'conta-todas-qa', nome: 'Conta única' };
      const previa = (await fontePrevia.transacoes({ mes })).gastosFiltroTexto;
      const real = await listarTransacoes(
        depsComContas([lancamento(1, valor, conta, `${mes}-13`)], [conta]),
        { mes },
      );
      expect(real.gastosFiltroTexto, `${mes} todas (valor ${valor})`).toBe(previa);
    }
  });

  it('zero: sem lançamentos, com zero e com -0, a fonte real escreve R$ 0,00 e nunca −R$ 0,00', async () => {
    const conta = { id: 'conta-zero-qa', nome: 'Conta zero' };
    const semLinhas = await listarTransacoes(depsComContas([], [conta]), { mes: '2026-10' });
    const comZero = await listarTransacoes(depsComContas([lancamento(1, 0, conta)], [conta]), {
      mes: '2026-10',
    });
    const comMenosZero = await listarTransacoes(
      depsComContas([lancamento(1, -0, conta)], [conta]),
      { mes: '2026-10' },
    );
    expect(semLinhas.gastosFiltroTexto).toBe('R$ 0,00');
    expect(comZero.gastosFiltroTexto).toBe('R$ 0,00');
    expect(comMenosZero.gastosFiltroTexto).toBe('R$ 0,00');
    expect(comMenosZero.gastosFiltroTexto).toBe(formatarMoedaPrevia(0, { comSinal: true }));
  });

  it('a prévia com total zero também escreve R$ 0,00 (nunca −R$ 0,00)', async () => {
    for (const mes of MESES) {
      const tabela = GASTOS_FILTRO_DADOS[mes];
      for (const [rotulo, valor] of Object.entries(tabela?.conta ?? {})) {
        if (valor !== 0) continue;
        const base = await fontePrevia.transacoes({ mes });
        const op = base.opcoesConta.find((o) => o.rotulo === rotulo);
        if (op === undefined) continue;
        const previa = await fontePrevia.transacoes({ mes, conta: op.valor });
        expect(previa.gastosFiltroTexto, `${mes}/${rotulo}`).toBe('R$ 0,00');
      }
    }
  });
});

describe('A37 (QA) rodada 2: F2 e a regex irmã PAREN_BODY', () => {
  it('F2 medido: sinal + espaços + quebra no meio com 80 mil caracteres é rejeitado em menos de 300 ms', () => {
    const entrada = `${MENOS}${' '.repeat(80000)}x\ny`;
    const t0 = performance.now();
    expect(codigoDeErro(() => parseBRL(entrada))).toBe('invalid_format');
    expect(performance.now() - t0).toBeLessThan(300);
  });

  // BUG CONHECIDO (rodada 2 do QA): PAREN_BODY ainda usa (.*) depois de (R$ + espaços. Sem o ')'
  // final, o backtracking é quadrático mesmo sem quebra de linha (40 mil: ~0,6 s; 80 mil: ~2,5 s no Node 22).
  // Esperado: rejeitar em tempo linear. Quando for corrigido, este it.fails deve virar it.
  it.fails(
    'PAREN_BODY: "(R$ " + 80 mil espaços + "x" sem fecha é rejeitado em menos de 300 ms',
    () => {
      const entrada = `(R$ ${' '.repeat(80000)}x`;
      const t0 = performance.now();
      expect(codigoDeErro(() => parseBRL(entrada))).toBe('invalid_format');
      expect(performance.now() - t0).toBeLessThan(300);
    },
  );
});
