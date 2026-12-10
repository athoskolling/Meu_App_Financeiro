/** Regressões da A32 r2: tempo em entrada hostil, caracteres invisíveis e campos que não são texto. */
import { describe, expect, it } from 'vitest';
import { parseCajuLines, type LinhaCandidata } from '../../../src/domain/caju';

const CTX = { capturadoEm: '2026-12-04' };
const BASE: LinhaCandidata = {
  dataTexto: '02/12',
  descricao: 'PADARIA EXEMPLO',
  valorTexto: '-R$ 12,80',
  confianca: 0.97,
};

function medir<T>(f: () => T): { ms: number; valor: T } {
  const t0 = performance.now();
  const valor = f();
  return { ms: performance.now() - t0, valor };
}

describe('A32 r2: tempo limitado', () => {
  it('100 mil caracteres de sinal, espaços e "1 2" não travam e viram valor-invalido', () => {
    const entrada = { ...BASE, valorTexto: '-' + ' '.repeat(100_000) + '1 2' };
    const { ms, valor } = medir(() => parseCajuLines([entrada], CTX));
    expect(ms).toBeLessThan(200);
    expect(valor.problemas).toEqual([{ indice: 0, codigo: 'valor-invalido' }]);
  });

  it('valor muito longo vira valor-invalido; formas válidas seguem iguais', () => {
    const longo = parseCajuLines([{ ...BASE, valorTexto: '1'.repeat(65) }], CTX);
    expect(longo.problemas).toEqual([{ indice: 0, codigo: 'valor-invalido' }]);
    const r = parseCajuLines(
      [
        { ...BASE, valorTexto: '- R$ 1.234,56' },
        { ...BASE, valorTexto: 'R$ - 1,00' },
        { ...BASE, valorTexto: '+ 5', cor: 'verde' },
      ],
      CTX,
    );
    expect(r.lancamentos.map((l) => l.amount)).toEqual([-123456, -100, 500]);
  });

  it('data hostil também sai rápida', () => {
    const grande = ' '.repeat(100_000);
    const { ms } = medir(() =>
      parseCajuLines(
        [
          { ...BASE, dataTexto: '1' + grande + 'x' },
          { ...BASE, dataTexto: '1' + grande + 'de' + grande + 'x' },
        ],
        CTX,
      ),
    );
    expect(ms).toBeLessThan(500);
  });
});

describe('A32 r2: descrição só com caracteres invisíveis', () => {
  // U+200B, U+200C, U+200D, U+2060, U+FEFF (montados por código para ficarem legíveis aqui).
  const inv = [0x200b, 0x200c, 0x200d, 0x2060, 0xfeff].map((c) => String.fromCodePoint(c));

  it.each([0, 1, 2, 3, 4])('descricao só com o invisível %i vira descricao-vazia', (i) => {
    const descricao = ' ' + (inv[i] ?? '') + ' ';
    const r = parseCajuLines([{ ...BASE, descricao }], CTX);
    expect(r.lancamentos).toEqual([]);
    expect(r.problemas).toEqual([{ indice: 0, codigo: 'descricao-vazia' }]);
  });

  it('descricao com todos os invisíveis juntos vira descricao-vazia', () => {
    const r = parseCajuLines([{ ...BASE, descricao: inv.join('') }], CTX);
    expect(r.problemas).toEqual([{ indice: 0, codigo: 'descricao-vazia' }]);
  });

  it('texto visível com invisível no meio fica como está', () => {
    const descricao = 'PADA' + (inv[0] ?? '') + 'RIA';
    const r = parseCajuLines([{ ...BASE, descricao }], CTX);
    expect(r.lancamentos[0]?.description).toBe(descricao);
  });
});

describe('A32 r2: campos que não são texto não derrubam o print', () => {
  const ruim = (campo: string, v: unknown): LinhaCandidata => ({ ...BASE, [campo]: v });

  it.each([
    ['dataTexto', null, 'data-nao-reconhecida'],
    ['valorTexto', null, 'valor-invalido'],
    ['descricao', null, 'descricao-vazia'],
    ['valorTexto', 12, 'valor-invalido'],
    ['horaTexto', 5, 'hora-invalida'],
    ['statusTexto', 5, 'estado-desconhecido'],
  ])('%s = %j vira %s e as outras linhas seguem', (campo, valor, codigo) => {
    const r = parseCajuLines([BASE, ruim(campo, valor), BASE], CTX);
    expect(r.lancamentos).toHaveLength(2);
    expect(r.problemas).toEqual([{ indice: 1, codigo }]);
  });
});
