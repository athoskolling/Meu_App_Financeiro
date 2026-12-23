/**
 * QA r6 da A34 (issue #169, ADR-0038 Emenda 1 item 3, código em 7de2c82). Dados sintéticos, sem relógio.
 *
 * O r6 faz com que qualquer encaixe com marcador de problema (inclusive de 1 linha ou só de marcadores)
 * vá para a revisão (`linha-com-problema`). Aqui: casos fixos da correção, busca de perda silenciosa com
 * marcadores (modelo de identidade oculta: o marcador esconde uma letra real), e falsos positivos sem marcador.
 * Todos os testes são rápidos (menos de 1 s cada).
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
  type ResultadoConciliacao,
} from '../../src/domain/caju';

function L(desc: string, o: { time?: string; amount?: number } = {}): LinhaValida {
  const base: LinhaValida = {
    date: '2026-12-01',
    description: desc,
    descriptionTruncated: false,
    amount: cents(o.amount ?? -800),
    status: 'posted',
    confidence: 1,
  };
  return o.time !== undefined ? { ...base, time: o.time } : base;
}
const P = (posicao?: number): Linha => ({ problema: 'valor-invalido', posicao });
const ehP = (l: Linha): boolean => 'problema' in l;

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
const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const nome = (l: Linha) => (ehP(l) ? 'P' : (l as LinhaValida).description);
const str = (xs: readonly Linha[]) => xs.map(nome).join(' ');

/** Identidade oculta: letras reais e máscara (true = o parser não leu a linha; o algoritmo só vê `P`). */
interface Cenario {
  letras: string[];
  mascara: boolean[];
}
const observado = (c: Cenario): Linha[] => c.letras.map((x, i) => (c.mascara[i] ? P(i) : L(x)));

/**
 * Coringa do item 3 (r6): alinhamento de 1+ linhas, com 1+ marcador e sem linha real diferente, entre o
 * sufixo do banco e o prefixo do lote. Não exige linha real igual (marcador só também conta).
 */
function temCoringa(tail: readonly Linha[], lote: readonly Linha[]): boolean {
  for (let s = 0; s < tail.length; s += 1) {
    const len = Math.min(tail.length - s, lote.length);
    let marcadores = 0;
    let ok = true;
    for (let k = 0; k < len; k += 1) {
      const e = tail[s + k] as Linha;
      const i = lote[k] as Linha;
      if (ehP(e) || ehP(i)) {
        marcadores += 1;
        continue;
      }
      if (!mesmaLinha(e, i)) {
        ok = false;
        break;
      }
    }
    if (ok && marcadores >= 1) return true;
  }
  return false;
}

type Classe = 'ok' | 'aviso' | 'coincidencia-sem-hora' | 'bug';

/**
 * Classe de um resultado silencioso e errado. Só 'bug' é falha:
 * - 'coincidencia-sem-hora': âncora de 3+ linhas, todas sem hora, distintas, sem marcador e sem coringa
 *   (resíduo aceito pela ADR-0038, seção 4: "por coincidência é muito improvável");
 * - qualquer outro caso errado sem aviso é 'bug'.
 */
function classeDeErro(
  tail: readonly Linha[],
  lote: readonly Linha[],
  res: ResultadoConciliacao,
): Classe {
  if (temCoringa(tail, lote)) return 'bug';
  const an = res.anchor;
  if (!an) return 'bug';
  const doLote = lote.slice(0, an.length);
  const doBanco = tail.slice(an.existingStart, an.existingStart + an.length);
  const tudo = [...doLote, ...doBanco];
  if (tudo.some(ehP)) return 'bug';
  const rep = (xs: readonly Linha[]) =>
    xs.some((x, i) => xs.some((y, j) => j > i && mesmaLinha(x, y)));
  if (rep(doLote) || rep(doBanco)) return 'bug';
  if (tudo.every((x) => (x as LinhaValida).time === undefined) && an.length >= 3)
    return 'coincidencia-sem-hora';
  return 'bug';
}

/**
 * Avalia um corte (banco = S[ini..a), lote = S[b..fim)) contra a verdade posicional sobre as letras reais.
 * Silencioso = sem `ambiguous` nem `gapWarning`, com linha nova errada ou par casado na posição errada.
 */
function avaliar(c: Cenario, a: number, b: number, fim: number) {
  const O = observado(c);
  const ini = Math.max(0, a - TAMANHO_EXISTING_TAIL);
  const tail = O.slice(ini, a);
  const lote = O.slice(b, fim);
  const inicioNovo = b < a ? a : b;
  const esperado = Array.from({ length: fim - inicioNovo }, (_, k) => O[inicioNovo + k] as Linha);
  const res = reconcileWithExisting(tail, lote);
  const comMarcador = tail.some(ehP) || lote.some(ehP);
  const base = { comMarcador, tail, lote, res, esperado };
  if (res.ambiguous || res.gapWarning) return { ...base, classe: 'aviso' as Classe };
  const parRuim = res.matched.some((m) => ini + m.existingIndex !== b + m.incomingIndex);
  if (!igual(res.newRows, esperado) || parRuim)
    return { ...base, classe: classeDeErro(tail, lote, res) };
  return { ...base, classe: 'ok' as Classe };
}

// ---------- 1. casos fixos da correção r6 ----------
describe('R6-1 casos fixos da correção (1 linha e só marcadores)', () => {
  it('[A, B, C, P] seguido de [D, E, F] vai para revisão com linha-com-problema, não gapWarning', () => {
    const r = reconcileWithExisting([L('A'), L('B'), L('C'), P()], [L('D'), L('E'), L('F')]);
    expect(r.ambiguous).toBe(true);
    expect(r.gapWarning).toBe(false);
    expect(r.motivo).toBe('linha-com-problema');
    expect(r.matched).toEqual([]);
  });

  it('o mesmo com o marcador no começo do lote: [A, B, C] seguido de [P, D, E] vai para revisão', () => {
    const r = reconcileWithExisting([L('A'), L('B'), L('C')], [P(), L('D'), L('E')]);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('linha-com-problema');
  });

  it('sem marcador a lacuna continua gapWarning: [A, B, C, D] seguido de [E, F, G]', () => {
    const r = reconcileWithExisting([L('A'), L('B'), L('C'), L('D')], [L('E'), L('F'), L('G')]);
    expect(r.gapWarning).toBe(true);
    expect(r.ambiguous).toBe(false);
    expect(r.newRows.map(nome)).toEqual(['E', 'F', 'G']);
  });

  it('reprodução: mergeOverlapping([[K1,K0,K2,K0,K1,P],[K2,K0,K1]]) sai ambiguous', () => {
    const m = mergeOverlapping([
      [L('K1'), L('K0'), L('K2'), L('K0'), L('K1'), P()],
      [L('K2'), L('K0'), L('K1')],
    ]);
    expect(m.ambiguous).toBe(true);
  });
});

// ---------- 2. perda silenciosa com marcadores (exaustiva e amostrada) ----------
describe('R6-2 perda silenciosa com marcadores', () => {
  it('exaustiva, letras A, B, C, até 4 linhas, todas as máscaras: nenhuma perda silenciosa com marcador', () => {
    let casos = 0;
    let coincidencias = 0;
    let comMarcadorSilencioso = 0;
    const exemplos: string[] = [];
    for (let n = 2; n <= 4; n += 1) {
      const total = 3 ** n * 2 ** n;
      for (let code = 0; code < total; code += 1) {
        const letras: string[] = [];
        const mascara: boolean[] = [];
        let x = code;
        for (let k = 0; k < n; k += 1) {
          letras.push(['A', 'B', 'C'][x % 3] as string);
          x = Math.floor(x / 3);
        }
        for (let k = 0; k < n; k += 1) {
          mascara.push((x & 1) === 1);
          x >>= 1;
        }
        const c: Cenario = { letras, mascara };
        for (let a = 1; a <= n; a += 1)
          for (let b = 0; b < n; b += 1)
            for (let fim = b + 1; fim <= n; fim += 1) {
              casos += 1;
              const v = avaliar(c, a, b, fim);
              if (v.classe === 'coincidencia-sem-hora') coincidencias += 1;
              if (v.classe === 'bug') {
                comMarcadorSilencioso += 1;
                if (exemplos.length < 3)
                  exemplos.push(
                    `banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
                  );
              }
            }
      }
    }
    console.log(
      `R6-2 exaustiva: casos=${casos} bugs=${comMarcadorSilencioso} resíduo aceito (coincidência sem hora)=${coincidencias}\n  ${exemplos.join('\n  ')}`,
    );
    expect(comMarcadorSilencioso).toBe(0);
  });

  it('amostragem fixa (semente 6060), tamanhos de 2 a 8, 20% de marcadores: nenhuma perda silenciosa com marcador', () => {
    const r = rng(6060);
    let bugs = 0;
    let comMarcador = 0;
    let coincidencias = 0;
    let coincidenciasComMarcador = 0;
    const exemplos: string[] = [];
    for (let k = 0; k < 30000; k += 1) {
      const n1 = 2 + inteiro(r, 7);
      const n2 = 2 + inteiro(r, 7);
      const letras = Array.from(
        { length: n1 + n2 },
        () => ['A', 'B', 'C', 'D'][inteiro(r, 4)] as string,
      );
      const mascara = Array.from({ length: n1 + n2 }, () => r() < 0.2);
      const v = avaliar({ letras, mascara }, n1, n1, n1 + n2);
      if (v.comMarcador) comMarcador += 1;
      if (v.classe === 'coincidencia-sem-hora') {
        coincidencias += 1;
        if (v.comMarcador) coincidenciasComMarcador += 1;
      }
      if (v.classe === 'bug') {
        bugs += 1;
        if (exemplos.length < 3)
          exemplos.push(
            `k=${k} banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
          );
      }
    }
    console.log(
      `R6-2 amostragem: com marcador=${comMarcador} bugs=${bugs} resíduo aceito (coincidência sem hora)=${coincidencias} (dos quais com marcador fora da âncora=${coincidenciasComMarcador})\n  ${exemplos.join('\n  ')}`,
    );
    expect(bugs).toBe(0);
  });

  it('cadeia de prints com marcadores (300 sementes): nenhuma perda silenciosa com marcador', () => {
    const descs = Array.from({ length: 60 }, (_, k) => `D${k}`);
    let falhas = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rng(seed * 313 + 7);
      const n = 20 + inteiro(r, 40);
      const letras = Array.from({ length: n }, () => descs[inteiro(r, descs.length)] as string);
      const mascara = Array.from({ length: n }, () => r() < 0.1);
      const O = observado({ letras, mascara });
      const prints: Linha[][] = [];
      let ini = 0;
      for (;;) {
        const fim = Math.min(n, ini + 6 + inteiro(r, 7));
        prints.push(O.slice(ini, fim));
        if (fim === n) break;
        ini = fim - (3 + inteiro(r, 3));
      }
      const m = mergeOverlapping(prints);
      const comMarcador = mascara.some((x) => x);
      if (!m.ambiguous && !m.gapWarning && comMarcador && !igual(m.rows, O)) falhas += 1;
    }
    expect(falhas).toBe(0);
  });
});

// ---------- 3. falsos positivos sem marcador ----------
describe('R6-3 sem marcador: nenhum falso positivo', () => {
  it('linhas distintas, sobreposição de 3 a 6, com e sem hora: 0 marcações em 1000 casos', () => {
    let marcadas = 0;
    for (let seed = 1; seed <= 1000; seed += 1) {
      const r = rng(seed * 6151 + 17);
      const base = Array.from({ length: 14 + inteiro(r, 10) }, (_, k) =>
        L(`Loja ${seed}-${k}`, {
          amount: -100 - k,
          time: r() < 0.5 ? undefined : `08:${String(k % 60).padStart(2, '0')}`,
        }),
      );
      const ov = 3 + inteiro(r, 4);
      const a = base.length - ov - inteiro(r, 3);
      const res = reconcileWithExisting(base.slice(0, a + ov), base.slice(a, a + ov + 4));
      if (res.ambiguous || res.gapWarning) marcadas += 1;
    }
    expect(marcadas).toBe(0);
  });

  it('lacuna real sem marcador (lote novo, sem sobreposição): sempre gapWarning, nunca linha-com-problema', () => {
    let gap = 0;
    let motivoIndevido = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const r = rng(seed * 977 + 3);
      const tail = Array.from({ length: 2 + inteiro(r, 8) }, (_, k) => L(`T${seed}-${k}`));
      const lote = Array.from({ length: 2 + inteiro(r, 8) }, (_, k) => L(`N${seed}-${k}`));
      const res = reconcileWithExisting(tail, lote);
      if (res.gapWarning) gap += 1;
      if (res.motivo === 'linha-com-problema') motivoIndevido += 1;
    }
    expect(gap).toBe(500);
    expect(motivoIndevido).toBe(0);
  });
});
