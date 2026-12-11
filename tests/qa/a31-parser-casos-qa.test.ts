/**
 * Casos extras do parser de linhas do Caju (issue #166 `A31`), escritos pelo QA sobre
 * `tests/domain/caju/parser.test.ts`. Mesma forma: entrada → esperado.
 * Spec 5.2, 5.4 e 9.3; método de medição na ADR-0035.
 *
 * Tudo aqui é sintético. Nada depende do relógio do sistema: a captura é sempre passada.
 * Os antigos "(a decidir)" foram decididos pelo dono em 04/12/2026; as regras valem como estão no
 * topo de tests/domain/caju/parser.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { parseCajuLines, type ResultadoCaju } from '../../src/domain/caju';
import type { Cents } from '../../src/domain/money';

type Cor = 'vermelho' | 'verde' | 'neutro';

interface LinhaCandidata {
  dataTexto: string;
  horaTexto?: string;
  descricao: string;
  valorTexto: string;
  cor?: Cor;
  statusTexto?: string;
  confianca: number;
}

interface LinhaExtraida {
  date: string;
  time?: string;
  description: string;
  descriptionTruncated: boolean;
  /** Centavos, com sinal: entrada positiva, saída negativa (spec 5.2). */
  amount: number;
  status: 'pending' | 'posted';
  confidence: number;
}

type CodigoProblema =
  | 'data-nao-reconhecida'
  | 'data-invalida'
  | 'data-depois-da-captura'
  | 'data-fora-da-janela'
  | 'valor-invalido'
  | 'valor-zero'
  | 'sinal-indefinido'
  | 'sinal-conflitante'
  | 'descricao-vazia';

type Esperado =
  | { tipo: 'lancamento'; linha: LinhaExtraida }
  | { tipo: 'problema'; codigo: CodigoProblema }
  | { tipo: 'ignorada' }
  | { tipo: 'saldo'; saldoInformado: number };

interface Caso {
  nome: string;
  capturadoEm: string;
  entrada: LinhaCandidata;
  esperado: Esperado;
}

/** Captura padrão do arquivo do dev: sexta-feira, 04/12/2026. */
const CAPTURA = '2026-12-04';

const BASE: LinhaCandidata = {
  dataTexto: '02/12',
  descricao: 'PADARIA EXEMPLO',
  valorTexto: '-R$ 12,80',
  confianca: 0.97,
};

const GASTO_BASE: LinhaExtraida = {
  date: '2026-12-02',
  description: 'PADARIA EXEMPLO',
  descriptionTruncated: false,
  amount: -1280,
  status: 'posted',
  confidence: 0.97,
};

function caso(
  nome: string,
  entrada: Partial<LinhaCandidata>,
  esperado: Esperado,
  capturadoEm: string = CAPTURA,
): Caso {
  return { nome, capturadoEm, entrada: { ...BASE, ...entrada }, esperado };
}

function gasto(campos: Partial<LinhaExtraida>): Esperado {
  return { tipo: 'lancamento', linha: { ...GASTO_BASE, ...campos } };
}

function problema(codigo: CodigoProblema): Esperado {
  return { tipo: 'problema', codigo };
}

/** Datas: fronteira, ano explícito, mês abreviado, dias fora de faixa, dia de bissexto no fim do ano. */
const CASOS_DATAS_QA: readonly Caso[] = [
  caso(
    'data igual à captura é aceita (fronteira: "depois" é estritamente depois)',
    { dataTexto: '04/12' },
    gasto({ date: '2026-12-04' }),
  ),
  caso(
    'dia com um dígito ("2/12") ganha o zero na data',
    { dataTexto: '2/12' },
    gasto({ date: '2026-12-02' }),
  ),
  caso(
    'ano explícito no print ("02/12/2026") é usado como veio',
    { dataTexto: '02/12/2026' },
    gasto({ date: '2026-12-02' }),
  ),
  caso(
    'ano explícito mais de 45 dias antes da captura ("02/12/2025") pede revisão (decidido pelo dono em 04/12/2026)',
    { dataTexto: '02/12/2025' },
    problema('data-fora-da-janela'),
  ),
  caso(
    'ano explícito posterior à captura ("02/12/2027") pede revisão',
    { dataTexto: '02/12/2027' },
    problema('data-depois-da-captura'),
  ),
  caso(
    '"Amanhã" é depois da captura e pede revisão',
    { dataTexto: 'Amanhã' },
    problema('data-depois-da-captura'),
  ),
  caso(
    'mês abreviado em português com ponto ("02 dez.") é lido',
    { dataTexto: '02 dez.' },
    gasto({ date: '2026-12-02' }),
  ),
  caso(
    'mês abreviado diferente de dezembro ("05 set") usa o mês do texto',
    { dataTexto: '05 set' },
    gasto({ date: '2026-09-05' }),
    '2026-09-10',
  ),
  caso('mês 13 é data inválida', { dataTexto: '02/13' }, problema('data-invalida')),
  caso('dia 00 é data inválida', { dataTexto: '00/12' }, problema('data-invalida')),
  caso(
    '29/02 capturado em 28/02/2028: o 29/02 mais recente é de 2024, fora da janela de 45 dias',
    { dataTexto: '29/02' },
    problema('data-fora-da-janela'),
    '2028-02-28',
  ),
  caso(
    '"Ontem" capturado em 01/01/2026 é 31/12/2025 (virada para trás, ano anterior)',
    { dataTexto: 'Ontem' },
    gasto({ date: '2025-12-31' }),
    '2026-01-01',
  ),
  caso(
    'data vazia é "data-nao-reconhecida", não vira a captura',
    { dataTexto: '' },
    problema('data-nao-reconhecida'),
  ),
  caso(
    'sem ano, exatamente 45 dias antes da captura ainda vale ("20/10" capturado em 04/12/2026)',
    { dataTexto: '20/10' },
    gasto({ date: '2026-10-20' }),
  ),
  caso(
    'sem ano, 46 dias antes da captura é data-fora-da-janela ("19/10" capturado em 04/12/2026)',
    { dataTexto: '19/10' },
    problema('data-fora-da-janela'),
  ),
  caso(
    'sem ano, virada do ano dentro da janela: "10/12" capturado em 03/01/2027 é 10/12/2026',
    { dataTexto: '10/12' },
    gasto({ date: '2026-12-10' }),
    '2027-01-03',
  ),
];

/** Valor e sinal: concordância entre prefixo e cor, posição do sinal, formatos e limites. */
const CASOS_VALOR_QA: readonly Caso[] = [
  caso(
    'prefixo "-" e cor vermelha concordam: saída',
    { valorTexto: '-R$ 12,80', cor: 'vermelho' },
    gasto({ amount: -1280 }),
  ),
  caso(
    'prefixo "+" e cor verde concordam: entrada',
    { valorTexto: '+R$ 600,00', cor: 'verde' },
    gasto({ amount: 60000 }),
  ),
  caso(
    'prefixo "+" com cor neutra: o prefixo basta',
    { valorTexto: '+R$ 600,00', cor: 'neutro' },
    gasto({ amount: 60000 }),
  ),
  caso(
    'sinal depois de "R$" ("R$ -12,80") é saída',
    { valorTexto: 'R$ -12,80' },
    gasto({ amount: -1280 }),
  ),
  caso('valor sem "R$" ("-12,80") é saída', { valorTexto: '-12,80' }, gasto({ amount: -1280 })),
  caso(
    'um centavo ("-R$ 0,01") é o menor valor: -1 centavo',
    { valorTexto: '-R$ 0,01' },
    gasto({ amount: -1 }),
  ),
  caso(
    'milhão com dois pontos de milhar ("-R$ 1.000.000,00") é -100000000 centavos',
    { valorTexto: '-R$ 1.000.000,00' },
    gasto({ amount: -100000000 }),
  ),
  caso(
    'dois sinais de menos ("--R$ 12,80") é valor inválido',
    { valorTexto: '--R$ 12,80' },
    problema('valor-invalido'),
  ),
  caso('valor vazio é valor inválido', { valorTexto: '' }, problema('valor-invalido')),
  caso(
    'três casas decimais ("-R$ 12,800") é valor inválido, não arredonda',
    { valorTexto: '-R$ 12,800' },
    problema('valor-invalido'),
  ),
];

/** Descrição: reticências no meio não truncam; reticências sozinhas; espaço depois da marca. */
const CASOS_DESCRICAO_QA: readonly Caso[] = [
  caso(
    '"..." no meio da descrição não marca truncamento',
    { descricao: 'LOJA...FILIAL EXEMPLO' },
    gasto({ description: 'LOJA...FILIAL EXEMPLO', descriptionTruncated: false }),
  ),
  caso(
    'reticências seguidas de espaço ("CENT… ") ainda marcam truncamento e saem sem o espaço',
    { descricao: 'MERCADO EXEMPLO CENT… ' },
    gasto({ description: 'MERCADO EXEMPLO CENT', descriptionTruncated: true }),
  ),
  caso(
    'descrição que é só reticências vira descrição vazia',
    { descricao: '…' },
    problema('descricao-vazia'),
  ),
];

/** Estado e confiança: "Efetivado" explícito (o dev não cobriu), limites da confiança. */
const CASOS_ESTADO_QA: readonly Caso[] = [
  caso(
    '"Efetivado" explícito vira posted',
    { statusTexto: 'Efetivado' },
    gasto({ status: 'posted' }),
  ),
  caso('confiança 0 passa adiante', { confianca: 0 }, gasto({ confidence: 0 })),
  caso('confiança 1 passa adiante', { confianca: 1 }, gasto({ confidence: 1 })),
];

/** Interface: cabeçalho de dia com data por extenso; barra ou botão sem data nem valor. */
const CASOS_INTERFACE_QA: readonly Caso[] = [
  caso(
    'cabeçalho de dia com mês por extenso ("02 dez", sem valor) é ignorado',
    { dataTexto: '02 dez', descricao: '', valorTexto: '' },
    { tipo: 'ignorada' },
  ),
  caso(
    'botão ou barra sem data, descrição nem valor é ignorado',
    { dataTexto: '', descricao: '', valorTexto: '' },
    { tipo: 'ignorada' },
  ),
];

function saidaEsperada(e: Esperado): ResultadoCaju {
  const saida: ResultadoCaju = { lancamentos: [], problemas: [] };
  if (e.tipo === 'lancamento') {
    saida.lancamentos.push({ ...e.linha, amount: e.linha.amount as Cents });
  }
  if (e.tipo === 'problema') saida.problemas.push({ indice: 0, codigo: e.codigo });
  if (e.tipo === 'saldo') saida.saldoInformado = e.saldoInformado as Cents;
  return saida;
}

function conferirCaso(c: Caso): void {
  expect(parseCajuLines([c.entrada], { capturadoEm: c.capturadoEm })).toEqual(
    saidaEsperada(c.esperado),
  );
}

describe('parser de linhas do Caju (A31-QA): datas, fronteiras e formatos', () => {
  for (const c of CASOS_DATAS_QA) it(c.nome, () => conferirCaso(c));
});

describe('parser de linhas do Caju (A31-QA): valor, sinal e limites', () => {
  for (const c of CASOS_VALOR_QA) it(c.nome, () => conferirCaso(c));
});

describe('parser de linhas do Caju (A31-QA): descrição', () => {
  for (const c of CASOS_DESCRICAO_QA) it(c.nome, () => conferirCaso(c));
});

describe('parser de linhas do Caju (A31-QA): estado e confiança', () => {
  for (const c of CASOS_ESTADO_QA) it(c.nome, () => conferirCaso(c));
});

describe('parser de linhas do Caju (A31-QA): elementos de interface', () => {
  for (const c of CASOS_INTERFACE_QA) it(c.nome, () => conferirCaso(c));
});

describe('parser de linhas do Caju (A31-QA): o print inteiro', () => {
  const ctx = { capturadoEm: CAPTURA };
  const cab: LinhaCandidata = { ...BASE, dataTexto: 'Ontem', descricao: '', valorTexto: '' };
  const filha: LinhaCandidata = { ...BASE, dataTexto: '' };

  it('lista vazia devolve zero lançamentos, zero problemas e nenhum saldo', () => {
    const r = parseCajuLines([], ctx);
    expect(r.lancamentos).toEqual([]);
    expect(r.problemas).toEqual([]);
    expect(r.saldoInformado).toBeUndefined();
  });
  it('duas linhas iguais (mesma data, descrição e valor) saem as duas: o parser não deduplica (spec 5.4)', () => {
    const r = parseCajuLines([BASE, { ...BASE }], ctx);
    expect(r.lancamentos).toHaveLength(2);
    expect(r.lancamentos[0]).toEqual(r.lancamentos[1]);
  });
  it('linha com a data do cabeçalho do dia ("Ontem" em cima, dataTexto vazio embaixo) herda a data do cabeçalho (decidido pelo cto na rodada 1: ver o topo de tests/domain/caju/parser.test.ts)', () => {
    const r = parseCajuLines([cab, filha], ctx);
    expect(r.lancamentos.map((l) => l.date)).toEqual(['2026-12-03']);
  });
  it('capturadoEm com formato certo mas data que não existe ("2026-02-30") lança: não é data civil válida, então é entrada fora do tipo', () => {
    expect(() => parseCajuLines([BASE], { capturadoEm: '2026-02-30' })).toThrow();
  });
  it('problema de uma linha leva o índice dela mesmo quando a linha anterior foi ignorada (cabeçalho), sem deslocar o índice', () => {
    const r = parseCajuLines([cab, { ...filha, valorTexto: 'R$ 45,90' }], ctx);
    expect(r.problemas).toEqual([{ indice: 1, codigo: 'sinal-indefinido' }]);
  });
});
