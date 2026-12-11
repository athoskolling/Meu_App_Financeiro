/**
 * QA r3 da A34 (issue #169, ADR-0038 Emenda 1, correções do dev em 3762ea4). Dados sintéticos, sem relógio.
 *
 * Regra verificada: sem `ambiguous` nem `gapWarning`, `newRows` tem de ser exatamente a verdade posicional.
 * Testes com "BUG R3-" FALHAM de propósito: documentam perda ou duplicação silenciosa achada nesta rodada.
 * Não ajuste o teste ao código; quem corrige é o dev.
 */
import { describe, expect, it } from 'vitest';
import { cents } from '../../src/domain/money';
import * as NOVO from '../../src/domain/caju';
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
const horaDe = (i: number) =>
  `${String(8 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`;
const dataDe = (i: number) =>
  new Date(Date.UTC(2026, 11, 1 + Math.floor(i / 6))).toISOString().slice(0, 10);

const SEMENTES = 1000;

/** Alfabetos da propriedade. Cada tipo é uma linha fixa (mesma data e valor). */
const ALFA_SEM_HORA = [L('X'), L('Y')];
const ALFA_MISTO = [L('X'), L('X', { time: '08:00' }), L('Y'), L('Y', { time: '08:00' })];

/**
 * Verdade posicional: `tail` = S[ini..a) (últimas 60 linhas do banco) e `lote` = S[b..c).
 * Se b<a há sobreposição e o novo é S[a..c); se b>=a não há sobreposição e o lote inteiro é novo.
 */
function casoPosicional(S: readonly Linha[], a: number, b: number, c: number) {
  const ini = Math.max(0, a - TAMANHO_EXISTING_TAIL);
  const tail = S.slice(ini, a);
  const lote = S.slice(b, c);
  const verdade = b < a ? S.slice(a, c) : lote;
  return { ini, tail, lote, verdade };
}

/** Conta falhas silenciosas: sem aviso e com resultado diferente da verdade, ou par casado na posição errada. */
function medirAlfabeto(
  alfabeto: readonly Linha[],
  seeds: number,
  tamanhoMax: number,
  semente0: number,
) {
  const exemplos: string[] = [];
  let silenciosas = 0;
  let comAviso = 0;
  for (let seed = 1; seed <= seeds; seed += 1) {
    const r = rng(seed * 7 + semente0);
    const n = 2 + inteiro(r, tamanhoMax);
    const S: Linha[] = Array.from(
      { length: n },
      () => alfabeto[inteiro(r, alfabeto.length)] as Linha,
    );
    const a = 1 + inteiro(r, n);
    const b = inteiro(r, n);
    const c = b + 1 + inteiro(r, n - b);
    const { ini, tail, lote, verdade } = casoPosicional(S, a, b, c);
    const res = reconcileWithExisting(tail, lote);
    if (res.ambiguous || res.gapWarning) {
      comAviso += 1;
      continue;
    }
    const parRuim = res.matched.some((m) => ini + m.existingIndex !== b + m.incomingIndex);
    if (!igual(res.newRows, verdade) || parRuim) {
      silenciosas += 1;
      if (exemplos.length < 3)
        exemplos.push(
          `semente ${seed}: a=${a} b=${b} c=${c} tail=[${tail.map(nome).join(' ')}] lote=[${lote.map(nome).join(' ')}] novo=[${res.newRows.map(nome).join(' ')}] verdade=[${verdade.map(nome).join(' ')}]`,
        );
    }
  }
  return { silenciosas, comAviso, exemplos };
}

// ---------- 1. BUGS (falham de propósito) ----------
describe('BUG R3-1: âncora de linhas repetidas com hora em uma só linha passa sem aviso', () => {
  it('BUG R3-1a (falha esperada): banco [Y, X, X] sem hora; print [Y@08:00, X, X, W] (adjacente)', () => {
    // Mesma situação da regra de repetição (ADR-0038 Emenda 1, item 4), mas com hora em uma linha.
    // A âncora de 3 linhas é forte e a regra só olha âncoras "só sem hora", então sai sem aviso e
    // as três linhas do lote somem (Y@08:00, X, X). Esperado: revisão (ambiguous) ou aviso.
    const banco = [L('Y'), L('X'), L('X')];
    const print = [L('Y', { time: '08:00' }), L('X'), L('X'), L('W')];
    const res = reconcileWithExisting(banco, print);
    expect(
      res.ambiguous || res.gapWarning,
      `novo=[${res.newRows.map(nome).join(' ')}] sem aviso`,
    ).toBe(true);
  });

  it('BUG R3-1b (falha esperada): mesmo caso com a hora na linha do meio', () => {
    const banco = [L('Y'), L('X'), L('X')];
    const print = [L('Y'), L('X', { time: '08:00' }), L('X'), L('W')];
    const res = reconcileWithExisting(banco, print);
    expect(
      res.ambiguous || res.gapWarning,
      `novo=[${res.newRows.map(nome).join(' ')}] sem aviso`,
    ).toBe(true);
  });

  it('BUG R3-1c (falha esperada): propriedade com alfabeto misto (X, X@08, Y, Y@08), 1000 sementes', () => {
    const m = medirAlfabeto(ALFA_MISTO, SEMENTES, 30, 11);
    console.log(
      `R3-1c misto: silenciosas=${m.silenciosas} com aviso=${m.comAviso}\n  ${m.exemplos.join('\n  ')}`,
    );
    expect(m.silenciosas).toBe(0);
  });
});

describe('BUG R3-2: existente inteiro repetido no lote, com encaixe no começo, passa sem aviso', () => {
  it('BUG R3-2a (falha esperada): banco [X, Y, Z]; print [X, Y, Z, X, Y, Z, W] duplica X, Y, Z', () => {
    // ADR-0038 Emenda 1, item 2: "o que já existe aparece inteiro no meio do print novo" vai para a revisão.
    // O código só procura o existente inteiro quando NÃO há encaixe no começo. Aqui há, então as três
    // linhas do banco voltam como novas (duplicação silenciosa).
    const banco = [L('X'), L('Y'), L('Z')];
    const print = [L('X'), L('Y'), L('Z'), L('X'), L('Y'), L('Z'), L('W')];
    const res = reconcileWithExisting(banco, print);
    expect(res.ambiguous, `novo=[${res.newRows.map(nome).join(' ')}]`).toBe(true);
  });

  it('BUG R3-2b (falha esperada): mesmo padrão com hora nas quatro linhas (âncora forte por hora)', () => {
    const banco = [
      L('A', { time: '08:00' }),
      L('B', { time: '09:00' }),
      L('C', { time: '10:00' }),
      L('D', { time: '11:00' }),
    ];
    const print = [...banco, ...banco, L('E', { time: '12:00' })];
    const res = reconcileWithExisting(banco, print);
    expect(res.ambiguous, `novo=[${res.newRows.map(nome).join(' ')}]`).toBe(true);
  });
});

// ---------- 2. propriedades da verdade posicional ----------
describe('R3-3 propriedade da verdade posicional', () => {
  it('alfabeto sem hora (X, Y): nenhuma falha silenciosa em 1000 sementes', () => {
    const m = medirAlfabeto(ALFA_SEM_HORA, SEMENTES, 30, 3);
    console.log(`R3-3 sem hora: silenciosas=${m.silenciosas} com aviso=${m.comAviso}`);
    expect(m.silenciosas).toBe(0);
  });

  it('linhas com hora única por posição (sem repetição real): nenhuma falha silenciosa em 1000 sementes', () => {
    let silenciosas = 0;
    let comAviso = 0;
    for (let seed = 1; seed <= SEMENTES; seed += 1) {
      const r = rng(seed * 13 + 1);
      const n = 2 + inteiro(r, 30);
      const S: Linha[] = Array.from({ length: n }, (_, i) =>
        L(`Loja ${i % 5}`, { time: horaDe(i) }),
      );
      const a = 1 + inteiro(r, n);
      const b = inteiro(r, n);
      const c = b + 1 + inteiro(r, n - b);
      const { tail, lote, verdade } = casoPosicional(S, a, b, c);
      const res = reconcileWithExisting(tail, lote);
      if (res.ambiguous || res.gapWarning) comAviso += 1;
      else if (!igual(res.newRows, verdade)) silenciosas += 1;
    }
    console.log(`R3-3 hora única: silenciosas=${silenciosas} com aviso=${comAviso}`);
    expect(silenciosas).toBe(0);
  });
});

// ---------- 3. foraDaSugestao (ADR-0038 Emenda 1, item 2) ----------
describe('R3-4 foraDaSugestao', () => {
  const existenteDe = (n: number) =>
    Array.from({ length: n }, (_, i) => L(`Z${i}`, { amount: -100 - i }));
  const A = L('A', { amount: -1 });
  const B = L('B', { amount: -2 });
  const E = L('E', { amount: -3 });

  it('aparece com cauda de 60 linhas e traz só as linhas antes do trecho', () => {
    const ex = existenteDe(60);
    const r = reconcileWithExisting(ex, [A, B, ...ex, E]);
    expect(r.motivo).toBe('existente-contido');
    expect(igual(r.foraDaSugestao, [A, B])).toBe(true);
    expect(igual(r.newRows, [E])).toBe(true);
  });

  it('não aparece com 59 linhas (história toda: as antes do trecho já são sugestão)', () => {
    const ex = existenteDe(59);
    const r = reconcileWithExisting(ex, [A, B, ...ex, E]);
    expect(r.foraDaSugestao).toBeUndefined();
    expect(igual(r.newRows, [A, B, E])).toBe(true);
  });

  it('só existe em existente-contido com cauda de 60+; é o começo do lote; nada se perde (1000 sementes)', () => {
    const falhas: string[] = [];
    for (let seed = 1; seed <= SEMENTES; seed += 1) {
      const r = rng(seed * 101 + 9);
      const n = 2 + inteiro(r, 70);
      const S: Linha[] = Array.from(
        { length: n },
        () => ALFA_MISTO[inteiro(r, ALFA_MISTO.length)] as Linha,
      );
      const a = 1 + inteiro(r, n);
      const b = inteiro(r, n);
      const c = b + 1 + inteiro(r, n - b);
      const { tail, lote } = casoPosicional(S, a, b, c);
      const res = reconcileWithExisting(tail, lote);
      if (res.foraDaSugestao !== undefined) {
        if (res.motivo !== 'existente-contido')
          falhas.push(`semente ${seed}: motivo ${res.motivo} com foraDaSugestao`);
        if (tail.length < TAMANHO_EXISTING_TAIL)
          falhas.push(`semente ${seed}: cauda ${tail.length} < 60 com foraDaSugestao`);
        if (!igual(res.foraDaSugestao, lote.slice(0, res.foraDaSugestao.length)))
          falhas.push(`semente ${seed}: foraDaSugestao não é o começo do lote`);
      }
      if (
        res.motivo === 'existente-contido' &&
        tail.length >= TAMANHO_EXISTING_TAIL &&
        res.foraDaSugestao === undefined
      )
        falhas.push(`semente ${seed}: existente-contido com cauda 60+ sem foraDaSugestao`);
      if (res.motivo !== undefined && !res.ambiguous)
        falhas.push(`semente ${seed}: motivo sem ambiguous`);
      if (res.motivo === undefined && res.ambiguous)
        falhas.push(`semente ${seed}: ambiguous sem motivo`);
    }
    expect(falhas).toEqual([]);
  });
});

// ---------- 4. caminhos de borda (passam) ----------
describe('R3-5 caminhos de borda', () => {
  it('idempotência com linhas distintas: reexecutar depois de gravar não cria nada novo', () => {
    const t = [L('A', { time: '08:00' }), L('B'), L('C', { time: '09:00' }), L('D')];
    const lote = [L('C', { time: '09:00' }), L('D'), L('E'), L('F', { time: '10:00' })];
    const r1 = reconcileWithExisting(t, lote);
    expect(r1.ambiguous).toBe(true); // âncora de 2 linhas com uma sem hora: fraca (ADR, seção 4)
    const r2 = reconcileWithExisting([...t, ...r1.newRows], lote);
    expect(r2.ambiguous).toBe(false);
    expect(r2.newRows).toEqual([]);
  });

  it('pendente que vira efetivado: casa, não é ambíguo e o par traz os dois estados', () => {
    const ex = [L('A', { status: 'pending' }), L('B'), L('C'), L('D')];
    const inc = [L('A'), L('B'), L('C'), L('D'), L('E')];
    const r = reconcileWithExisting(ex, inc);
    expect(r.ambiguous).toBe(false);
    expect(igual(r.newRows, [L('E')])).toBe(true);
    expect(r.matched[0]?.existing.status).toBe('pending');
    expect(r.matched[0]?.incoming.status).toBe('posted');
  });

  it('linha com problema dentro da sobreposição: não casa e vai para a revisão', () => {
    const r = reconcileWithExisting([L('A'), P(1), L('C')], [L('A'), P(1), L('C'), L('D')]);
    expect(r.ambiguous).toBe(true);
    expect(r.matched).toEqual([]);
  });

  it('três prints encadeados com sobreposição de 2 linhas e sem repetição: resultado exato', () => {
    const S = Array.from({ length: 12 }, (_, i) =>
      L(`Loja ${i}`, { amount: -100 - i, time: horaDe(i) }),
    );
    const m = mergeOverlapping([S.slice(0, 5), S.slice(3, 9), S.slice(7, 12)]);
    expect(igual(m.rows, S)).toBe(true);
    expect(m.ambiguous).toBe(false);
    expect(m.gapWarning).toBe(false);
  });

  it('dados fora de ordem: print invertido não passa sem aviso', () => {
    const r = reconcileWithExisting([L('A'), L('B'), L('C')], [L('C'), L('B'), L('A')]);
    expect(r.ambiguous || r.gapWarning).toBe(true);
  });

  it('mesmaLinha: hora só conta quando as duas têm; estado não entra; valor sim', () => {
    expect(mesmaLinha(L('X'), L('X', { time: '08:00' }))).toBe(true);
    expect(mesmaLinha(L('X', { time: '08:00' }), L('X', { time: '09:00' }))).toBe(false);
    expect(mesmaLinha(L('X', { status: 'pending' }), L('X', { status: 'posted' }))).toBe(true);
    expect(mesmaLinha(L('X', { amount: -800 }), L('X', { amount: -801 }))).toBe(false);
  });

  it('exportações do índice: constantes e função presentes', () => {
    expect(NOVO.ANCORA_MINIMA).toEqual({ linhas: 3, linhasComHora: 2 });
    expect(NOVO.TAMANHO_EXISTING_TAIL).toBe(60);
    expect(typeof NOVO.reconcileWithExisting).toBe('function');
    expect(typeof NOVO.mergeOverlapping).toBe('function');
  });
});

// ---------- 5. falsos positivos e medida do efeito ----------
describe('R3-6 falsos positivos e medida', () => {
  it('linhas distintas, sobreposição de 3 a 6, com e sem hora: 0 marcações em 2000 casos', () => {
    let marcadas = 0;
    for (let seed = 1; seed <= 2000; seed += 1) {
      const r = rng(seed * 6151 + 17);
      const base = Array.from({ length: 14 + inteiro(r, 10) }, (_, k) =>
        L(`Loja ${seed}-${k}`, { amount: -100 - k, time: r() < 0.5 ? undefined : horaDe(k) }),
      );
      const ov = 3 + inteiro(r, 4);
      const a = base.length - ov - inteiro(r, 3);
      const ex = base.slice(0, a + ov);
      const lote = base.slice(a, a + ov + 4);
      const res = reconcileWithExisting(ex, lote);
      if (res.ambiguous || res.gapWarning) marcadas += 1;
      else expect(igual(res.newRows, lote.slice(ov))).toBe(true);
    }
    console.log(`R3-6 distintas: casos=2000 marcadas=${marcadas}`);
    expect(marcadas).toBe(0);
  });

  it('todas com hora, mesma descrição, hora distinta por linha: 0 marcações em 2000 casos', () => {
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
    console.log(`R3-6 todas com hora distinta: casos=2000 marcadas=${marcadas}`);
    expect(marcadas).toBe(0);
  });

  it('catálogo de compras comuns (com repetição), código 6310140 (antes) x atual: perdas e revisões', () => {
    // Fluxo do A35: cada print traz 3 a 6 linhas de sobreposição com o que já foi lido, cauda de 60.
    const catalogo = [
      { d: 'CAFE', v: -800 },
      { d: 'PADARIA', v: -450 },
      { d: 'METRO', v: -440 },
      { d: 'FARMACIA', v: -2990 },
      { d: 'MERCADO', v: -6540 },
    ];
    type Mod = { reconcileWithExisting: typeof reconcileWithExisting };
    const medir = (mod: Mod) => {
      let juncoes = 0;
      let revisao = 0;
      let silenciosas = 0;
      for (let seed = 1; seed <= 1000; seed += 1) {
        const r = rng(seed * 3571 + 29);
        const total = 40 + inteiro(r, 60);
        const S: Linha[] = Array.from({ length: total }, (_, i) => {
          const t = catalogo[inteiro(r, catalogo.length)] as { d: string; v: number };
          return L(t.d, { amount: t.v, date: dataDe(i), time: r() < 0.5 ? undefined : horaDe(i) });
        });
        let fimAtual = 10;
        while (fimAtual < total) {
          const tamPrint = 8 + inteiro(r, 5);
          const ini = Math.max(0, fimAtual - (3 + inteiro(r, 4)));
          const fim = Math.min(total, ini + tamPrint);
          const tail = S.slice(Math.max(0, fimAtual - TAMANHO_EXISTING_TAIL), fimAtual);
          const lote = S.slice(ini, fim);
          const verdade = S.slice(fimAtual, fim);
          const res = mod.reconcileWithExisting(tail, lote);
          juncoes += 1;
          if (res.ambiguous || res.gapWarning) revisao += 1;
          else if (!igual(res.newRows, verdade)) silenciosas += 1;
          fimAtual = fim;
        }
      }
      return { juncoes, revisao, silenciosas };
    };
    const agora = medir(NOVO);
    console.log('R3-6 medida', JSON.stringify({ agora }));
    expect(agora.silenciosas).toBe(0);
  });
});

describe('R3-7 lacunas reais e cadeias de prints', () => {
  it('catálogo com 20% de prints que NÃO se tocam (lacuna real): perdas silenciosas', () => {
    const catalogo = [
      { d: 'CAFE', v: -800 },
      { d: 'PADARIA', v: -450 },
      { d: 'METRO', v: -440 },
      { d: 'FARMACIA', v: -2990 },
      { d: 'MERCADO', v: -6540 },
    ];
    type Mod = { reconcileWithExisting: typeof reconcileWithExisting };
    const medir = (mod: Mod) => {
      let juncoes = 0;
      let lacunas = 0;
      let revisao = 0;
      let silenciosas = 0;
      const exemplos: string[] = [];
      for (let seed = 1; seed <= 1000; seed += 1) {
        const r = rng(seed * 2741 + 3);
        const total = 60 + inteiro(r, 60);
        const S: Linha[] = Array.from({ length: total }, (_, i) => {
          const t = catalogo[inteiro(r, catalogo.length)] as { d: string; v: number };
          return L(t.d, { amount: t.v, date: dataDe(i), time: r() < 0.5 ? undefined : horaDe(i) });
        });
        let fimAtual = 10;
        while (fimAtual < total - 1) {
          const tamPrint = 8 + inteiro(r, 5);
          const lacuna = r() < 0.2;
          const ini = lacuna
            ? Math.min(total - 1, fimAtual + 1 + inteiro(r, 3))
            : Math.max(0, fimAtual - (3 + inteiro(r, 4)));
          const fim = Math.min(total, ini + tamPrint);
          const tail = S.slice(Math.max(0, fimAtual - TAMANHO_EXISTING_TAIL), fimAtual);
          const lote = S.slice(ini, fim);
          const verdade = ini < fimAtual ? S.slice(fimAtual, fim) : lote;
          const res = mod.reconcileWithExisting(tail, lote);
          juncoes += 1;
          if (lacuna) lacunas += 1;
          if (res.ambiguous || res.gapWarning) revisao += 1;
          else if (!igual(res.newRows, verdade)) {
            silenciosas += 1;
            if (exemplos.length < 2)
              exemplos.push(
                `semente ${seed}: tail=[${tail.map(nome).join(' ')}] lote=[${lote.map(nome).join(' ')}] novo=[${res.newRows.map(nome).join(' ')}] verdade=[${verdade.map(nome).join(' ')}]`,
              );
          }
          fimAtual = Math.max(fimAtual, fim);
        }
      }
      return { juncoes, lacunas, revisao, silenciosas, exemplos };
    };
    const agora = medir(NOVO);
    console.log('R3-7 lacunas', JSON.stringify({ agora: { ...agora, exemplos: undefined } }));
    console.log('R3-7 exemplos:\n  ' + agora.exemplos.join('\n  '));
    expect(agora.silenciosas).toBe(0);
  });

  it('cadeia de 3 a 6 prints com alfabeto misto (sobreposição real): nada se perde sem aviso (1000 sementes)', () => {
    let silenciosas = 0;
    let revisao = 0;
    const exemplos: string[] = [];
    for (let seed = 1; seed <= SEMENTES; seed += 1) {
      const r = rng(seed * 811 + 7);
      const n = 12 + inteiro(r, 30);
      const S: Linha[] = Array.from(
        { length: n },
        () => ALFA_MISTO[inteiro(r, ALFA_MISTO.length)] as Linha,
      );
      const prints: Linha[][] = [];
      let ini = 0;
      for (;;) {
        const fim = Math.min(n, ini + 3 + inteiro(r, 6));
        prints.push(S.slice(ini, fim));
        if (fim === n) break;
        ini = fim - (1 + inteiro(r, Math.max(1, fim - ini - 1)));
      }
      const m = mergeOverlapping(prints);
      if (m.ambiguous || m.gapWarning) {
        revisao += 1;
        continue;
      }
      if (!igual(m.rows, S)) {
        silenciosas += 1;
        if (exemplos.length < 2)
          exemplos.push(
            `semente ${seed}: S=[${S.map(nome).join(' ')}] rows=[${m.rows.map(nome).join(' ')}]`,
          );
      }
    }
    console.log(
      `R3-7 cadeia misto: revisao=${revisao} silenciosas=${silenciosas}\n  ${exemplos.join('\n  ')}`,
    );
    expect(silenciosas).toBe(0);
  });
});
