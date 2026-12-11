// Mesclador de prints do Caju (A34, ADR-0038). Spec 5.4 e 9.4. Puro: sem relógio, sem E/S, não altera as entradas.
// Ordem canônica: do mais antigo para o mais recente. Quem chama inverte cada print na borda, se o Caju
// mostrar o mais recente em cima ([VERIFICAR] com os prints da A30; se for crescente, não inverte).
import { normalizeText } from '../transactions/identity';
import type { CodigoProblema, LinhaExtraida } from './parser';

/** Linha lida e válida, com a posição opcional dela no print. */
export type LinhaValida = LinhaExtraida & { posicao?: number; problema?: never };

/** Marcador de uma linha que o parser não entendeu: ocupa o lugar dela, mas nunca é igual a nada. */
export interface LinhaComProblema {
  problema: CodigoProblema;
  posicao?: number;
}

export type Linha = LinhaValida | LinhaComProblema;

/** Âncora mínima (ADR-0038, seção 4). Ajustável por emenda da ADR após a medição com prints reais (V4). */
export const ANCORA_MINIMA = { linhas: 3, linhasComHora: 2 } as const;

/** Quantas linhas da conta o chamador deve carregar do banco como `existingTail` (ADR-0038, seção 8). */
export const TAMANHO_EXISTING_TAIL = 60;

export interface Ancora {
  /** Quantas linhas se sobrepõem. */
  length: number;
  /** Índice, em `existingTail`, onde a sobreposição começa. */
  existingStart: number;
  /** Fim (exclusivo) da sobreposição em `incoming`: ela sempre começa no índice 0. */
  incomingEnd: number;
  forte: boolean;
}

export interface LinhaCasada {
  existingIndex: number;
  incomingIndex: number;
  existing: LinhaValida;
  incoming: LinhaValida;
}

export interface ResultadoConciliacao {
  newRows: Linha[];
  anchor: Ancora | null;
  gapWarning: boolean;
  ambiguous: boolean;
  /** Pares casados na âncora, para a A35 atualizar pendente que virou efetivado. Vazio se `ambiguous`. */
  matched: LinhaCasada[];
}

export interface JuncaoDeMescla extends ResultadoConciliacao {
  /** Índice do print (a partir de 1) que foi unido ao acumulado. */
  printIndex: number;
}

export interface ResultadoMescla {
  rows: Linha[];
  junctions: JuncaoDeMescla[];
  /** Verdadeiro se qualquer junção for ambígua: o envio inteiro vai para a revisão. */
  ambiguous: boolean;
  gapWarning: boolean;
}

function valida(l: Linha): l is LinhaValida {
  return l.problema === undefined;
}

function descricaoIgual(a: LinhaValida, b: LinhaValida): boolean {
  const x = normalizeText(a.description);
  const y = normalizeText(b.description);
  if (x === y) return true;
  if (a.descriptionTruncated && y.startsWith(x)) return true;
  if (b.descriptionTruncated && x.startsWith(y)) return true;
  return false;
}

/** Igualdade de linha (ADR-0038, seção 2). O estado não entra; linha com problema nunca é igual. */
export function mesmaLinha(a: Linha, b: Linha): boolean {
  if (!valida(a) || !valida(b)) return false;
  if (a.date !== b.date || a.amount !== b.amount) return false;
  if (a.time !== undefined && b.time !== undefined && a.time !== b.time) return false;
  return descricaoIgual(a, b);
}

function ehForte(length: number, existing: readonly Linha[], start: number, inc: readonly Linha[]) {
  if (length >= ANCORA_MINIMA.linhas) return true;
  if (length < ANCORA_MINIMA.linhasComHora) return false;
  for (let k = 0; k < length; k += 1) {
    const e = existing[start + k];
    const i = inc[k];
    if (e === undefined || i === undefined || !valida(e) || !valida(i)) return false;
    if (e.time === undefined || i.time === undefined) return false;
  }
  return true;
}

/** Compara o lote novo com o fim do que já existe (ADR-0038, seções 3 a 6). Não altera as entradas. */
export function reconcileWithExisting(
  existingTail: readonly Linha[],
  incoming: readonly Linha[],
): ResultadoConciliacao {
  const vazio: ResultadoConciliacao = {
    newRows: [],
    anchor: null,
    gapWarning: false,
    ambiguous: false,
    matched: [],
  };
  if (incoming.length === 0) return vazio;
  if (existingTail.length === 0) return { ...vazio, newRows: [...incoming] };

  // Cada encaixe: o começo de `incoming` colado em `existingTail[s]`; a região comum tem de ser inteira igual.
  const encaixes: Ancora[] = [];
  for (let s = 0; s < existingTail.length; s += 1) {
    const length = Math.min(existingTail.length - s, incoming.length);
    let ok = true;
    for (let k = 0; k < length; k += 1) {
      const e = existingTail[s + k];
      const i = incoming[k];
      if (e === undefined || i === undefined || !mesmaLinha(e, i)) {
        ok = false;
        break;
      }
    }
    if (ok) {
      encaixes.push({
        length,
        existingStart: s,
        incomingEnd: length,
        forte: ehForte(length, existingTail, s, incoming),
      });
    }
  }

  if (encaixes.length === 0) return { ...vazio, newRows: [...incoming], gapWarning: true };

  // Maior sobreposição; em empate, o encaixe mais perto do fim do que existe.
  let melhor = encaixes[0] as Ancora;
  for (const e of encaixes) {
    if (
      e.length > melhor.length ||
      (e.length === melhor.length && e.existingStart > melhor.existingStart)
    ) {
      melhor = e;
    }
  }
  const outroForte = encaixes.some((e) => e !== melhor && e.forte);
  const ambiguous = !melhor.forte || outroForte;

  const matched: LinhaCasada[] = [];
  if (!ambiguous) {
    for (let k = 0; k < melhor.length; k += 1) {
      const e = existingTail[melhor.existingStart + k];
      const i = incoming[k];
      if (e !== undefined && i !== undefined && valida(e) && valida(i)) {
        matched.push({
          existingIndex: melhor.existingStart + k,
          incomingIndex: k,
          existing: e,
          incoming: i,
        });
      }
    }
  }
  return {
    newRows: incoming.slice(melhor.length),
    anchor: melhor,
    gapWarning: false,
    ambiguous,
    matched,
  };
}

/** Une os prints de um envio, na ordem em que foram enviados (ADR-0038, seção 7). */
export function mergeOverlapping(prints: ReadonlyArray<readonly Linha[]>): ResultadoMescla {
  let rows: Linha[] = [];
  const junctions: JuncaoDeMescla[] = [];
  prints.forEach((print, printIndex) => {
    if (printIndex === 0) {
      rows = [...print];
      return;
    }
    const r = reconcileWithExisting(rows, print);
    junctions.push({ ...r, printIndex });
    rows = [...rows, ...r.newRows];
  });
  return {
    rows,
    junctions,
    ambiguous: junctions.some((j) => j.ambiguous),
    gapWarning: junctions.some((j) => j.gapWarning),
  };
}
