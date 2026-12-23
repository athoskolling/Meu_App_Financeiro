/**
 * Casos do mesclador de prints do Caju (A34, ADR-0038; roteiro Fase 0, Tarefa 4). Tudo sintético.
 * Ordem canônica: do mais antigo para o mais recente.
 */
import { describe, expect, it } from 'vitest';
import { cents } from '../../../src/domain/money';
import {
  ANCORA_MINIMA,
  mergeOverlapping,
  mesmaLinha,
  reconcileWithExisting,
  type Linha,
  type LinhaValida,
} from '../../../src/domain/caju';

function l(desc: string, valor = -1000, extra: Partial<LinhaValida> = {}): LinhaValida {
  return {
    date: '2026-12-01',
    description: desc,
    descriptionTruncated: false,
    amount: cents(valor),
    status: 'posted',
    confidence: 1,
    ...extra,
  };
}
const t = (desc: string, hora: string, valor = -1000): LinhaValida =>
  l(desc, valor, { time: hora });
const nomes = (ls: readonly Linha[]): string[] =>
  ls.map((x) => ('description' in x ? x.description : '?'));
const A = l('A', -100);
const B = l('B', -200);
const C = l('C', -300);
const D = l('D', -400);
const E = l('E', -500);
const F = l('F', -600);
const G = l('G', -700);

describe('igualdade de linha', () => {
  it('ignora o estado e a caixa da descrição', () => {
    expect(mesmaLinha(l('Café'), l('CAFE', -1000, { status: 'pending' }))).toBe(true);
  });
  it('data, valor e hora (quando as duas têm) diferenciam', () => {
    expect(mesmaLinha(l('x'), l('x', -1000, { date: '2026-12-02' }))).toBe(false);
    expect(mesmaLinha(l('x'), l('x', -1001))).toBe(false);
    expect(mesmaLinha(t('x', '10:00'), t('x', '10:01'))).toBe(false);
    expect(mesmaLinha(t('x', '10:00'), l('x'))).toBe(true);
  });
  it('descrição truncada casa por prefixo, nos dois sentidos', () => {
    const cheia = l('Padaria Central do Bairro');
    const corte = l('padaria cen', -1000, { descriptionTruncated: true });
    expect(mesmaLinha(cheia, corte)).toBe(true);
    expect(mesmaLinha(corte, cheia)).toBe(true);
    expect(mesmaLinha(cheia, l('padaria cen'))).toBe(false);
  });
  it('linha com problema nunca casa, nem com ela mesma', () => {
    const p: Linha = { problema: 'valor-invalido' };
    expect(mesmaLinha(p, p)).toBe(false);
    expect(mesmaLinha(p, A)).toBe(false);
  });
});

describe('reconcileWithExisting (casos do roteiro)', () => {
  it('1. sem sobreposição: aviso de lacuna e nada descartado', () => {
    const r = reconcileWithExisting([A, B, C], [D, E, F]);
    expect(r.gapWarning).toBe(true);
    expect(r.anchor).toBeNull();
    expect(nomes(r.newRows)).toEqual(['D', 'E', 'F']);
    expect(r.ambiguous).toBe(false);
  });
  it('2. sobreposição de 3 linhas: só o que vem depois é novo', () => {
    const r = reconcileWithExisting([A, B, C, D], [B, C, D, E, F]);
    expect(nomes(r.newRows)).toEqual(['E', 'F']);
    expect(r.anchor).toEqual({ length: 3, existingStart: 1, incomingEnd: 3, forte: true });
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(false);
    expect(r.matched.map((m) => [m.existingIndex, m.incomingIndex])).toEqual([
      [1, 0],
      [2, 1],
      [3, 2],
    ]);
  });
  it('3. reenvio idêntico: nada é novo', () => {
    const r = reconcileWithExisting([A, B, C, D], [A, B, C, D]);
    expect(r.newRows).toEqual([]);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(false);
  });
  it('4. print novo contido no que já existe: nada é novo', () => {
    const r = reconcileWithExisting([A, B, C, D, E, F], [B, C, D]);
    expect(r.newRows).toEqual([]);
    expect(r.anchor?.existingStart).toBe(1);
    expect(r.ambiguous).toBe(false);
  });
  it('5. dois lançamentos idênticos: o da sobreposição casa e o de depois é novo', () => {
    const cafe = l('Cafe', -800);
    const r = reconcileWithExisting([A, B, C, cafe], [B, C, cafe, cafe, D]);
    expect(nomes(r.newRows)).toEqual(['Cafe', 'D']);
    expect(r.anchor?.length).toBe(3);
  });
  it('5b. dois idênticos legítimos dentro do mesmo print não viram um só', () => {
    const cafe = l('Cafe', -800);
    const r = reconcileWithExisting([A, B], [cafe, cafe, cafe]);
    expect(r.newRows).toHaveLength(3);
    const m = mergeOverlapping([
      [A, B, C, cafe, cafe],
      [C, cafe, cafe, D],
    ]);
    expect(nomes(m.rows)).toEqual(['A', 'B', 'C', 'Cafe', 'Cafe', 'D']);
  });
  it('6. duas âncoras fortes: ambíguo, com sugestão e sem pares casados', () => {
    const r = reconcileWithExisting([A, B, C, D, A, B, C], [A, B, C]);
    expect(r.ambiguous).toBe(true);
    expect(r.anchor).toMatchObject({ length: 3, existingStart: 4 });
    expect(r.matched).toEqual([]);
    expect(r.newRows).toEqual([]);
  });
  it('6b. print contido que se repete no que existe: ambíguo', () => {
    const r = reconcileWithExisting([A, B, C, D, A, B, C], [A, B, C]);
    expect(r.ambiguous).toBe(true);
  });
  it('7. âncora fraca (1 linha): vai para a revisão', () => {
    const r = reconcileWithExisting([A, B, C], [C, D, E]);
    expect(r.ambiguous).toBe(true);
    expect(r.anchor).toMatchObject({ length: 1, forte: false });
    expect(r.gapWarning).toBe(false);
  });
  it('7b. 2 linhas só valem com hora nas duas', () => {
    expect(ANCORA_MINIMA).toEqual({ linhas: 3, linhasComHora: 2 });
    const comHora = reconcileWithExisting(
      [t('A', '09:00'), t('B', '09:05')],
      [t('A', '09:00'), t('B', '09:05'), t('C', '09:10')],
    );
    expect(comHora.ambiguous).toBe(false);
    expect(comHora.anchor?.forte).toBe(true);
    const semHora = reconcileWithExisting([A, B], [A, B, C]);
    expect(semHora.ambiguous).toBe(true);
    const umaSemHora = reconcileWithExisting(
      [t('A', '09:00'), t('B', '09:05')],
      [l('A'), t('B', '09:05'), C],
    );
    expect(umaSemHora.ambiguous).toBe(true);
  });
  it('9. a ordem errada (print mais novo primeiro) vira lacuna, sem perder linha', () => {
    const r = reconcileWithExisting([D, E, F], [A, B, C]);
    expect(r.gapWarning).toBe(true);
    expect(r.newRows).toHaveLength(3);
  });
  it('10. listas vazias', () => {
    const vazio = { newRows: [], anchor: null, gapWarning: false, ambiguous: false, matched: [] };
    expect(reconcileWithExisting([], [])).toEqual(vazio);
    expect(reconcileWithExisting([A, B], [])).toEqual(vazio);
  });
  it('primeira importação: tudo é novo, sem aviso', () => {
    const r = reconcileWithExisting([], [A, B]);
    expect(nomes(r.newRows)).toEqual(['A', 'B']);
    expect(r.gapWarning).toBe(false);
    expect(r.anchor).toBeNull();
  });
});

describe('reconcileWithExisting (bordas)', () => {
  it('pendente que virou efetivado casa e é devolvido em matched', () => {
    const pend = l('Mercado', -2500, { status: 'pending' });
    const efet = l('Mercado', -2500, { status: 'posted' });
    const r = reconcileWithExisting([A, B, pend], [A, B, efet, D]);
    expect(nomes(r.newRows)).toEqual(['D']);
    expect(r.matched[2]?.existing.status).toBe('pending');
    expect(r.matched[2]?.incoming.status).toBe('posted');
  });
  it('descrição truncada no print novo ainda forma âncora', () => {
    const corte = l('Padaria Cen', -700, { descriptionTruncated: true });
    const r = reconcileWithExisting([A, B, l('Padaria Central', -700)], [A, B, corte, D]);
    expect(nomes(r.newRows)).toEqual(['D']);
    expect(r.ambiguous).toBe(false);
  });
  it('linha com problema no meio da sobreposição quebra o encaixe, sem perder linha', () => {
    const p: Linha = { problema: 'valor-invalido', posicao: 2 };
    const r = reconcileWithExisting([A, B, C, D, E], [C, p, E, F]);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('linha-com-problema');
    expect(r.newRows).toEqual([F]);
  });
  it('bug 1: cafés iguais sem hora na borda vão para a revisão, nunca perdem lançamento calado', () => {
    const cafe = l('Cafe', -800);
    const r = reconcileWithExisting([cafe, cafe, cafe], [cafe, cafe, cafe, D]);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('encaixe-alternativo');
    expect(r.gapWarning).toBe(false);
  });
  it('bug 2: o fim do existente no meio do lote não vira lacuna nem duplica', () => {
    const r = reconcileWithExisting([C, D], [A, B, C, D, E]);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('existente-contido');
    expect(nomes(r.newRows)).toEqual(['A', 'B', 'E']);
  });
  it('bug 3: marcador de problema no lugar de uma linha do meio da sobreposição vai para a revisão', () => {
    const r = reconcileWithExisting([A, B, C, D, E], [B, { problema: 'valor-invalido' }, D]);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
    expect(r.matched).toEqual([]);
  });
  it('linha com problema depois da âncora segue como nova', () => {
    const p: Linha = { problema: 'valor-invalido' };
    const r = reconcileWithExisting([A, B, C], [A, B, C, p, D]);
    expect(r.newRows).toHaveLength(2);
    expect(r.newRows[0]).toBe(p);
  });
  it('não altera as entradas', () => {
    const ex = [A, B, C];
    const inc = [B, C, D];
    reconcileWithExisting(ex, inc);
    expect(ex).toEqual([A, B, C]);
    expect(inc).toEqual([B, C, D]);
  });
});

describe('mergeOverlapping', () => {
  it('8. A-B-C encadeados, com A e C sem contato direto', () => {
    const r = mergeOverlapping([
      [A, B, C, D],
      [B, C, D, E, F],
      [D, E, F, G],
    ]);
    expect(nomes(r.rows)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(r.junctions.map((j) => j.printIndex)).toEqual([1, 2]);
    expect(r.ambiguous).toBe(false);
    expect(r.gapWarning).toBe(false);
  });
  it('lacuna em uma junção vira aviso, e nada é descartado', () => {
    const r = mergeOverlapping([
      [A, B, C],
      [D, E, F],
    ]);
    expect(r.gapWarning).toBe(true);
    expect(r.rows).toHaveLength(6);
  });
  it('uma junção ambígua leva o envio inteiro para a revisão', () => {
    const r = mergeOverlapping([
      [A, B, C],
      [C, D, E],
      [D, E, F],
    ]);
    expect(r.ambiguous).toBe(true);
  });
  it('prints na ordem errada: lacuna e conteúdo preservado', () => {
    const r = mergeOverlapping([
      [D, E, F],
      [A, B, C, D],
    ]);
    expect(r.gapWarning).toBe(true);
    expect(r.rows).toHaveLength(7);
  });
  it('listas vazias', () => {
    expect(mergeOverlapping([])).toEqual({
      rows: [],
      junctions: [],
      ambiguous: false,
      gapWarning: false,
    });
    expect(mergeOverlapping([[], []]).rows).toEqual([]);
  });
});

describe('âncora repetida sem hora (bug A, r3)', () => {
  const P = l('P', -100);
  const Cc = l('C', -200);
  const M = l('M', -300);
  it('semente 428: âncora P,P,C atravessa lacuna real: revisão', () => {
    const r = reconcileWithExisting([P, P, P, P, Cc], [P, P, Cc, Cc, M, M]);
    expect(r.ambiguous).toBe(true);
    expect(r.gapWarning).toBe(false);
    expect(r.matched).toEqual([]);
  });
  it('semente 984: âncora C,C,P: revisão', () => {
    const r = reconcileWithExisting([Cc, Cc, Cc, P, P, M, M], [Cc, Cc, P]);
    expect(r.ambiguous).toBe(true);
  });
  it('motivo ancora-repetida quando é o único problema', () => {
    const r = reconcileWithExisting([A, P, P, B], [P, P, B, C]);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('ancora-repetida');
  });
  it('com linhas distintas, não há marcação nova', () => {
    const h = t('P', '10:00', -100);
    expect(reconcileWithExisting([A, h, h, B], [h, h, B, C]).motivo).toBe('ancora-repetida');
    expect(reconcileWithExisting([A, B, C, D], [B, C, D, E]).ambiguous).toBe(false);
  });
  it('mergeOverlapping herda a revisão', () => {
    expect(
      mergeOverlapping([
        [A, P, P, B],
        [P, P, B, C],
      ]).ambiguous,
    ).toBe(true);
  });
  it('existente-contido com cauda de 60: expõe o que ficou fora da sugestão', () => {
    const ex = Array.from({ length: 60 }, (_, i) => l(`Z${i}`, -100 - i));
    const r = reconcileWithExisting(ex, [A, B, ...ex, E]);
    expect(r.motivo).toBe('existente-contido');
    expect(nomes(r.newRows)).toEqual(['E']);
    expect(nomes(r.foraDaSugestao ?? [])).toEqual(['A', 'B']);
    expect(reconcileWithExisting([C, D], [A, B, C, D, E]).foraDaSugestao).toBeUndefined();
  });
});

describe('R4: repetição com hora em uma só linha e existente repetido no lote', () => {
  it('R3-1: Y e Y@08:00 contam como iguais, então a âncora repetida vai para a revisão', () => {
    const r = reconcileWithExisting(
      [l('Y'), l('X'), l('X')],
      [t('Y', '08:00'), l('X'), l('X'), l('W')],
    );
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('ancora-repetida');
  });
  it('repetição só no banco também vale; horas diferentes não marcam', () => {
    const r = reconcileWithExisting(
      [t('Y', '08:00'), l('X'), l('X')],
      [l('Y'), l('X'), l('X'), l('W')],
    );
    expect(r.motivo).toBe('ancora-repetida');
    const x = (h: string): LinhaValida => t('X', h);
    expect(
      reconcileWithExisting([A, x('08:00'), x('09:00')], [A, x('08:00'), x('09:00'), B]).ambiguous,
    ).toBe(false);
  });
  it('R3-2: existente inteiro repetido no lote, com encaixe no começo, vai para a revisão', () => {
    const r = reconcileWithExisting(
      [l('X'), l('Y'), l('Z')],
      [l('X'), l('Y'), l('Z'), l('X'), l('Y'), l('Z'), l('W')],
    );
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('existente-contido');
  });
});

describe('R4: âncora de 2 linhas com hora exige linhas únicas no que existe', () => {
  it('linha com hora que se repete no banco deixa a âncora fraca', () => {
    const y = t('Y', '08:00');
    const x = t('X', '08:00');
    const r = reconcileWithExisting([y, l('Q'), y, x], [y, x, l('W')]);
    expect(r.ambiguous).toBe(true);
    expect(reconcileWithExisting([l('Q'), y, x], [y, x, l('W')]).ambiguous).toBe(false);
  });
});

describe('R4-1: marcador de problema como coringa com encaixe exato existente', () => {
  it('banco [C,B,A,C,B,A], lote [C,B,A,P,B,A]: revisão, não 3 duplicadas', () => {
    const r = reconcileWithExisting(
      [C, B, A, C, B, A],
      [C, B, A, { problema: 'valor-invalido' }, B, A],
    );
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('linha-com-problema');
    expect(r.matched).toEqual([]);
  });
  it('marcador depois da âncora, sem outro encaixe possível, não marca', () => {
    const r = reconcileWithExisting([A, B, C], [A, B, C, { problema: 'valor-invalido' }, D]);
    expect(r.ambiguous).toBe(false);
  });
});

describe('R6: marcador sozinho na ponta como coringa', () => {
  const P: Linha = { problema: 'valor-invalido' };
  const K = (n: number): LinhaValida => l(`K${n}`, -100 - n);
  it('reprodução da revisão: P na ponta pode ser o K2', () => {
    const r = mergeOverlapping([
      [K(1), K(0), K(2), K(0), K(1), P],
      [K(2), K(0), K(1)],
    ]);
    expect(r.ambiguous).toBe(true);
    expect(r.gapWarning).toBe(false);
    expect(r.junctions[0]?.motivo).toBe('linha-com-problema');
  });
  it('sem outro encaixe: [A,B,C,P] e [D,E,F] vão para a revisão, não para a lacuna', () => {
    const r = reconcileWithExisting([A, B, C, P], [D, E, F]);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('linha-com-problema');
    expect(r.gapWarning).toBe(false);
    expect(r.newRows).toHaveLength(2);
  });
  it('sem marcador, a lacuna continua sendo lacuna', () => {
    expect(reconcileWithExisting([A, B, C], [D, E, F]).gapWarning).toBe(true);
  });
});

describe('propriedade: fatiar em prints sobrepostos e juntar devolve a lista original', () => {
  function gerador(seed: number): () => number {
    let s = seed;
    return () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }
  for (let seed = 1; seed <= 40; seed += 1) {
    it(`semente ${seed}`, () => {
      const rnd = gerador(seed);
      const total = 25 + Math.floor(rnd() * 30);
      const original: LinhaValida[] = [];
      for (let i = 0; i < total; i += 1) {
        const dia = 1 + Math.floor(i / 4);
        const x = t(`Loja ${i}`, `${String(8 + (i % 4) * 3).padStart(2, '0')}:00`, -(100 + i));
        original.push({ ...x, date: `2026-11-${String(dia).padStart(2, '0')}` });
        // pares idênticos legítimos, isolados
        if (i % 7 === 3)
          original.push({ ...original[original.length - 1], time: '23:59' } as LinhaValida);
      }
      const prints: LinhaValida[][] = [];
      let ini = 0;
      for (;;) {
        const tam = 6 + Math.floor(rnd() * 5);
        const fim = Math.min(ini + tam, original.length);
        prints.push(original.slice(ini, fim));
        if (fim === original.length) break;
        ini = fim - (3 + Math.floor(rnd() * 3));
      }
      const r = mergeOverlapping(prints);
      expect(r.ambiguous).toBe(false);
      expect(r.gapWarning).toBe(false);
      expect(r.rows).toEqual(original);
    });
  }
});
