// Mesclador de prints do Caju e âncora (A34, ADR-0038). Spec 5.4 e 9.4.
// Puro: sem E/S, sem relógio. Ordem canônica: do mais antigo para o mais recente (a borda inverte
// o print, que mostra o mais recente em cima). Nunca altera as listas recebidas.
import { normalizeText } from '../transactions';
import type { LinhaExtraida } from './parser';

/** `LinhaExtraida` da A32 mais a posição no print e a marca de "linha com problema" do parser. */
export type Linha = LinhaExtraida & {
  /** Posição da linha no print de origem (informativa; não entra na igualdade). */
  posicao?: number;
  /** Linha que o parser reprovou (ex.: `valor-invalido`): nunca é igual a nada (ADR-0038, 2). */
  comProblema?: boolean;
};

/** Tamanho mínimo de uma âncora forte sem hora (ADR-0038, 4). Ajustável só por emenda da ADR. */
export const ANCORA_MINIMA = 3;
/** Tamanho mínimo de uma âncora forte quando todas as linhas dela têm hora. */
export const ANCORA_MINIMA_COM_HORA = 2;

export interface Ancora {
  /** Quantas linhas a sobreposição tem. */
  length: number;
  /** Índice, em `existingTail`, onde a âncora começa. */
  existingStart: number;
  /** Índice, em `incoming`, logo depois da última linha da âncora (exclusivo). */
  incomingEnd: number;
}

/** Par casado: a linha que já existe e a que chegou (a A35 usa para atualizar o estado). */
export interface Par {
  existingIndex: number;
  incomingIndex: number;
  existing: Linha;
  incoming: Linha;
}

export interface ResultadoConciliacao {
  newRows: Linha[];
  anchor: Ancora | null;
  gapWarning: boolean;
  ambiguous: boolean;
  matched: Par[];
}

export interface ResultadoMescla {
  /** Lista única, do mais antigo para o mais recente. */
  rows: Linha[];
  /** Uma entrada por junção (print i+1 contra o acumulado até i). */
  juncoes: ResultadoConciliacao[];
  gapWarning: boolean;
  /** Basta uma junção ambígua para o envio inteiro ir para a revisão. */
  ambiguous: boolean;
}

function prefixo(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a);
}

/** Igualdade de linhas da ADR-0038, seção 2. O estado não entra. */
export function linhasIguais(a: Linha, b: Linha): boolean {
  if (a.comProblema === true || b.comProblema === true) return false;
  if (a.date !== b.date || a.amount !== b.amount) return false;
  if (a.time !== undefined && b.time !== undefined && a.time !== b.time) return false;
  const da = normalizeText(a.description);
  const db = normalizeText(b.description);
  if (a.descriptionTruncated || b.descriptionTruncated) {
    if (a.descriptionTruncated && b.descriptionTruncated) return prefixo(da, db);
    return a.descriptionTruncated ? db.startsWith(da) : da.startsWith(db);
  }
  return da === db;
}

interface Candidato {
  start: number;
  length: number;
}

function ehForte(trecho: readonly Linha[]): boolean {
  if (trecho.length >= ANCORA_MINIMA) return true;
  return trecho.length >= ANCORA_MINIMA_COM_HORA && trecho.every((l) => l.time !== undefined);
}

/**
 * Compara o lote unido com o fim do que já está no banco (ADR-0038, seções 3 a 6).
 * Todo encaixe é uma sobreposição inteira igual; vale a de maior tamanho.
 */
export function reconcileWithExisting(
  existingTail: readonly Linha[],
  incoming: readonly Linha[],
): ResultadoConciliacao {
  if (incoming.length === 0) {
    return { newRows: [], anchor: null, gapWarning: false, ambiguous: false, matched: [] };
  }
  if (existingTail.length === 0) {
    return {
      newRows: [...incoming],
      anchor: null,
      gapWarning: false,
      ambiguous: false,
      matched: [],
    };
  }

  const candidatos: Candidato[] = [];
  for (let start = 0; start < existingTail.length; start += 1) {
    const length = Math.min(existingTail.length - start, incoming.length);
    let valido = true;
    for (let k = 0; k < length; k += 1) {
      const e = existingTail[start + k];
      const i = incoming[k];
      if (e === undefined || i === undefined || !linhasIguais(e, i)) {
        valido = false;
        break;
      }
    }
    if (valido) candidatos.push({ start, length });
  }

  if (candidatos.length === 0) {
    return {
      newRows: [...incoming],
      anchor: null,
      gapWarning: true,
      ambiguous: false,
      matched: [],
    };
  }

  // Maior sobreposição; em empate de tamanho, o encaixe mais antigo (só ocorre quando o lote
  // inteiro está contido, e então o resultado é o mesmo: nada novo).
  const melhor = candidatos.reduce((a, b) => (b.length > a.length ? b : a));
  const trecho = incoming.slice(0, melhor.length);
  const forte = ehForte(trecho);
  const outroForte = candidatos.some(
    (c) => c !== melhor && c.length !== melhor.length && ehForte(incoming.slice(0, c.length)),
  );

  const matched: Par[] = [];
  for (let k = 0; k < melhor.length; k += 1) {
    const e = existingTail[melhor.start + k];
    const i = incoming[k];
    if (e !== undefined && i !== undefined) {
      matched.push({ existingIndex: melhor.start + k, incomingIndex: k, existing: e, incoming: i });
    }
  }

  return {
    newRows: incoming.slice(melhor.length),
    anchor: { length: melhor.length, existingStart: melhor.start, incomingEnd: melhor.length },
    gapWarning: false,
    ambiguous: !forte || outroForte,
    matched,
  };
}

/** Une os prints de um mesmo envio, na ordem em que foram enviados (ADR-0038, seção 7). */
export function mergeOverlapping(prints: ReadonlyArray<readonly Linha[]>): ResultadoMescla {
  const [primeiro, ...resto] = prints;
  let rows: Linha[] = primeiro === undefined ? [] : [...primeiro];
  const juncoes: ResultadoConciliacao[] = [];
  for (const print of resto) {
    const r = reconcileWithExisting(rows, print);
    juncoes.push(r);
    // O print mais novo vence no estado (pendente que virou efetivado).
    const atualizadas = new Map<number, Linha>();
    for (const par of r.matched) {
      atualizadas.set(par.existingIndex, { ...par.existing, status: par.incoming.status });
    }
    rows = rows.map((l, idx) => atualizadas.get(idx) ?? l);
    rows = rows.concat(r.newRows);
  }
  return {
    rows,
    juncoes,
    gapWarning: juncoes.some((j) => j.gapWarning),
    ambiguous: juncoes.some((j) => j.ambiguous),
  };
}

/** Borda: o Caju mostra o mais recente em cima; o domínio quer o mais antigo primeiro. */
export function paraOrdemCanonica(printDoApp: readonly Linha[]): Linha[] {
  return [...printDoApp].reverse();
}
