/**
 * QA r5 da A34 (issue #169, ADR-0038 Emenda 1 item 3, código em dae50d5). Dados sintéticos, sem relógio.
 *
 * Modelo com identidade oculta: cada linha tem uma descrição real (A, B, C, D...). Algumas aparecem como
 * marcador de problema (`P`, o parser não leu) e o algoritmo só vê o `P`. A verdade é posicional sobre a
 * descrição real. Sem aviso (ambiguous/gapWarning), `newRows` e os pares casados têm de bater com a verdade.
 * Testes com "BUG R5-" FALHAM de propósito. Não ajuste o teste ao código.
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
  amount?: number;
}
function L(desc: string, o: Opcoes = {}): LinhaValida {
  const base: LinhaValida = {
    date: o.date ?? '2026-12-01',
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
const nome = (l: Linha) =>
  ehP(l)
    ? 'P'
    : `${(l as LinhaValida).description}${(l as LinhaValida).time ? '@' + (l as LinhaValida).time : ''}`;
const str = (xs: readonly Linha[]) => xs.map(nome).join(' ');
const horaDe = (i: number) =>
  `${String(8 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`;
const dataDe = (i: number) =>
  new Date(Date.UTC(2026, 11, 1 + Math.floor(i / 6))).toISOString().slice(0, 10);

/** Coringa do item 3: alinhamento de 2+ linhas, com pelo menos 1 par real igual e 1 marcador, em qualquer posição. */
function existeCoringa(tail: readonly Linha[], lote: readonly Linha[]): boolean {
  for (let s = 0; s < tail.length; s += 1) {
    const len = Math.min(tail.length - s, lote.length);
    if (len < 2) continue;
    let reais = 0;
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
      reais += 1;
    }
    if (ok && reais >= 1 && marcadores >= 1) return true;
  }
  return false;
}

/** Modelo com identidade oculta: letras reais e máscara (true = o parser não leu a linha). */
interface Cenario {
  letras: string[];
  mascara: boolean[];
}
const observado = (c: Cenario): Linha[] => c.letras.map((x, i) => (c.mascara[i] ? P(i) : L(x)));

type Classe = 'ok' | 'reenvio-ambiguo' | 'coincidencia-sem-hora' | 'aceita-adr-horas' | 'bug';

/**
 * Classe de um resultado errado sem aviso. Só 'bug' conta como falha:
 * - 'coincidencia-sem-hora': âncora forte de 3+ linhas sem hora, sem marcador e sem linha repetida dentro
 *   (risco aceito pela ADR-0038, seção 4: "por coincidência é muito improvável");
 * - 'aceita-adr-horas': âncora só com hora, sem repetição (ADR, Emenda 1 itens 4 e 5).
 */
function classeDeErro(
  tail: readonly Linha[],
  lote: readonly Linha[],
  res: ResultadoConciliacao,
): Classe {
  // Item 3: existe alinhamento-coringa e o caso saiu sem aviso: bug, sempre.
  if (existeCoringa(tail, lote)) return 'bug';
  const an = res.anchor;
  if (!an) return 'bug';
  const doLote = lote.slice(0, an.length);
  const doBanco = tail.slice(an.existingStart, an.existingStart + an.length);
  const tudo = [...doLote, ...doBanco];
  if (tudo.some(ehP)) return 'bug';
  const rep = (xs: readonly Linha[]) =>
    xs.some((x, i) => xs.some((y, j) => j > i && mesmaLinha(x, y)));
  if (rep(doLote) || rep(doBanco)) return 'bug';
  if (tudo.every((x) => (x as LinhaValida).time === undefined))
    return an.length >= 3 ? 'coincidencia-sem-hora' : 'bug';
  if (tudo.every((x) => (x as LinhaValida).time !== undefined)) {
    if (an.length === 2) {
      const fora = tail.filter((_, i) => i < an.existingStart || i >= an.existingStart + an.length);
      if (doBanco.some((x) => fora.some((y) => mesmaLinha(x, y)))) return 'bug';
    }
    return 'aceita-adr-horas';
  }
  return 'bug';
}

/** Confere um corte (banco = S[ini..a), lote = S[b..c)) com a verdade posicional sobre as letras reais. */
function verificar(c: Cenario, a: number, b: number, cFim: number) {
  const O = observado(c);
  const ini = Math.max(0, a - TAMANHO_EXISTING_TAIL);
  const tail = O.slice(ini, a);
  const lote = O.slice(b, cFim);
  const idxVerdade =
    b < a
      ? Array.from({ length: cFim - a }, (_, k) => a + k)
      : Array.from({ length: cFim - b }, (_, k) => b + k);
  const esperado = idxVerdade.map((i) => O[i] as Linha);
  const res: ResultadoConciliacao = reconcileWithExisting(tail, lote);
  if (res.ambiguous || res.gapWarning) return { classe: 'ok' as Classe, res, esperado, tail, lote };
  const parRuim = res.matched.some((m) => ini + m.existingIndex !== b + m.incomingIndex);
  if (igual(res.newRows, esperado) && !parRuim)
    return { classe: 'ok' as Classe, res, esperado, tail, lote };
  const semMarcador = !tail.some(ehP) && !lote.some(ehP);
  const reenvio =
    semMarcador &&
    res.newRows.length === 0 &&
    lote.length === tail.length &&
    lote.every((x, i) => mesmaLinha(x, tail[i] as Linha)) &&
    b >= a &&
    !lote.some((x, i) => lote.some((y, j) => j > i && mesmaLinha(x, y)));
  if (reenvio) return { classe: 'reenvio-ambiguo' as Classe, res, esperado, tail, lote };
  return { classe: classeDeErro(tail, lote, res), res, esperado, tail, lote };
}

/** Todos os cenários de até `nMax` linhas com `alfabeto` letras e todas as máscaras. */
function* cenariosExaustivos(alfabeto: string[], nMax: number): Generator<Cenario> {
  for (let n = 2; n <= nMax; n += 1) {
    const total = alfabeto.length ** n * 2 ** n;
    for (let code = 0; code < total; code += 1) {
      const letras: string[] = [];
      const mascara: boolean[] = [];
      let x = code;
      for (let k = 0; k < n; k += 1) {
        letras.push(alfabeto[x % alfabeto.length] as string);
        x = Math.floor(x / alfabeto.length);
      }
      for (let k = 0; k < n; k += 1) {
        mascara.push((x & 1) === 1);
        x >>= 1;
      }
      yield { letras, mascara };
    }
  }
}

// ---------- 1. exaustiva com identidade oculta ----------
describe('R5-1 exaustiva com marcador de identidade oculta', () => {
  it(
    'alfabeto A, B, C, até 6 linhas, todas as máscaras: 0 perdas ou duplicações sem aviso',
    { timeout: 900000 },
    () => {
      const cont: Record<Classe, number> = {
        ok: 0,
        'reenvio-ambiguo': 0,
        'coincidencia-sem-hora': 0,
        'aceita-adr-horas': 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      let casos = 0;
      for (const c of cenariosExaustivos(['A', 'B', 'C'], 6)) {
        const n = c.letras.length;
        for (let a = 1; a <= n; a += 1)
          for (let b = 0; b < n; b += 1)
            for (let fim = b + 1; fim <= n; fim += 1) {
              const v = verificar(c, a, b, fim);
              casos += 1;
              cont[v.classe] += 1;
              if (v.classe === 'bug' && exemplos.length < 4)
                exemplos.push(
                  `letras=${c.letras.join('')} marc=${c.mascara.map((m) => (m ? 'P' : '.')).join('')} a=${a} b=${b} c=${fim} banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
                );
            }
      }
      console.log(
        'R5-1 exaustiva A,B,C',
        JSON.stringify({ casos, ...cont }),
        '\n  ' + exemplos.join('\n  '),
      );
      expect(cont.bug).toBe(0);
    },
  );

  it(
    'alfabeto A, B, C, D, até 5 linhas, todas as máscaras: 0 perdas ou duplicações sem aviso',
    { timeout: 900000 },
    () => {
      const cont: Record<Classe, number> = {
        ok: 0,
        'reenvio-ambiguo': 0,
        'coincidencia-sem-hora': 0,
        'aceita-adr-horas': 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      let casos = 0;
      for (const c of cenariosExaustivos(['A', 'B', 'C', 'D'], 5)) {
        const n = c.letras.length;
        for (let a = 1; a <= n; a += 1)
          for (let b = 0; b < n; b += 1)
            for (let fim = b + 1; fim <= n; fim += 1) {
              const v = verificar(c, a, b, fim);
              casos += 1;
              cont[v.classe] += 1;
              if (v.classe === 'bug' && exemplos.length < 4)
                exemplos.push(
                  `letras=${c.letras.join('')} marc=${c.mascara.map((m) => (m ? 'P' : '.')).join('')} a=${a} b=${b} c=${fim} banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
                );
            }
      }
      console.log(
        'R5-1 exaustiva A,B,C,D',
        JSON.stringify({ casos, ...cont }),
        '\n  ' + exemplos.join('\n  '),
      );
      expect(cont.bug).toBe(0);
    },
  );

  it(
    'adjacência com identidade oculta: banco e lote independentes (até 6 linhas cada), lote é novo: 0 perdas ou duplicações sem aviso',
    { timeout: 900000 },
    () => {
      // Família que a exaustiva de fatias não cobre: banco e lote de 6 linhas exigem uma sequência de 12.
      const gerar = (n: number): Cenario[] => {
        const out: Cenario[] = [];
        for (let code = 0; code < 3 ** n * 2 ** n; code += 1) {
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
          out.push({ letras, mascara });
        }
        return out;
      };
      const porTamanho: Record<number, Cenario[]> = {};
      for (let n = 2; n <= 6; n += 1) porTamanho[n] = gerar(n);
      const cont: Record<Classe, number> = {
        ok: 0,
        'reenvio-ambiguo': 0,
        'coincidencia-sem-hora': 0,
        'aceita-adr-horas': 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      let casos = 0;
      for (let n1 = 2; n1 <= 6; n1 += 1) {
        for (let n2 = 2; n2 <= (n1 <= 4 ? 4 : 3); n2 += 1) {
          for (const t of porTamanho[n1] ?? []) {
            for (const lt of porTamanho[n2] ?? []) {
              const c: Cenario = {
                letras: [...t.letras, ...lt.letras],
                mascara: [...t.mascara, ...lt.mascara],
              };
              const v = verificar(c, n1, n1, n1 + n2);
              casos += 1;
              cont[v.classe] += 1;
              if (v.classe === 'bug' && exemplos.length < 4)
                exemplos.push(
                  `banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
                );
            }
          }
        }
      }
      console.log(
        'R5-1 adjacencia',
        JSON.stringify({ casos, ...cont }),
        '\n  ' + exemplos.join('\n  '),
      );
      expect(cont.bug).toBe(0);
    },
  );

  it(
    'item 3 (invariante, sem verdade): nenhum encaixe-coringa pode sair sem aviso, até 6 linhas (A, B, C, P)',
    { timeout: 900000 },
    () => {
      const alfa: Linha[] = [L('A'), L('B'), L('C'), P()];
      let verificados = 0;
      let semAviso = 0;
      const exemplos: string[] = [];
      for (let n = 2; n <= 6; n += 1)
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
            if (res.ambiguous || res.gapWarning) continue;
            if (existeCoringa(tail, lote)) {
              semAviso += 1;
              if (exemplos.length < 4)
                exemplos.push(
                  `banco=[${str(tail)}] lote=[${str(lote)}] novo=[${str(res.newRows)}]`,
                );
            }
          }
      console.log(
        `R5-1 invariante coringa: verificados=${verificados} sem aviso=${semAviso}\n  ${exemplos.join('\n  ')}`,
      );
      expect(semAviso).toBe(0);
    },
  );
});

// ---------- 2. ordem dos motivos com marcador ----------
describe('R5-1b amostragem aleatória com identidade oculta (tamanhos de 2 a 8)', () => {
  it(
    '200 mil cenários de banco e lote independentes, marcadores em 20%: 0 perdas ou duplicações sem aviso',
    { timeout: 900000 },
    () => {
      const cont: Record<Classe, number> = {
        ok: 0,
        'reenvio-ambiguo': 0,
        'coincidencia-sem-hora': 0,
        'aceita-adr-horas': 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      for (let seed = 1; seed <= 200000; seed += 1) {
        const r = rng(seed * 7919 + 3);
        const n1 = 2 + inteiro(r, 7);
        const n2 = 2 + inteiro(r, 7);
        const letras = Array.from(
          { length: n1 + n2 },
          () => ['A', 'B', 'C'][inteiro(r, 3)] as string,
        );
        const mascara = Array.from({ length: n1 + n2 }, () => r() < 0.2);
        const v = verificar({ letras, mascara }, n1, n1, n1 + n2);
        cont[v.classe] += 1;
        if (v.classe === 'bug' && exemplos.length < 4)
          exemplos.push(
            `semente ${seed}: banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
          );
      }
      console.log('R5-1b aleatoria', JSON.stringify(cont), '\n  ' + exemplos.join('\n  '));
      expect(cont.bug).toBe(0);
    },
  );
});

describe('R5-1c varredura dirigida: banco e lote de 6 linhas, letras A, B, C, até 1 marcador por lado', () => {
  it(
    'lote novo com identidade oculta (adjacente): 0 perdas ou duplicações sem aviso',
    { timeout: 900000 },
    () => {
      const paraCada = (n: number): Cenario[] => {
        const out: Cenario[] = [];
        for (let code = 0; code < 3 ** n; code += 1) {
          const letras: string[] = [];
          let x = code;
          for (let k = 0; k < n; k += 1) {
            letras.push(['A', 'B', 'C'][x % 3] as string);
            x = Math.floor(x / 3);
          }
          out.push({ letras, mascara: letras.map(() => false) });
          for (let m = 0; m < n; m += 1) {
            out.push({ letras, mascara: letras.map((_, i) => i === m) });
          }
        }
        return out;
      };
      const bancos = paraCada(6);
      const lotes = paraCada(6);
      const cont: Record<Classe, number> = {
        ok: 0,
        'reenvio-ambiguo': 0,
        'coincidencia-sem-hora': 0,
        'aceita-adr-horas': 0,
        bug: 0,
      };
      const exemplos: string[] = [];
      for (const t of bancos)
        for (const lt of lotes) {
          const c: Cenario = {
            letras: [...t.letras, ...lt.letras],
            mascara: [...t.mascara, ...lt.mascara],
          };
          const v = verificar(c, 6, 6, 12);
          cont[v.classe] += 1;
          if (v.classe === 'bug' && exemplos.length < 4)
            exemplos.push(
              `banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
            );
        }
      console.log('R5-1c dirigida', JSON.stringify(cont), '\n  ' + exemplos.join('\n  '));
      expect(cont.bug).toBe(0);
    },
  );
});

describe('R5-2 motivos com marcador (ordem da Emenda 1)', () => {
  it(
    'invariante: se existe coringa, o motivo é linha-com-problema (ou existente-contido, que vem antes)',
    { timeout: 900000 },
    () => {
      const alfa: Linha[] = [L('A'), L('B'), L('C'), P()];
      let falhas = 0;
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
            if (
              existeCoringa(tail, lote) &&
              res.motivo !== 'linha-com-problema' &&
              res.motivo !== 'existente-contido'
            ) {
              falhas += 1;
              if (exemplos.length < 3)
                exemplos.push(
                  `banco=[${str(tail)}] lote=[${str(lote)}] motivo=${res.motivo ?? 'sem'}`,
                );
            }
          }
      console.log(`R5-2 ordem: falhas=${falhas}\n  ${exemplos.join('\n  ')}`);
      expect(falhas).toBe(0);
    },
  );

  it('coringa simples: banco [A, B, P], lote [A, B, D] vai para revisão com linha-com-problema', () => {
    const r = reconcileWithExisting([L('A'), L('B'), P()], [L('A'), L('B'), L('D')]);
    expect(r.ambiguous).toBe(true);
    expect(r.motivo).toBe('linha-com-problema');
  });
});

// ---------- 3. propriedades com marcador ----------
describe('R5-3 propriedades com marcador (1000 sementes, identidade oculta)', () => {
  const descs = Array.from({ length: 60 }, (_, k) => `D${k}`);

  it('banco e lote de até 80 linhas, 15% de marcadores, cauda de 60: 0 perdas ou duplicações sem aviso', () => {
    const cont: Record<Classe, number> = {
      ok: 0,
      'reenvio-ambiguo': 0,
      'coincidencia-sem-hora': 0,
      'aceita-adr-horas': 0,
      bug: 0,
    };
    const exemplos: string[] = [];
    for (let seed = 1; seed <= 1000; seed += 1) {
      const r = rng(seed * 9176 + 41);
      const n = 2 + inteiro(r, 79);
      const c: Cenario = {
        letras: Array.from({ length: n }, () => descs[inteiro(r, descs.length)] as string),
        mascara: Array.from({ length: n }, () => r() < 0.15),
      };
      const a = 1 + inteiro(r, n);
      const b = inteiro(r, n);
      const fim = b + 1 + inteiro(r, n - b);
      const v = verificar(c, a, b, fim);
      cont[v.classe] += 1;
      if (v.classe === 'bug' && exemplos.length < 3)
        exemplos.push(
          `semente ${seed}: banco=[${str(v.tail)}] lote=[${str(v.lote)}] novo=[${str(v.res.newRows)}] esperado=[${str(v.esperado)}]`,
        );
    }
    console.log('R5-3 propriedade 15%', JSON.stringify(cont), '\n  ' + exemplos.join('\n  '));
    expect(cont.bug).toBe(0);
  });

  it('cadeia de prints (mergeOverlapping), 10% de marcadores: nada se perde ou se duplica sem aviso', () => {
    let exatas = 0;
    let revisao = 0;
    let falhas = 0;
    const exemplos: string[] = [];
    for (let seed = 1; seed <= 1000; seed += 1) {
      const r = rng(seed * 811 + 19);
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
      if (m.ambiguous || m.gapWarning) {
        revisao += 1;
        continue;
      }
      if (igual(m.rows, O)) {
        exatas += 1;
        continue;
      }
      falhas += 1;
      if (exemplos.length < 2)
        exemplos.push(`semente ${seed}: linhas=[${str(m.rows)}] esperado=[${str(O)}]`);
    }
    console.log(
      'R5-3 cadeia 10%',
      JSON.stringify({ exatas, revisao, falhas }),
      '\n  ' + exemplos.join('\n  '),
    );
    expect(falhas).toBe(0);
  });
});

// ---------- 4. falsos positivos sem marcador ----------
describe('R5-4 falsos positivos sem marcador (devem dar 0)', () => {
  it('linhas distintas, sobreposição de 3 a 6, com e sem hora: 0 marcações em 2000 casos', () => {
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
    }
    console.log(`R5-4 distintas: marcadas=${marcadas}/2000`);
    expect(marcadas).toBe(0);
  });

  it('todas as horas distintas (mesma descrição): 0 marcações em 2000 casos', () => {
    let marcadas = 0;
    for (let seed = 1; seed <= 2000; seed += 1) {
      const r = rng(seed * 4099 + 5);
      const base = Array.from({ length: 14 + inteiro(r, 10) }, (_, k) =>
        L('CAFE', { time: horaDe(k), date: dataDe(k) }),
      );
      const ov = 3 + inteiro(r, 4);
      const a = base.length - ov - inteiro(r, 3);
      const res = reconcileWithExisting(base.slice(0, a + ov), base.slice(a, a + ov + 4));
      if (res.ambiguous || res.gapWarning) marcadas += 1;
    }
    console.log(`R5-4 horas distintas: marcadas=${marcadas}/2000`);
    expect(marcadas).toBe(0);
  });
});

// ---------- 5. desempenho com marcador ----------
describe('R5-5 desempenho com marcador (cauda de 60, lote de 200, menos de 5 ms)', () => {
  const distintas = (n: number, k0 = 0) =>
    Array.from({ length: n }, (_, i) => L(`Loja ${k0 + i}`, { time: horaDe(k0 + i) }));
  const marcarEm = (xs: Linha[], idx: number[]): Linha[] =>
    xs.map((x, i) => (idx.includes(i) ? P(i) : x));

  const casos: [string, Linha[], Linha[]][] = [
    // encaixe exato no fim do banco, 1 marcador no meio do banco
    [
      '1 marcador, encaixe exato',
      marcarEm(distintas(60), [30]),
      [...distintas(10, 50), ...Array.from({ length: 190 }, (_, i) => L(`N${i}`))],
    ],
    [
      '10 marcadores, encaixe exato',
      marcarEm(distintas(60), [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]),
      [...distintas(10, 50), ...Array.from({ length: 190 }, (_, i) => L(`N${i}`))],
    ],
    [
      '1 marcador, sem encaixe',
      marcarEm(distintas(60), [30]),
      Array.from({ length: 200 }, (_, i) => L(`T${i}`)),
    ],
    [
      '10 marcadores, lote com marcadores',
      marcarEm(distintas(60), [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]),
      marcarEm(
        Array.from({ length: 200 }, (_, i) => L(`Q${i}`)),
        [0, 20, 40, 60, 80, 100, 120, 140, 160, 180],
      ),
    ],
    [
      'todas iguais com 10 marcadores',
      marcarEm(
        Array.from({ length: 60 }, () => L('CAFE')),
        [5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
      ),
      marcarEm(
        Array.from({ length: 200 }, () => L('CAFE')),
        [0, 20, 40, 60, 80, 100, 120, 140, 160, 180],
      ),
    ],
  ];
  for (const [nomeCaso, tail, lote] of casos) {
    it(`${nomeCaso}: menos de 5 ms`, () => {
      reconcileWithExisting(tail, lote); // aquecimento
      const t0 = performance.now();
      const res = reconcileWithExisting(tail, lote);
      const ms = performance.now() - t0;
      console.log(
        `R5-5 ${nomeCaso}: ${ms.toFixed(2)} ms motivo=${res.motivo ?? '-'} novo=${res.newRows.length}`,
      );
      expect(ms).toBeLessThan(5);
    });
  }
});
