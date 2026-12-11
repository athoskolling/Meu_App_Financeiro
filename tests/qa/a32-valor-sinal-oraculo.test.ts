/**
 * QA da A32 (issue #167): valor, sinal e centavos do parser contra um oráculo independente.
 *
 * Regras conferidas (spec 5.1, 5.2, 9.3 e o topo de tests/domain/caju/parser.test.ts):
 * - dinheiro é inteiro em centavos, com sinal (entrada positiva, saída negativa);
 * - prefixo e cor: prefixo vence a cor; prefixo e cor em conflito pedem revisão; sem prefixo, a cor decide;
 * - sem prefixo e sem cor o sinal não é adivinhado (sinal-indefinido);
 * - "R$ 12" sem centavos é 1200; sem vírgula com três dígitos ou mais é valor-invalido (não adivinha).
 *
 * Dados sintéticos. Nenhum valor vem de print real.
 */
import { describe, expect, it } from 'vitest';
import {
  linhaParaTransacao,
  parseCajuLines,
  type CodigoProblema,
  type Cor,
  type LinhaCandidata,
} from '../../src/domain/caju';
import { validateTransaction } from '../../src/domain/transactions';

/** Gerador pseudoaleatório com semente fixa (reprodutível, sem dependência nova). */
function gerador(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CAPTURA = '2026-12-04';

function linha(valorTexto: string, cor?: Cor): LinhaCandidata {
  const l: LinhaCandidata = {
    dataTexto: '02/12',
    descricao: 'PADARIA EXEMPLO',
    valorTexto,
    confianca: 0.9,
  };
  if (cor !== undefined) l.cor = cor;
  return l;
}

/** Formato brasileiro de centavos inteiros: 123456 -> "1.234,56". */
function formatoBR(c: number): string {
  const inteiro = Math.floor(c / 100).toString();
  const grupos: string[] = [];
  for (let i = inteiro.length; i > 0; i -= 3) grupos.unshift(inteiro.slice(Math.max(0, i - 3), i));
  return `${grupos.join('.')},${String(c % 100).padStart(2, '0')}`;
}

type Sinal = '-' | '+' | null;
const PREFIXOS: readonly [string, Sinal][] = [
  ['-', '-'],
  ['−', '-'], // menos Unicode
  ['–', '-'], // travessão
  ['—', '-'], // travessão longo
  ['+', '+'],
  ['', null],
];
const CORES: readonly (Cor | undefined)[] = [undefined, 'vermelho', 'verde', 'neutro'];

/** Oráculo: o que a regra publicada manda para um valor com centavos `c` (positivo), prefixo e cor. */
function previsto(
  sinal: Sinal,
  cor: Cor | undefined,
  c: number,
): { amount: number } | CodigoProblema {
  if (sinal === '-') return cor === 'verde' ? 'sinal-conflitante' : { amount: -c };
  if (sinal === '+') return cor === 'vermelho' ? 'sinal-conflitante' : { amount: c };
  if (cor === 'vermelho') return { amount: -c };
  if (cor === 'verde') return { amount: c };
  return 'sinal-indefinido';
}

function conferirValor(
  texto: string,
  cor: Cor | undefined,
  esperado: { amount: number } | CodigoProblema,
): string | null {
  const r = parseCajuLines([linha(texto, cor)], { capturadoEm: CAPTURA });
  if (typeof esperado === 'string') {
    const ok =
      r.lancamentos.length === 0 && r.problemas.length === 1 && r.problemas[0]?.codigo === esperado;
    return ok
      ? null
      : `"${texto}" cor=${cor ?? '-'}: esperado ${esperado}, obtido ${JSON.stringify(r)}`;
  }
  const l = r.lancamentos[0];
  if (r.problemas.length !== 0 || l === undefined || l.amount !== esperado.amount) {
    return `"${texto}" cor=${cor ?? '-'}: esperado ${esperado.amount}, obtido ${JSON.stringify(r)}`;
  }
  if (!Number.isSafeInteger(l.amount)) return `"${texto}": amount não é inteiro seguro`;
  return null;
}

describe('A32-QA: valor em centavos e sinal, contra o oráculo', () => {
  it('centavos aleatórios e nas bordas, com todos os prefixos, formatos e cores', () => {
    const rnd = gerador(20261204);
    const valores: number[] = [1, 9, 10, 99, 100, 101, 999, 1000, 9999, 100000, 99999999999999];
    for (let i = 0; i < 3000; i += 1) {
      // De 1 centavo a 10^13 (até 13 dígitos inteiros e 2 de centavos, dentro da faixa segura).
      valores.push(1 + Math.floor(rnd() * 10 ** (1 + Math.floor(rnd() * 13))));
    }
    const falhas: string[] = [];
    let conferidos = 0;
    for (const c of valores) {
      for (const [pre, sinal] of PREFIXOS) {
        for (const cor of CORES) {
          const num = formatoBR(c);
          const formatos = [`${pre}R$ ${num}`, `${pre}R$${num}`, `R$ ${pre}${num}`];
          for (const texto of formatos) {
            const erro = conferirValor(texto, cor, previsto(sinal, cor, c));
            if (erro !== null) falhas.push(erro);
            conferidos += 1;
          }
        }
      }
    }
    expect(conferidos).toBeGreaterThan(100_000);
    expect(falhas.slice(0, 5)).toEqual([]);
    expect(falhas.length).toBe(0);
  });

  it('sem centavos: "R$ n" com n de 1 a 99 é n × 100 centavos, com o sinal certo', () => {
    const falhas: string[] = [];
    for (let n = 1; n <= 99; n += 1) {
      for (const [pre, sinal] of PREFIXOS) {
        for (const cor of CORES) {
          const erro = conferirValor(`${pre}R$ ${n}`, cor, previsto(sinal, cor, n * 100));
          if (erro !== null) falhas.push(erro);
        }
      }
    }
    expect(falhas.slice(0, 5)).toEqual([]);
  });

  it('a regra de "R$ 12" sem centavos tem lacunas: 100 a 999 sem vírgula e com zero à esquerda são valor-invalido', () => {
    const falhas: string[] = [];
    for (let n = 100; n <= 999; n += 1) {
      const erro = conferirValor(`-R$ ${n}`, undefined, 'valor-invalido');
      if (erro !== null) falhas.push(erro);
    }
    for (const texto of ['-R$ 05', '-R$ 00', '-R$ 0', '-R$ 012,50', '-R$ 01,50', '-R$ 0,5']) {
      const erro = conferirValor(texto, undefined, 'valor-invalido');
      if (erro !== null) falhas.push(erro);
    }
    expect(falhas).toEqual([]);
  });

  it('formas que o OCR costuma errar nunca viram valor: sempre valor-invalido', () => {
    const invalidos = [
      '1,5',
      '1,555',
      '1,',
      ',50',
      '12,8',
      '12,',
      '1 234,56',
      '1.00,00',
      '1.0000,00',
      '1.234',
      '1234.567,89',
      '12.80',
      '1,00,00',
      '1O,00',
      'l2,80',
      'R$',
      'R$ -',
      '-',
      '--R$ 1,00',
      '+-R$ 1,00',
      '-R$ R$ 1,00',
      '12,80-',
      '12,80 -',
      'R$ 12,80 (confirmar)',
      '1​2,80',
      '١٢,٨٠',
      '－R$ 12,80',
      'R$ ٢٠,٠٠',
    ];
    const falhas: string[] = [];
    for (const texto of invalidos) {
      const erro = conferirValor(texto, undefined, 'valor-invalido');
      if (erro !== null) falhas.push(erro);
    }
    expect(falhas).toEqual([]);
  });

  it('zero é sinalizado com qualquer prefixo e cor, e nunca vira lançamento', () => {
    const falhas: string[] = [];
    for (const texto of ['R$ 0,00', '-R$ 0,00', '+R$ 0,00', '−R$ 0,00', 'R$ 0,00 ']) {
      for (const cor of CORES) {
        const erro = conferirValor(texto, cor, 'valor-zero');
        if (erro !== null) falhas.push(erro);
      }
    }
    expect(falhas).toEqual([]);
  });

  it('o limite de 15 dígitos: 14 dígitos (com centavos) passam, 16 ou mais viram valor-invalido', () => {
    expect(
      conferirValor('-R$ 999.999.999.999,99', undefined, { amount: -99999999999999 }),
    ).toBeNull();
    expect(conferirValor('-R$ 9.999.999.999.999.999,99', undefined, 'valor-invalido')).toBeNull();
    // 13 dígitos inteiros + 2 de centavos = 15 dígitos: ainda dentro do limite e exato.
    expect(
      conferirValor('-R$ 9.999.999.999.999,99', undefined, { amount: -999999999999999 }),
    ).toBeNull();
  });
});

describe('A32-QA: invariantes de todo lançamento que sai do parser', () => {
  it('amount é inteiro seguro, com sinal coerente com o tipo, e passa por validateTransaction', () => {
    const rnd = gerador(7);
    const falhas: string[] = [];
    for (let i = 0; i < 2000; i += 1) {
      const c = 1 + Math.floor(rnd() * 10 ** (1 + Math.floor(rnd() * 12)));
      const [pre] = PREFIXOS[Math.floor(rnd() * PREFIXOS.length)] ?? ['', null];
      const cor = CORES[Math.floor(rnd() * CORES.length)];
      const r = parseCajuLines([linha(`${pre}R$ ${formatoBR(c)}`, cor)], { capturadoEm: CAPTURA });
      for (const l of r.lancamentos) {
        const t = linhaParaTransacao(l, 'conta-sintetica');
        const v = validateTransaction(t);
        if (!v.ok) falhas.push(`validateTransaction recusou: ${JSON.stringify(v.problems)}`);
        if (!Number.isSafeInteger(l.amount)) falhas.push('amount não inteiro seguro');
        if (t.type === 'income' && !(l.amount > 0)) falhas.push('income com amount não positivo');
        if (t.type === 'expense' && !(l.amount < 0)) falhas.push('expense com amount não negativo');
        if (Object.is(l.amount, -0)) falhas.push('amount -0');
      }
    }
    expect(falhas.slice(0, 5)).toEqual([]);
  });

  it('todo lançamento tem data civil entre captura - 45 dias e a captura, e a saída tem problemas em ordem de índice', () => {
    const rnd = gerador(99);
    const dataTextos = [
      'Hoje',
      'Ontem',
      '02/12',
      '29/02',
      '31/11',
      '20/12',
      '21/10',
      'Amanhã',
      'x',
      '02/12/2026',
      '30/12',
    ];
    const linhas: LinhaCandidata[] = [];
    for (let i = 0; i < 300; i += 1) {
      const dataTexto = dataTextos[Math.floor(rnd() * dataTextos.length)] ?? '';
      linhas.push({
        dataTexto,
        descricao: `LINHA ${i}`,
        valorTexto: rnd() < 0.2 ? '' : '-R$ 1,00',
        cor: rnd() < 0.5 ? 'vermelho' : undefined,
        confianca: 0.5,
      });
    }
    const r = parseCajuLines(linhas, { capturadoEm: CAPTURA });
    const cap = Date.parse(`${CAPTURA}T00:00:00Z`);
    for (const l of r.lancamentos) {
      const t = Date.parse(`${l.date}T00:00:00Z`);
      expect(Number.isNaN(t)).toBe(false);
      expect(t <= cap).toBe(true);
      expect((cap - t) / 86_400_000).toBeLessThanOrEqual(45);
    }
    const indices = r.problemas.map((p) => p.indice);
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    expect(new Set(indices).size).toBe(indices.length);
    // Ordem de entrada: a descrição "LINHA n" sai com n crescente.
    const ns = r.lancamentos.map((l) => Number(l.description.replace('LINHA ', '')));
    expect(ns).toEqual([...ns].sort((a, b) => a - b));
  });
});
