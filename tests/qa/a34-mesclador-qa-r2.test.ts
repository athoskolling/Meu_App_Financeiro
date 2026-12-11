/**
 * QA r2 da A34 (issue #169, ADR-0038, correções do dev em d085304). Dados sintéticos, sem relógio.
 * Regra verificada em todo resultado: ou ele é exato, ou vem com `ambiguous` ou `gapWarning`.
 * Nunca pode haver perda ou duplicação silenciosa.
 */
import { describe, expect, it } from 'vitest';
import { cents } from '../../src/domain/money';
import {
  TAMANHO_EXISTING_TAIL,
  mergeOverlapping,
  mesmaLinha,
  reconcileWithExisting,
  type Linha,
  type LinhaValida,
} from '../../src/domain/caju';

type Status = LinhaValida['status'];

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
function fatiar(r: () => number, s: readonly Linha[]): Linha[][] {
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
const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// ---------- 1. propriedades com 1000 sementes ----------
const SEMENTES = 1000;

describe('r2.1 propriedade: fronteira com idênticos sem hora (1000 sementes)', () => {
  it('nenhuma perda ou duplicação silenciosa', { timeout: 30000 }, () => {
    const falhas: string[] = [];
    for (let seed = 1; seed <= SEMENTES; seed += 1) {
      const r = rng(seed * 97 + 5);
      const s = sequenciasIdenticas(r, 2 + inteiro(r, 14));
      const len = s.length;
      const a = 1 + inteiro(r, len - 1);
      const b = inteiro(r, len);
      const c = b + 1 + inteiro(r, len - b);
      const lote = s.slice(b, c);
      const esperado = b >= a ? lote : s.slice(a, c);
      const res = reconcileWithExisting(s.slice(0, a), lote);
      if (!res.ambiguous && !res.gapWarning && !igual(res.newRows, esperado)) {
        falhas.push(`semente ${seed}: a=${a} b=${b} c=${c}`);
      }
    }
    expect(falhas).toEqual([]);
  });
});

describe('r2.2 propriedade: reconcile com a verdade (sobreposição, contido, lacuna; com marcadores; 1000 sementes)', () => {
  it(
    'exato quando não há aviso; com aviso, nada descartado no caso de lacuna',
    { timeout: 30000 },
    () => {
      const falhas: string[] = [];
      for (let seed = 1; seed <= SEMENTES; seed += 1) {
        const r = rng(seed * 7919 + 1);
        const s = listaAleatoria(r, 2 + inteiro(r, 16));
        const n = s.length;
        const a = 1 + inteiro(r, n);
        const b = inteiro(r, n);
        const c = b + 1 + inteiro(r, n - b);
        const existente = s.slice(0, a);
        const lote = s.slice(b, c);
        // verdade: se b<a, o que vem depois de a é novo; se b>=a, o lote inteiro é novo
        const esperado = b >= a ? lote : s.slice(a, c);
        const res = reconcileWithExisting(existente, lote);
        const flagged = res.ambiguous || res.gapWarning;
        if (!flagged && !igual(res.newRows, esperado))
          falhas.push(`semente ${seed}: a=${a} b=${b} c=${c}`);
        if (res.gapWarning && !igual(res.newRows, lote))
          falhas.push(`semente ${seed} (gap sem lote inteiro)`);
        for (const m of res.matched) {
          if (!mesmaLinha(m.existing, m.incoming))
            falhas.push(`semente ${seed} (par casado inválido)`);
        }
        if (res.ambiguous && res.matched.length > 0)
          falhas.push(`semente ${seed} (ambíguo com pares)`);
      }
      expect(falhas).toEqual([]);
    },
  );
});

describe('r2.3 propriedade: fatiar com sobreposição, ruído e marcadores, juntar (1000 sementes)', () => {
  it(
    'sem flag, rows é exato; com flag, nunca há lacuna sem marcador na lista',
    { timeout: 30000 },
    () => {
      const falhas: string[] = [];
      for (let seed = 1; seed <= SEMENTES; seed += 1) {
        const r = rng(seed * 31 + 7);
        const s = listaAleatoria(r, 1 + inteiro(r, 22));
        const prints = fatiar(r, s);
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
        const temMarcador = s.some((x) => x.problema !== undefined);
        if (!m.ambiguous && !m.gapWarning && !igual(m.rows, s))
          falhas.push(`semente ${seed}: sem flag e rows diferente`);
        if (m.gapWarning && !m.ambiguous && !temMarcador)
          falhas.push(`semente ${seed}: lacuna sem marcador e sem revisão (não há lacuna real)`);
      }
      expect(falhas).toEqual([]);
    },
  );
});

// ---------- 2. falso positivo: linhas distintas ----------
function linhasDistintas(r: () => number, inicio: number, n: number): Linha[] {
  return Array.from({ length: n }, (_, k) =>
    L(`Loja ${inicio + k}`, -100 - ((inicio + k) % 900), {
      date: escolha(r, ['2026-12-01', '2026-12-02', '2026-12-03']),
      time:
        r() < 0.5
          ? `${String(8 + (k % 10)).padStart(2, '0')}:${String(k % 60).padStart(2, '0')}`
          : undefined,
    }),
  );
}

describe('r2.4 falso positivo: linhas distintas com sobreposição normal não viram ambiguous', () => {
  it(
    'sobreposição de 3 a 6 linhas, com e sem hora: 0 ambíguos em 2000 casos',
    { timeout: 30000 },
    () => {
      let total = 0;
      let ambiguos = 0;
      let semAviso = 0;
      for (let seed = 1; seed <= 2000; seed += 1) {
        const r = rng(seed * 6151 + 3);
        const base = linhasDistintas(r, seed * 100, 12 + inteiro(r, 10));
        const ov = 3 + inteiro(r, 4);
        const a = base.length - ov - inteiro(r, 3);
        const existente = base.slice(0, a + ov);
        const lote = base.slice(a, a + ov + 4);
        const res = reconcileWithExisting(existente, lote);
        total += 1;
        if (res.ambiguous) ambiguos += 1;
        if (res.gapWarning) semAviso += 1;
        expect(igual(res.newRows, lote.slice(ov))).toBe(true);
      }
      expect({ total, ambiguos, gapComSobreposicao: semAviso }).toEqual({
        total: 2000,
        ambiguos: 0,
        gapComSobreposicao: 0,
      });
    },
  );

  it('dois de hora nas duas (sobreposição de 2) não viram ambiguous', { timeout: 30000 }, () => {
    const ex = [
      L('A', -100, { time: '08:00' }),
      L('B', -200, { time: '09:00' }),
      L('C', -300, { time: '10:00' }),
    ];
    const inc = [
      L('B', -200, { time: '09:00' }),
      L('C', -300, { time: '10:00' }),
      L('E', -400, { time: '11:00' }),
    ];
    const r = reconcileWithExisting(ex, inc);
    expect(r.ambiguous).toBe(false);
    expect(r.newRows).toEqual([L('E', -400, { time: '11:00' })]);
  });

  it(
    'print de 1 linha inteiro contido no meio, distinto, com hora: não é ambíguo',
    { timeout: 30000 },
    () => {
      // print de 1 linha sem hora é fraco por regra (ADR seção 4): aqui, de propósito, só com hora nas duas
      const ex = Array.from({ length: 8 }, (_, i) =>
        L(`Loja ${i}`, -100 - i, { time: `0${i}:00` }),
      );
      const r = reconcileWithExisting(ex, ex.slice(2, 5));
      expect(r.ambiguous).toBe(false);
      expect(r.newRows).toEqual([]);
    },
  );
});

// ---------- 3. bug 2: limites 59, 60 e 61 ----------
describe('r2.5 bug 2 nos limites do existente (59, 60, 61 linhas)', () => {
  const A = L('A', -1);
  const B = L('B', -2);
  const E = L('E', -3);
  const existenteDe = (n: number) => Array.from({ length: n }, (_, i) => L(`Z${i}`, -100 - i));

  it(
    '59 linhas: história toda, então A e B (antes do existente) são novos na sugestão',
    { timeout: 30000 },
    () => {
      const ex = existenteDe(59);
      const r = reconcileWithExisting(ex, [A, B, ...ex, E]);
      expect(TAMANHO_EXISTING_TAIL).toBe(60);
      expect(r.ambiguous).toBe(true);
      expect(r.motivo).toBe('existente-contido');
      expect(r.gapWarning).toBe(false);
      expect(r.newRows).toEqual([A, B, E]);
    },
  );

  it(
    '60 linhas: janela cheia, A e B ficam fora da sugestão (anteriores à janela); flag ligado',
    { timeout: 30000 },
    () => {
      const ex = existenteDe(60);
      const r = reconcileWithExisting(ex, [A, B, ...ex, E]);
      expect(r.ambiguous).toBe(true);
      expect(r.motivo).toBe('existente-contido');
      expect(r.gapWarning).toBe(false);
      expect(r.newRows).toEqual([E]);
    },
  );

  it('61 linhas: igual ao de 60 (janela cheia)', { timeout: 30000 }, () => {
    const ex = existenteDe(61);
    const r = reconcileWithExisting(ex, [A, B, ...ex, E]);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('existente-contido');
    expect(r.gapWarning).toBe(false);
    expect(r.newRows).toEqual([E]);
  });

  it(
    'propriedade em L de 1 a 70: nunca lacuna silenciosa, e a sugestão some só com linhas antes da janela',
    { timeout: 30000 },
    () => {
      const falhas: string[] = [];
      for (let L_ = 1; L_ <= 70; L_ += 1) {
        const ex = existenteDe(L_);
        const res = reconcileWithExisting(ex, [A, B, ...ex, E]);
        const esperadaSugestao = L_ < TAMANHO_EXISTING_TAIL ? [A, B, E] : [E];
        if (!res.ambiguous || res.gapWarning || res.motivo !== 'existente-contido')
          falhas.push(`L=${L_}: sinal errado`);
        if (!igual(res.newRows, esperadaSugestao))
          falhas.push(`L=${L_}: sugestão ${JSON.stringify(res.newRows.length)}`);
      }
      expect(falhas).toEqual([]);
    },
  );
});

// ---------- 4. desempenho (limites folgados; tempos medidos no relatório) ----------
describe('r2.6 desempenho', () => {
  it(
    'mesclagem de 5000 linhas distintas em prints de 10 com sobreposição de 3',
    { timeout: 30000 },
    () => {
      const s = Array.from({ length: 5000 }, (_, i) =>
        L(`Loja ${i}`, -100 - (i % 900), {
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
      expect(ms).toBeLessThan(20000);
    },
  );

  it(
    'reconcile de 1000 idênticos contra 1000 idênticos (pior caso de comparação)',
    { timeout: 30000 },
    () => {
      // Tamanho reduzido para o runner de CI: o que interessa é a complexidade, não os segundos.
      const cafe = L('CAFE', -800);
      const ex = Array.from({ length: 1000 }, () => cafe);
      const inc = Array.from({ length: 1000 }, () => cafe);
      const t0 = performance.now();
      const r = reconcileWithExisting(ex, inc);
      const ms = performance.now() - t0;
      expect(r.newRows).toEqual([]);
      expect(ms).toBeLessThan(2000);
    },
  );

  it(
    '5000 distintos contra 5000 com marcadores espalhados (caminho do coringa)',
    { timeout: 30000 },
    () => {
      const ex = Array.from({ length: 5000 }, (_, i) =>
        i % 97 === 0 ? P(i) : L(`Loja ${i}`, -100 - (i % 900)),
      );
      const inc = Array.from({ length: 5000 }, (_, i) =>
        i % 89 === 0 ? P(i) : L(`Loja ${i + 1}`, -100 - ((i + 1) % 900)),
      );
      const t0 = performance.now();
      const r = reconcileWithExisting(ex, inc);
      const ms = performance.now() - t0;
      expect(r.matched.every((m) => mesmaLinha(m.existing, m.incoming))).toBe(true);
      expect(ms).toBeLessThan(2000);
    },
  );
});
