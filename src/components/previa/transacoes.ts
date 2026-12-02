import type { AlertaDivergenciaVM, LinhaTransacaoVM, TransacoesVM } from '../../contrato';

const TODAS = 'Todas';
const TOTAL_NO_SERVIDOR = 'Prévia (total no servidor)';

export const OPCOES_CONTA_PREVIA = [
  TODAS,
  'Santander',
  'Nubank conta',
  'Nubank cartão',
  'Caju',
] as const;

export const OPCOES_CATEGORIA_PREVIA = [
  TODAS,
  'Mercado',
  'Alimentação fora',
  'Transporte',
  'Assinaturas',
  'Lazer',
  'Outros',
  'Receita',
  'Guardado',
  'Fatura',
] as const;

type OpcaoContaPrevia = (typeof OPCOES_CONTA_PREVIA)[number];
type OpcaoCategoriaPrevia = (typeof OPCOES_CATEGORIA_PREVIA)[number];

const CONTAS_VALIDAS: ReadonlySet<string> = new Set(OPCOES_CONTA_PREVIA);
const CATEGORIAS_VALIDAS: ReadonlySet<string> = new Set(OPCOES_CATEGORIA_PREVIA);

const ALERTA_DIVERGENCIA_PREVIA: AlertaDivergenciaVM = {
  mensagem:
    'Nubank conta: a soma dos lançamentos está R$ 23,90 diferente do saldo do banco. O banco pode não ter enviado tudo.',
  rotuloAcao: 'Filtrar Nubank conta',
  hrefAcao: '/transacoes?conta=Nubank+conta',
};

const LANCAMENTOS_OUTUBRO_PREVIA: readonly LinhaTransacaoVM[] = [
  {
    id: 'tx-1',
    dataCurta: '13 out',
    descricao: 'Zaffari Supermercados',
    categoria: 'Mercado',
    conta: 'Nubank cartão',
    valorFormatado: '−R$ 187,42',
    tipo: 'despesa',
    badge: 'Na fatura aberta',
  },
  {
    id: 'tx-2',
    dataCurta: '13 out',
    descricao: 'Uber',
    categoria: 'Transporte',
    conta: 'Nubank cartão',
    valorFormatado: '−R$ 24,90',
    tipo: 'despesa',
    badge: 'Na fatura aberta',
  },
  {
    id: 'tx-3',
    dataCurta: '12 out',
    descricao: 'Padaria Pão Quente',
    categoria: 'Alimentação fora',
    conta: 'Caju',
    valorFormatado: '−R$ 12,80',
    tipo: 'despesa',
  },
  {
    id: 'tx-4',
    dataCurta: '12 out',
    descricao: 'Restaurante Central',
    categoria: 'Alimentação fora',
    conta: 'Caju',
    valorFormatado: '−R$ 31,50',
    tipo: 'despesa',
  },
  {
    id: 'tx-5',
    dataCurta: '11 out',
    descricao: 'Para a caixinha Viagem',
    categoria: 'Guardado',
    conta: 'Nubank conta',
    valorFormatado: '−R$ 400,00',
    tipo: 'fora_dos_gastos',
    badge: 'Guardado, fora dos gastos',
  },
  {
    id: 'tx-6',
    dataCurta: '10 out',
    descricao: 'Spotify',
    categoria: 'Assinaturas',
    conta: 'Santander',
    valorFormatado: '−R$ 21,90',
    tipo: 'despesa',
  },
  {
    id: 'tx-7',
    dataCurta: '9 out',
    descricao: 'Fone Bluetooth',
    categoria: 'Outros',
    conta: 'Nubank cartão',
    valorFormatado: '−R$ 59,90',
    tipo: 'despesa',
    badge: 'Parcela 1 de 3',
  },
  {
    id: 'tx-8',
    dataCurta: '8 out',
    descricao: 'Cinemark',
    categoria: 'Lazer',
    conta: 'Nubank cartão',
    valorFormatado: '−R$ 74,90',
    tipo: 'despesa',
    badge: 'Na fatura aberta',
  },
  {
    id: 'tx-9',
    dataCurta: '5 out',
    descricao: 'Pix recebido',
    categoria: 'Receita',
    conta: 'Santander',
    valorFormatado: '+R$ 3.200,00',
    tipo: 'receita',
  },
  {
    id: 'tx-10',
    dataCurta: '3 out',
    descricao: 'Pagamento da fatura de setembro',
    categoria: 'Fatura',
    conta: 'Nubank conta',
    valorFormatado: '−R$ 538,20',
    tipo: 'fora_dos_gastos',
    badge: 'Pagamento de fatura, fora dos gastos',
  },
];

// Totais pré-computados por cenário de prévia (ADR-0028: UI nunca soma valores monetários).
const GASTOS_POR_CONTA_TABELA: Record<OpcaoContaPrevia, string> = {
  [TODAS]: '−R$ 413,32',
  'Nubank conta': 'R$ 0,00',
  'Nubank cartão': '−R$ 347,12',
  Santander: '−R$ 21,90',
  Caju: '−R$ 44,30',
};

const GASTOS_POR_CATEGORIA_TABELA: Record<Exclude<OpcaoCategoriaPrevia, typeof TODAS>, string> = {
  Mercado: '−R$ 187,42',
  'Alimentação fora': '−R$ 44,30',
  Transporte: '−R$ 24,90',
  Assinaturas: '−R$ 21,90',
  Lazer: '−R$ 74,90',
  Outros: '−R$ 59,90',
  Receita: 'R$ 0,00',
  Guardado: 'R$ 0,00',
  Fatura: 'R$ 0,00',
};

const GASTOS_POR_CONTA_PREVIA = new Map<string, string>(Object.entries(GASTOS_POR_CONTA_TABELA));
const GASTOS_POR_CATEGORIA_PREVIA = new Map<string, string>(
  Object.entries(GASTOS_POR_CATEGORIA_TABELA),
);

function resolverGastosFiltroTexto(
  conta: string,
  categoria: string,
  busca: string,
  totalLinhas: number,
): string {
  if (totalLinhas === 0) {
    return 'R$ 0,00';
  }
  if (!busca && categoria === TODAS) {
    return GASTOS_POR_CONTA_PREVIA.get(conta) ?? TOTAL_NO_SERVIDOR;
  }
  if (!busca && conta === TODAS) {
    return GASTOS_POR_CATEGORIA_PREVIA.get(categoria) ?? TOTAL_NO_SERVIDOR;
  }
  return TOTAL_NO_SERVIDOR;
}

interface FiltrosTransacoesPrevia {
  conta?: string;
  categoria?: string;
  q?: string;
}

export function obterTransacoesPrevia(filtros: FiltrosTransacoesPrevia = {}): TransacoesVM {
  const filtroConta = filtros.conta && CONTAS_VALIDAS.has(filtros.conta) ? filtros.conta : TODAS;
  const filtroCategoria =
    filtros.categoria && CATEGORIAS_VALIDAS.has(filtros.categoria) ? filtros.categoria : TODAS;
  const filtroBusca = filtros.q ?? '';
  const termo = filtroBusca.trim().toLowerCase();

  const linhas = LANCAMENTOS_OUTUBRO_PREVIA.filter(
    (linha) =>
      (filtroConta === TODAS || linha.conta === filtroConta) &&
      (filtroCategoria === TODAS || linha.categoria === filtroCategoria) &&
      (!termo || linha.descricao.toLowerCase().includes(termo)),
  );

  const contagemTexto = linhas.length === 1 ? '1 lançamento' : `${linhas.length} lançamentos`;

  return {
    mesTitulo: 'Outubro de 2026',
    alertaDivergencia: ALERTA_DIVERGENCIA_PREVIA,
    opcoesConta: [...OPCOES_CONTA_PREVIA],
    opcoesCategoria: [...OPCOES_CATEGORIA_PREVIA],
    filtroConta,
    filtroCategoria,
    filtroBusca,
    contagemTexto,
    gastosFiltroTexto: resolverGastosFiltroTexto(
      filtroConta,
      filtroCategoria,
      termo,
      linhas.length,
    ),
    linhas,
    rotuloMesAnterior: 'Carregar lançamentos de setembro',
  };
}
