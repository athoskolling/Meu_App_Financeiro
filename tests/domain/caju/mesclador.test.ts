/**
 * Mesclador de prints do Caju e âncora (issue #169 `A34`, ADR-0038). Tudo sintético.
 * Ordem canônica: do mais antigo para o mais recente.
 */
import { describe, expect, it } from 'vitest';
import { cents } from '../../../src/domain/money';
import {
  ANCORA_MINIMA,
  linhasIguais,
  mergeOverlapping,
  paraOrdemCanonica,
  reconcileWithExisting,
  type Linha,
} from '../../../src/domain/caju';

function l(desc: string, valor: number, opts: Partial<Linha> = {}): Linha {
  return {
    date: '2026-12-01',
    description: desc,
    descriptionTruncated: false,
    amount: cents(valor),
    status: 'posted',
    confidence: 1,
    ...opts,
  };
}
const A = l('Padaria A', -800);
const B = l('Mercado B', -2500);
const C = l('Lanche C', -1200);
const D = l('Farmácia D', -4000);
const E = l('Transporte E', -600);
const F = l('Livraria F', -3000);
const cafe = l('Cafe', -700);

const descs = (ls: readonly Linha[]) => ls.map((x) => x.description);

describe('reconcileWithExisting: os 10 casos do roteiro', () => {
  it('caso 1: sem sobreposição e sem âncora avisa lacuna e não descarta nada', () => {
    const r = reconcileWithExisting([A, B, C], [D, E, F]);
    expect(r.gapWarning).toBe(true);
    expect(r.anchor).toBeNull();
    expect(descs(r.newRows)).toEqual(descs([D, E, F]));
  });

  it('caso 2: sobreposição de 3 linhas, só o que vem depois da âncora é novo', () => {
    const r = reconcileWithExisting([A, B, C, D], [B, C, D, E, F]);
    expect(descs(r.newRows)).toEqual(descs([E, F]));
    expect(r.anchor).toEqual({ length: 3, existingStart: 1, incomingEnd: 3 });
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(false);
    expect(r.matched).toHaveLength(3);
  });

  it('caso 3: reenvio idêntico não traz nada novo', () => {
    const r = reconcileWithExisting([A, B, C, D], [A, B, C, D]);
    expect(r.newRows).toEqual([]);
    expect(r.ambiguous).toBe(false);
    expect(r.gapWarning).toBe(false);
  });

  it('caso 4: print novo contido no que já existe não traz nada novo', () => {
    const r = reconcileWithExisting([A, B, C, D, E], [B, C, D]);
    expect(r.newRows).toEqual([]);
    expect(r.anchor).toEqual({ length: 3, existingStart: 1, incomingEnd: 3 });
    expect(r.ambiguous).toBe(false);
  });

  it('caso 5: dois cafés iguais, um na sobreposição e outro novo, não perde o segundo', () => {
    const r = reconcileWithExisting([A, B, C, cafe], [B, C, cafe, cafe]);
    expect(r.newRows).toHaveLength(1);
    expect(r.newRows[0]?.description).toBe('Cafe');
    expect(r.anchor?.length).toBe(3);
    expect(r.ambiguous).toBe(false);
  });

  it('caso 6: sequência que se repete em dois pontos é ambígua e sugere a melhor âncora', () => {
    const h = (x: Linha, t: string) => ({ ...x, time: t });
    const a = h(A, '08:00');
    const b = h(B, '09:00');
    const existing = [a, b, a, b];
    const r = reconcileWithExisting(existing, [a, b, a, b, h(C, '10:00')]);
    expect(r.ambiguous).toBe(true);
    expect(r.anchor?.length).toBe(4);
    expect(descs(r.newRows)).toEqual(['Lanche C']);
  });

  it('caso 7: âncora de uma linha genérica é fraca e vai para a revisão', () => {
    expect(ANCORA_MINIMA).toBe(3);
    const r = reconcileWithExisting([A, B, C], [C, D, E]);
    expect(r.anchor?.length).toBe(1);
    expect(r.ambiguous).toBe(true);
    expect(r.gapWarning).toBe(false);
    // duas linhas sem hora também são fracas; duas com hora são fortes
    expect(reconcileWithExisting([A, B, C], [B, C, D]).ambiguous).toBe(true);
    const ha = { ...B, time: '09:00' };
    const hb = { ...C, time: '10:00' };
    expect(reconcileWithExisting([A, ha, hb], [ha, hb, D]).ambiguous).toBe(false);
  });

  it('caso 8: três prints encadeados A-B-C, com A e C sem sobreposição direta', () => {
    const r = mergeOverlapping([
      [A, B, C],
      [B, C, D, E],
      [D, E, F],
    ]);
    // junção 1: B,C é fraca (2 sem hora); com hora fica forte
    const comHora = (ls: Linha[]) => ls.map((x, i) => ({ ...x, time: `0${i + 1}:00` }));
    const todas = comHora([A, B, C, D, E, F]);
    const m = mergeOverlapping([todas.slice(0, 3), todas.slice(1, 5), todas.slice(3, 6)]);
    expect(descs(m.rows)).toEqual(descs([A, B, C, D, E, F]));
    expect(m.juncoes).toHaveLength(2);
    expect(m.ambiguous).toBe(false);
    expect(m.gapWarning).toBe(false);
    expect(descs(r.rows)).toEqual(descs([A, B, C, D, E, F]));
    expect(r.ambiguous).toBe(true);
  });

  it('caso 9: print do app (mais recente primeiro) é invertido na borda', () => {
    const doApp = [D, C, B, A];
    expect(descs(paraOrdemCanonica(doApp))).toEqual(descs([A, B, C, D]));
    expect(descs(doApp)).toEqual(descs([D, C, B, A]));
    const r = reconcileWithExisting(
      paraOrdemCanonica([C, B, A]),
      paraOrdemCanonica([E, D, C, B, A]),
    );
    expect(descs(r.newRows)).toEqual(descs([D, E]));
  });

  it('caso 10: listas vazias não dão erro nem aviso', () => {
    const vazio = reconcileWithExisting([], []);
    expect(vazio).toEqual({
      newRows: [],
      anchor: null,
      gapWarning: false,
      ambiguous: false,
      matched: [],
    });
    expect(reconcileWithExisting([A, B], []).gapWarning).toBe(false);
    const primeira = reconcileWithExisting([], [A, B]);
    expect(primeira.newRows).toHaveLength(2);
    expect(primeira.gapWarning).toBe(false);
    expect(primeira.anchor).toBeNull();
    const m = mergeOverlapping([]);
    expect(m).toEqual({ rows: [], juncoes: [], gapWarning: false, ambiguous: false });
    expect(mergeOverlapping([[], []]).rows).toEqual([]);
  });
});

describe('igualdade de linhas (ADR-0038, seção 2)', () => {
  it('ignora acento, caixa e espaços; estado não entra', () => {
    expect(
      linhasIguais(l('  PADARIA  Ção', -100), { ...l('padaria cao', -100), status: 'pending' }),
    ).toBe(true);
  });
  it('data e valor diferentes não casam', () => {
    expect(linhasIguais(A, { ...A, date: '2026-12-02' })).toBe(false);
    expect(linhasIguais(A, { ...A, amount: cents(-801) })).toBe(false);
  });
  it('hora só conta quando as duas têm', () => {
    expect(linhasIguais({ ...A, time: '10:00' }, { ...A, time: '10:01' })).toBe(false);
    expect(linhasIguais({ ...A, time: '10:00' }, A)).toBe(true);
  });
  it('descrição truncada casa por prefixo', () => {
    const longa = l('Restaurante Sabor da Casa', -5000);
    const curta = l('Restaurante Sab', -5000, { descriptionTruncated: true });
    expect(linhasIguais(longa, curta)).toBe(true);
    expect(linhasIguais(curta, longa)).toBe(true);
    expect(linhasIguais(l('Outro lugar', -5000), curta)).toBe(false);
  });
  it('linha com problema nunca é igual a nada, nem a ela mesma', () => {
    const ruim = { ...A, comProblema: true };
    expect(linhasIguais(ruim, A)).toBe(false);
    const r = reconcileWithExisting([A, ruim, C], [A, ruim, C]);
    expect(r.gapWarning).toBe(true);
  });
  it('pendente no banco e efetivado no print novo é o mesmo lançamento (matched traz os dois)', () => {
    const pend = { ...B, status: 'pending' as const };
    const r = reconcileWithExisting([A, pend, C], [{ ...B, status: 'posted' }, C, D]);
    expect(r.matched[0]?.existing.status).toBe('pending');
    expect(r.matched[0]?.incoming.status).toBe('posted');
  });
});

describe('propriedades', () => {
  const lista = Array.from({ length: 30 }, (_, i) =>
    l(`Loja ${i}`, -(100 + i), {
      date: `2026-12-${String(1 + Math.floor(i / 3)).padStart(2, '0')}`,
    }),
  );

  it('cortar a lista em prints sobrepostos e mesclar dá a lista original', () => {
    for (const tamanho of [5, 8, 10]) {
      for (const sobra of [3, 4]) {
        const prints: Linha[][] = [];
        for (let ini = 0; ini < lista.length; ini += tamanho - sobra) {
          prints.push(lista.slice(ini, ini + tamanho));
          if (ini + tamanho >= lista.length) break;
        }
        const m = mergeOverlapping(prints);
        expect(m.rows).toEqual(lista);
        expect(m.ambiguous).toBe(false);
        expect(m.gapWarning).toBe(false);
      }
    }
  });

  it('reenviar o mesmo print não muda nada', () => {
    const print = lista.slice(10, 20);
    const r = reconcileWithExisting(lista.slice(0, 20), print);
    expect(r.newRows).toEqual([]);
    const m = mergeOverlapping([print, print, print]);
    expect(m.rows).toEqual(print);
    expect(m.ambiguous).toBe(false);
  });

  it('não altera as listas recebidas', () => {
    const e = lista.slice(0, 6);
    const i = lista.slice(3, 9);
    const copiaE = structuredClone(e);
    const copiaI = structuredClone(i);
    reconcileWithExisting(e, i);
    mergeOverlapping([e, i]);
    expect(e).toEqual(copiaE);
    expect(i).toEqual(copiaI);
  });

  it('mesclar atualiza o estado do pendente com o do print mais novo', () => {
    const pend = lista.slice(0, 5).map((x) => ({ ...x, status: 'pending' as const }));
    const m = mergeOverlapping([pend, lista.slice(2, 8)]);
    expect(m.rows.map((x) => x.status)).toEqual([
      'pending',
      'pending',
      'posted',
      'posted',
      'posted',
      'posted',
      'posted',
      'posted',
    ]);
  });
});
