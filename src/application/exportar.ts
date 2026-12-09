// Exportação completa (A28, spec 14: backup em JSON/CSV dentro do app). Sem I/O: o banco entra
// pela porta `RepositorioExportacao`; aqui ficam a limpeza de segredos e a serialização.
//
// Decisões:
// - Transações excluídas logicamente ENTRAM, com `deleted_at` preenchido: é um backup, e a
//   identidade da transação sobrevive à exclusão (ADR-0004/0022); sem elas a restauração
//   recriaria linhas apagadas de propósito. Quem lê o arquivo filtra por `deleted_at` vazio.
// - Dinheiro sai em centavos inteiros (nunca formatado); datas civis em `YYYY-MM-DD`;
//   instantes (`timestamptz`) em ISO 8601 UTC.
// - Nunca saem `itemId`, tokens, segredos ou credenciais: a coluna `external_item_id` é
//   cortada na exportação; em todo texto, valem duas barreiras: por valor (ids secretos do
//   servidor) e por padrão de chave (`chave=valor`, JSON), inclusive dentro de `metadata`.
import type { ArquivoExportado, FormatoExportacao } from '../contrato';

export type ValorBruto = string | number | bigint | boolean | Date | null | undefined | object;

export interface TabelaBruta {
  /** Nome da tabela no banco (snake_case). */
  nome: string;
  /** Colunas na ordem de saída, com o nome do banco. */
  colunas: readonly string[];
  linhas: readonly Readonly<Record<string, ValorBruto>>[];
}

export interface RepositorioExportacao {
  /** Todas as tabelas de dados do dono, lidas de forma consistente (um instantâneo). */
  lerTudo(): Promise<TabelaBruta[]>;
  /**
   * Valores que nunca podem sair (ex.: `external_item_id`), só para a barreira por valor. Não são
   * exportados nem logados.
   */
  lerValoresSecretos?(): Promise<readonly string[]>;
}

export type ValorExportado = string | number | boolean | null;
export interface TabelaExportada {
  nome: string;
  colunas: string[];
  /** Colunas jsonb/array: no JSON final voltam a ser estrutura. As demais são sempre texto. */
  colunasJson?: string[];
  linhas: Record<string, ValorExportado>[];
}

export const VERSAO_EXPORTACAO = 1;

/** Nomes de campo que nunca saem (compara com `-` e espaço trocados por `_`). */
const CAMPO_PROIBIDO =
  /(item_?id|token|secret|segredo|senha|password|passwd|credential|credencial|api_?key|authorization|cookie)/i;

export const ehCampoProibido = (nome: string): boolean =>
  CAMPO_PROIBIDO.test(nome.replace(/[-\s]/g, '_'));

/**
 * Chave proibida dentro de um objeto: pelo nome, ou `id` dentro de `item` (o id do item da
 * Pluggy pode vir como `{ item: { id } }`; o formato real do payload é [VERIFICAR]).
 */
const chaveProibida = (pai: string | null, k: string): boolean =>
  ehCampoProibido(k) || (pai !== null && pai.toLowerCase() === 'item' && k.toLowerCase() === 'id');

const REMOVIDO = '[removido]';
const TAMANHO_MINIMO_SEGREDO = 6;

/** Troca toda ocorrência de um valor secreto (conhecido do servidor) por `[removido]`. */
function removerValores(t: string, segredos: readonly string[]): string {
  let r = t;
  for (const v of segredos) if (v.length >= TAMANHO_MINIMO_SEGREDO) r = r.split(v).join(REMOVIDO);
  return r;
}

/**
 * `chave = valor`, `chave: valor`, `"chave": "valor"` (inclusive com aspas escapadas). A regex é
 * fixa e genérica; quem decide se a chave é proibida é `ehCampoProibido` (lista nomeada acima).
 */
const CHAVE_VALOR =
  /(\\?["']?)([A-Za-z][\w\- ]{0,40}?)\1(\s*[:=]\s*)(\\"[^"\\]*\\"|"(?:[^"\\]|\\.)*"|'[^']*'|(?:(?:Bearer|Basic)\s+)?[^\s,;&}\]"']+)/gi;

function removerPorChave(t: string): string {
  return t.replace(CHAVE_VALOR, (todo: string, q: string, chave: string, sep: string) =>
    ehCampoProibido(chave) ? `${q}${chave}${q}${sep}${REMOVIDO}` : todo,
  );
}

/**
 * Limpa, em qualquer profundidade, as chaves proibidas de um valor JSON: `remover` apaga a chave;
 * senão o valor vira "[removido]". Texto dentro do valor também é limpo (`limparTexto`).
 */
function limparJson(
  v: unknown,
  remover: boolean,
  segs: readonly string[],
  pai: string | null = null,
): unknown {
  if (typeof v === 'string') return limparTexto(v, segs);
  if (Array.isArray(v)) return v.map((x) => limparJson(x, remover, segs, pai));
  if (v !== null && typeof v === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (chaveProibida(pai, k)) {
        if (!remover) saida[k] = REMOVIDO;
      } else saida[removerValores(k, segs)] = limparJson(x, remover, segs, k);
    }
    return saida;
  }
  return v;
}

/**
 * Texto livre continua texto SEMPRE. Duas barreiras: (1) por valor, os valores secretos do
 * servidor viram "[removido]" em qualquer lugar; (2) por padrão, o valor depois de uma chave
 * proibida (`chave=valor`, `chave: valor`, `"chave":"valor"`) também. Se o texto inteiro é JSON
 * válido, a limpeza é estrutural (o resultado segue sendo string).
 */
function limparTexto(t: string, segs: readonly string[]): string {
  const base = removerValores(t, segs);
  const c = base.trim();
  if (c.startsWith('{') || c.startsWith('[')) {
    try {
      const parsed = JSON.parse(c) as unknown;
      const limpo = JSON.stringify(limparJson(parsed, false, segs));
      return limpo === JSON.stringify(parsed) ? base : limpo;
    } catch {
      // não é JSON válido: cai no padrão por chave.
    }
  }
  return removerPorChave(base);
}

function normalizar(v: ValorBruto, segs: readonly string[]): ValorExportado {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') {
    const n = Number(v);
    if (!Number.isSafeInteger(n)) throw new Error('Valor em centavos fora do intervalo seguro.');
    return n;
  }
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return limparTexto(v, segs);
  if (typeof v === 'boolean') return v;
  if (v instanceof Date) return v.toISOString();
  // jsonb e arrays (ex.: image_hashes): vão como texto JSON, já sem campos proibidos.
  return removerValores(JSON.stringify(limparJson(v, true, segs)), segs);
}

const ehJsonb = (v: ValorBruto): boolean =>
  v !== null && typeof v === 'object' && !(v instanceof Date);

/** Aplica a limpeza e a normalização de tipos. */
export function prepararTabelas(
  brutas: readonly TabelaBruta[],
  segredos: readonly string[] = [],
): TabelaExportada[] {
  return brutas.map((t) => {
    const colunas = t.colunas.filter((c) => !ehCampoProibido(c));
    return {
      nome: t.nome,
      colunas,
      colunasJson: colunas.filter((c) => t.linhas.some((l) => ehJsonb(l[c]))),
      linhas: t.linhas.map((l) => {
        const o: Record<string, ValorExportado> = {};
        for (const c of colunas) o[c] = normalizar(l[c], segredos);
        return o;
      }),
    };
  });
}

// JSON -----------------------------------------------------------------------------------------

/** Só colunas jsonb viram estrutura; texto nunca passa por `JSON.parse`. */
function paraJsonFinal(v: ValorExportado, ehJson: boolean): unknown {
  if (ehJson && typeof v === 'string') {
    try {
      return JSON.parse(v) as unknown;
    } catch {
      return v;
    }
  }
  return v;
}

export function serializarJson(tabelas: readonly TabelaExportada[], geradoEm: Date): string {
  const corpo: Record<string, unknown[]> = {};
  for (const t of tabelas) {
    corpo[t.nome] = t.linhas.map((l) =>
      Object.fromEntries(
        t.colunas.map((c) => [c, paraJsonFinal(l[c] ?? null, t.colunasJson?.includes(c) ?? false)]),
      ),
    );
  }
  return JSON.stringify(
    {
      versao: VERSAO_EXPORTACAO,
      geradoEm: geradoEm.toISOString(),
      moeda: 'valores em centavos (inteiros); datas civis YYYY-MM-DD; instantes em ISO 8601 UTC',
      tabelas: corpo,
    },
    null,
    2,
  );
}

// CSV ------------------------------------------------------------------------------------------

const QUEBRA = '\r\n';
const GATILHO_FORMULA = /^[ \t\r\n]*[=+\-@]|^[\t\r]/;

/**
 * Uma célula. Número sai cru (centavos negativos continuam números). Texto que começa com
 * `= + - @` (ou tab/CR) ganha `'` na frente, para a planilha não executá-lo como fórmula.
 */
export function celulaCsv(v: ValorExportado): string {
  if (v === null) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const texto = GATILHO_FORMULA.test(v) ? `'${v}` : v;
  return /[",\r\n]|^\s|\s$/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

const linhaCsv = (cels: readonly ValorExportado[]): string => cels.map(celulaCsv).join(',');

/**
 * Um arquivo só, em seções: a linha `#tabela,<nome>`, o cabeçalho, as linhas e uma linha em branco.
 * Começa com BOM UTF-8 para o Excel abrir os acentos certo.
 */
export function serializarCsv(tabelas: readonly TabelaExportada[]): string {
  const partes = tabelas.map((t) =>
    [
      linhaCsv(['#tabela', t.nome]),
      linhaCsv(t.colunas),
      ...t.linhas.map((l) => linhaCsv(t.colunas.map((c) => l[c] ?? null))),
    ].join(QUEBRA),
  );
  return '﻿' + partes.join(QUEBRA + QUEBRA) + QUEBRA;
}

// Caso de uso -----------------------------------------------------------------------------------

function dataSaoPaulo(agora: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

export async function exportarDados(
  deps: { repositorio: RepositorioExportacao; agora?: () => Date },
  formato: FormatoExportacao,
): Promise<ArquivoExportado> {
  const agora = (deps.agora ?? (() => new Date()))();
  const segredos = (await deps.repositorio.lerValoresSecretos?.()) ?? [];
  const tabelas = prepararTabelas(await deps.repositorio.lerTudo(), segredos);
  const base = `meu-financeiro-${dataSaoPaulo(agora)}`;
  if (formato === 'json') {
    return {
      nomeArquivo: `${base}.json`,
      tipoConteudo: 'application/json; charset=utf-8',
      conteudo: serializarJson(tabelas, agora),
    };
  }
  return {
    nomeArquivo: `${base}.csv`,
    tipoConteudo: 'text/csv; charset=utf-8',
    conteudo: serializarCsv(tabelas),
  };
}
