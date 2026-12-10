/** QA da r4 da A32 (issue #167): combinações da regra de cabeçalho que falhou e reticências por code point. */
import { describe, expect, it } from 'vitest';
import { parseCajuLines, type LinhaCandidata, type ResultadoCaju } from '../../src/domain/caju';

const CTX = { capturadoEm: '2026-12-04' };
const vazia = (o: Partial<LinhaCandidata> = {}): LinhaCandidata => ({
  dataTexto: '',
  descricao: '',
  valorTexto: '',
  confianca: 0.9,
  ...o,
});
const PREFIXO: LinhaCandidata[] = [
  vazia({ dataTexto: '02/12' }),
  { dataTexto: '', descricao: 'ANTIGA', valorTexto: '-R$ 1,00', confianca: 0.97 },
];
const NOVA: LinhaCandidata = {
  dataTexto: '',
  descricao: 'NOVA',
  valorTexto: '-R$ 2,00',
  confianca: 0.97,
};
const SALDO: LinhaCandidata = {
  dataTexto: '',
  descricao: 'Saldo',
  valorTexto: '1.000,00',
  confianca: 0.97,
};
const dataDe = (r: ResultadoCaju, desc: string): string | undefined =>
  r.lancamentos.find((l) => l.description === desc)?.date;

describe('QA r4 A32: combinações da regra de cabeçalho', () => {
  it('C1: data + descrição só invisível + valor "lixo" zera a data (linha de baixo sem data vira data-nao-reconhecida)', () => {
    const r = parseCajuLines(
      [...PREFIXO, vazia({ dataTexto: '03/12', descricao: '​', valorTexto: 'lixo' }), NOVA],
      CTX,
    );
    expect(dataDe(r, 'NOVA')).toBeUndefined();
    expect(r.problemas).toContainEqual({ indice: 3, codigo: 'data-nao-reconhecida' });
  });

  it('C2: data + valor objeto zera a data', () => {
    const r = parseCajuLines(
      [...PREFIXO, vazia({ dataTexto: '03/12', valorTexto: {} as never }), NOVA],
      CTX,
    );
    expect(dataDe(r, 'NOVA')).toBeUndefined();
    expect(r.problemas).toContainEqual({ indice: 2, codigo: 'valor-invalido' });
    expect(r.problemas).toContainEqual({ indice: 3, codigo: 'data-nao-reconhecida' });
  });

  it('C3: saldo entre cabeçalho que falhou e a linha de baixo não restaura a data', () => {
    const r = parseCajuLines(
      [...PREFIXO, vazia({ dataTexto: '03/12', valorTexto: 'lixo' }), SALDO, NOVA],
      CTX,
    );
    expect(dataDe(r, 'NOVA')).toBeUndefined();
    expect(r.problemas).toContainEqual({ indice: 4, codigo: 'data-nao-reconhecida' });
  });

  it('C4: dois cabeçalhos que falham em sequência: a linha de baixo sem data vira data-nao-reconhecida', () => {
    const r = parseCajuLines(
      [
        ...PREFIXO,
        vazia({ dataTexto: '03/12', valorTexto: 'lixo' }),
        vazia({ dataTexto: '04/12', valorTexto: 'lixo' }),
        NOVA,
      ],
      CTX,
    );
    expect(dataDe(r, 'NOVA')).toBeUndefined();
    expect(r.problemas).toEqual([
      { indice: 2, codigo: 'valor-invalido' },
      { indice: 3, codigo: 'valor-invalido' },
      { indice: 4, codigo: 'data-nao-reconhecida' },
    ]);
  });

  it('C5: cabeçalho válido depois de um que falhou passa a data nova', () => {
    const r = parseCajuLines(
      [
        ...PREFIXO,
        vazia({ dataTexto: '03/12', valorTexto: 'lixo' }),
        vazia({ dataTexto: '04/12' }),
        NOVA,
      ],
      CTX,
    );
    expect(dataDe(r, 'NOVA')).toBe('2026-12-04');
    expect(r.problemas).toEqual([{ indice: 2, codigo: 'valor-invalido' }]);
  });

  it('C6: linha totalmente vazia não restaura a data depois de cabeçalho que falhou, e não apaga a data válida', () => {
    const falhou = parseCajuLines(
      [...PREFIXO, vazia({ dataTexto: '03/12', valorTexto: 'lixo' }), vazia(), NOVA],
      CTX,
    );
    expect(dataDe(falhou, 'NOVA')).toBeUndefined();
    const valido = parseCajuLines([...PREFIXO, vazia({ dataTexto: '03/12' }), vazia(), NOVA], CTX);
    expect(dataDe(valido, 'NOVA')).toBe('2026-12-03');
    expect(valido.problemas).toEqual([]);
  });

  it.fails(
    'BUG (média): cabeçalho com data e descrição só invisível e valor vazio (regra 3 trata como vazia) não passa a data adiante; a linha de baixo sai com 02/12 sem aviso',
    () => {
      const r = parseCajuLines(
        [...PREFIXO, vazia({ dataTexto: '03/12', descricao: '​' }), NOVA],
        CTX,
      );
      // Esperado: a linha NOVA (índice 3) ou sai com 03/12, ou sai com problema próprio. Sair com 02/12 sem aviso é o bug.
      const sairiaNoDiaAnterior =
        dataDe(r, 'NOVA') === '2026-12-02' && !r.problemas.some((p) => p.indice === 3);
      expect(sairiaNoDiaAnterior).toBe(false);
    },
  );
});

describe('QA r4 A32: reticências por code point', () => {
  it('100 mil U+E0020 antes de "…" em tempo linear (menos de 200 ms)', () => {
    const linha: LinhaCandidata = {
      dataTexto: '02/12',
      descricao: 'X' + '\u{E0020}'.repeat(100_000) + '…',
      valorTexto: '-R$ 12,80',
      confianca: 0.97,
    };
    const t0 = performance.now();
    const r = parseCajuLines([linha], CTX);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(r.lancamentos[0]?.description).toBe('X');
  });

  it('100 mil U+E0020 misturados com espaços e U+200B antes de "…" em menos de 200 ms', () => {
    const linha: LinhaCandidata = {
      dataTexto: '02/12',
      descricao: 'X' + ' \u{E0020}​'.repeat(40_000) + '…',
      valorTexto: '-R$ 12,80',
      confianca: 0.97,
    };
    const t0 = performance.now();
    const r = parseCajuLines([linha], CTX);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(r.lancamentos[0]?.description).toBe('X');
  });

  it('U+E0020 antes de "…" some, e a letra antes dele fica', () => {
    const r = parseCajuLines(
      [
        {
          dataTexto: '02/12',
          descricao: 'PADARIA\u{E0020}…',
          valorTexto: '-R$ 1,00',
          confianca: 0.9,
        },
      ],
      CTX,
    );
    expect(r.lancamentos[0]?.description).toBe('PADARIA');
  });
});
