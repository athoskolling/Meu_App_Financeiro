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

describe('A32 r3: cabeçalho de dia com campo não-texto e item nulo', () => {
  const NOVA = { ...BASE, dataTexto: '', descricao: 'NOVA', valorTexto: '-R$ 2,00' };
  const ANTIGA = { ...BASE, dataTexto: '02/12', descricao: 'ANTIGA', valorTexto: '-R$ 1,00' };
  const comoTexto = (x: unknown): string => x as string;

  it.each([
    ['valorTexto null', { dataTexto: '03/12', descricao: '', valorTexto: comoTexto(null) }],
    ['descricao null', { dataTexto: '03/12', descricao: comoTexto(null), valorTexto: '' }],
    ['valorTexto ausente', { dataTexto: '03/12', descricao: '', valorTexto: comoTexto(undefined) }],
  ])('cabeçalho com %s aplica a data', (_nome, campos) => {
    const r = parseCajuLines([ANTIGA, { confianca: 0.9, ...campos }, NOVA], CTX);
    expect(r.problemas).toEqual([]);
    expect(r.lancamentos[1]?.date).toBe('2026-12-03');
  });

  it('cabeçalho com campo de outro tipo vira problema e não deixa a data velha passar', () => {
    const cab = { dataTexto: '03/12', descricao: '', valorTexto: comoTexto(7), confianca: 0.9 };
    const r = parseCajuLines([ANTIGA, cab, NOVA], CTX);
    expect(r.lancamentos.map((l) => l.description)).toEqual(['ANTIGA']);
    expect(r.problemas).toEqual([
      { indice: 1, codigo: 'valor-invalido' },
      { indice: 2, codigo: 'data-nao-reconhecida' },
    ]);
  });

  it('linha comum com campo de outro tipo não apaga a data herdada', () => {
    const ruim = { ...BASE, dataTexto: '', valorTexto: comoTexto(7) };
    const cab = { dataTexto: '02/12', descricao: '', valorTexto: '', confianca: 0.9 };
    const r = parseCajuLines([cab, ruim, NOVA], CTX);
    expect(r.lancamentos[0]?.date).toBe('2026-12-02');
    expect(r.problemas).toEqual([{ indice: 1, codigo: 'valor-invalido' }]);
  });

  it('item nulo ou que não é objeto vira problema sem lançar', () => {
    const r = parseCajuLines([BASE, comoTexto(null) as never, 5 as never, BASE], CTX);
    expect(r.lancamentos).toHaveLength(2);
    expect(r.problemas).toEqual([
      { indice: 1, codigo: 'data-nao-reconhecida' },
      { indice: 2, codigo: 'data-nao-reconhecida' },
    ]);
  });

  it('invisível colado antes das reticências sai da descrição truncada', () => {
    const inv = String.fromCodePoint(0x200b);
    const r = parseCajuLines([{ ...BASE, descricao: 'PADARIA' + inv + '…' }], CTX);
    expect(r.lancamentos[0]?.description).toBe('PADARIA');
    expect(r.lancamentos[0]?.descriptionTruncated).toBe(true);
  });
});

describe('A32 r4: regra de cabeçalho que zera a data herdada', () => {
  const CAB = { dataTexto: '02/12', descricao: '', valorTexto: '', confianca: 0.9 };
  const NOVA = { ...BASE, dataTexto: '', descricao: 'NOVA', valorTexto: '-R$ 2,00' };
  const campos = (o: Record<string, unknown>): LinhaCandidata => ({ ...CAB, ...o });
  const inv = String.fromCodePoint(0x200b);

  /** Roda [cabeçalho do dia, linha X, NOVA] e devolve a data que NOVA recebeu (ou undefined). */
  function dataDaNova(x: unknown) {
    const r = parseCajuLines([CAB, x as LinhaCandidata, NOVA], CTX);
    return { data: r.lancamentos.find((l) => l.description === 'NOVA')?.date, r };
  }

  it.each([
    ['1: item nulo', null],
    ['1: item número', 5],
    ['2: data número', campos({ dataTexto: 7 })],
    ['2: data objeto', campos({ dataTexto: {} })],
    ['3: data, sem descrição, valor lixo', campos({ dataTexto: '03/12', valorTexto: 'lixo' })],
    ['3: data, sem descrição, valor número', campos({ dataTexto: '03/12', valorTexto: 5 })],
    ['3: data, sem descrição, valor objeto', campos({ dataTexto: '03/12', valorTexto: {} })],
    [
      '3: data, descrição só invisível, valor lixo',
      campos({ dataTexto: '03/12', descricao: inv, valorTexto: 'lixo' }),
    ],
    ['3: data, descrição número, sem valor', campos({ dataTexto: '03/12', descricao: 5 })],
    [
      '3: data, descrição número, valor lixo',
      campos({ dataTexto: '03/12', descricao: 5, valorTexto: 'x' }),
    ],
  ])('zera: %s', (_nome, x) => {
    const { data, r } = dataDaNova(x);
    expect(data).toBeUndefined();
    expect(r.problemas.at(-1)).toEqual({ indice: 2, codigo: 'data-nao-reconhecida' });
    expect(r.problemas.length).toBe(2);
  });

  it('a linha que zera registra o próprio problema', () => {
    const { r } = dataDaNova(campos({ dataTexto: '03/12', valorTexto: 'lixo' }));
    expect(r.problemas[0]).toEqual({ indice: 1, codigo: 'valor-invalido' });
  });

  it.each([
    ['cabeçalho válido troca a data', campos({ dataTexto: '03/12' }), '2026-12-03'],
    [
      'null em descrição e valor vale vazio',
      campos({ dataTexto: '03/12', descricao: null, valorTexto: null }),
      '2026-12-03',
    ],
    [
      'data própria, descrição e valor ruim',
      { ...BASE, dataTexto: '03/12', valorTexto: 'lixo' },
      '2026-12-02',
    ],
    [
      'saldo',
      { dataTexto: '03/12', descricao: 'Saldo', valorTexto: 'R$ 10,00', confianca: 1 },
      '2026-12-02',
    ],
    ['linha totalmente vazia', campos({ dataTexto: '' }), '2026-12-02'],
    [
      'tudo null',
      { dataTexto: null, descricao: null, valorTexto: null, confianca: 0 },
      '2026-12-02',
    ],
    [
      'data, sem descrição, valor válido',
      campos({ dataTexto: '03/12', valorTexto: '-R$ 1,00' }),
      '2026-12-02',
    ],
    [
      'data, descrição número, valor válido',
      campos({ dataTexto: '03/12', descricao: 5, valorTexto: '-R$ 1,00' }),
      '2026-12-02',
    ],
  ])('não zera: %s', (_nome, x, esperada) => {
    expect(dataDaNova(x).data).toBe(esperada);
  });

  it('data, sem descrição e valor válido segue descricao-vazia', () => {
    const { r } = dataDaNova(campos({ dataTexto: '03/12', valorTexto: '-R$ 1,00' }));
    expect(r.problemas).toEqual([{ indice: 1, codigo: 'descricao-vazia' }]);
  });

  it('caractere de formato fora do BMP antes de "…" sai da descrição', () => {
    const r = parseCajuLines(
      [{ ...BASE, descricao: 'X' + String.fromCodePoint(0xe0020) + '…' }],
      CTX,
    );
    expect(r.lancamentos[0]?.description).toBe('X');
  });

  it('emoji antes de "…" não é partido ao meio', () => {
    const r = parseCajuLines([{ ...BASE, descricao: 'X\u{1F600}…' }], CTX);
    expect(r.lancamentos[0]?.description).toBe('X\u{1F600}');
  });
});

describe('A32 r5: cabeçalho com descrição só invisível', () => {
  it('data, descrição só invisível e valor vazio é cabeçalho válido e passa a data adiante', () => {
    const inv = String.fromCodePoint(0x200b);
    const linhas: LinhaCandidata[] = [
      { dataTexto: '02/12', descricao: '', valorTexto: '', confianca: 0.9 },
      { dataTexto: '03/12', descricao: inv, valorTexto: '', confianca: 0.9 },
      { ...BASE, dataTexto: '', descricao: 'NOVA', valorTexto: '-R$ 2,00' },
    ];
    const r = parseCajuLines(linhas, CTX);
    expect(r.problemas).toEqual([]);
    expect(r.lancamentos[0]?.date).toBe('2026-12-03');
  });
});
