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

/**
 * Por que o caso foi para a revisão. Só do domínio: não faz parte do contrato com a tela.
 * Ordem de prioridade (o primeiro que valer é o motivo devolvido):
 * 1. `existente-contido`: o `existingTail` inteiro aparece em outra posição do lote (a partir da
 *    segunda linha), com ou sem encaixe no começo. Duplicaria o bloco.
 * 2. `linha-com-problema`: sem encaixe exato, mas há encaixe tratando o marcador como coringa.
 * 3. `ancora-fraca`: a melhor âncora tem menos de `ANCORA_MINIMA` linhas.
 * 4. `encaixe-alternativo`: existe qualquer outro encaixe válido, forte ou fraco, de qualquer tamanho.
 * 5. `ancora-repetida`: duas linhas iguais (`mesmaLinha`, com ou sem hora) dentro da âncora, no
 *    trecho do banco ou no do lote.
 */
export type MotivoAmbiguidade =
  | 'ancora-fraca'
  | 'encaixe-alternativo'
  | 'existente-contido'
  | 'linha-com-problema'
  | 'ancora-repetida';

export interface ResultadoConciliacao {
  newRows: Linha[];
  anchor: Ancora | null;
  gapWarning: boolean;
  ambiguous: boolean;
  /** Presente só quando `ambiguous`. */
  motivo?: MotivoAmbiguidade;
  /**
   * Só no motivo `existente-contido` com cauda de 60 linhas ou mais (o histórico pode ser maior que a
   * cauda): as linhas do lote que vêm ANTES do trecho achado e ficaram fora de `newRows`. Podem já
   * existir antes da cauda, ou ser novas; a tela mostra na revisão e o dono decide.
   */
  foraDaSugestao?: Linha[];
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
    // A hora só vale como "quase única" se a linha não se repete no resto do que existe.
    const repete = existing.some(
      (o, idx) => (idx < start || idx >= start + length) && mesmaLinha(o, e),
    );
    if (repete) return false;
  }
  return true;
}

/**
 * Primeiro encaixe que só vale tratando linha com problema (de qualquer lado) como coringa: qualquer
 * sobreposição de 1 linha ou mais com ao menos 1 marcador, inclusive só de marcadores (a última linha
 * de um print costuma ser cortada pela borda da tela e o marcador pode ser qualquer linha). Os pares
 * reais têm de ser iguais. O marcador nunca conta como linha igual, nem para a força da âncora.
 * Sem encaixe exato, um marcador na ponta da cauda ou no começo do lote leva à revisão
 * (`linha-com-problema`), e não ao aviso de lacuna: o marcador pode ser a linha que une os prints.
 */
function encaixeComCoringa(existing: readonly Linha[], incoming: readonly Linha[]): Ancora | null {
  // Sem nenhum marcador não há coringa: evita a varredura inteira no caso comum.
  if (existing.every(valida) && incoming.every(valida)) return null;
  for (let sv = 0; sv < existing.length; sv += 1) {
    const length = Math.min(existing.length - sv, incoming.length);
    let marcadores = 0;
    let ok = true;
    for (let k = 0; k < length; k += 1) {
      const e = existing[sv + k] as Linha;
      const i = incoming[k] as Linha;
      if (!valida(e) || !valida(i)) {
        marcadores += 1;
        continue;
      }
      if (!mesmaLinha(e, i)) {
        ok = false;
        break;
      }
    }
    if (ok && marcadores >= 1) {
      return { length, existingStart: sv, incomingEnd: length, forte: false };
    }
  }
  return null;
}

function resultadoCoringa(anchor: Ancora, incoming: readonly Linha[]): ResultadoConciliacao {
  return {
    newRows: incoming.slice(anchor.length),
    anchor,
    gapWarning: false,
    ambiguous: true,
    motivo: 'linha-com-problema',
    matched: [],
  };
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

  // Bug 2 (e R3-2): o existente inteiro aparece no meio do lote, com ou sem encaixe no começo. O que
  // vem depois é novo.
  // O que vem antes pode já existir antes do `existingTail`. Se o existente tem menos linhas que
  // `TAMANHO_EXISTING_TAIL`, ele é a história toda (o chamador passa tudo): então o que vem antes
  // é novo também. Se não, fica de fora da sugestão (a revisão decide). Sempre `ambiguous`.
  for (let p = incoming.length - existingTail.length; p >= 1; p -= 1) {
    if (existingTail.every((e, k) => mesmaLinha(e, incoming[p + k] as Linha))) {
      const fim = p + existingTail.length;
      const historiaToda = existingTail.length < TAMANHO_EXISTING_TAIL;
      return {
        newRows: historiaToda
          ? [...incoming.slice(0, p), ...incoming.slice(fim)]
          : incoming.slice(fim),
        anchor: {
          length: existingTail.length,
          existingStart: 0,
          incomingEnd: fim,
          forte: ehForte(existingTail.length, existingTail, 0, incoming.slice(p)),
        },
        gapWarning: false,
        ambiguous: true,
        motivo: 'existente-contido',
        ...(historiaToda ? {} : { foraDaSugestao: incoming.slice(0, p) }),
        matched: [],
      };
    }
  }

  if (encaixes.length === 0) {
    const todas = [...incoming];
    const coringa = encaixeComCoringa(existingTail, incoming);
    if (coringa !== null) return resultadoCoringa(coringa, incoming);
    return { ...vazio, newRows: todas, gapWarning: true };
  }

  // R4-1: se algum encaixe só existe tratando o marcador de problema como coringa, a linha com
  // problema pode ser uma linha que casaria: vai para a revisão (motivo `linha-com-problema`).
  const coringa = encaixeComCoringa(existingTail, incoming);
  if (coringa !== null) return resultadoCoringa(coringa, incoming);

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
  // Qualquer outro encaixe (forte ou fraco) que daria `newRows` diferente, ou outro encaixe forte,
  // deixa o caso ambíguo: sem hora, "reenvio" e "lançamentos novos iguais" não se separam (bug 1).
  // Mesmo no mesmo tamanho e fraco: a posição do par (e a lacuna possível) deixam de ser certas.
  const alternativo = encaixes.length > 1;
  // Duas linhas iguais (`mesmaLinha`, com ou sem hora) dentro da âncora, no banco ou no lote: a âncora
  // não prova que os prints se encostam (pode atravessar uma lacuna real). Vai para a revisão (R3-1).
  const temRepetida = (xs: readonly Linha[]): boolean =>
    xs.some((x, i) => xs.some((y, j) => j > i && mesmaLinha(x, y)));
  const repetida =
    temRepetida(incoming.slice(0, melhor.length)) ||
    temRepetida(existingTail.slice(melhor.existingStart, melhor.existingStart + melhor.length));
  const ambiguous = !melhor.forte || alternativo || repetida;
  const motivo: MotivoAmbiguidade = !melhor.forte
    ? 'ancora-fraca'
    : alternativo
      ? 'encaixe-alternativo'
      : 'ancora-repetida';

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
    ...(ambiguous ? { motivo } : {}),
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
