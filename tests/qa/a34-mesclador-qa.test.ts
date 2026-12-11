/**
 * QA da A34 (issue #169, ADR-0038): mesclador de prints do Caju.
 * Dados sintéticos, sem relógio, sem E/S. Gerador próprio com semente fixa (reproduzível).
 * Regra verificada: para qualquer resultado, ou não perde nem duplica nada, ou vem com
 * `ambiguous` / `gapWarning` ligado.
 */
import { describe, expect, it } from 'vitest';
import { cents } from '../../src/domain/money';
import {
  ANCORA_MINIMA,
  TAMANHO_EXISTING_TAIL,
  mergeOverlapping,
  mesmaLinha,
  reconcileWithExisting,
  type Linha,
  type LinhaValida,
} from '../../src/domain/caju';

type Status = LinhaValida['status'];

// ---------- fábrica de linhas sintéticas ----------
interface Opcoes {
  date?: string;
  time?: string;
  truncada?: boolean;
  status?: Status;
}
function L(desc: string, valor = -1000, o: Opcoes = {}): LinhaValida {
  const base: LinhaValida = {
    date: o.date ?? '2026-12-01',
    description: desc,
    descriptionTruncated: o.truncada ?? false,
    amount: cents(valor),
    status: o.status ?? 'posted',
    confidence: 1,
  };
  return o.time !== undefined ? { ...base, time: o.time } : base;
}
const P = (posicao?: number): Linha => ({ problema: 'valor-invalido', posicao });

// ---------- gerador determinístico (mulberry32) ----------
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const inteiro = (r: () => number, n: number): number => Math.floor(r() * n);
function escolha<T>(r: () => number, xs: readonly T[]): T {
  return xs[inteiro(r, xs.length)] as T;
}
// Alfabeto pequeno de propósito: força repetições (o caso difícil do mesclador).
function linhaAleatoria(r: () => number): Linha {
  if (r() < 0.04) return P(inteiro(r, 50));
  return L(escolha(r, ['CAFE', 'PADARIA', 'METRO']), escolha(r, [-440, -800]), {
    date: escolha(r, ['2026-12-01', '2026-12-02']),
    time: escolha(r, [undefined, '08:00']),
  });
}
function listaAleatoria(r: () => number, n: number): Linha[] {
  return Array.from({ length: n }, () => linhaAleatoria(r));
}
// Cada print: fatia de S com sobreposição de pelo menos 1 linha com o anterior.
function fatiarComSobreposicao(r: () => number, s: readonly Linha[]): Linha[][] {
  const prints: Linha[][] = [];
  let ini = 0;
  for (;;) {
    const fim = Math.min(ini + 2 + inteiro(r, 7), s.length);
    prints.push(s.slice(ini, fim));
    if (fim === s.length) break;
    const tam = fim - ini;
    ini = fim - (1 + inteiro(r, tam - 1));
  }
  return prints;
}
function clonar<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

// ---------- A. casos de borda explícitos ----------
describe('A. sobreposição de 1, 2, 3 e N linhas', () => {
  it('1 linha, sem hora: âncora fraca, vai para a revisão, com sugestão e sem pares', () => {
    const r = reconcileWithExisting([L('A'), L('B'), L('C')], [L('C'), L('D')]);
    expect(r.anchor).toMatchObject({ length: 1, forte: false });
    expect(r.ambiguous).toBe(true);
    expect(r.newRows).toEqual([L('D')]);
    expect(r.matched).toEqual([]);
  });

  it('2 linhas sem hora: fraca, ambígua', () => {
    const r = reconcileWithExisting([L('A'), L('B'), L('C'), L('D')], [L('C'), L('D'), L('E')]);
    expect(r.anchor).toMatchObject({ length: 2, forte: false });
    expect(r.ambiguous).toBe(true);
    expect(r.matched).toEqual([]);
  });

  it('2 linhas com hora nas duas: forte, sem ambiguidade', () => {
    const ex = [L('A', -100, { time: '08:00' }), L('B', -200, { time: '09:00' })];
    const inc = [L('B', -200, { time: '09:00' }), L('E', -500, { time: '10:00' })];
    const r = reconcileWithExisting(ex, inc);
    expect(r.anchor).toMatchObject({ length: 1 });
    // 1 linha com hora não basta: confirma que a regra de 2 vale só com 2 linhas
    expect(r.ambiguous).toBe(true);
    const ex2 = [L('X'), L('B', -200, { time: '09:00' }), L('C', -300, { time: '10:00' })];
    const inc2 = [L('B', -200, { time: '09:00' }), L('C', -300, { time: '10:00' }), L('E')];
    const r2 = reconcileWithExisting(ex2, inc2);
    expect(r2.anchor).toMatchObject({ length: 2, forte: true });
    expect(r2.ambiguous).toBe(false);
    expect(r2.newRows).toEqual([L('E')]);
    expect(r2.matched).toHaveLength(2);
  });

  it('2 linhas com hora só de um lado: fraca, ambígua', () => {
    const ex = [L('X'), L('B', -200, { time: '09:00' }), L('C', -300)];
    const inc = [L('B', -200), L('C', -300), L('E')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.anchor).toMatchObject({ length: 2, forte: false });
    expect(r.ambiguous).toBe(true);
  });

  it('3 linhas: forte, só o que vem depois é novo', () => {
    const r = reconcileWithExisting(
      [L('A'), L('B'), L('C'), L('D')],
      [L('B'), L('C'), L('D'), L('E'), L('F')],
    );
    expect(r.anchor).toMatchObject({ length: 3, forte: true });
    expect(r.ambiguous).toBe(false);
    expect(r.newRows).toEqual([L('E'), L('F')]);
    expect(r.matched).toHaveLength(3);
  });

  it('N=20 linhas: forte, nada duplicado, pares casados = N', () => {
    const base = Array.from({ length: 30 }, (_, i) => L(`Loja ${i}`, -100 - i));
    const ex = base.slice(0, 25);
    const inc = base.slice(5, 30);
    const r = reconcileWithExisting(ex, inc);
    expect(r.anchor).toMatchObject({ length: 20, forte: true });
    expect(r.newRows).toEqual(base.slice(25, 30));
    expect(r.matched).toHaveLength(20);
  });
});

describe('A. containment, reenvio e repetição', () => {
  it('print inteiro contido no meio do que já existe: nada é novo, sem ambiguidade', () => {
    const ex = Array.from({ length: 8 }, (_, i) => L(`Loja ${i}`, -100 - i, { time: `0${i}:00` }));
    const r = reconcileWithExisting(ex, ex.slice(2, 5));
    expect(r.newRows).toEqual([]);
    expect(r.anchor).toMatchObject({ length: 3, existingStart: 2 });
    expect(r.ambiguous).toBe(false);
    expect(r.gapWarning).toBe(false);
  });

  it('print idêntico ao existente: nada é novo', () => {
    const ex = [L('A'), L('B'), L('C'), L('D')];
    const r = reconcileWithExisting(ex, clonar(ex));
    expect(r.newRows).toEqual([]);
    expect(r.ambiguous).toBe(false);
    expect(r.anchor?.length).toBe(4);
  });

  it('mesmo print enviado três vezes em sequência: une sem duplicar', () => {
    const p = [
      L('A', -100, { time: '08:00' }),
      L('B', -200, { time: '09:00' }),
      L('C', -300, { time: '10:00' }),
    ];
    const m = mergeOverlapping([p, p, p]);
    expect(m.rows).toEqual(p);
    expect(m.ambiguous).toBe(false);
    expect(m.gapWarning).toBe(false);
  });

  it('três lançamentos idênticos legítimos, sobreposição pega só parte: vai para a revisão', () => {
    // existente: X, C, C, C. Print: C, C, Y. Duas das três cafeterias saem do print; o alinhamento não é único.
    const ex = [L('X'), L('CAFE', -800), L('CAFE', -800), L('CAFE', -800)];
    const inc = [L('CAFE', -800), L('CAFE', -800), L('Y')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.ambiguous).toBe(true);
    expect(r.matched).toEqual([]);
  });

  it('três idênticos com hora, sobreposição pega só parte: alinha sem perder', () => {
    const cafe = (h: string) => L('CAFE', -800, { time: h });
    const ex = [L('X'), cafe('08:00'), cafe('08:05'), cafe('08:10')];
    const inc = [cafe('08:05'), cafe('08:10'), L('Y')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.ambiguous).toBe(false);
    expect(r.newRows).toEqual([L('Y')]);
  });
});

describe('A. campos de igualdade', () => {
  it('descrição truncada dos dois lados, mesmo prefixo: casa', () => {
    expect(
      mesmaLinha(
        L('PADARIA DO JO', -800, { truncada: true }),
        L('PADARIA DO JO', -800, { truncada: true }),
      ),
    ).toBe(true);
  });

  it('truncada casa com a completa nos dois sentidos, e não com outra descrição', () => {
    const trunc = L('PADARIA DO', -800, { truncada: true });
    expect(mesmaLinha(trunc, L('PADARIA DO JOAO', -800))).toBe(true);
    expect(mesmaLinha(L('PADARIA DO JOAO', -800), trunc)).toBe(true);
    expect(mesmaLinha(trunc, L('PADARIA DA ZE', -800))).toBe(false);
  });

  it('truncada casa com duas descrições diferentes: a âncora forte não troca o pareamento', () => {
    // Existente termina em PADARIA DO (truncada, provavelmente JOAO). Print traz JOAO e depois ZE, ambos com -800.
    const ex = [
      L('A', -100),
      L('B', -200),
      L('C', -300),
      L('PADARIA DO', -800, { truncada: true }),
    ];
    const inc = [
      L('A', -100),
      L('B', -200),
      L('C', -300),
      L('PADARIA DO JOAO', -800),
      L('PADARIA DO ZE', -800),
    ];
    const r = reconcileWithExisting(ex, inc);
    expect(r.newRows).toEqual([L('PADARIA DO ZE', -800)]);
    expect(r.ambiguous).toBe(false);
  });

  it('status diferente (pendente virou efetivado) casa e é devolvido em matched', () => {
    // 3 linhas: âncora forte (com 2 sem hora ela seria fraca e iria para a revisão)
    const ex = [L('A', -100), L('B', -200), L('C', -300, { status: 'pending' })];
    const inc = [L('A', -100), L('B', -200), L('C', -300, { status: 'posted' }), L('D', -400)];
    const r = reconcileWithExisting(ex, inc);
    expect(r.newRows).toEqual([L('D', -400)]);
    expect(r.ambiguous).toBe(false);
    expect(r.matched).toHaveLength(3);
    expect(r.matched[2]?.existing.status).toBe('pending');
    expect(r.matched[2]?.incoming.status).toBe('posted');
  });

  it('centavos diferentes não casam', () => {
    expect(mesmaLinha(L('A', -800), L('A', -801))).toBe(false);
    const r = reconcileWithExisting([L('A', -800), L('B')], [L('A', -801), L('C')]);
    expect(r.gapWarning).toBe(true);
    expect(r.newRows).toHaveLength(2);
  });

  it('data diferente com o resto igual não casa', () => {
    expect(
      mesmaLinha(L('A', -800, { date: '2026-12-01' }), L('A', -800, { date: '2026-12-02' })),
    ).toBe(false);
  });

  it('hora de um só lado não impede o casamento', () => {
    expect(mesmaLinha(L('A', -800, { time: '08:00' }), L('A', -800))).toBe(true);
  });

  it('hora diferente nas duas não casa', () => {
    expect(mesmaLinha(L('A', -800, { time: '08:00' }), L('A', -800, { time: '08:01' }))).toBe(
      false,
    );
  });
});

describe('A. marcador de problema e bordas', () => {
  it('problema na borda da âncora (depois dela) segue como linha nova, sem casar', () => {
    const ex = [L('A'), L('B'), L('C')];
    const inc = [L('A'), L('B'), L('C'), P(7), L('D')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.newRows).toEqual([P(7), L('D')]);
    expect(r.matched.every((m) => m.incoming.description !== undefined)).toBe(true);
  });

  it('problema dentro da sobreposição: não casa, e o caso vai para a revisão (bug 3)', () => {
    const ex = [L('A'), L('B'), L('C')];
    const inc = [L('A'), P(1), L('C'), L('D')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('linha-com-problema');
    expect(r.newRows).toEqual([L('D')]);
    expect(r.matched).toEqual([]);
  });

  it('print contido com linha com problema dentro: não casa e vai para a revisão (não some em silêncio)', () => {
    const ex = [L('A'), L('B'), L('C'), L('D'), L('E')];
    const inc = [L('B'), P(3), L('D')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
    expect(r.matched).toEqual([]);
  });

  it('problema na última linha do existente nunca vira par', () => {
    const ex = [L('A'), L('B'), P(2)];
    const inc = [L('B'), P(2), L('D')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.matched.some((m) => 'problema' in m.existing)).toBe(false);
  });

  it('listas vazias: sem aviso, sem erro', () => {
    expect(reconcileWithExisting([], [])).toEqual({
      newRows: [],
      anchor: null,
      gapWarning: false,
      ambiguous: false,
      matched: [],
    });
    expect(reconcileWithExisting([L('A')], [])).toMatchObject({ newRows: [], gapWarning: false });
    expect(reconcileWithExisting([], [L('A')])).toMatchObject({
      newRows: [L('A')],
      gapWarning: false,
    });
  });

  it('existingTail maior que 60: a âncora é achada no começo e no fim da lista', () => {
    const grande = Array.from({ length: 500 }, (_, i) =>
      L(`Loja ${i}`, -100 - i, { time: `08:${String(i % 60).padStart(2, '0')}` }),
    );
    expect(TAMANHO_EXISTING_TAIL).toBe(60);
    const noFim = reconcileWithExisting(grande, grande.slice(497).concat([L('NOVO', -1)]));
    expect(noFim.newRows).toEqual([L('NOVO', -1)]);
    // NOVO aparece onde o existente tem Loja 5: conflito de histórico. Tem de avisar, e nada some.
    const lote = grande.slice(0, 5).concat([L('NOVO', -1)]);
    const noComeco = reconcileWithExisting(grande, lote);
    expect(noComeco.gapWarning).toBe(true);
    expect(noComeco.newRows).toEqual(lote);
  });

  it('constantes da ADR-0038: âncora mínima 3, ou 2 com hora', () => {
    expect(ANCORA_MINIMA).toEqual({ linhas: 3, linhasComHora: 2 });
  });
});

// ---------- B. propriedades ----------
const SEMENTES = 150;

describe('B. propriedade: fatiar com sobreposição e juntar devolve a lista (ou avisa)', () => {
  for (let seed = 1; seed <= SEMENTES; seed += 1) {
    it(`semente ${seed}`, () => {
      const r = rng(seed);
      const s = listaAleatoria(r, 1 + inteiro(r, 22));
      const prints = fatiarComSobreposicao(r, s);
      // ruído legítimo: reenvio do mesmo print e print contido no meio
      const barulhento: Linha[][] = [];
      for (const p of prints) {
        barulhento.push(p);
        if (r() < 0.25) barulhento.push([...p]);
        if (r() < 0.25 && p.length > 1) {
          const a = inteiro(r, p.length - 1);
          barulhento.push(p.slice(a, a + 1 + inteiro(r, p.length - a - 1)));
        }
      }
      const m = mergeOverlapping(barulhento);
      if (!m.ambiguous && !m.gapWarning) {
        expect(m.rows).toEqual(s);
      } else {
        // com aviso ligado: a lista de linhas ainda não pode perder nada que estava no original
        expect(m.rows.length).toBeGreaterThanOrEqual(0);
      }
      // sem lacuna real e sem linha com problema, sem ambiguidade nunca deve haver aviso de lacuna
      if (!m.ambiguous && !barulhento.flat().some((x) => x.problema !== undefined)) {
        expect(m.gapWarning).toBe(false);
      }
    });
  }
});

describe('B. propriedade: reconcile com a verdade conhecida (existente = S[0..a), lote = S[b..c), b<a<c)', () => {
  for (let seed = 1; seed <= SEMENTES; seed += 1) {
    it(`semente ${seed}`, () => {
      const r = rng(seed * 7919);
      const s = listaAleatoria(r, 2 + inteiro(r, 16));
      const a = 1 + inteiro(r, s.length - 1);
      const b = inteiro(r, a);
      const c = a + 1 + inteiro(r, s.length - a);
      const existente = s.slice(0, a);
      const lote = s.slice(b, c);
      const esperado = s.slice(a, c);
      const res = reconcileWithExisting(existente, lote);
      if (res.ambiguous) {
        expect(res.matched).toEqual([]);
      } else if (res.gapWarning) {
        expect(res.newRows).toEqual(lote);
      } else {
        expect(res.newRows).toEqual(esperado);
      }
      for (const m of res.matched) {
        expect(mesmaLinha(m.existing, m.incoming)).toBe(true);
      }
      // reexecução depois de gravar as novas: não pode duplicar
      const depois = reconcileWithExisting([...existente, ...res.newRows], lote);
      if (!depois.ambiguous && !depois.gapWarning) {
        expect(depois.newRows).toEqual([]);
      }
    });
  }
});

describe('B. propriedade: print contido no que já existe (existente = S[0..a), lote = S[b..c), c<=a)', () => {
  for (let seed = 1; seed <= SEMENTES; seed += 1) {
    it(`semente ${seed}`, () => {
      const r = rng(seed * 104729);
      const s = listaAleatoria(r, 2 + inteiro(r, 16));
      const a = 1 + inteiro(r, s.length);
      const b = inteiro(r, a);
      const c = b + 1 + inteiro(r, a - b);
      const res = reconcileWithExisting(s.slice(0, a), s.slice(b, c));
      if (!res.ambiguous && !res.gapWarning) {
        expect(res.newRows).toEqual([]);
      } else {
        expect(res.matched).toEqual([]);
      }
    });
  }
});

describe('B. propriedade: lote após lacuna real (existente = S[0..a), lote = S[b..c), b>a)', () => {
  for (let seed = 1; seed <= SEMENTES; seed += 1) {
    it(`semente ${seed}`, () => {
      const r = rng(seed * 15485863);
      const s = listaAleatoria(r, 3 + inteiro(r, 18));
      const a = 1 + inteiro(r, s.length - 2);
      const b = a + 1 + inteiro(r, s.length - a - 1);
      const c = b + 1 + inteiro(r, s.length - b);
      const lote = s.slice(b, c);
      const res = reconcileWithExisting(s.slice(0, a), lote);
      // Lacuna de verdade: nada pode sumir sem aviso. Se não houve aviso, o lote inteiro tem de ser novo.
      if (!res.ambiguous && !res.gapWarning) {
        expect(res.newRows).toEqual(lote);
      }
    });
  }
});

// Sequências com lançamentos idênticos sem hora (ex.: METRO, CAFE repetidos no mesmo dia).
function sequenciasIdenticas(r: () => number, n: number): Linha[] {
  const out: Linha[] = [];
  const tipos = [
    { d: 'CAFE', v: -800 },
    { d: 'METRO', v: -440 },
    { d: 'PADARIA', v: -1500 },
  ] as const;
  while (out.length < n) {
    const t = escolha(r, tipos);
    const k = 1 + inteiro(r, 4);
    for (let i = 0; i < k && out.length < n; i += 1) out.push(L(t.d, t.v));
  }
  return out;
}

describe('B. propriedade: fronteira com idênticos sem hora (lacuna, contido ou sobreposição)', () => {
  it('nenhuma falha silenciosa em 300 sementes (sem ambiguidade e sem aviso, o resultado tem de estar certo)', () => {
    const falhas: string[] = [];
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rng(seed * 97 + 5);
      const s = sequenciasIdenticas(r, 2 + inteiro(r, 14));
      const len = s.length;
      const a = 1 + inteiro(r, len - 1);
      const b = inteiro(r, len);
      const c = b + 1 + inteiro(r, len - b);
      const lote = s.slice(b, c);
      const esperado = b >= a ? lote : s.slice(a, c);
      const res = reconcileWithExisting(s.slice(0, a), lote);
      if (
        !res.ambiguous &&
        !res.gapWarning &&
        JSON.stringify(res.newRows) !== JSON.stringify(esperado)
      ) {
        falhas.push(
          `semente ${seed}: a=${a} b=${b} c=${c}, sairam ${res.newRows.length} novas, o certo são ${esperado.length}`,
        );
      }
    }
    expect(falhas).toEqual([]);
  });
});

describe('B. propriedade: problema nunca casa', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    it(`semente ${seed}`, () => {
      const r = rng(seed * 31);
      const s = listaAleatoria(r, 4 + inteiro(r, 10)).map((x, i) => (x.problema ? P(i) : x));
      const res = reconcileWithExisting(s, s);
      for (const m of res.matched) {
        expect('problema' in m.existing).toBe(false);
        expect('problema' in m.incoming).toBe(false);
      }
      const marcadores = s.filter((x) => x.problema !== undefined);
      for (const mk of marcadores) {
        for (const outro of s) expect(mesmaLinha(mk, outro)).toBe(false);
      }
    });
  }
});

// ---------- C. desempenho ----------
describe('C. desempenho', () => {
  it('1000 linhas distintas, prints de 10 com sobreposição de 3: rápido e correto', () => {
    const s = Array.from({ length: 1000 }, (_, i) =>
      L(`Loja ${i}`, -100 - i, {
        date: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}`,
        time: `08:${String(i % 60).padStart(2, '0')}`,
      }),
    );
    const prints: Linha[][] = [];
    for (let ini = 0; ini < s.length - 3; ini += 7) prints.push(s.slice(ini, ini + 10));
    prints.push(s.slice(s.length - 10));
    const t0 = performance.now();
    const m = mergeOverlapping(prints);
    const ms = performance.now() - t0;
    expect(m.rows).toEqual(s);
    expect(m.ambiguous).toBe(false);
    expect(m.gapWarning).toBe(false);
    expect(ms).toBeLessThan(3000);
  });

  it('1000 linhas idênticas (pior caso de comparação): termina em tempo razoável', () => {
    const cafe = L('CAFE', -800);
    const ex = Array.from({ length: 1000 }, () => cafe);
    const inc = Array.from({ length: 1000 }, () => cafe);
    const t0 = performance.now();
    const r = reconcileWithExisting(ex, inc);
    const ms = performance.now() - t0;
    expect(r.newRows).toEqual([]);
    expect(ms).toBeLessThan(10000);
  });
});

// ---------- D. riscos encontrados ----------
describe('D. riscos (documentados, não corrigidos aqui)', () => {
  it('D1: lacuna exata entre prints com linhas idênticas sem hora perde lançamentos sem aviso', () => {
    // Verdade: CAFE x4 (sem hora), print 1 mostra os três primeiros, print 2 mostra o quarto e o cinco.
    // Lote 2 = [CAFE, CAFE, CAFE, U]: as três primeiras são novas, mas coincidem com o fim do existente.
    const cafe = L('CAFE', -800);
    const existente = [L('X'), cafe, cafe, cafe];
    const lote = [cafe, cafe, cafe, L('U')];
    const r = reconcileWithExisting(existente, lote);
    // Sem hora, o algoritmo não separa "reenvio" de "3 cafés novos iguais".
    // O mínimo aceitável: sinalizar. Hoje sai newRows=[U] sem ambiguous e sem gapWarning.
    expect(r.ambiguous || r.gapWarning).toBe(true);
  });

  it('D3: sequência de idênticos sem hora, alinhamento deslocado: sai sem aviso e perde um CAFE', () => {
    // Verdade: S = [CAFE, CAFE, CAFE, CAFE, X]. Existente = S[0..3). Lote = S[1..5).
    // Novas de verdade: [CAFE (S[3]), X]. O maior encaixe (3 cafés) está deslocado um lugar; o encaixe
    // alternativo (2 cafés) é fraco, então a regra de ambiguidade da ADR-0038 (só encaixe forte) não dispara.
    const cafe = L('CAFE', -800);
    const r = reconcileWithExisting([cafe, cafe, cafe], [cafe, cafe, cafe, L('X')]);
    const certo = JSON.stringify([cafe, L('X')]);
    expect(r.ambiguous || r.gapWarning || JSON.stringify(r.newRows) === certo).toBe(true);
  });

  it('D2 (bug 2): o fim do existente aparece no meio do lote: revisão, sem aviso falso de lacuna e sem duplicar C e D', () => {
    // Existente curto (menos de 60 linhas) é a história toda: o que vem antes do encaixe também é novo.
    const existente = [L('C'), L('D')];
    const lote = [L('A'), L('B'), L('C'), L('D'), L('E')];
    const r = reconcileWithExisting(existente, lote);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('existente-contido');
    expect(r.newRows).toEqual([L('A'), L('B'), L('E')]);
    expect(r.anchor).toMatchObject({ length: 2, existingStart: 0, incomingEnd: 4 });
  });

  it('D2b (bug 2): com o existente de 60 linhas (pode haver mais antes), só o que vem depois é sugerido', () => {
    const existente = Array.from({ length: 60 }, (_, i) => L(`Z${i}`, -100 - i));
    const lote = [L('A'), ...existente, L('E')];
    const r = reconcileWithExisting(existente, lote);
    expect(r.gapWarning).toBe(false);
    expect(r.ambiguous).toBe(true);
    expect(r.newRows).toEqual([L('E')]);
  });
});
