/**
 * QA r4 da A34 (issue #169, ADR-0038 Emenda 1 itens 1 a 5, código em 91e8d1f). Dados sintéticos, sem relógio.
 *
 * Regra verificada: sem `ambiguous` nem `gapWarning`, `newRows` tem de ser a verdade posicional, e os pares
 * casados têm de estar na posição certa. Única exceção aceita pela ADR: âncora só com linhas com hora, sem
 * linha igual dentro da âncora (e, com 2 linhas, sem linha que se repita no banco fora da âncora).
 * Testes com "BUG R4-" FALHAM de propósito. Não ajuste o teste ao código.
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

interface Opcoes {
  date?: string;
  time?: string;
  truncada?: boolean;
  status?: LinhaValida['status'];
  amount?: number;
}
function L(desc: string, o: Opcoes = {}): LinhaValida {
  const base: LinhaValida = {
    date: o.date ?? '2026-12-01',
    description: desc,
    descriptionTruncated: o.truncada ?? false,
    amount: cents(o.amount ?? -800),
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
const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const nome = (l: Linha) =>
  'problema' in l
    ? 'P'
    : `${l.description}${l.time ? '@' + l.time : ''}${l.status === 'pending' ? '(p)' : ''}`;
const str = (xs: readonly Linha[]) => xs.map(nome).join(' ');
const horaDe = (i: number) =>
  `${String(8 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`;

const SEMENTES = 1000;
const ALFA_MISTO: Linha[] = [L('X'), L('X', { time: '08:00' }), L('Y'), L('Y', { time: '08:00' })];
const ALFA_COM_PROBLEMA: Linha[] = [L('X'), L('X', { time: '08:00' }), L('Y'), P()];
/** Sessenta descrições, metade com hora: extrato com muitos estabelecimentos (cadeia realista). */
const ALFA_CADEIA: Linha[] = Array.from({ length: 60 }, (_, k) =>
  k % 2 === 0 ? L(`D${k}`) : L(`D${k}`, { time: '08:00' }),
);

// ---------- oráculos ----------

/** Verdade posicional: `tail` = S[ini..a), `lote` = S[b..c). Se b<a há sobreposição; senão o lote é novo. */
function casoPosicional(S: readonly Linha[], a: number, b: number, c: number) {
  const ini = Math.max(0, a - TAMANHO_EXISTING_TAIL);
  const tail = S.slice(ini, a);
  const lote = S.slice(b, c);
  const verdade = b < a ? S.slice(a, c) : lote;
  return { ini, tail, lote, verdade };
}

const temRepeticao = (xs: readonly Linha[]): boolean =>
  xs.some((x, i) => xs.some((y, j) => j > i && mesmaLinha(x, y)));

/**
 * Exceção da ADR (Emenda 1, itens 4 e 5): âncora só com linhas com hora, sem linha igual dentro dela e,
 * se tem 2 linhas, sem linha igual a alguma do banco fora da âncora.
 */
function aceitaPelaAdr(
  tail: readonly Linha[],
  lote: readonly Linha[],
  res: ResultadoConciliacao,
): boolean {
  const a = res.anchor;
  if (!a) return false;
  const doLote = lote.slice(0, a.length);
  const doBanco = tail.slice(a.existingStart, a.existingStart + a.length);
  const todasComHora = [...doLote, ...doBanco].every(
    (x) => !('problema' in x) && x.time !== undefined,
  );
  if (!todasComHora || temRepeticao(doLote) || temRepeticao(doBanco)) return false;
  if (a.length === 2) {
    const fora = tail.filter((_, i) => i < a.existingStart || i >= a.existingStart + a.length);
    if (doBanco.some((x) => fora.some((y) => mesmaLinha(x, y)))) return false;
  }
  return true;
}

/** Existe encaixe por coringa (linha com problema vale como qualquer coisa) em posição diferente da exata? */
function temCoringaAlternativo(
  tail: readonly Linha[],
  lote: readonly Linha[],
  exatoStart: number,
): boolean {
  for (let s = 0; s < tail.length; s += 1) {
    if (s === exatoStart) continue;
    const len = Math.min(tail.length - s, lote.length);
    if (len < 2) continue;
    let ok = true;
    let reais = 0;
    for (let k = 0; k < len; k += 1) {
      const e = tail[s + k] as Linha;
      const i = lote[k] as Linha;
      if ('problema' in e || 'problema' in i) continue;
      if (!mesmaLinha(e, i)) {
        ok = false;
        break;
      }
      reais += 1;
    }
    if (ok && reais >= 1) return true;
  }
  return false;
}

type Classe = 'ok' | 'aceita-adr' | 'reenvio-ambiguo' | 'coringa' | 'bug';

/** Classifica um caso sem aviso. `ok` = resultado exato e pares certos. */
function classificar(
  tail: readonly Linha[],
  lote: readonly Linha[],
  verdade: readonly Linha[],
  ini: number,
  b: number,
  res: ResultadoConciliacao,
): Classe {
  if (res.ambiguous || res.gapWarning) return 'ok';
  const parRuim = res.matched.some((m) => ini + m.existingIndex !== b + m.incomingIndex);
  if (igual(res.newRows, verdade) && !parRuim) return 'ok';
  // Reenvio idêntico adjacente (ADR-0038, casos 3 e 4): banco e lote iguais, sem repetição interna.
  // A regra não separa "reenvio" de "bloco novo idêntico": o resultado é nada novo. Lacuna de regra, não bug.
  if (
    res.newRows.length === 0 &&
    lote.length === tail.length &&
    lote.every((x, i) => mesmaLinha(x, tail[i] as Linha)) &&
    igual(verdade, lote) &&
    !temRepeticao(lote)
  )
    return 'reenvio-ambiguo';
  if (aceitaPelaAdr(tail, lote, res)) return 'aceita-adr';
  if (res.anchor && temCoringaAlternativo(tail, lote, res.anchor.existingStart)) return 'coringa';
  return 'bug';
}

// ---------- 1. busca exaustiva ----------
describe('R4-1 busca exaustiva, sequências de até 5 linhas, alfabeto de 4 tipos', () => {
  it('0 perdas ou duplicações silenciosas fora da exceção da ADR', { timeout: 30000 }, () => {
    const contagem: Record<Classe, number> = {
      ok: 0,
      'aceita-adr': 0,
      'reenvio-ambiguo': 0,
      coringa: 0,
      bug: 0,
    };
    const exemplos: string[] = [];
    let casos = 0;
    let comAviso = 0;
    for (let n = 2; n <= 5; n += 1) {
      for (let code = 0; code < 4 ** n; code += 1) {
        const S: Linha[] = [];
        let c0 = code;
        for (let k = 0; k < n; k += 1) {
          S.push(ALFA_MISTO[c0 % 4] as Linha);
          c0 = Math.floor(c0 / 4);
        }
        for (let a = 1; a <= n; a += 1)
          for (let b = 0; b < n; b += 1)
            for (let c = b + 1; c <= n; c += 1) {
              const { ini, tail, lote, verdade } = casoPosicional(S, a, b, c);
              const res = reconcileWithExisting(tail, lote);
              casos += 1;
              if (res.ambiguous || res.gapWarning) comAviso += 1;
              const k = classificar(tail, lote, verdade, ini, b, res);
              contagem[k] += 1;
              if (k === 'bug' && exemplos.length < 5)
                exemplos.push(
                  `tail=[${str(tail)}] lote=[${str(lote)}] novo=[${str(res.newRows)}] verdade=[${str(verdade)}]`,
                );
            }
      }
    }
    console.log('R4-1 exaustiva', JSON.stringify({ casos, comAviso, ...contagem }));
    console.log('R4-1 bugs:\n  ' + exemplos.join('\n  '));
    expect(contagem.bug).toBe(0);
    expect(contagem.coringa).toBe(0);
  });
});

describe('R4-1c item 3: encaixe-coringa ao lado de encaixe exato tem de ir para a revisão', () => {
  it(
    'sem aviso com coringa alternativo, banco e lote de até 5 linhas (A, B, C, P); até 6 linhas, ver a suíte r5',
    { timeout: 30000 },
    () => {
      const alfa: Linha[] = [L('A'), L('B'), L('C'), P()];
      let verificados = 0;
      let semAviso = 0;
      const exemplos: string[] = [];
      for (let n = 2; n <= 5; n += 1)
        for (let cT = 0; cT < 4 ** n; cT += 1)
          for (let cI = 0; cI < 4 ** n; cI += 1) {
            const tail: Linha[] = [];
            const lote: Linha[] = [];
            let x = cT;
            for (let k = 0; k < n; k += 1) {
              tail.push(alfa[x % 4] as Linha);
              x = Math.floor(x / 4);
            }
            x = cI;
            for (let k = 0; k < n; k += 1) {
              lote.push(alfa[x % 4] as Linha);
              x = Math.floor(x / 4);
            }
            const res = reconcileWithExisting(tail, lote);
            verificados += 1;
            if (res.ambiguous || res.gapWarning || !res.anchor) continue;
            if (temCoringaAlternativo(tail, lote, res.anchor.existingStart)) {
              semAviso += 1;
              if (exemplos.length < 4)
                exemplos.push(
                  `banco=[${str(tail)}] lote=[${str(lote)}] exato=${res.anchor.existingStart}/${res.anchor.length} novo=[${str(res.newRows)}]`,
                );
            }
          }
      console.log(
        `R4-1c coringa: verificados=${verificados} sem aviso=${semAviso}\n  ${exemplos.join('\n  ')}`,
      );
      expect(semAviso).toBe(0);
    },
  );
});

describe('R4-1b busca exaustiva com linha de problema, até 5 linhas, alfabeto A, B, C, P', () => {
  it(
    'linha de problema, posição verdadeira: 0 perdas ou duplicações sem aviso (fora da exceção e do reenvio)',
    { timeout: 30000 },
    () => {
      const alfa: Linha[] = [L('A'), L('B'), L('C'), P()];
      const contagem: Record<Classe, number> = {
        ok: 0,
        'aceita-adr': 0,
        'reenvio-ambiguo': 0,
        coringa: 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      for (let n = 3; n <= 5; n += 1) {
        for (let code = 0; code < 4 ** n; code += 1) {
          const S: Linha[] = [];
          let c0 = code;
          for (let k = 0; k < n; k += 1) {
            S.push(alfa[c0 % 4] as Linha);
            c0 = Math.floor(c0 / 4);
          }
          for (let a = 1; a <= n; a += 1)
            for (let b = 0; b < n; b += 1)
              for (let c = b + 1; c <= n; c += 1) {
                const { ini, tail, lote, verdade } = casoPosicional(S, a, b, c);
                const res = reconcileWithExisting(tail, lote);
                const k = classificar(tail, lote, verdade, ini, b, res);
                contagem[k] += 1;
                if ((k === 'coringa' || k === 'bug') && exemplos.length < 4)
                  exemplos.push(
                    `${k}: tail=[${str(tail)}] lote=[${str(lote)}] novo=[${str(res.newRows)}] verdade=[${str(verdade)}] ancora=${res.anchor?.length ?? '-'}/${res.anchor?.existingStart ?? '-'}`,
                  );
              }
        }
      }
      console.log('R4-1b problema', JSON.stringify(contagem), '\n  ' + exemplos.join('\n  '));
      expect(contagem.coringa + contagem.bug).toBe(0);
    },
  );
});

describe('R4-2 propriedade da verdade posicional (1000 sementes)', () => {
  it(
    'alfabeto misto (X, X@08, Y, Y@08), tamanhos até 30: 0 falhas fora da exceção da ADR',
    { timeout: 30000 },
    () => {
      const contagem: Record<Classe, number> = {
        ok: 0,
        'aceita-adr': 0,
        'reenvio-ambiguo': 0,
        coringa: 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      for (let seed = 1; seed <= SEMENTES; seed += 1) {
        const r = rng(seed * 7 + 11);
        const n = 2 + inteiro(r, 30);
        const S: Linha[] = Array.from(
          { length: n },
          () => ALFA_MISTO[inteiro(r, ALFA_MISTO.length)] as Linha,
        );
        const a = 1 + inteiro(r, n);
        const b = inteiro(r, n);
        const c = b + 1 + inteiro(r, n - b);
        const { ini, tail, lote, verdade } = casoPosicional(S, a, b, c);
        const res = reconcileWithExisting(tail, lote);
        const k = classificar(tail, lote, verdade, ini, b, res);
        contagem[k] += 1;
        if (k === 'bug' && exemplos.length < 3)
          exemplos.push(
            `semente ${seed}: tail=[${str(tail)}] lote=[${str(lote)}] novo=[${str(res.newRows)}] verdade=[${str(verdade)}]`,
          );
      }
      console.log('R4-2 misto', JSON.stringify(contagem), '\n  ' + exemplos.join('\n  '));
      expect(contagem.bug).toBe(0);
    },
  );

  it(
    'R4-2b propriedade com linha de problema (X, X@08, Y, P), tamanhos até 20: 0 falhas fora da exceção',
    { timeout: 30000 },
    () => {
      const contagem: Record<Classe, number> = {
        ok: 0,
        'aceita-adr': 0,
        'reenvio-ambiguo': 0,
        coringa: 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      for (let seed = 1; seed <= SEMENTES; seed += 1) {
        const r = rng(seed * 17 + 5);
        const n = 2 + inteiro(r, 20);
        const S: Linha[] = Array.from(
          { length: n },
          () => ALFA_COM_PROBLEMA[inteiro(r, ALFA_COM_PROBLEMA.length)] as Linha,
        );
        const a = 1 + inteiro(r, n);
        const b = inteiro(r, n);
        const c = b + 1 + inteiro(r, n - b);
        const { ini, tail, lote, verdade } = casoPosicional(S, a, b, c);
        const res = reconcileWithExisting(tail, lote);
        const k = classificar(tail, lote, verdade, ini, b, res);
        contagem[k] += 1;
        if (k !== 'ok' && k !== 'aceita-adr' && exemplos.length < 3)
          exemplos.push(
            `${k} semente ${seed}: tail=[${str(tail)}] lote=[${str(lote)}] novo=[${str(res.newRows)}] verdade=[${str(verdade)}]`,
          );
      }
      console.log('R4-1 com problema', JSON.stringify(contagem), '\n  ' + exemplos.join('\n  '));
      expect(contagem.bug + contagem.coringa).toBe(0);
    },
  );
});

describe('R4-3 cadeia de prints (mergeOverlapping), alfabeto misto (1000 sementes)', () => {
  it('nada se perde ou se duplica sem aviso, fora da exceção da ADR', { timeout: 30000 }, () => {
    let exatas = 0;
    let revisao = 0;
    let falhas = 0;
    const exemplos: string[] = [];
    for (let seed = 1; seed <= SEMENTES; seed += 1) {
      const r = rng(seed * 811 + 7);
      const n = 20 + inteiro(r, 40);
      const S: Linha[] = Array.from(
        { length: n },
        () => ALFA_CADEIA[inteiro(r, ALFA_CADEIA.length)] as Linha,
      );
      const prints: Linha[][] = [];
      let ini = 0;
      for (;;) {
        const fim = Math.min(n, ini + 6 + inteiro(r, 7));
        prints.push(S.slice(ini, fim));
        if (fim === n) break;
        ini = fim - (3 + inteiro(r, 3));
      }
      const m = mergeOverlapping(prints);
      if (m.ambiguous || m.gapWarning) {
        revisao += 1;
        continue;
      }
      if (igual(m.rows, S)) {
        exatas += 1;
        continue;
      }
      falhas += 1;
      if (exemplos.length < 2)
        exemplos.push(`semente ${seed}: S=[${str(S)}] linhas=[${str(m.rows)}]`);
    }
    console.log(
      'R4-3 cadeia',
      JSON.stringify({ exatas, revisao, falhas }),
      '\n  ' + exemplos.join('\n  '),
    );
    expect(falhas).toBe(0);
  });
});

// ---------- 2. motivos e prioridade ----------
describe('R4-4 motivos e ordem de prioridade (Emenda 1)', () => {
  it('existente-contido vence ancora-fraca (M1)', { timeout: 30000 }, () => {
    const r = reconcileWithExisting([L('A'), L('B')], [L('A'), L('B'), L('A'), L('B')]);
    expect(r.motivo).toBe('existente-contido');
  });

  it('ancora-fraca vence ancora-repetida (M2)', { timeout: 30000 }, () => {
    const r = reconcileWithExisting([L('A'), L('A')], [L('A'), L('A'), L('B')]);
    expect(r.motivo).toBe('ancora-fraca');
  });

  it(
    'existente-contido vence encaixe-alternativo e ancora-repetida (M3)',
    { timeout: 30000 },
    () => {
      const r = reconcileWithExisting(
        [L('C'), L('C'), L('C')],
        [L('C'), L('C'), L('C'), L('C'), L('X')],
      );
      expect(r.motivo).toBe('existente-contido');
    },
  );

  it('encaixe-alternativo vence ancora-repetida (M4)', { timeout: 30000 }, () => {
    const r = reconcileWithExisting([L('C'), L('C'), L('C')], [L('C'), L('C'), L('C'), L('X')]);
    expect(r.motivo).toBe('encaixe-alternativo');
  });

  it('ancora-repetida sozinha, com hora em uma linha (R3-1a)', { timeout: 30000 }, () => {
    const r = reconcileWithExisting(
      [L('Y'), L('X'), L('X')],
      [L('Y', { time: '08:00' }), L('X'), L('X'), L('W')],
    );
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('ancora-repetida');
  });

  it('existente inteiro no meio com encaixe no começo (R3-2a)', { timeout: 30000 }, () => {
    const r = reconcileWithExisting(
      [L('X'), L('Y'), L('Z')],
      [L('X'), L('Y'), L('Z'), L('X'), L('Y'), L('Z'), L('W')],
    );
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('existente-contido');
    expect(r.newRows.map(nome)).toEqual(['X', 'Y', 'Z', 'W']);
  });

  it(
    'item 5: âncora de 2 linhas com hora é forte só se nenhuma se repete no banco fora da âncora',
    { timeout: 30000 },
    () => {
      const X8 = L('X', { time: '08:00' });
      const Y9 = L('Y', { time: '09:00' });
      const semRepete = reconcileWithExisting([L('Q'), L('Z'), X8, Y9], [X8, Y9, L('W')]);
      expect(semRepete.anchor?.length).toBe(2);
      expect(semRepete.anchor?.forte).toBe(true);
      expect(semRepete.ambiguous).toBe(false);
      const comRepete = reconcileWithExisting([X8, L('Q'), X8, Y9], [X8, Y9, L('W')]);
      expect(comRepete.anchor?.forte).toBe(false);
      expect(comRepete.ambiguous).toBe(true);
      expect(comRepete.motivo).toBe('ancora-fraca');
    },
  );

  it(
    'invariantes do motivo sobre a busca exaustiva: forte/fraco e encaixes batem com o motivo',
    { timeout: 30000 },
    () => {
      const falhas: string[] = [];
      for (let n = 2; n <= 5; n += 1)
        for (let code = 0; code < 4 ** n; code += 1) {
          const S: Linha[] = [];
          let c0 = code;
          for (let k = 0; k < n; k += 1) {
            S.push(ALFA_MISTO[c0 % 4] as Linha);
            c0 = Math.floor(c0 / 4);
          }
          for (let a = 1; a <= n; a += 1)
            for (let b = 0; b < n; b += 1)
              for (let c = b + 1; c <= n; c += 1) {
                const { tail, lote } = casoPosicional(S, a, b, c);
                const res = reconcileWithExisting(tail, lote);
                if (res.motivo === undefined) {
                  if (res.ambiguous) falhas.push('ambiguous sem motivo');
                  continue;
                }
                if (!res.ambiguous) falhas.push(`motivo ${res.motivo} sem ambiguous`);
                if (res.motivo === 'ancora-fraca' && res.anchor?.forte)
                  falhas.push('ancora-fraca com âncora forte');
                if (res.motivo === 'ancora-repetida' && !res.anchor?.forte)
                  falhas.push('ancora-repetida com âncora fraca');
                if (res.motivo === 'encaixe-alternativo' && !res.anchor?.forte)
                  falhas.push('encaixe-alternativo com âncora fraca');
                if (
                  res.motivo === 'existente-contido' &&
                  res.foraDaSugestao !== undefined &&
                  tail.length < TAMANHO_EXISTING_TAIL
                )
                  falhas.push('foraDaSugestao com cauda pequena');
              }
        }
      expect([...new Set(falhas)]).toEqual([]);
    },
  );
});

// ---------- 3. falsos positivos ----------
describe('R4-5 falsos positivos (devem dar 0 marcações)', () => {
  it(
    'linhas distintas, sobreposição de 3 a 6, com e sem hora: 0 em 2000 casos',
    { timeout: 30000 },
    () => {
      let marcadas = 0;
      for (let seed = 1; seed <= 2000; seed += 1) {
        const r = rng(seed * 6151 + 17);
        const base = Array.from({ length: 14 + inteiro(r, 10) }, (_, k) =>
          L(`Loja ${seed}-${k}`, { amount: -100 - k, time: r() < 0.5 ? undefined : horaDe(k) }),
        );
        const ov = 3 + inteiro(r, 4);
        const a = base.length - ov - inteiro(r, 3);
        const res = reconcileWithExisting(base.slice(0, a + ov), base.slice(a, a + ov + 4));
        if (res.ambiguous || res.gapWarning) marcadas += 1;
        else expect(igual(res.newRows, base.slice(a, a + ov + 4).slice(ov))).toBe(true);
      }
      console.log(`R4-5 distintas: casos=2000 marcadas=${marcadas}`);
      expect(marcadas).toBe(0);
    },
  );

  it(
    'todas as horas distintas (mesma descrição, hora por posição): 0 em 2000 casos',
    { timeout: 30000 },
    () => {
      let marcadas = 0;
      for (let seed = 1; seed <= 2000; seed += 1) {
        const r = rng(seed * 4099 + 5);
        const base = Array.from({ length: 14 + inteiro(r, 10) }, (_, k) =>
          L('CAFE', { time: horaDe(k) }),
        );
        const ov = 3 + inteiro(r, 4);
        const a = base.length - ov - inteiro(r, 3);
        const res = reconcileWithExisting(base.slice(0, a + ov), base.slice(a, a + ov + 4));
        if (res.ambiguous || res.gapWarning) marcadas += 1;
      }
      console.log(`R4-5 horas distintas: casos=2000 marcadas=${marcadas}`);
      expect(marcadas).toBe(0);
    },
  );
});

// ---------- 4. desempenho ----------
describe('R4-6 desempenho com cauda de 60 e lote de 200', () => {
  const casos: [string, Linha[], Linha[]][] = [
    [
      'distintas, banco contido no meio',
      Array.from({ length: 60 }, (_, i) => L(`Loja ${i}`, { time: horaDe(i) })),
      [],
    ],
    [
      'repetidas (3 tipos)',
      Array.from({ length: 60 }, (_, i) => L(['CAFE', 'PAO', 'METRO'][i % 3] as string)),
      Array.from({ length: 200 }, (_, i) => L(['CAFE', 'PAO', 'METRO'][i % 3] as string)),
    ],
    [
      'todas iguais',
      Array.from({ length: 60 }, () => L('CAFE')),
      Array.from({ length: 200 }, () => L('CAFE')),
    ],
    [
      'sem encaixe',
      Array.from({ length: 60 }, (_, i) => L(`S${i}`)),
      Array.from({ length: 200 }, (_, i) => L(`T${i}`)),
    ],
  ];
  casos[0]![2] = [
    ...Array.from({ length: 70 }, (_, i) => L(`N${i}`)),
    ...casos[0]![1],
    ...Array.from({ length: 70 }, (_, i) => L(`M${i}`)),
  ];
  for (const [nomeCaso, tail, lote] of casos) {
    it(`${nomeCaso}: tempo abaixo de 2 s`, () => {
      const t0 = performance.now();
      const res = reconcileWithExisting(tail, lote);
      const ms = performance.now() - t0;
      console.log(
        `R4-6 ${nomeCaso}: ${ms.toFixed(2)} ms motivo=${res.motivo ?? '-'} novo=${res.newRows.length}`,
      );
      expect(ms).toBeLessThan(2000); // folga para runner de CI; pega só explosão
    });
  }
});
