// QA r2 da A28: CSV e defesa contra fórmula após a correção d2a9878.
// O oráculo abaixo é escrito à parte (varredura caractere a caractere), e não copia a regex
// `GATILHO_FORMULA` de exportar.ts. A propriedade sem oráculo (invariante) não depende de regra
// nenhuma: nenhuma célula de texto pode começar, após espaços, com = + - @ sem apóstrofo na frente.
import { describe, expect, it } from 'vitest';
import {
  celulaCsv,
  serializarCsv,
  type TabelaExportada,
  type ValorExportado,
} from '../../src/application/exportar';

const ESPACOS = ' \t\r\n';
const SINAIS = '=+-@';

/** Oráculo: pula os espaços iniciais um a um; se o primeiro caractere real é sinal, ou se a
 * célula começa com tab/CR, a célula ganha apóstrofo. */
function esperadoCelula(s: string): string {
  let i = 0;
  while (i < s.length && ESPACOS.includes(s.charAt(i))) i++;
  const primeiro = s.charAt(i);
  const comSinal = primeiro !== '' && SINAIS.includes(primeiro);
  const tabOuCr = s.startsWith('\t') || s.startsWith('\r');
  return comSinal || tabOuCr ? `'${s}` : s;
}

/** Leitor RFC 4180 estrito: qualquer forma fora da gramática vira erro (não é lido em silêncio). */
function lerCsv(texto: string): string[][] {
  const s = texto.startsWith('\uFEFF') ? texto.slice(1) : texto;
  const linhas: string[][] = [];
  let linha: string[] = [];
  let i = 0;
  for (;;) {
    let campo = '';
    if (s[i] === '"') {
      i++;
      for (;;) {
        if (i >= s.length) throw new Error('aspas não fechadas');
        if (s[i] === '"') {
          if (s[i + 1] === '"') {
            campo += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        campo += s[i]!;
        i++;
      }
    } else {
      while (i < s.length && s[i] !== ',' && !s.startsWith('\r\n', i)) {
        if (s[i] === '"' || s[i] === '\n' || s[i] === '\r') {
          throw new Error(`caractere não citado na posição ${i}`);
        }
        campo += s[i]!;
        i++;
      }
    }
    linha.push(campo);
    if (i >= s.length) {
      linhas.push(linha);
      return linhas;
    }
    if (s[i] === ',') {
      i++;
      continue;
    }
    if (s.startsWith('\r\n', i)) {
      i += 2;
      linhas.push(linha);
      linha = [];
      if (i >= s.length) return linhas;
      continue;
    }
    throw new Error(`separador inesperado na posição ${i}`);
  }
}

const tabela = (nome: string, colunas: string[], linhas: ValorExportado[][]): TabelaExportada => ({
  nome,
  colunas,
  linhas: linhas.map((cels) => Object.fromEntries(colunas.map((c, i) => [c, cels[i] ?? null]))),
});

/** Gerador determinístico (mulberry32), com semente diferente da do dev. */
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
  ' ',
  ' ',
  '\t',
  '\r',
  '\n',
  '=',
  '+',
  '-',
  '@',
  "'",
  '"',
  ',',
  'a',
  'Z',
  'ç',
  '#',
  ';',
  '1',
];

function textoAleatorio(rnd: () => number, max = 10): string {
  const n = Math.floor(rnd() * (max + 1));
  let t = '';
  for (let i = 0; i < n; i++) t += ALFABETO[Math.floor(rnd() * ALFABETO.length)];
  return t;
}

describe('CSV r2: célula de texto contra o oráculo independente', () => {
  it('3000 textos aleatórios (espaços, tabs, quebras, sinais): célula = oráculo, uma linha de dado', () => {
    const rnd = prng(9001);
    for (let k = 0; k < 3000; k++) {
      const valor = textoAleatorio(rnd);
      const linhas = lerCsv(serializarCsv([tabela('t', ['v'], [[valor]])]));
      expect(linhas, `entrada ${JSON.stringify(valor)}`).toHaveLength(3);
      expect(linhas[2], `entrada ${JSON.stringify(valor)}`).toEqual([esperadoCelula(valor)]);
    }
  });

  it('invariante sem oráculo: a célula só ganha apóstrofo; depois dos espaços, nunca começa com sinal', () => {
    const rnd = prng(31337);
    for (let k = 0; k < 3000; k++) {
      const valor = textoAleatorio(rnd, 12);
      const celula = lerCsv(serializarCsv([tabela('t', ['v'], [[valor]])]))[2]![0]!;
      expect(celula === valor || celula === `'${valor}`, JSON.stringify(valor)).toBe(true);
      const semEspacos = celula.replace(/^[ \t\r\n]+/, '');
      expect(
        semEspacos.length === 0 || !SINAIS.includes(semEspacos.charAt(0)),
        JSON.stringify(celula),
      ).toBe(true);
    }
  });
});

describe('CSV r2: fórmula com espaços iniciais (correção do bug de baixa gravidade)', () => {
  it.each([
    [' =1+1', "' =1+1"],
    ['\n=1', "'\n=1"],
    ['\t+1', "'\t+1"],
    [' \r\n-2', "' \r\n-2"],
    ['   @SUM(A1)', "'   @SUM(A1)"],
    ['\t\t=cmd', "'\t\t=cmd"],
    [' =HYPERLINK("http://x")', `' =HYPERLINK("http://x")`],
    ['=1', "'=1"],
    ['-', "'-"],
    ['@', "'@"],
  ])('%j ganha apóstrofo antes do sinal', (entrada, esperado) => {
    const linhas = lerCsv(serializarCsv([tabela('t', ['v'], [[entrada]])]));
    expect(linhas[2]).toEqual([esperado]);
  });

  it.each([
    ['  abc', '  abc'],
    ["'=1", "'=1"],
    ['', ''],
    [' ', ' '],
    ['a=b', 'a=b'],
  ])('%j NÃO ganha apóstrofo (sem falso positivo)', (entrada, esperado) => {
    const linhas = lerCsv(serializarCsv([tabela('t', ['v'], [[entrada]])]));
    expect(linhas[2]).toEqual([esperado]);
  });

  it('número nunca recebe apóstrofo (centavos negativos continuam números crus)', () => {
    expect(celulaCsv(-1050)).toBe('-1050');
    expect(celulaCsv(0)).toBe('0');
    expect(celulaCsv(-1)).toBe('-1');
  });

  it('texto "-5" (não número) recebe apóstrofo, e o número -5 não', () => {
    const lidas = lerCsv(serializarCsv([tabela('t', ['v'], [['-5'], [-5]])]));
    expect(lidas[2]).toEqual(["'-5"]);
    expect(lidas[3]).toEqual(['-5']);
  });
});
