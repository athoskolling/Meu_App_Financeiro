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
//   cortada na leitura, e um filtro por nome de campo (inclusive dentro de `metadata`) é a
//   segunda barreira.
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
}

export type ValorExportado = string | number | boolean | null;
export interface TabelaExportada {
  nome: string;
  colunas: string[];
  linhas: Record<string, ValorExportado>[];
}

export const VERSAO_EXPORTACAO = 1;

/** Nomes de campo que nunca saem (compara com `-` e espaço trocados por `_`). */
const CAMPO_PROIBIDO =
  /(item_?id|token|secret|segredo|senha|password|passwd|credential|credencial|api_?key|authorization|cookie)/i;

export const ehCampoProibido = (nome: string): boolean =>
  CAMPO_PROIBIDO.test(nome.replace(/[-\s]/g, '_'));

/** Remove, em qualquer profundidade, chaves proibidas de um valor JSON. */
function limparJson(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(limparJson);
  if (v !== null && typeof v === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (!ehCampoProibido(k)) saida[k] = limparJson(x);
    }
    return saida;
  }
  return v;
}

function normalizar(v: ValorBruto): ValorExportado {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') {
    const n = Number(v);
    if (!Number.isSafeInteger(n)) throw new Error('Valor em centavos fora do intervalo seguro.');
    return n;
  }
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' || typeof v === 'boolean') return v;
  if (v instanceof Date) return v.toISOString();
  // jsonb e arrays (ex.: image_hashes): vão como texto JSON, já sem campos proibidos.
  return JSON.stringify(limparJson(v));
}

/** Aplica a limpeza e a normalização de tipos. */
export function prepararTabelas(brutas: readonly TabelaBruta[]): TabelaExportada[] {
  return brutas.map((t) => {
    const colunas = t.colunas.filter((c) => !ehCampoProibido(c));
    return {
      nome: t.nome,
      colunas,
      linhas: t.linhas.map((l) => {
        const o: Record<string, ValorExportado> = {};
        for (const c of colunas) o[c] = normalizar(l[c]);
        return o;
      }),
    };
  });
}

// JSON -----------------------------------------------------------------------------------------

/** `jsonb` e arrays viram texto JSON na preparação; no JSON final voltam a ser estrutura. */
function paraJsonFinal(v: ValorExportado): unknown {
  if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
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
      Object.fromEntries(t.colunas.map((c) => [c, paraJsonFinal(l[c] ?? null)])),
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
const GATILHO_FORMULA = /^[=+\-@\t\r]/;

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
  const tabelas = prepararTabelas(await deps.repositorio.lerTudo());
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
