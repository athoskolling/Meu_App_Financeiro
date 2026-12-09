// QA da A28: CSV (aspas, vírgula, quebra de linha, fórmula, negativos, nulos).
// Verifica o CSV de ponta a ponta com um leitor RFC 4180 independente do código de produção.
// Dados sintéticos; gerador semeado (determinístico), sem dependência nova.
import { describe, expect, it } from 'vitest';
import {
  celulaCsv,
  serializarCsv,
  type TabelaExportada,
  type ValorExportado,
} from '../../src/application/exportar';

/** Leitor RFC 4180 mínimo: aspas com "" , campos com vírgula e quebras, CRLF entre linhas. */
function lerCsv(texto: string): string[][] {
  const s = texto.startsWith('﻿') ? texto.slice(1) : texto;
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let emAspas = false;
  let abriuAspas = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (emAspas) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          campo += '"';
          i++;
        } else emAspas = false;
      } else campo += c;
    } else if (c === '"' && campo === '' && !abriuAspas) {
      emAspas = true;
      abriuAspas = true;
    } else if (c === ',') {
      linha.push(campo);
      campo = '';
      abriuAspas = false;
    } else if (c === '\r' && s[i + 1] === '\n') {
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
      abriuAspas = false;
      i++;
    } else {
      if (c === '"') throw new Error(`aspas soltas no CSV na posição ${i}`);
      campo += c;
    }
  }
  if (emAspas) throw new Error('aspas não fechadas');
  if (campo !== '' || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

/** Gerador determinístico (mulberry32). */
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

const ALFABETO = [
  'a',
  'Z',
  '7',
  ' ',
  ' ',
  ',',
  ',',
  '"',
  '"',
  '\n',
  '\r',
  '\t',
  '=',
  '+',
  '-',
  '@',
  "'",
  ';',
  '#',
  '\\',
  'ç',
  'é',
  'ã',
  '|',
  '%',
  ' ',
];

function textoAleatorio(rnd: () => number, max = 14): string {
  const n = Math.floor(rnd() * (max + 1));
  let t = '';
  for (let i = 0; i < n; i++) t += ALFABETO[Math.floor(rnd() * ALFABETO.length)];
  return t;
}

/** Oráculo independente (varredura caractere a caractere, sem regex): prefixo `'` se o primeiro
 * caractere após espaços é = + - @, ou se começa com tab/CR. */
function esperadoComGuarda(s: string): string {
  let i = 0;
  while (i < s.length && ' \t\r\n'.includes(s.charAt(i))) i++;
  const p = s.charAt(i);
  const sinal = p !== '' && '=+-@'.includes(p);
  return sinal || s.startsWith('\t') || s.startsWith('\r') ? `'${s}` : s;
}

const tabela = (nome: string, colunas: string[], linhas: ValorExportado[][]): TabelaExportada => ({
  nome,
  colunas,
  linhas: linhas.map((cels) => Object.fromEntries(colunas.map((c, i) => [c, cels[i] ?? null]))),
});

describe('CSV: propriedade de ida e volta (texto aleatório)', () => {
  it('toda célula de texto volta igual (ou com apóstrofo de guarda), sem quebrar a linha', () => {
    const rnd = prng(20261208);
    for (let k = 0; k < 1500; k++) {
      const valor = textoAleatorio(rnd);
      const csv = serializarCsv([tabela('t', ['v'], [[valor]])]);
      const linhas = lerCsv(csv);
      // #tabela, cabeçalho, uma linha de dado
      expect(linhas, `entrada ${JSON.stringify(valor)}`).toHaveLength(3);
      expect(linhas[2], `entrada ${JSON.stringify(valor)}`).toEqual([esperadoComGuarda(valor)]);
    }
  });

  it('colunas: largura constante em todas as linhas de uma seção, com vírgulas e quebras', () => {
    const rnd = prng(42);
    const colunas = ['a', 'b', 'c', 'd'];
    const linhas: ValorExportado[][] = [];
    for (let k = 0; k < 300; k++) {
      linhas.push([
        textoAleatorio(rnd),
        Math.floor(rnd() * 2_000_000) - 1_000_000,
        rnd() < 0.2 ? null : textoAleatorio(rnd),
        textoAleatorio(rnd),
      ]);
    }
    const lidas = lerCsv(serializarCsv([tabela('x', colunas, linhas)]));
    // linhas: [#tabela], [cabeçalho], 300 dados
    expect(lidas.slice(2).every((l) => l.length === 4)).toBe(true);
    expect(lidas[1]).toEqual(colunas);
    lidas.slice(2).forEach((l, i) => {
      const esperado = linhas[i]!;
      expect(l[1]).toBe(String(esperado[1]));
      expect(l[0]).toBe(esperadoComGuarda(esperado[0] as string));
    });
  });

  it('seções: separadas por UMA linha em branco; #tabela num texto não vira seção', () => {
    const csv = serializarCsv([
      tabela('primeira', ['d'], [['#tabela,falso'], ['#tabela']]),
      tabela('segunda', ['d'], [['x']]),
    ]);
    const lidas = lerCsv(csv);
    // marca de seção = linha de 2 campos `#tabela,<nome>`; a célula `#tabela` sozinha é dado
    const marcas = lidas.filter((l) => l.length === 2 && l[0] === '#tabela').map((l) => l[1]);
    expect(marcas).toEqual(['primeira', 'segunda']);
    // a célula "#tabela,falso" tem vírgula, então sai entre aspas e não é linha de seção
    expect(csv).toContain('"#tabela,falso"');
    expect(lidas.some((l) => l.length === 1 && l[0] === '')).toBe(true);
  });
});

describe('CSV: casos fixos', () => {
  it.each([
    ['aspas duplas', 'diz "oi"', '"diz ""oi"""'],
    ['vírgula', 'Padaria, Pão', '"Padaria, Pão"'],
    ['quebra LF', 'a\nb', '"a\nb"'],
    ['quebra CRLF', 'a\r\nb', '"a\r\nb"'],
    ['acentos', 'Ação São João', 'Ação São João'],
    ['separador de linha Unicode (U+2028) fica cru, sem aspas', 'a b', 'a b'],
    ['espaço no início pede aspas', ' x', '" x"'],
    ['espaço no fim pede aspas', 'x ', '"x "'],
    ['só aspas: abre, duplica e fecha', '"', '""""'],
  ] as const)('%s', (_n, entrada, saida) => {
    expect(celulaCsv(entrada)).toBe(saida);
  });

  it.each(['=', '+', '-', '@', '\t', '\r'])(
    'texto que começa com %j ganha apóstrofo (não vira fórmula)',
    (ini) => {
      const lida = lerCsv(serializarCsv([tabela('t', ['v'], [[`${ini}SUM(A1)`]])]));
      expect(lida[2]![0]!.startsWith("'")).toBe(true);
    },
  );

  it('HYPERLINK e DDE disfarçados com aspas continuam neutros', () => {
    const lida = lerCsv(
      serializarCsv([tabela('t', ['v'], [['=HYPERLINK("http://x","clique")'], ['@SUM(1+1)*cmd']])]),
    );
    expect(lida[2]![0]).toBe(`'=HYPERLINK("http://x","clique")`);
    expect(lida[3]![0]).toBe("'@SUM(1+1)*cmd");
  });

  it('negativos e zero saem como número cru, sem apóstrofo (valor monetário continua numérico)', () => {
    const lida = lerCsv(serializarCsv([tabela('t', ['v'], [[-1050], [0], [-1], [2 ** 53 - 1]])]));
    expect(lida.slice(2).map((l) => l[0])).toEqual(['-1050', '0', '-1', String(2 ** 53 - 1)]);
  });

  it('nulo e undefined viram campo vazio; nunca a palavra null/undefined', () => {
    const csv = serializarCsv([tabela('t', ['a', 'b'], [[null, null]])]);
    expect(csv).not.toMatch(/null|undefined/);
    expect(lerCsv(csv)[2]).toEqual(['', '']);
  });

  it('booleano sai como true/false', () => {
    expect(celulaCsv(true)).toBe('true');
    expect(celulaCsv(false)).toBe('false');
  });

  it('BOM UTF-8 aparece uma única vez, no começo', () => {
    const csv = serializarCsv([tabela('t', ['v'], [['x']]), tabela('u', ['v'], [['y']])]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.indexOf('﻿', 1)).toBe(-1);
  });

  it('terminação CRLF, nunca LF puro, nas linhas do arquivo', () => {
    const csv = serializarCsv([tabela('t', ['v'], [['x'], ['y']])]);
    expect(csv.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });
});

describe('CSV: lacunas conhecidas (documentadas)', () => {
  // Defesa contra fórmula: o Excel e o LibreOffice podem ignorar espaço inicial ao decidir
  // se a célula é fórmula. OWASP (CSV Injection) sugere checar após remover o espaço inicial.
  // [VERIFICAR] comportamento no Excel e no LibreOffice. Severidade baixa (defesa em profundidade).
  it('BUG (baixa): " =HYPERLINK(...)" com espaço antes do sinal não ganha apóstrofo', () => {
    const lida = lerCsv(serializarCsv([tabela('t', ['v'], [[' =HYPERLINK("http://x")']])]));
    expect(lida[2]![0]!.trimStart().startsWith("'")).toBe(true);
  });
});
