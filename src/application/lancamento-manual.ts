// Caso de uso: lançamento manual (A5, spec 5.1, 5.2 e 5.4).
// Só depende de src/domain/. O banco chega pela porta RepositorioLancamentos e o hash, por parâmetro.

import { negate, parseBRL, MoneyError, type Cents } from '../domain/money';
import {
  assignIdentities,
  baseKey,
  validateTransaction,
  type Hash,
  type NormalizedTransaction,
  type ProblemCode,
} from '../domain/transactions';

export interface NovoLancamento {
  contaId: string;
  /** `YYYY-MM-DD`. */
  data: string;
  descricao: string;
  /** Como digitado, sem sinal (ex.: "1.234,56"). */
  valor: string;
  sentido: 'saida' | 'entrada';
  categoriaId?: string;
}

export interface OpcaoSimples {
  id: string;
  nome: string;
}

export interface LancamentoGravado {
  id: string;
  /** `YYYY-MM-DD`. */
  data: string;
  descricao: string;
  /** Com sinal. */
  valor: Cents;
  contaNome: string;
  categoriaId?: string;
  categoriaNome?: string;
}

export interface LancamentoParaGravar {
  contaId: string;
  categoriaId?: string;
  identityKey: string;
  baseKey: string;
  tx: NormalizedTransaction;
}

/** Porta do banco. A implementação (Drizzle) fica em src/infrastructure/. */
export interface RepositorioLancamentos {
  listarContas(): Promise<OpcaoSimples[]>;
  listarCategorias(): Promise<OpcaoSimples[]>;
  ultimosLancamentos(limite: number): Promise<LancamentoGravado[]>;
  /** Quantas linhas (inclusive excluídas) já existem na conta para cada baseKey. */
  contarPorBaseKey(contaId: string, baseKeys: readonly string[]): Promise<Map<string, number>>;
  /** Grava; a chave única (conta, identidade) é a garantia final contra duplicata. */
  inserir(lancamento: LancamentoParaGravar): Promise<{ id: string } | 'ja_existia'>;
}

export interface DependenciasLancamento {
  repositorio: RepositorioLancamentos;
  hash: Hash;
}

export type CampoLancamento = 'contaId' | 'data' | 'descricao' | 'valor' | 'categoriaId';

export type ResultadoLancamento =
  /** `haviaIgual`: já existia linha igual na conta; esta entrou como a ocorrência seguinte. */
  | { ok: true; criado: true; haviaIgual?: true; mensagem: string }
  | { ok: false; mensagem: string; campos: Partial<Record<CampoLancamento, string>> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** + - U+2212 (menos) U+2010..U+2015 (hífens e travessões) U+FE63 U+FF0D e parênteses. */
const SINAL_NO_TEXTO = /[+\-\u2212\u2010-\u2015\ufe63\uff0b\uff0d()]/u;

const MENSAGEM_ERRO = 'Confira os campos destacados e tente de novo.';
const MENSAGEM_HAVIA_IGUAL = 'Já havia um lançamento igual neste dia; este foi gravado como outro.';
/** A chave única recusou: outro envio igual pegou a mesma ocorrência ao mesmo tempo. */
const MENSAGEM_CONCORRENCIA =
  'Nada foi gravado: outro lançamento igual foi salvo ao mesmo tempo. Confira em Transações antes de enviar de novo.';
const ERRO_FORMATO_VALOR = 'Valor inválido. Use o formato 1.234,56.';
const ERRO_SINAL = 'Digite o valor sem sinal e escolha Entrada ou Saída.';

const TEXTO_ERRO_VALOR: Record<string, string> = {
  empty: 'Informe o valor.',
  invalid_format: ERRO_FORMATO_VALOR,
  ambiguous_format: 'Use ponto no milhar e vírgula nos centavos (1.234,56).',
  out_of_range: 'O valor é grande demais.',
  not_integer: ERRO_FORMATO_VALOR,
};

const CAMPO_POR_PROBLEMA: Partial<Record<ProblemCode, ['contaId' | 'data' | 'descricao', string]>> =
  {
    empty_account_ref: ['contaId', 'Escolha a conta.'],
    invalid_date: ['data', 'Data inválida. Use uma data que exista no calendário.'],
    empty_description: ['descricao', 'Descreva o lançamento.'],
  };

function valorEmCentavos(entrada: unknown): { cents: Cents } | { erro: string } {
  if (typeof entrada !== 'string') return { erro: TEXTO_ERRO_VALOR.empty ?? ERRO_FORMATO_VALOR };
  // O sinal vem só de `sentido`: qualquer sinal ou parêntese no texto é erro (antes do parseBRL).
  if (SINAL_NO_TEXTO.test(entrada)) return { erro: ERRO_SINAL };
  try {
    const parsed = parseBRL(entrada);
    if (parsed === 0) return { erro: 'O valor precisa ser maior que zero.' };
    if (parsed < 0) return { erro: ERRO_SINAL };
    return { cents: parsed };
  } catch (e) {
    if (e instanceof MoneyError) return { erro: TEXTO_ERRO_VALOR[e.code] ?? ERRO_FORMATO_VALOR };
    throw e;
  }
}

/** Valida como texto, converte para centavos, aplica o sinal, dá identidade e grava. Regra de negócio vira resultado, nunca exceção. */
export async function criarLancamentoManual(
  deps: DependenciasLancamento,
  entrada: NovoLancamento,
): Promise<ResultadoLancamento> {
  const { repositorio, hash } = deps;
  const campos: Partial<Record<CampoLancamento, string>> = {};

  const bruto: Partial<Record<keyof NovoLancamento, unknown>> =
    typeof entrada === 'object' && entrada !== null ? entrada : {};
  const texto = (v: unknown): string => (typeof v === 'string' ? v : '');

  const contaId = texto(bruto.contaId).trim();
  const data = texto(bruto.data).trim();
  const descricao = texto(bruto.descricao).trim();
  const categoriaId = texto(bruto.categoriaId).trim();
  const sentido = bruto.sentido;

  const valor = valorEmCentavos(bruto.valor);
  if ('erro' in valor) campos.valor = valor.erro;
  if (sentido !== 'entrada' && sentido !== 'saida') campos.valor ??= 'Escolha Entrada ou Saída.';

  const centavos: Cents = 'cents' in valor ? valor.cents : (0 as Cents);
  const assinado = sentido === 'saida' ? negate(centavos) : centavos;

  const tx: NormalizedTransaction = {
    source: 'manual',
    accountRef: contaId,
    date: data,
    description: descricao,
    amount: assinado,
    currency: 'BRL',
    type: sentido === 'saida' ? 'expense' : 'income',
    status: 'posted',
  };

  for (const problema of validateTransaction(tx).problems) {
    const mapa = CAMPO_POR_PROBLEMA[problema.code];
    if (mapa !== undefined) campos[mapa[0]] ??= mapa[1];
  }

  if (contaId !== '' && !UUID.test(contaId)) campos.contaId = 'Conta não encontrada.';
  if (categoriaId !== '' && !UUID.test(categoriaId)) {
    campos.categoriaId = 'Categoria não encontrada.';
  }

  if (campos.contaId === undefined) {
    const contas = await repositorio.listarContas();
    if (!contas.some((c) => c.id === contaId)) campos.contaId = 'Conta não encontrada.';
  }
  if (categoriaId !== '' && campos.categoriaId === undefined) {
    const categorias = await repositorio.listarCategorias();
    if (!categorias.some((c) => c.id === categoriaId)) {
      campos.categoriaId = 'Categoria não encontrada.';
    }
  }

  if (Object.keys(campos).length > 0) return { ok: false, mensagem: MENSAGEM_ERRO, campos };

  // Lote incremental de uma linha (spec 5.4; issue #278): cada envio do formulário é uma compra
  // nova e recebe a próxima ocorrência (existentes + 1).
  const chave = baseKey(tx, hash);
  const existentes = await repositorio.contarPorBaseKey(contaId, [chave]);
  const identificado = assignIdentities([tx], existentes, 'incremental', hash)[0];
  if (identificado === undefined) throw new Error('lancamento-manual: identidade não gerada');

  const gravado = await repositorio.inserir({
    contaId,
    ...(categoriaId !== '' ? { categoriaId } : {}),
    identityKey: identificado.identityKey,
    baseKey: identificado.baseKey,
    tx,
  });
  if (gravado === 'ja_existia') return { ok: false, mensagem: MENSAGEM_CONCORRENCIA, campos: {} };
  if (identificado.occurrence > 1) {
    return { ok: true, criado: true, haviaIgual: true, mensagem: MENSAGEM_HAVIA_IGUAL };
  }
  return { ok: true, criado: true, mensagem: 'Lançamento salvo.' };
}
