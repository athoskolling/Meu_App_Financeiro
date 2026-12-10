/** QA da r3 da A32 (issue #167): reprodução dos bugs da r2, cabeçalho com campo não-texto, item nulo, reticências. */
import { describe, expect, it } from 'vitest';
import { parseCajuLines, type LinhaCandidata, type ResultadoCaju } from '../../src/domain/caju';

const CTX = { capturadoEm: '2026-12-04' };
const NOVA = 'NOVA';
const vazia = (o: Partial<LinhaCandidata> = {}): LinhaCandidata => ({
  dataTexto: '',
  descricao: '',
  valorTexto: '',
  confianca: 0.9,
  ...o,
});
/** Cabeçalho de dia 02/12 seguido de uma linha normal: a data herdada é 02/12. */
const PREFIXO: LinhaCandidata[] = [
  vazia({ dataTexto: '02/12' }),
  { dataTexto: '', descricao: 'ANTIGA', valorTexto: '-R$ 1,00', confianca: 0.97 },
];
const LINHA_NOVA: LinhaCandidata = {
  dataTexto: '',
  descricao: NOVA,
  valorTexto: '-R$ 2,00',
  confianca: 0.97,
};

/** Verdadeiro quando a linha NOVA saiu com o dia anterior (02/12) e sem problema próprio. */
function diaAnteriorSemAviso(r: ResultadoCaju, indiceNova: number): boolean {
  const nova = r.lancamentos.find((l) => l.description === NOVA);
  return nova?.date === '2026-12-02' && !r.problemas.some((p) => p.indice === indiceNova);
}

describe('QA r3 A32: reprodução dos bugs da r2', () => {
  it('BUG 1 corrigido: cabeçalho com valorTexto null aplica a data 03/12', () => {
    const r = parseCajuLines(
      [...PREFIXO, vazia({ dataTexto: '03/12', valorTexto: null as never }), LINHA_NOVA],
      CTX,
    );
    expect(r.lancamentos.find((l) => l.description === NOVA)?.date).toBe('2026-12-03');
    expect(r.problemas).toEqual([]);
  });

  it('BUG 1 corrigido: cabeçalho com descricao null aplica a data 03/12', () => {
    const r = parseCajuLines(
      [...PREFIXO, vazia({ dataTexto: '03/12', descricao: null as never }), LINHA_NOVA],
      CTX,
    );
    expect(r.lancamentos.find((l) => l.description === NOVA)?.date).toBe('2026-12-03');
    expect(r.problemas).toEqual([]);
  });

  it('BUG 2 corrigido: item nulo não lança e vira data-nao-reconhecida no seu índice', () => {
    let r: ResultadoCaju | undefined;
    expect(() => {
      r = parseCajuLines([...PREFIXO, null as unknown as LinhaCandidata], CTX);
    }).not.toThrow();
    expect(r?.problemas).toEqual([{ indice: 2, codigo: 'data-nao-reconhecida' }]);
  });

  it('item nulo na primeira posição não atrapalha as outras linhas', () => {
    const r = parseCajuLines([null as unknown as LinhaCandidata, ...PREFIXO], CTX);
    expect(r.problemas).toEqual([{ indice: 0, codigo: 'data-nao-reconhecida' }]);
    expect(r.lancamentos.map((l) => l.description)).toEqual(['ANTIGA']);
  });
});

describe('QA r3 A32: escolhas do dev (a), (b), (c)', () => {
  it('(a) cabeçalho com a data não-texto (número) derruba a data herdada: as linhas abaixo viram data-nao-reconhecida', () => {
    const r = parseCajuLines([...PREFIXO, vazia({ dataTexto: 7 as never }), LINHA_NOVA], CTX);
    expect(r.lancamentos.find((l) => l.description === NOVA)).toBeUndefined();
    expect(r.problemas).toEqual([
      { indice: 2, codigo: 'data-nao-reconhecida' },
      { indice: 3, codigo: 'data-nao-reconhecida' },
    ]);
  });

  it('(b) linha normal com campo ruim e sem data não altera a data herdada', () => {
    const r = parseCajuLines([...PREFIXO, { ...LINHA_NOVA, valorTexto: 'lixo' }, LINHA_NOVA], CTX);
    expect(r.problemas).toEqual([{ indice: 2, codigo: 'valor-invalido' }]);
    expect(r.lancamentos.find((l) => l.description === NOVA)?.date).toBe('2026-12-02');
  });

  // corrigido na A32 r4
  it.each([
    ['valorTexto número', vazia({ dataTexto: '03/12', valorTexto: 5 as never })],
    ['valorTexto objeto', vazia({ dataTexto: '03/12', valorTexto: {} as never })],
    ['descricao número', vazia({ dataTexto: '03/12', descricao: 5 as never })],
    ['valorTexto lixo (texto)', vazia({ dataTexto: '03/12', valorTexto: 'lixo' })],
  ])(
    'BUG (média): cabeçalho 03/12 com %s não aplica a data, e a linha abaixo sai com 02/12 sem aviso',
    (_nome, cabecalho) => {
      const r = parseCajuLines([...PREFIXO, cabecalho, LINHA_NOVA], CTX);
      expect(diaAnteriorSemAviso(r, 3)).toBe(false);
    },
  );

  // Decisão do cto na rodada 4 (10/12/2026), regra do topo de tests/domain/caju/parser.test.ts:
  // linha sem data, sem descrição e sem valor (vazia ou null) é elemento de interface, decisão do
  // dono na A31, e é ignorada SEM zerar a data herdada. Não há cabeçalho a perder: a linha não
  // traz data nenhuma. Este teste era um it.fails do QA r3 que esperava o contrário.
  it('decisão r4: linha totalmente vazia (data null) é ignorada e não zera a data herdada', () => {
    const r = parseCajuLines([...PREFIXO, vazia({ dataTexto: null as never }), LINHA_NOVA], CTX);
    expect(diaAnteriorSemAviso(r, 3)).toBe(true);
  });

  // corrigido na A32 r4
  it('RISCO (média): item nulo no lugar de um cabeçalho deixa as linhas abaixo com o dia anterior sem aviso', () => {
    const r = parseCajuLines([...PREFIXO, null as unknown as LinhaCandidata, LINHA_NOVA], CTX);
    expect(diaAnteriorSemAviso(r, 3)).toBe(false);
  });
});

describe('QA r3 A32: reticências com invisíveis e espaços antes', () => {
  const LINHA = (descricao: string): LinhaCandidata => ({
    dataTexto: '02/12',
    descricao,
    valorTexto: '-R$ 12,80',
    confianca: 0.97,
  });

  it('100 mil espaços antes de "…" saem rápido e viram "X"', () => {
    const t0 = performance.now();
    const r = parseCajuLines([LINHA('X' + ' '.repeat(100_000) + '…')], CTX);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(r.lancamentos[0]?.description).toBe('X');
    expect(r.lancamentos[0]?.descriptionTruncated).toBe(true);
  });

  it('100 mil U+200B antes de "…" saem rápido e viram "X"', () => {
    const t0 = performance.now();
    const r = parseCajuLines([LINHA('X' + '​'.repeat(100_000) + '…')], CTX);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(r.lancamentos[0]?.description).toBe('X');
  });

  it('100 mil U+200B sem texto visível antes de "…" viram descricao-vazia rápido', () => {
    const t0 = performance.now();
    const r = parseCajuLines([LINHA('​'.repeat(100_000) + '…')], CTX);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(r.problemas).toEqual([{ indice: 0, codigo: 'descricao-vazia' }]);
  });

  it('PADARIA + U+200B + "…" vira "PADARIA"', () => {
    const r = parseCajuLines([LINHA('PADARIA​…')], CTX);
    expect(r.lancamentos[0]?.description).toBe('PADARIA');
  });

  it('invisível no meio de texto visível antes de "…" fica', () => {
    const r = parseCajuLines([LINHA('PADA​RIA …')], CTX);
    expect(r.lancamentos[0]?.description).toBe('PADA​RIA');
  });

  // corrigido na A32 r4
  it('BUG (baixa): caractere de formato fora do BMP (U+E0020) antes de "…" fica na descrição', () => {
    const r = parseCajuLines([LINHA('X\u{E0020}…')], CTX);
    expect(r.lancamentos[0]?.description).toBe('X');
  });
});
