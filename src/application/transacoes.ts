// Caso de uso: lista de transações, recategorizar e excluir (A26, spec 5.7, 10 e 14).
// Só depende de src/domain/. O banco chega pela porta RepositorioTransacoes.
// O ViewModel sai pronto: dinheiro formatado, totais calculados aqui (a tela não calcula regra).

import { cents, formatBRL, type Cents } from '../domain/money';
import { categorize, type CategoryRule } from '../domain/categories';
import { spendingForPeriod } from '../domain/credit-card';
import {
  normalizeText,
  type NormalizedTransaction,
  type TransactionType,
} from '../domain/transactions';

export interface TransacaoArmazenada {
  id: string;
  /** `YYYY-MM-DD`. */
  data: string;
  descricao: string;
  estabelecimento?: string;
  /** Com sinal. */
  valor: Cents;
  /** Coluna `type` do banco (texto livre); desconhecido vira `other`. */
  tipo?: string;
  contaId: string;
  contaNome: string;
  categoriaId?: string;
  categoriaNome?: string;
  /** Faz parte de um par de transferência casado. */
  transferenciaCasada: boolean;
  /** O usuário escolheu a categoria à mão ("só esta"); a reaplicação de regra não sobrescreve. */
  categoriaManual: boolean;
}

export interface RegraEstabelecimento {
  id: string;
  padrao: string;
  categoriaId: string;
}

export interface CategoriaSimples {
  id: string;
  nome: string;
}

export interface ContaSimples {
  id: string;
  nome: string;
}

/** Porta do banco. A implementação (Drizzle) fica em src/infrastructure/. Tudo é do dono, sem excluídas. */
export interface RepositorioTransacoes {
  listarContas(): Promise<ContaSimples[]>;
  listarCategorias(): Promise<CategoriaSimples[]>;
  /** Transações não excluídas com `data` entre `de` e `ate` (inclusive), da mais recente para a mais antiga. */
  listarPeriodo(de: string, ate: string): Promise<TransacaoArmazenada[]>;
  /** Todas as não excluídas (para reaplicar uma regra). */
  listarTodas(): Promise<TransacaoArmazenada[]>;
  obter(id: string): Promise<TransacaoArmazenada | undefined>;
  /** `manual` marca a escolha como do usuário. */
  definirCategoria(id: string, categoriaId: string, manual: boolean): Promise<void>;
  /** Cria ou atualiza a regra do padrão (um padrão, uma regra). */
  salvarRegra(padrao: string, categoriaId: string): Promise<RegraEstabelecimento>;
  listarRegras(): Promise<RegraEstabelecimento[]>;
  /** Marca `deleted_at`; devolve false se não existia ou já estava excluída. */
  excluir(id: string): Promise<boolean>;
  /** Tudo o que `fn` fizer no repositório recebido é atômico. */
  emTransacao<T>(fn: (repo: RepositorioTransacoes) => Promise<T>): Promise<T>;
}

export interface DependenciasTransacoes {
  repositorio: RepositorioTransacoes;
  /** Data civil de hoje em America/Sao_Paulo (`YYYY-MM-DD`). */
  hoje: string;
}

export interface FiltrosEntrada {
  mes?: string;
  conta?: string;
  categoria?: string;
  busca?: string;
}

/** Mesmo formato de `LinhaTransacaoVM` e `TransacoesVM` do contrato (sem importar o contrato). */
export interface LinhaLista {
  id: string;
  dataCurta: string;
  descricao: string;
  categoria: string;
  conta: string;
  valorFormatado: string;
  tipo: 'despesa' | 'receita' | 'fora_dos_gastos';
  badge?: string;
  categoriaId?: string;
  podeExcluir: boolean;
}

export interface ListaTransacoes {
  mesTitulo: string;
  /** Sem a opção "Todas": sem filtro = todas. */
  opcoesConta: { valor: string; rotulo: string }[];
  opcoesCategoria: { valor: string; rotulo: string }[];
  /** Ids; ausente = sem filtro. */
  filtroConta?: string;
  filtroCategoria?: string;
  filtroBusca: string;
  contagemTexto: string;
  gastosFiltroTexto: string;
  linhas: LinhaLista[];
  categoriasEditaveis: { valor: string; rotulo: string }[];
  /** `YYYY-MM` do mês anterior; quem monta o link é a infraestrutura (usa as funções do contrato). */
  mesAnterior: string;
  /** `YYYY-MM` do mês seguinte; ausente quando é depois do mês atual. */
  mesSeguinte?: string;
}

export type ResultadoTransacao =
  { ok: true; mensagem: string } | { ok: false; mensagem: string; campos?: Record<string, string> };

const MESES_ROTULO = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const MESES_CURTOS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];
const MES_VALIDO = /^(\d{4})-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TIPOS: ReadonlySet<string> = new Set<TransactionType>([
  'income',
  'expense',
  'transfer',
  'credit_card_purchase',
  'credit_card_payment',
  'refund',
  'investment',
  'other',
]);

function tipoDominio(t: TransacaoArmazenada): TransactionType {
  return t.tipo !== undefined && TIPOS.has(t.tipo) ? (t.tipo as TransactionType) : 'other';
}

function paraDominio(t: TransacaoArmazenada): NormalizedTransaction {
  return {
    source: 'manual',
    accountRef: t.contaNome,
    date: t.data,
    description: t.descricao,
    ...(t.estabelecimento !== undefined ? { merchantName: t.estabelecimento } : {}),
    amount: t.valor,
    currency: 'BRL',
    type: tipoDominio(t),
    status: 'posted',
  };
}

function somarMes(mes: string, delta: number): string {
  const m = MES_VALIDO.exec(mes);
  const ano = Number(m?.[1]);
  const indice = Number(m?.[2]) - 1 + delta;
  const novoAno = ano + Math.floor(indice / 12);
  const novoMes = ((indice % 12) + 12) % 12;
  return `${String(novoAno).padStart(4, '0')}-${String(novoMes + 1).padStart(2, '0')}`;
}

function ultimoDia(mes: string): string {
  const m = MES_VALIDO.exec(mes);
  const dia = new Date(Date.UTC(Number(m?.[1]), Number(m?.[2]), 0)).getUTCDate();
  return `${mes}-${String(dia).padStart(2, '0')}`;
}

function rotuloMes(mes: string): string {
  const nome = MESES_ROTULO[Number(MES_VALIDO.exec(mes)?.[2]) - 1] ?? '';
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${mes.slice(0, 4)}`;
}

function dataCurta(data: string): string {
  const [, mes, dia] = data.split('-');
  return `${Number(dia)} ${MESES_CURTOS[Number(mes) - 1] ?? ''}`;
}

function formatarComSinal(valor: Cents): string {
  const texto = formatBRL(valor).replace('-', '−');
  return valor > 0 ? `+${texto}` : texto;
}

const BADGE_FORA: Partial<Record<TransactionType, string>> = {
  investment: 'Guardado, fora dos gastos',
  credit_card_payment: 'Pagamento de fatura, fora dos gastos',
  transfer: 'Transferência, fora dos gastos',
};

function paraLinha(t: TransacaoArmazenada): LinhaLista {
  const tipoDom = tipoDominio(t);
  const fora = BADGE_FORA[tipoDom];
  const tipo: LinhaLista['tipo'] =
    fora !== undefined ? 'fora_dos_gastos' : t.valor > 0 ? 'receita' : 'despesa';
  const badge = fora ?? (tipoDom === 'credit_card_purchase' ? 'Cartão de crédito' : undefined);
  return {
    id: t.id,
    dataCurta: dataCurta(t.data),
    descricao: t.descricao,
    categoria: t.categoriaNome ?? 'Sem categoria',
    conta: t.contaNome,
    valorFormatado: formatarComSinal(t.valor),
    tipo,
    ...(badge !== undefined ? { badge } : {}),
    ...(t.categoriaId !== undefined ? { categoriaId: t.categoriaId } : {}),
    podeExcluir: true,
  };
}

/** Lista do mês, com filtros por id. Conta e categoria desconhecidas viram "sem filtro" (todas). */
export async function listarTransacoes(
  deps: DependenciasTransacoes,
  filtros: FiltrosEntrada,
): Promise<ListaTransacoes> {
  const { repositorio, hoje } = deps;
  const atual = hoje.slice(0, 7);
  const mes = typeof filtros.mes === 'string' && MES_VALIDO.test(filtros.mes) ? filtros.mes : atual;

  const [contas, categorias, doMes] = await Promise.all([
    repositorio.listarContas(),
    repositorio.listarCategorias(),
    repositorio.listarPeriodo(`${mes}-01`, ultimoDia(mes)),
  ]);

  const filtroConta =
    filtros.conta !== undefined && contas.some((c) => c.id === filtros.conta)
      ? filtros.conta
      : undefined;
  const filtroCategoria =
    filtros.categoria !== undefined && categorias.some((c) => c.id === filtros.categoria)
      ? filtros.categoria
      : undefined;
  const filtroBusca = typeof filtros.busca === 'string' ? filtros.busca : '';
  const termo = normalizeText(filtroBusca);

  const filtradas = doMes.filter(
    (t) =>
      (filtroConta === undefined || t.contaId === filtroConta) &&
      (filtroCategoria === undefined || t.categoriaId === filtroCategoria) &&
      (termo === '' ||
        normalizeText(t.descricao).includes(termo) ||
        (t.estabelecimento !== undefined && normalizeText(t.estabelecimento).includes(termo))),
  );

  const resumo = spendingForPeriod(
    filtradas.map((t) => ({ tx: paraDominio(t), isMatchedTransfer: t.transferenciaCasada })),
    { from: `${mes}-01`, to: ultimoDia(mes) },
  );

  const anterior = somarMes(mes, -1);
  const seguinte = somarMes(mes, 1);

  return {
    mesTitulo: rotuloMes(mes),
    opcoesConta: contas.map((c) => ({ valor: c.id, rotulo: c.nome })),
    opcoesCategoria: categorias.map((c) => ({ valor: c.id, rotulo: c.nome })),
    ...(filtroConta !== undefined ? { filtroConta } : {}),
    ...(filtroCategoria !== undefined ? { filtroCategoria } : {}),
    filtroBusca,
    contagemTexto: filtradas.length === 1 ? '1 lançamento' : `${filtradas.length} lançamentos`,
    gastosFiltroTexto: formatBRL(cents(resumo.totalExpenses)),
    linhas: filtradas.map(paraLinha),
    categoriasEditaveis: categorias.map((c) => ({ valor: c.id, rotulo: c.nome })),
    mesAnterior: anterior,
    ...(seguinte <= atual ? { mesSeguinte: seguinte } : {}),
  };
}

export interface EntradaRecategorizar {
  transacaoId: string;
  categoriaId: string;
  alcance: 'so_esta' | 'sempre_estabelecimento';
}

const NAO_ENCONTRADA = 'Lançamento não encontrado. Ele pode ter sido excluído; atualize a lista.';
const CATEGORIA_INVALIDA: ResultadoTransacao = {
  ok: false,
  mensagem: 'Escolha uma categoria da lista.',
  campos: { categoriaId: 'Categoria não encontrada.' },
};

function textoOuVazio(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** Padrão da regra: estabelecimento, ou a descrição quando não houver, em texto normalizado. */
export function padraoDoEstabelecimento(t: TransacaoArmazenada): string {
  const estabelecimento = t.estabelecimento?.trim() ?? '';
  return normalizeText(estabelecimento === '' ? t.descricao : estabelecimento);
}

export async function recategorizarTransacao(
  deps: DependenciasTransacoes,
  entrada: EntradaRecategorizar,
): Promise<ResultadoTransacao> {
  const bruto: Partial<Record<keyof EntradaRecategorizar, unknown>> =
    typeof entrada === 'object' && entrada !== null ? entrada : {};
  const transacaoId = textoOuVazio(bruto.transacaoId);
  const categoriaId = textoOuVazio(bruto.categoriaId);
  const alcance = bruto.alcance;

  if (!UUID.test(transacaoId)) return { ok: false, mensagem: NAO_ENCONTRADA };
  if (!UUID.test(categoriaId)) return CATEGORIA_INVALIDA;
  if (alcance !== 'so_esta' && alcance !== 'sempre_estabelecimento') {
    return {
      ok: false,
      mensagem: 'Escolha se vale só para esta transação ou para o estabelecimento.',
    };
  }

  return deps.repositorio.emTransacao(async (repo): Promise<ResultadoTransacao> => {
    const categorias = await repo.listarCategorias();
    if (!categorias.some((c) => c.id === categoriaId)) return CATEGORIA_INVALIDA;
    const alvo = await repo.obter(transacaoId);
    if (alvo === undefined) return { ok: false, mensagem: NAO_ENCONTRADA };

    if (alcance === 'so_esta') {
      await repo.definirCategoria(alvo.id, categoriaId, true);
      return { ok: true, mensagem: 'Categoria atualizada nesta transação.' };
    }

    const padrao = padraoDoEstabelecimento(alvo);
    if (padrao === '') {
      return {
        ok: false,
        mensagem: 'Esta transação não tem estabelecimento identificável. Use "só esta transação".',
      };
    }

    const regra = await repo.salvarRegra(padrao, categoriaId);
    await repo.definirCategoria(alvo.id, categoriaId, false);

    // Reaplica: só as transações em que ESTA regra é a vencedora (a mais específica) e que
    // o usuário não categorizou à mão. O categorizador do domínio decide.
    const regras: CategoryRule[] = (await repo.listarRegras()).map((r) => ({
      id: r.id,
      pattern: r.padrao,
      category: r.categoriaId,
    }));
    let alteradas = 0;
    const todas = [...(await repo.listarTodas())].sort((x, y) =>
      x.id < y.id ? -1 : x.id > y.id ? 1 : 0,
    );
    for (const t of todas) {
      if (t.id === alvo.id || t.categoriaManual) continue;
      const r = categorize(paraDominio(t), {
        userRules: regras,
        knownMerchants: [],
        sourceCategoryMap: new Map(),
      });
      if (r.source !== 'user_rule' || r.matchedRuleId !== regra.id) continue;
      if (t.categoriaId === categoriaId) continue;
      await repo.definirCategoria(t.id, categoriaId, false);
      alteradas += 1;
    }

    return {
      ok: true,
      mensagem:
        alteradas === 0
          ? 'Regra criada. Esta transação foi atualizada.'
          : `Regra criada. Esta transação e mais ${alteradas} do mesmo estabelecimento foram atualizadas.`,
    };
  });
}

export async function excluirTransacaoLogica(
  deps: DependenciasTransacoes,
  entrada: { transacaoId: string },
): Promise<ResultadoTransacao> {
  const bruto: Partial<Record<'transacaoId', unknown>> =
    typeof entrada === 'object' && entrada !== null ? entrada : {};
  const id = textoOuVazio(bruto.transacaoId);
  if (!UUID.test(id)) return { ok: false, mensagem: NAO_ENCONTRADA };
  const excluiu = await deps.repositorio.excluir(id);
  if (!excluiu) return { ok: false, mensagem: NAO_ENCONTRADA };
  return { ok: true, mensagem: 'Transação excluída.' };
}
