/**
 * QA independente da A34 (issue #169, ADR-0038). Dados 100% sintéticos; valores em centavos inteiros.
 *
 * Os testes marcados "BUG" FALHAM de propósito: são a evidência do FAIL e não foram convertidos
 * em `it.fails`. Não altere o código de `src/domain/caju/` para fazê-los passar: quem corrige é o dev.
 */
import { describe, expect, it } from 'vitest';
import { cents } from '../../src/domain/money';
import {
  ANCORA_MINIMA,
  ANCORA_MINIMA_COM_HORA,
  linhasIguais,
  mergeOverlapping,
  paraOrdemCanonica,
  reconcileWithExisting,
  type Linha,
} from '../../src/domain/caju';

// ---------- fábrica de linhas sintéticas ----------

function linha(desc: string, valor: number, opts: Partial<Linha> = {}): Linha {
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
const comHora = (x: Linha, h: string): Linha => ({ ...x, time: h });
const descs = (ls: readonly Linha[]): string[] => ls.map((x) => x.description);
/** Compara o conteúdo (o merge copia as linhas pareadas, então `===` não serve). */
const mesmaLista = (a: readonly Linha[], b: readonly Linha[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
const CAFE = linha('Cafe', -800);
const PAO = linha('Pao', -500);
/** Linha distinta de qualquer outra (preenchimento que não cria encaixe alternativo). */
const enche = (k: number): Linha => linha(`Loja ${k}`, -(1000 + k));

// ---------- gerador determinístico (mulberry32): sem dependência nova ----------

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
function inteiro(rnd: () => number, min: number, max: number): number {
  return min + Math.floor(rnd() * (max - min + 1));
}
function escolha<T>(rnd: () => number, itens: readonly T[]): T {
  const x = itens[inteiro(rnd, 0, itens.length - 1)];
  if (x === undefined) throw new Error('lista vazia');
  return x;
}

/** Lista com linhas todas distintas. */
function distintas(n: number): Linha[] {
  return Array.from({ length: n }, (_, i) =>
    linha(`Loja ${i}`, -(100 + i), {
      date: `2026-12-${String(1 + Math.floor(i / 3)).padStart(2, '0')}`,
    }),
  );
}
/** Lista com muitas linhas iguais (cafés, pães): força sequências repetidas. */
const POOL: Linha[] = [
  linha('Cafe', -800),
  linha('Cafe', -800, { date: '2026-12-02' }),
  linha('Pao', -500),
  linha('Mercado', -2500),
];
function repetidas(n: number, rnd: () => number): Linha[] {
  return Array.from({ length: n }, () => escolha(rnd, POOL));
}

/**
 * Corta a lista em prints que se sobrepõem. `sobras[k]` é a sobreposição REAL entre o print k e o k+1:
 * o print k+1 começa `sobras[k]` linhas antes do fim do print k, e tem pelo menos `sobras[k] + 1`
 * linhas (senão não conteria a sobreposição inteira). Sobreposição sempre >= `minSobra`.
 */
interface Corte {
  prints: Linha[][];
  sobras: number[];
}
function cortar(
  lista: readonly Linha[],
  rnd: () => number,
  minSobra: number,
  maxLen: number,
): Corte {
  const prints: Linha[][] = [];
  const sobras: number[] = [];
  let ini = 0;
  let minimo = minSobra + 1;
  for (;;) {
    const len = Math.min(lista.length - ini, inteiro(rnd, minimo, maxLen));
    prints.push(lista.slice(ini, ini + len));
    if (ini + len >= lista.length) break;
    const sobra = inteiro(rnd, minSobra, len - 1);
    sobras.push(sobra);
    ini = ini + len - sobra;
    minimo = sobra + 1;
  }
  return { prints, sobras };
}

// =====================================================================================
// 1 e 2. Regras da ADR-0038 (igualdade, âncora, ambiguidade, lacuna, junção)
// =====================================================================================

describe('QA A34 · igualdade de linhas (ADR-0038, seção 2)', () => {
  it('constantes da âncora são as da ADR: 3 linhas, ou 2 com hora', () => {
    expect(ANCORA_MINIMA).toBe(3);
    expect(ANCORA_MINIMA_COM_HORA).toBe(2);
  });

  it('hora só conta quando as duas linhas têm hora', () => {
    const cafe08 = comHora(CAFE, '08:00');
    expect(linhasIguais(cafe08, CAFE)).toBe(true);
    expect(linhasIguais(CAFE, cafe08)).toBe(true);
    expect(linhasIguais(cafe08, comHora(CAFE, '08:01'))).toBe(false);
    expect(linhasIguais(cafe08, comHora(CAFE, '08:00'))).toBe(true);
  });

  it('valor com sinal oposto de mesmo módulo nunca casa (entrada não é saída)', () => {
    expect(linhasIguais(linha('Pix', 1000), linha('Pix', -1000))).toBe(false);
  });

  it('acento e caixa casam; pontuação diferente não casa (normalização só da ADR)', () => {
    expect(linhasIguais(linha('Padaria Ção', -100), linha('PADARIA CAO', -100))).toBe(true);
    expect(linhasIguais(linha('Padaria, Sol', -100), linha('Padaria Sol', -100))).toBe(false);
  });

  it('virada de ano e de mês: data diferente não casa, mesmo com valor e descrição iguais', () => {
    const fimDeAno = linha('Assinatura', -3990, { date: '2026-12-31' });
    const virada = linha('Assinatura', -3990, { date: '2027-01-01' });
    expect(linhasIguais(fimDeAno, virada)).toBe(false);
    const fev = linha('Assinatura', -3990, { date: '2026-02-28' });
    const mar = linha('Assinatura', -3990, { date: '2026-03-01' });
    expect(linhasIguais(fev, mar)).toBe(false);
  });

  it('estado não entra na igualdade (pendente no banco, efetivado no print)', () => {
    expect(
      linhasIguais(linha('Mercado', -100, { status: 'pending' }), linha('Mercado', -100)),
    ).toBe(true);
  });

  it('dois cafés com horas diferentes são linhas diferentes (não se fundem)', () => {
    const r = reconcileWithExisting(
      [comHora(CAFE, '08:00'), enche(1), enche(2)],
      [comHora(CAFE, '08:05'), enche(1), enche(2), enche(3)],
    );
    expect(r.gapWarning).toBe(true);
    expect(r.anchor).toBeNull();
    expect(r.newRows).toHaveLength(4);
  });

  it('hora ausente de um lado não impede o casamento do café (hora só conta quando as duas têm)', () => {
    const r = reconcileWithExisting(
      [CAFE, enche(1), enche(2)],
      [comHora(CAFE, '08:05'), enche(1), enche(2), enche(3)],
    );
    expect(r.ambiguous).toBe(false);
    expect(descs(r.newRows)).toEqual(['Loja 3']);
  });
});

describe('QA A34 · âncora fraca, forte e linha com problema', () => {
  const A = linha('Padaria', -800);
  const B = linha('Mercado', -2500);
  const C = linha('Lanche', -1200);

  it('âncora de exatamente 2 linhas SEM hora é fraca: ambígua, sugere, não decide', () => {
    const r = reconcileWithExisting([enche(1), A, B], [A, B, C]);
    expect(r.anchor?.length).toBe(2);
    expect(r.ambiguous).toBe(true);
    expect(r.gapWarning).toBe(false);
    expect(descs(r.newRows)).toEqual(['Lanche']);
  });

  it('âncora de exatamente 2 linhas COM hora nas duas é forte', () => {
    const r = reconcileWithExisting(
      [enche(1), comHora(A, '08:00'), comHora(B, '09:00')],
      [comHora(A, '08:00'), comHora(B, '09:00'), C],
    );
    expect(r.anchor?.length).toBe(2);
    expect(r.ambiguous).toBe(false);
    expect(descs(r.newRows)).toEqual(['Lanche']);
  });

  it('âncora de 2 linhas com hora em só uma delas é fraca', () => {
    const r = reconcileWithExisting(
      [enche(1), comHora(A, '08:00'), B],
      [comHora(A, '08:00'), B, C],
    );
    expect(r.anchor?.length).toBe(2);
    expect(r.ambiguous).toBe(true);
  });

  it('âncora de 3 linhas sem hora é forte (o mínimo da ADR)', () => {
    const r = reconcileWithExisting([enche(1), A, B, C], [A, B, C, enche(2)]);
    expect(r.anchor?.length).toBe(3);
    expect(r.ambiguous).toBe(false);
    expect(descs(r.newRows)).toEqual(['Loja 2']);
  });

  it('linha com problema no MEIO da sobreposição: nenhum par casado é linha reprovada (não passa por cima)', () => {
    const X = linha('Lanche X', -900);
    const Xp = { ...X, comProblema: true };
    const Farm = linha('Farmacia', -4000);
    const r = reconcileWithExisting([A, B, X, C, Farm], [B, Xp, C, Farm, enche(9)]);
    expect(
      r.matched.every((p) => p.existing.comProblema !== true && p.incoming.comProblema !== true),
    ).toBe(true);
  });

  it('BUG-D (média): linha com problema dentro da sobreposição vai para revisão, não vira "lacuna"', () => {
    // Banco [A,B,X,C,Farm]; lote [B,Xp,C,Farm,novo]. Xp é a linha X com problema do parser.
    // Hoje: nenhum encaixe, gapWarning = true e TODAS as linhas do lote (B, C, Farm inclusive)
    // entram como novas, com aviso de "pode ter faltado um print". O erro é de leitura, não de
    // print faltando, e o envio não é marcado como ambíguo. Esperado: revisão (ambiguous) e sem lacuna.
    const X = linha('Lanche X', -900);
    const Xp = { ...X, comProblema: true };
    const Farm = linha('Farmacia', -4000);
    const r = reconcileWithExisting([A, B, X, C, Farm], [B, Xp, C, Farm, enche(9)]);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
  });

  it('BUG-D (média), começo da sobreposição: linha reprovada na primeira linha do encaixe vai para revisão', () => {
    const Ap = { ...A, comProblema: true };
    const r = reconcileWithExisting([enche(5), A, B, C], [Ap, B, C, enche(6)]);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
  });

  it('linha com problema DEPOIS da âncora não some: entra como linha nova para a revisão', () => {
    const Xp = { ...linha('Lixo', -100), comProblema: true };
    const r = reconcileWithExisting([A, B, C], [A, B, C, Xp]);
    expect(r.ambiguous).toBe(false);
    expect(r.newRows).toHaveLength(1);
    expect(r.newRows[0]?.comProblema).toBe(true);
  });

  it('descrição sem truncamento e de mesmo texto casa como âncora forte', () => {
    const r = reconcileWithExisting([enche(1), A, B, C], [A, B, C]);
    expect(r.newRows).toEqual([]);
    expect(r.ambiguous).toBe(false);
  });
});

describe('QA A34 · descrição truncada contra completa', () => {
  const full = linha('Restaurante Sabor da Casa', -5000);
  const trunc = linha('Restaurante Sab', -5000, { descriptionTruncated: true });
  const B = linha('Mercado', -2500);
  const C = linha('Lanche', -1200);
  const D = linha('Farmacia', -4000);

  it('truncada no lote novo casa com a completa no banco (3 linhas, forte)', () => {
    const r = reconcileWithExisting([enche(1), full, B, C], [trunc, B, C, D]);
    expect(r.ambiguous).toBe(false);
    expect(descs(r.newRows)).toEqual(['Farmacia']);
  });

  it('truncada no banco casa com a completa no lote novo (vale nos dois sentidos)', () => {
    const r = reconcileWithExisting([enche(1), trunc, B, C], [full, B, C, D]);
    expect(r.ambiguous).toBe(false);
    expect(descs(r.newRows)).toEqual(['Farmacia']);
  });

  it('truncadas dos dois lados, com comprimentos diferentes, casam por prefixo', () => {
    const t1 = linha('Restaurante Sab', -5000, { descriptionTruncated: true });
    const t2 = linha('Restaurante Sabor', -5000, { descriptionTruncated: true });
    const r = reconcileWithExisting([enche(1), t1, B, C], [t2, B, C, D]);
    expect(r.ambiguous).toBe(false);
    expect(r.anchor?.length).toBe(3);
  });

  it('truncada cujo texto não é prefixo da completa NÃO casa (vira lacuna, não âncora)', () => {
    const r = reconcileWithExisting(
      [enche(1), linha('Padaria Sol', -100, { descriptionTruncated: true }), B, C],
      [linha('Padaria Lua', -100), B, C, D],
    );
    expect(r.anchor).toBeNull();
    expect(r.gapWarning).toBe(true);
    expect(descs(r.newRows)).toEqual(['Padaria Lua', 'Mercado', 'Lanche', 'Farmacia']);
  });

  it('truncamento com acento e espaços sobrando casa (normalização antes do prefixo)', () => {
    const t = linha('Restaurante Sáb  ', -5000, { descriptionTruncated: true });
    expect(linhasIguais(full, t)).toBe(true);
  });

  it('truncada NÃO casa com uma completa mais curta que ela', () => {
    const curta = linha('Restaurante', -5000);
    const t = linha('Restaurante Sab', -5000, { descriptionTruncated: true });
    expect(linhasIguais(curta, t)).toBe(false);
  });
});

describe('QA A34 · sequências repetidas e ambiguidade', () => {
  const A = linha('Padaria', -800);
  const B = linha('Mercado', -2500);
  const C = linha('Lanche', -1200);
  const D = linha('Farmacia', -4000);

  it('sequência que se repete 3 vezes, lote com 1 linha a mais: encaixe único, não ambíguo', () => {
    const r = reconcileWithExisting([A, B, C, A, B, C, A, B, C], [A, B, C, D]);
    expect(descs(r.newRows)).toEqual(['Farmacia']);
    expect(r.anchor).toEqual({ length: 3, existingStart: 6, incomingEnd: 3 });
    expect(r.ambiguous).toBe(false);
  });

  it('ABC ABC D contra ABC ABC ABC: dois encaixes válidos e fortes, então ambíguo', () => {
    const r = reconcileWithExisting([A, B, C, A, B, C, A, B, C], [A, B, C, A, B, C, D]);
    expect(r.ambiguous).toBe(true);
    expect(descs(r.newRows)).toEqual(['Farmacia']);
  });

  it('reenvio de print idêntico, sequência que se repete 3 vezes: nada novo', () => {
    // ver o BUG-B abaixo para a posição da âncora; aqui só o que é garantido: nada novo
    const r = reconcileWithExisting([A, B, C, A, B, C, A, B, C], [A, B, C]);
    expect(r.newRows).toEqual([]);
  });

  it('BUG-B (média): reenvio de print que cabe em 3 cópias da sequência não deve ser "certeza"', () => {
    // [A,B,C] está contido em 3 pontos do banco. Não dá para saber qual é: deve ir para revisão.
    // Hoje a função escolhe a primeira cópia (existingStart = 0), sem ambiguidade, e
    // `matched` aponta para linhas que podem não ser as certas (a A35 atualiza estado por ele).
    const r = reconcileWithExisting([A, B, C, A, B, C, A, B, C], [A, B, C]);
    expect(r.ambiguous).toBe(true);
  });

  it('BUG-A (alta): dois cafés iguais sem hora na borda, encaixe de 3 escolhido em silêncio', () => {
    // Banco: [X, c, c, c, c]. Lote: [c, c, c, Pão].
    // Dois resultados são compatíveis com os prints:
    //   (i)  sobreposição de 3 cafés: novo = [Pão]      -> total 6 linhas
    //   (ii) sobreposição de 2 cafés: novo = [c, Pão]   -> total 7 linhas (um café a mais)
    // O ADR-0038 manda: "o sistema nunca decide sozinho" e "nunca entra lançamento duplicado ou
    // perdido sem você ver". A função escolhe (i) e não marca ambiguidade, porque a alternativa
    // (ii) tem só 2 linhas sem hora (fraca) e a regra 5 só olha encaixes fortes.
    const X = linha('Lanche X', -900);
    const r = reconcileWithExisting([X, CAFE, CAFE, CAFE, CAFE], [CAFE, CAFE, CAFE, PAO]);
    expect(r.anchor?.length).toBe(3);
    expect(r.ambiguous).toBe(true);
  });

  it('BUG-A (alta), via mergeOverlapping: mesma entrada, o envio inteiro deveria ir para revisão', () => {
    const X = linha('Lanche X', -900);
    const m = mergeOverlapping([
      [X, CAFE, CAFE, CAFE, CAFE],
      [CAFE, CAFE, CAFE, PAO],
    ]);
    expect(m.ambiguous).toBe(true);
  });
});

describe('QA A34 · dois cafés iguais, em vários tamanhos (caso 5 do roteiro)', () => {
  // Banco: [pré1, pré2, O...]. Lote: [O..., CAFE novo, q1, q2].
  // O contém um café e preenchimento distinto. O café novo vem logo depois da sobreposição.
  for (let o = 3; o <= 8; o += 1) {
    for (let p = 0; p < o; p += 1) {
      it(`sobreposição de ${o} linhas, café na posição ${p}, café novo logo depois`, () => {
        const O = Array.from({ length: o }, (_, k) => (k === p ? CAFE : enche(k + 1)));
        const r = reconcileWithExisting(
          [enche(101), enche(102), ...O],
          [...O, CAFE, enche(201), enche(202)],
        );
        expect(r.gapWarning).toBe(false);
        expect(r.ambiguous).toBe(false);
        expect(r.anchor?.length).toBe(o);
        expect(r.matched).toHaveLength(o);
        expect(descs(r.newRows)).toEqual(['Cafe', 'Loja 201', 'Loja 202']);
      });
    }
  }

  it('mesmo café com a mesma hora dos dois lados, um na sobreposição e outro novo: o novo não se perde', () => {
    const cafe08 = comHora(CAFE, '08:00');
    const r = reconcileWithExisting(
      [enche(101), cafe08, enche(1), enche(2)],
      [cafe08, enche(1), enche(2), cafe08, enche(3)],
    );
    expect(r.ambiguous).toBe(false);
    expect(r.anchor?.length).toBe(3);
    expect(descs(r.newRows)).toEqual(['Cafe', 'Loja 3']);
  });

  it('café antes da sobreposição no banco: o café do lote novo é o que vem depois, não o do banco', () => {
    const r = reconcileWithExisting(
      [CAFE, enche(1), enche(2), enche(3)],
      [enche(1), enche(2), enche(3), CAFE],
    );
    expect(r.ambiguous).toBe(false);
    expect(descs(r.newRows)).toEqual(['Cafe']);
  });
});

describe('QA A34 · ordem canônica e borda (roteiro, caso 9)', () => {
  it('paraOrdemCanonica inverte o print do app e não mexe na entrada', () => {
    const doApp = [enche(3), enche(2), enche(1)];
    const copia = structuredClone(doApp);
    const canon = paraOrdemCanonica(doApp);
    expect(descs(canon)).toEqual(['Loja 1', 'Loja 2', 'Loja 3']);
    expect(doApp).toEqual(copia);
  });

  it('inverter duas vezes dá o original; lista vazia dá lista vazia', () => {
    const lista = distintas(7);
    expect(paraOrdemCanonica(paraOrdemCanonica(lista))).toEqual(lista);
    expect(paraOrdemCanonica([])).toEqual([]);
  });

  it('lote inteiro do app, invertido na borda, une como o original (propriedade)', () => {
    const S = distintas(24);
    for (const semente of [3, 17, 404]) {
      const rnd = gerador(semente);
      const { prints } = cortar(S, rnd, 3, 8);
      const doApp = prints.map((p) => [...p].reverse());
      const m = mergeOverlapping(doApp.map(paraOrdemCanonica));
      expect(m.rows).toEqual(S);
      expect(m.gapWarning).toBe(false);
    }
  });

  it('print do app NÃO invertido não passa em silêncio: aparece como lacuna ou ambiguidade', () => {
    const S = distintas(12);
    const p1 = S.slice(0, 6);
    const p2 = S.slice(3, 9);
    const p3 = S.slice(6, 12);
    // o segundo print chega na ordem do app (invertido) e ninguém inverte na borda
    const m = mergeOverlapping([p1, [...p2].reverse(), p3]);
    expect(m.gapWarning || m.ambiguous).toBe(true);
  });
});

describe('QA A34 · prints vazios no meio do lote', () => {
  const S = distintas(14);
  const P1 = S.slice(0, 6);
  const P2 = S.slice(3, 10);
  const P3 = S.slice(7, 14);
  const base = mergeOverlapping([P1, P2, P3]);

  it('um print vazio em qualquer posição não muda linhas, aviso nem ambiguidade', () => {
    const variantes: Linha[][][] = [
      [[], P1, P2, P3],
      [P1, [], P2, P3],
      [P1, P2, [], P3],
      [P1, P2, P3, []],
      [P1, [], [], P2, [], P3, []],
    ];
    for (const v of variantes) {
      const m = mergeOverlapping(v);
      expect(m.rows).toEqual(base.rows);
      expect(m.gapWarning).toBe(base.gapWarning);
      expect(m.ambiguous).toBe(base.ambiguous);
    }
  });

  it('só prints vazios dão resultado vazio, sem erro e sem aviso', () => {
    const m = mergeOverlapping([[], [], []]);
    expect(m.rows).toEqual([]);
    expect(m.juncoes).toHaveLength(2);
    expect(m.juncoes.every((j) => j.newRows.length === 0 && j.anchor === null)).toBe(true);
    expect(m.gapWarning).toBe(false);
    expect(m.ambiguous).toBe(false);
  });

  it('print vazio entre dois prints que NÃO se sobrepõem continua avisando lacuna', () => {
    const m = mergeOverlapping([P1, [], distintas(20).slice(15, 20)]);
    expect(m.gapWarning).toBe(true);
  });
});

describe('QA A34 · lacuna (roteiro, caso 1 e regra 6)', () => {
  it('sem nada no banco não há aviso; com algo no banco e sem encaixe há aviso e nada cai fora', () => {
    const primeira = reconcileWithExisting([], [enche(1), enche(2)]);
    expect(primeira.gapWarning).toBe(false);
    expect(primeira.newRows).toHaveLength(2);
    const lacuna = reconcileWithExisting([enche(1), enche(2)], [enche(8), enche(9)]);
    expect(lacuna.gapWarning).toBe(true);
    expect(lacuna.newRows).toHaveLength(2);
    expect(lacuna.anchor).toBeNull();
  });

  it('lote vazio com banco preenchido: sem aviso e sem linhas novas', () => {
    const r = reconcileWithExisting([enche(1), enche(2)], []);
    expect(r).toEqual({
      newRows: [],
      anchor: null,
      gapWarning: false,
      ambiguous: false,
      matched: [],
    });
  });
});

describe('QA A34 · estado (pendente vira efetivado)', () => {
  it('pendente no banco e efetivado no print novo: matched traz os dois e o estado vai para efetivado', () => {
    const pend = linha('Mercado', -2500, { status: 'pending' });
    const m = mergeOverlapping([
      [enche(1), pend, enche(2), enche(3)],
      [linha('Mercado', -2500, { status: 'posted' }), enche(2), enche(3), enche(4)],
    ]);
    // o print mais novo (o que chegou) traz o estado efetivado; a linha do banco vira efetivada
    expect(m.rows.map((x) => x.status)).toEqual(['posted', 'posted', 'posted', 'posted', 'posted']);
    expect(m.rows.map((x) => x.description)).toEqual([
      'Loja 1',
      'Mercado',
      'Loja 2',
      'Loja 3',
      'Loja 4',
    ]);
  });

  it('BUG-C (média): print mais antigo enviado DEPOIS do mais novo não regride efetivado para pendente', () => {
    // P_novo: lançamentos já efetivados. P_antigo (reenviado depois, pendente naquela época).
    // A função aplica o estado do último print enviado, não o da captura (que ela não conhece).
    // Resultado: efetivados voltam a pendente em silêncio. O comentário do código diz
    // "o print mais novo vence", mas a ordem é a de envio.
    const novo = [
      enche(1),
      linha('Mercado', -2500),
      linha('Lanche', -1200),
      linha('Farmacia', -4000),
    ];
    const antigo = [
      linha('Mercado', -2500, { status: 'pending' }),
      linha('Lanche', -1200, { status: 'pending' }),
      linha('Farmacia', -4000, { status: 'pending' }),
    ];
    const m = mergeOverlapping([novo, antigo]);
    expect(m.rows.slice(1).map((x) => x.status)).toEqual(['posted', 'posted', 'posted']);
  });
});

describe('QA A34 · determinismo, idempotência e não alteração', () => {
  it('mesma entrada duas vezes dá o mesmo resultado, nas duas funções', () => {
    const S = repetidas(20, gerador(9));
    const { prints } = cortar(S, gerador(10), 2, 7);
    expect(mergeOverlapping(prints)).toEqual(mergeOverlapping(prints));
    expect(reconcileWithExisting(S.slice(0, 10), S.slice(5, 15))).toEqual(
      reconcileWithExisting(S.slice(0, 10), S.slice(5, 15)),
    );
  });

  it('reenviar um print já mesclado não acrescenta linha (lista distinta, qualquer corte)', () => {
    const S = distintas(30);
    for (const semente of [21, 22, 23]) {
      const { prints } = cortar(S, gerador(semente), 3, 9);
      const m = mergeOverlapping(prints);
      for (const p of prints) {
        expect(reconcileWithExisting(m.rows, p).newRows).toEqual([]);
      }
    }
  });

  it('não altera as listas de entrada nem as linhas (inclusive com sobreposição e truncadas)', () => {
    const t = linha('Restaurante Sab', -5000, { descriptionTruncated: true });
    const e = [enche(1), t, enche(2), enche(3)];
    const i = [
      linha('Restaurante Sabor', -5000, { descriptionTruncated: true }),
      enche(2),
      enche(3),
      enche(4),
    ];
    const copiaE = structuredClone(e);
    const copiaI = structuredClone(i);
    reconcileWithExisting(e, i);
    mergeOverlapping([e, i]);
    expect(e).toEqual(copiaE);
    expect(i).toEqual(copiaI);
  });
});

// =====================================================================================
// 3. Propriedades com cortes aleatórios (semente fixa)
// =====================================================================================

describe('QA A34 · propriedades: cortar e mesclar (lista com linhas distintas)', () => {
  it('cortar e mesclar dá a lista original; a âncora de cada junção é exatamente a sobreposição real', () => {
    const falhas: unknown[] = [];
    for (const semente of [11, 2026, 99991]) {
      const rnd = gerador(semente);
      for (let rodada = 0; rodada < 120; rodada += 1) {
        const n = inteiro(rnd, 6, 30);
        const S = distintas(n);
        const { prints, sobras } = cortar(S, rnd, 1, 9);
        const m = mergeOverlapping(prints);
        const quebras = {
          linhas: !mesmaLista(m.rows, S),
          gap: m.gapWarning !== false,
          ancora: !m.juncoes.every((j, k) => j.anchor?.length === sobras[k]),
          ambigua: m.ambiguous !== sobras.some((s) => s < ANCORA_MINIMA),
        };
        if (Object.values(quebras).some(Boolean)) {
          falhas.push({
            semente,
            rodada,
            n,
            sobras,
            ancoras: m.juncoes.map((j) => j.anchor?.length),
            quebras,
          });
        }
      }
    }
    expect({ total: falhas.length, primeiras: falhas.slice(0, 3) }).toEqual({
      total: 0,
      primeiras: [],
    });
  });

  it('com sobreposição de pelo menos 3 linhas, nunca há ambiguidade nem lacuna (lista distinta)', () => {
    const falhas: unknown[] = [];
    for (const semente of [5, 8, 13]) {
      const rnd = gerador(semente);
      for (let rodada = 0; rodada < 120; rodada += 1) {
        const S = distintas(inteiro(rnd, 6, 40));
        const { prints } = cortar(S, rnd, 3, 10);
        const m = mergeOverlapping(prints);
        if (m.ambiguous || m.gapWarning || !mesmaLista(m.rows, S)) {
          falhas.push({ semente, rodada });
        }
      }
    }
    expect({ total: falhas.length, primeiras: falhas.slice(0, 3) }).toEqual({
      total: 0,
      primeiras: [],
    });
  });

  it('matched é consistente: índices batem com as linhas, e as pontas são iguais', () => {
    const falhas: unknown[] = [];
    for (const semente of [31, 32]) {
      const rnd = gerador(semente);
      for (let rodada = 0; rodada < 150; rodada += 1) {
        const tail = repetidas(inteiro(rnd, 0, 12), rnd);
        const inc = repetidas(inteiro(rnd, 0, 12), rnd);
        const r = reconcileWithExisting(tail, inc);
        const bons = r.matched.every(
          (p, k) =>
            p.incomingIndex === k &&
            p.existingIndex === (r.anchor?.existingStart ?? -99) + k &&
            tail[p.existingIndex] === p.existing &&
            inc[p.incomingIndex] === p.incoming &&
            linhasIguais(p.existing, p.incoming),
        );
        const tam = r.anchor === null ? 0 : r.anchor.length;
        if (!bons || r.newRows.length + tam !== inc.length || r.matched.length !== tam) {
          falhas.push({ semente, rodada });
        }
      }
    }
    expect({ total: falhas.length, primeiras: falhas.slice(0, 3) }).toEqual({
      total: 0,
      primeiras: [],
    });
  });
});

describe('QA A34 · propriedades com linhas repetidas (onde a regra é mais frágil)', () => {
  it('BUG-A (alta, propriedade): cortar e mesclar listas com repetição nunca perde linha em silêncio', () => {
    // Invariante de segurança: ou o resultado é a lista original, ou o envio está marcado como ambíguo.
    // Dois pools: 2 itens (muitas sequências repetidas) e 4 itens (com cafés em datas diferentes).
    const falhas: unknown[] = [];
    const pools: Linha[][] = [
      [linha('Cafe', -800), linha('Pao', -500)],
      [
        linha('Cafe', -800),
        linha('Cafe', -800, { date: '2026-12-02' }),
        linha('Pao', -500),
        linha('Mercado', -2500),
      ],
    ];
    for (const [indice, pool] of pools.entries()) {
      for (const semente of [5, 77, 4242]) {
        const rnd = gerador(semente);
        for (let rodada = 0; rodada < 600; rodada += 1) {
          const S = Array.from({ length: inteiro(rnd, 4, 24) }, () => escolha(rnd, pool));
          const { prints } = cortar(S, rnd, 2, 8);
          const m = mergeOverlapping(prints);
          if (!mesmaLista(m.rows, S) && !m.ambiguous) {
            falhas.push({
              pool: indice,
              semente,
              rodada,
              esperadas: S.length,
              obtidas: m.rows.length,
              prints: prints.map((p) => p.length),
            });
          }
        }
      }
    }
    expect({ total: falhas.length, primeiras: falhas.slice(0, 3) }).toEqual({
      total: 0,
      primeiras: [],
    });
  });

  it('o gerador com repetição de fato produz sequências repetidas (controle do próprio teste)', () => {
    const S = repetidas(40, gerador(77));
    let pares = 0;
    for (let k = 1; k < S.length; k += 1)
      if (linhasIguais(S[k - 1] as Linha, S[k] as Linha)) pares += 1;
    expect(pares).toBeGreaterThan(5);
  });
});
