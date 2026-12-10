/** QA da r2 da A32 (issue #167): ReDoS, limite de 64 caracteres, invisíveis e campos não-texto. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCajuLines, type LinhaCandidata } from '../../src/domain/caju';

const CTX = { capturadoEm: '2026-12-04' };
const BASE: LinhaCandidata = {
  dataTexto: '02/12',
  descricao: 'PADARIA EXEMPLO',
  valorTexto: '-R$ 12,80',
  confianca: 0.97,
};

// Regex da r1 (antes da correção) e a da r2 (cópia para o oráculo).
const REGEX_ANTIGA = /^([+-])?\s*(?:R\$)?\s*([+-])?\s*(\S+)$/;
const REGEX_NOVA = /^(?:([+-])\s*)?(?:R\$\s*)?(?:([+-])\s*)?(\S+)$/;
const FONTE = readFileSync(new URL('../../src/domain/caju/parser.ts', import.meta.url), 'utf8');

function medir(f: () => unknown): number {
  const t0 = performance.now();
  f();
  return performance.now() - t0;
}

/** Gerador determinístico (mulberry32): a mesma semente sempre gera os mesmos casos. */
function prng(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grupos(m: RegExpExecArray | null): string | null {
  return m === null ? null : JSON.stringify([m[1] ?? null, m[2] ?? null, m[3] ?? null]);
}

describe('QA r2 A32: ReDoS no valor', () => {
  it('o código do parser tem exatamente a regex testada aqui', () => {
    expect(FONTE).toContain(REGEX_NOVA.source);
  });

  const ATAQUES: [string, (n: number) => string][] = [
    ['sinal + espaços + "1 2"', (n) => '-' + ' '.repeat(n) + '1 2'],
    ['"R$" + espaços + "1 2"', (n) => 'R$' + ' '.repeat(n) + '1 2'],
    ['sinal + tabs + "1 2"', (n) => '-' + '\t'.repeat(n) + '1 2'],
    ['sinal + NBSP + "1 2"', (n) => '-' + ' '.repeat(n) + '1 2'],
    ['misto (espaço, tab, NBSP)', (n) => '-' + ' \t '.repeat(n) + '1 2'],
    ['"- " repetido + "1 2"', (n) => '- '.repeat(n) + '1 2'],
    ['"R$ " repetido + "- 1 2"', (n) => 'R$ '.repeat(n) + '- 1 2'],
  ];

  for (const [nome, gera] of ATAQUES) {
    it(`regex nova, ${nome}: até 100 mil em menos de 200 ms por caso`, () => {
      for (const n of [1_000, 10_000, 100_000]) {
        const s = gera(n);
        expect(
          medir(() => REGEX_NOVA.exec(s)),
          `N=${n}`,
        ).toBeLessThan(200);
      }
    });

    it(`parseCajuLines, ${nome}: 100 mil em menos de 200 ms e valor-invalido`, () => {
      const s = gera(100_000);
      let resultado: ReturnType<typeof parseCajuLines> | undefined;
      const ms = medir(() => {
        resultado = parseCajuLines([{ ...BASE, valorTexto: s }], CTX);
      });
      expect(ms).toBeLessThan(200);
      expect(resultado?.problemas).toEqual([{ indice: 0, codigo: 'valor-invalido' }]);
    });
  }

  const ALFABETO = [
    '+',
    '-',
    '−',
    '–',
    'R',
    '$',
    ' ',
    '\t',
    ' ',
    '　',
    '1',
    '2',
    '0',
    '9',
    ',',
    '.',
    'a',
    '​',
    '﻿',
  ];
  const TOKENS = [
    '+',
    '-',
    'R$',
    ' ',
    '\t',
    ' ',
    '1',
    '2',
    '0',
    ',',
    '.',
    '12,34',
    '1.234,56',
    '​',
    'x',
  ];

  function sorteio(rnd: () => number, tabela: string[], max: number): string {
    const n = Math.floor(rnd() * (max + 1));
    let s = '';
    for (let i = 0; i < n; i++) s += tabela[Math.floor(rnd() * tabela.length)] ?? '';
    return s;
  }

  it('diferencial: 100 mil textos aleatórios curtos dão os mesmos grupos capturados (texto aparado)', () => {
    const rnd = prng(20261210);
    let casamentos = 0;
    const divergentes: string[] = [];
    const divergentesCrus: string[] = [];
    const ms = medir(() => {
      for (let i = 0; i < 100_000; i++) {
        const cru = i % 2 === 0 ? sorteio(rnd, ALFABETO, 30) : sorteio(rnd, TOKENS, 12);
        const aparado = cru.trim();
        const antiga = grupos(REGEX_ANTIGA.exec(aparado));
        if (antiga !== null) casamentos++;
        if (antiga !== grupos(REGEX_NOVA.exec(aparado))) divergentes.push(aparado);
        if (grupos(REGEX_ANTIGA.exec(cru)) !== grupos(REGEX_NOVA.exec(cru)))
          divergentesCrus.push(cru);
      }
    });
    expect(divergentes).toEqual([]);
    expect(casamentos).toBeGreaterThan(5_000);
    // Sem aparar, a regex nova só pode divergir quando o texto começa com espaço (o parser sempre apara antes).
    expect(divergentesCrus.every((s) => /^\s/.test(s))).toBe(true);
    expect(ms).toBeLessThan(2_000);
  });
});

describe('QA r2 A32: limite de 64 caracteres', () => {
  const comTamanho = (n: number): string => '-' + ' '.repeat(n - 5) + '1,00';

  it('64 caracteres passa e 65 vira valor-invalido', () => {
    expect(comTamanho(64)).toHaveLength(64);
    const ok = parseCajuLines([{ ...BASE, valorTexto: comTamanho(64) }], CTX);
    expect(ok.problemas).toEqual([]);
    expect(ok.lancamentos[0]?.amount).toBe(-100);
    const ruim = parseCajuLines([{ ...BASE, valorTexto: comTamanho(65) }], CTX);
    expect(ruim.problemas).toEqual([{ indice: 0, codigo: 'valor-invalido' }]);
  });

  it('valores legítimos (até 15 dígitos com pontos e vírgula, R$, sinal e espaços) nunca são barrados pelo limite', () => {
    const rnd = prng(64);
    const esperados: number[] = [];
    const linhas: LinhaCandidata[] = [];
    for (let i = 0; i < 2_000; i++) {
      const digitos = 1 + Math.floor(rnd() * 15);
      const cents = 1 + (Math.floor(rnd() * 10 ** digitos) % 999_999_999_999_999);
      const inteiro = Math.floor(cents / 100);
      const frac = String(cents % 100).padStart(2, '0');
      const numero = `${String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${frac}`;
      const sinal = ['', '-', '+'][Math.floor(rnd() * 3)] ?? '';
      const moeda = rnd() < 0.5 ? 'R$' : '';
      const sp = (): string => ' '.repeat(Math.floor(rnd() * 4));
      const tokens = (rnd() < 0.5 ? [sinal, moeda] : [moeda, sinal])
        .concat(numero)
        .filter((t) => t !== '');
      const valorTexto = tokens.map((t, j) => (j === 0 ? '' : sp()) + t).join('');
      const negativo = sinal === '-' || (sinal === '' && rnd() < 0.5);
      // Cor coerente com o sinal (sem sinal, a cor decide): o caso testado é o do limite, não o de conflito.
      const cor = negativo ? 'vermelho' : 'verde';
      expect(valorTexto.length).toBeLessThanOrEqual(64);
      esperados.push(negativo ? -cents : cents);
      linhas.push({
        ...BASE,
        valorTexto,
        cor: cor,
        descricao: 'LINHA ' + i,
      });
    }
    const r = parseCajuLines(linhas, CTX);
    expect(r.problemas).toEqual([]);
    expect(r.lancamentos.map((l) => l.amount)).toEqual(esperados);
    expect(JSON.stringify(parseCajuLines(linhas, CTX))).toBe(JSON.stringify(r));
  });
});

describe('QA r2 A32: descrição só com invisíveis', () => {
  const INVISIVEIS = [
    0x200b, 0x200c, 0x200d, 0x2060, 0xfeff, 0x00ad, 0x200e, 0x200f, 0x202e, 0x2066, 0x180e,
  ];

  it.each(INVISIVEIS)('U+%s sozinho (com espaços) vira descricao-vazia', (cp) => {
    const c = String.fromCodePoint(cp);
    const r = parseCajuLines([{ ...BASE, descricao: ' ' + c + ' ' + c }], CTX);
    expect(r.lancamentos).toEqual([]);
    expect(r.problemas).toEqual([{ indice: 0, codigo: 'descricao-vazia' }]);
  });

  it('invisível seguido de reticências vira descricao-vazia', () => {
    const r = parseCajuLines([{ ...BASE, descricao: '​…' }], CTX);
    expect(r.problemas).toEqual([{ indice: 0, codigo: 'descricao-vazia' }]);
  });

  it('NBSP e espaços largos sozinhos viram descricao-vazia', () => {
    const r = parseCajuLines(
      [
        { ...BASE, descricao: ' 　' },
        { ...BASE, descricao: ' ​ ​ ' },
      ],
      CTX,
    );
    expect(r.problemas).toEqual([
      { indice: 0, codigo: 'descricao-vazia' },
      { indice: 1, codigo: 'descricao-vazia' },
    ]);
  });

  it.each(INVISIVEIS)('texto visível com U+%s no meio fica exatamente como veio', (cp) => {
    const descricao = 'PADA' + String.fromCodePoint(cp) + 'RIA EXEMPLO';
    const r = parseCajuLines([{ ...BASE, descricao }], CTX);
    expect(r.problemas).toEqual([]);
    expect(r.lancamentos[0]?.description).toBe(descricao);
  });
});

describe('QA r2 A32: campos que não são texto', () => {
  const CAMPOS: [keyof LinhaCandidata, string, unknown[]][] = [
    ['dataTexto', 'data-nao-reconhecida', [null, 0, 12, true, {}, []]],
    ['valorTexto', 'valor-invalido', [null, 0, 12, true, {}, []]],
    ['descricao', 'descricao-vazia', [null, 0, 12, true, {}, []]],
    ['horaTexto', 'hora-invalida', [null, 0, 12, true, {}, []]],
    ['statusTexto', 'estado-desconhecido', [null, 0, 12, true, {}, []]],
    ['confianca', 'confianca-invalida', [null, '0,97', true, {}, [], NaN]],
  ];

  for (const [campo, codigo, valores] of CAMPOS) {
    for (const v of valores) {
      it(`${campo} = ${JSON.stringify(v) ?? String(v)} vira ${codigo}, sem lançar, e as outras linhas seguem`, () => {
        const ruim = { ...BASE, [campo]: v };
        let r: ReturnType<typeof parseCajuLines> | undefined;
        expect(() => {
          r = parseCajuLines([BASE, ruim, BASE], CTX);
        }).not.toThrow();
        expect(r?.lancamentos).toHaveLength(2);
        expect(r?.problemas).toEqual([{ indice: 1, codigo }]);
      });
    }
  }

  it('cor que não é texto não derruba a linha (com sinal explícito, a cor é ignorada)', () => {
    const r = parseCajuLines([{ ...BASE, cor: 5 as unknown as LinhaCandidata['cor'] }], CTX);
    expect(r.problemas).toEqual([]);
    expect(r.lancamentos[0]?.amount).toBe(-1280);
  });

  it.fails(
    'BUG (média): cabeçalho de dia com valorTexto null não aplica a data, e a linha seguinte herda o dia anterior',
    () => {
      const linhas: LinhaCandidata[] = [
        { ...BASE, dataTexto: '02/12', descricao: 'ANTIGA', valorTexto: '-R$ 1,00' },
        {
          dataTexto: '03/12',
          descricao: '',
          valorTexto: null as unknown as string,
          confianca: 0.9,
        },
        { ...BASE, dataTexto: '', descricao: 'NOVA', valorTexto: '-R$ 2,00' },
      ];
      const r = parseCajuLines(linhas, CTX);
      expect(r.lancamentos.find((l) => l.description === 'NOVA')?.date).toBe('2026-12-03');
    },
  );

  it.fails(
    'BUG (média): cabeçalho de dia com descricao null não aplica a data, e a linha seguinte herda o dia anterior',
    () => {
      const linhas: LinhaCandidata[] = [
        { ...BASE, dataTexto: '02/12', descricao: 'ANTIGA', valorTexto: '-R$ 1,00' },
        {
          dataTexto: '03/12',
          descricao: null as unknown as string,
          valorTexto: '',
          confianca: 0.9,
        },
        { ...BASE, dataTexto: '', descricao: 'NOVA', valorTexto: '-R$ 2,00' },
      ];
      const r = parseCajuLines(linhas, CTX);
      expect(r.lancamentos.find((l) => l.description === 'NOVA')?.date).toBe('2026-12-03');
    },
  );

  it('controle: o mesmo cabeçalho com texto vazio em vez de null aplica a data', () => {
    const linhas: LinhaCandidata[] = [
      { ...BASE, dataTexto: '02/12', descricao: 'ANTIGA', valorTexto: '-R$ 1,00' },
      { dataTexto: '03/12', descricao: '', valorTexto: '', confianca: 0.9 },
      { ...BASE, dataTexto: '', descricao: 'NOVA', valorTexto: '-R$ 2,00' },
    ];
    const r = parseCajuLines(linhas, CTX);
    expect(r.lancamentos.find((l) => l.description === 'NOVA')?.date).toBe('2026-12-03');
  });

  it.fails('BUG (baixa): item nulo na lista lança TypeError em vez de virar problema', () => {
    expect(() => parseCajuLines([BASE, null as unknown as LinhaCandidata], CTX)).not.toThrow();
  });
});
