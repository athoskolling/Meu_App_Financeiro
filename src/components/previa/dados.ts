// Conjunto único de dados fictícios da prévia (issue 204 / B11).
// Cada saldo, data, horário de sincronização, conta, conexão e lançamento fica escrito uma vez só;
// os VMs de painel, transações, contas e importar são montados a partir daqui.

import type { EstadoSelo, TipoMovimentacao } from '../../contrato';

export const DATA_HOJE_PREVIA = '2026-10-14';
export const MES_ATUAL_PREVIA = '2026-10';
export const MES_ANTERIOR_PREVIA = '2026-09';
export const HORARIO_SINCRONIZACAO_PREVIA = '06:12';

export const SINCRONIZADO_HOJE_TEXTO = `Sincronizado hoje, ${HORARIO_SINCRONIZACAO_PREVIA}`;
export const ATUALIZADA_HOJE_TEXTO = `Atualizada hoje, ${HORARIO_SINCRONIZACAO_PREVIA}`;
export const CONEXAO_ATUALIZADA_HOJE_TEXTO = `Ativa, atualizada hoje ${HORARIO_SINCRONIZACAO_PREVIA}`;

export const CONTAS_DADOS_PREVIA = {
  santander: {
    id: 'santander',
    nomeFiltro: 'Santander',
    nomeCurto: 'Santander',
    nomeCompleto: 'Santander, conta corrente',
    tipoPainel: 'Conta corrente',
    saldoCentavos: 128407,
    saldoSetembroCentavos: 98045,
    estadoSelo: 'confere' as EstadoSelo,
    entraNoPatrimonio: true,
  },
  nubankConta: {
    id: 'nubank-conta',
    nomeFiltro: 'Nubank conta',
    nomeCurto: 'Nubank',
    nomeCompleto: 'Nubank, conta',
    tipoPainel: 'Conta',
    saldoCentavos: 201633,
    saldoSetembroCentavos: 295453,
    estadoSelo: 'verificar' as EstadoSelo,
    entraNoPatrimonio: true,
    divergencia: {
      valorCentavos: 2390,
      desdeData: '2026-10-09',
    },
  },
  nubankCartao: {
    id: 'nubank-cartao',
    nomeFiltro: 'Nubank cartão',
    nomeCurto: 'Nubank',
    nomeCompleto: 'Nubank, cartão',
    tipoPainel: 'Cartão, fatura aberta',
    tipoSetembro: 'Cartão, fatura fechada',
    saldoCentavos: 61230,
    saldoSetembroCentavos: 53820,
    estadoSelo: 'confere' as EstadoSelo,
    entraNoPatrimonio: false,
    dataFechamentoOutubro: '2026-10-20',
    dataFechamentoSetembro: '2026-09-20',
  },
  caju: {
    id: 'caju',
    nomeFiltro: 'Caju',
    nomeCurto: 'Caju',
    nomeCompleto: 'Caju, benefício alimentação',
    tipoPainel: 'Benefício',
    saldoCentavos: 43810,
    saldoSetembroCentavos: 56040,
    estadoSelo: 'confere' as EstadoSelo,
    entraNoPatrimonio: false,
    coberturaInicioData: '2026-10-06',
    ultimoPrintData: '2026-10-12',
    proximoPrintData: '2026-10-19',
  },
} as const;

export const CAIXINHAS_DADOS_PREVIA = [
  {
    id: 'reserva',
    nome: 'Reserva de emergência',
    detalhe: 'Caixinha do Nubank, lida como CDB, atualizada hoje',
    valorCentavos: 235000,
  },
  {
    id: 'viagem',
    nome: 'Viagem',
    detalhe: 'Caixinha do Nubank, lida como CDB, atualizada hoje',
    valorCentavos: 162000,
  },
  {
    id: 'notebook',
    nome: 'Notebook',
    detalhe: 'Caixinha do Nubank, lida como CDB, atualizada hoje',
    valorCentavos: 78000,
  },
] as const;

export const CONEXOES_DADOS_PREVIA = {
  totalSlotsPluggy: 5,
  lista: [
    { id: 'santander', instituicao: 'Santander', expirada: false },
    { id: 'nubank', instituicao: 'Nubank', expirada: false },
  ],
  notaConexoes: 'Se o banco pedir uma nova autorização, o botão Reconectar leva ao MeuPluggy.',
  backup: {
    ultimoDumpData: '2026-09-18',
    proximoDumpData: '2026-10-18',
  },
} as const;

export interface LancamentoDadoPrevia {
  id: string;
  data: string;
  descricao: string;
  categoria: string;
  conta: string;
  valorCentavos: number;
  tipo: TipoMovimentacao;
  badge?: string;
  noPainel?: boolean;
}

export const LANCAMENTO_PADARIA_PREVIA: LancamentoDadoPrevia = {
  id: 'tx-3',
  data: '2026-10-12',
  descricao: 'Padaria Pão Quente',
  categoria: 'Alimentação fora',
  conta: CONTAS_DADOS_PREVIA.caju.nomeFiltro,
  valorCentavos: -1280,
  tipo: 'despesa',
  noPainel: true,
};

export const LANCAMENTO_RESTAURANTE_PREVIA: LancamentoDadoPrevia = {
  id: 'tx-4',
  data: '2026-10-12',
  descricao: 'Restaurante Central',
  categoria: 'Alimentação fora',
  conta: CONTAS_DADOS_PREVIA.caju.nomeFiltro,
  valorCentavos: -3150,
  tipo: 'despesa',
};

export const LANCAMENTOS_OUTUBRO_DADOS: readonly LancamentoDadoPrevia[] = [
  {
    id: 'tx-1',
    data: '2026-10-13',
    descricao: 'Zaffari Supermercados',
    categoria: 'Mercado',
    conta: CONTAS_DADOS_PREVIA.nubankCartao.nomeFiltro,
    valorCentavos: -18742,
    tipo: 'despesa',
    badge: 'Na fatura aberta',
    noPainel: true,
  },
  {
    id: 'tx-2',
    data: '2026-10-13',
    descricao: 'Uber',
    categoria: 'Transporte',
    conta: CONTAS_DADOS_PREVIA.nubankCartao.nomeFiltro,
    valorCentavos: -2490,
    tipo: 'despesa',
    badge: 'Na fatura aberta',
    noPainel: true,
  },
  LANCAMENTO_PADARIA_PREVIA,
  LANCAMENTO_RESTAURANTE_PREVIA,
  {
    id: 'tx-5',
    data: '2026-10-11',
    descricao: 'Para a caixinha Viagem',
    categoria: 'Guardado',
    conta: CONTAS_DADOS_PREVIA.nubankConta.nomeFiltro,
    valorCentavos: -40000,
    tipo: 'fora_dos_gastos',
    badge: 'Guardado, fora dos gastos',
    noPainel: true,
  },
  {
    id: 'tx-6',
    data: '2026-10-10',
    descricao: 'Spotify',
    categoria: 'Assinaturas',
    conta: CONTAS_DADOS_PREVIA.santander.nomeFiltro,
    valorCentavos: -2190,
    tipo: 'despesa',
    noPainel: true,
  },
  {
    id: 'tx-7',
    data: '2026-10-09',
    descricao: 'Fone Bluetooth',
    categoria: 'Outros',
    conta: CONTAS_DADOS_PREVIA.nubankCartao.nomeFiltro,
    valorCentavos: -5990,
    tipo: 'despesa',
    badge: 'Parcela 1 de 3',
  },
  {
    id: 'tx-8',
    data: '2026-10-08',
    descricao: 'Cinemark',
    categoria: 'Lazer',
    conta: CONTAS_DADOS_PREVIA.nubankCartao.nomeFiltro,
    valorCentavos: -7490,
    tipo: 'despesa',
    badge: 'Na fatura aberta',
    noPainel: true,
  },
  {
    id: 'tx-9',
    data: '2026-10-05',
    descricao: 'Pix recebido',
    categoria: 'Receita',
    conta: CONTAS_DADOS_PREVIA.santander.nomeFiltro,
    valorCentavos: 320000,
    tipo: 'receita',
  },
  {
    id: 'tx-10',
    data: '2026-10-03',
    descricao: 'Pagamento da fatura de setembro',
    categoria: 'Fatura',
    conta: CONTAS_DADOS_PREVIA.nubankConta.nomeFiltro,
    valorCentavos: -CONTAS_DADOS_PREVIA.nubankCartao.saldoSetembroCentavos,
    tipo: 'fora_dos_gastos',
    badge: 'Pagamento de fatura, fora dos gastos',
  },
];

export const LANCAMENTOS_SETEMBRO_DADOS: readonly LancamentoDadoPrevia[] = [
  {
    id: 'tx-set-1',
    data: '2026-09-28',
    descricao: 'Zaffari Supermercados',
    categoria: 'Mercado',
    conta: CONTAS_DADOS_PREVIA.nubankCartao.nomeFiltro,
    valorCentavos: -21450,
    tipo: 'despesa',
    noPainel: true,
  },
  {
    id: 'tx-set-2',
    data: '2026-09-25',
    descricao: 'Restaurante Central',
    categoria: 'Alimentação fora',
    conta: CONTAS_DADOS_PREVIA.caju.nomeFiltro,
    valorCentavos: -3890,
    tipo: 'despesa',
    noPainel: true,
  },
  {
    id: 'tx-set-3',
    data: '2026-09-20',
    descricao: 'Para a caixinha Reserva',
    categoria: 'Guardado',
    conta: CONTAS_DADOS_PREVIA.nubankConta.nomeFiltro,
    valorCentavos: -35000,
    tipo: 'fora_dos_gastos',
    badge: 'Guardado, fora dos gastos',
    noPainel: true,
  },
  {
    id: 'tx-set-4',
    data: '2026-09-10',
    descricao: 'Spotify',
    categoria: 'Assinaturas',
    conta: CONTAS_DADOS_PREVIA.santander.nomeFiltro,
    valorCentavos: -2190,
    tipo: 'despesa',
    noPainel: true,
  },
  {
    id: 'tx-set-5',
    data: '2026-09-05',
    descricao: 'Pix recebido',
    categoria: 'Receita',
    conta: CONTAS_DADOS_PREVIA.santander.nomeFiltro,
    valorCentavos: 320000,
    tipo: 'receita',
  },
];

export const PRINT_CAJU_DADOS_PREVIA = {
  linhasAnterioresDuplicadas: [
    {
      id: 'caju-6',
      data: '2026-10-08',
      descricao: 'Restaurante Central',
      valorCentavos: -2800,
    },
    {
      id: 'caju-7',
      data: '2026-10-07',
      descricao: 'Mercado Dia a Dia',
      valorCentavos: -3590,
    },
  ],
  linhasNovasExtra: [
    {
      id: 'caju-3',
      data: '2026-10-11',
      descricao: 'Mercado Dia a Dia',
      valorCentavos: -4620,
    },
    {
      id: 'caju-4',
      data: '2026-10-10',
      descricao: 'Lanchonete do Zé',
      valorCentavos: -1900,
    },
    {
      id: 'caju-5',
      data: '2026-10-09',
      descricao: 'Padaria Pão Quente',
      valorCentavos: -1280,
    },
  ],
  valorDestaqueErroCentavos: 3050,
} as const;

// Resumos prontos da prévia. DADO DE PREVIA, NAO CONTA: cada total abaixo é um número fictício escrito
// à mão (ADR-0028: a interface nunca calcula regra financeira; no app real vêm do servidor).
export const TOTAIS_CONTAS_PREVIA = {
  totalContasCentavos: 330040,
  totalCaixinhasCentavos: 475000,
  patrimonioCentavos: 805040,
  percentualContas: 41,
  percentualCaixinhas: 59,
} as const;

export const PAINEL_OUTUBRO_DADOS = {
  sobrouCentavos: 132548,
  entrouCentavos: 320000,
  saiuCentavos: -187452,
  guardadoCentavos: 40000,
  maiorGasto: { dia: 7, valorCentavos: 41200 },
  categorias: [
    { nome: 'Mercado', percentualLargura: 100.0, valorCentavos: 61240 },
    { nome: 'Alimentação fora', percentualLargura: 65.5, valorCentavos: 40115 },
    { nome: 'Lazer', percentualLargura: 40.4, valorCentavos: 24727 },
    { nome: 'Transporte', percentualLargura: 38.9, valorCentavos: 23800 },
    { nome: 'Assinaturas', percentualLargura: 31.0, valorCentavos: 18970 },
    { nome: 'Outros', percentualLargura: 30.4, valorCentavos: 18600 },
  ],
} as const;

export const PAINEL_SETEMBRO_DADOS = {
  sobrouCentavos: 118030,
  entrouCentavos: 320000,
  saiuCentavos: -201970,
  guardadoCentavos: 35000,
  maiorGasto: { dia: 18, valorCentavos: 38900 },
  categorias: [
    { nome: 'Mercado', percentualLargura: 100.0, valorCentavos: 68520 },
    { nome: 'Alimentação fora', percentualLargura: 64.6, valorCentavos: 44250 },
    { nome: 'Lazer', percentualLargura: 45.2, valorCentavos: 31000 },
    { nome: 'Transporte', percentualLargura: 38.5, valorCentavos: 26400 },
    { nome: 'Assinaturas', percentualLargura: 27.7, valorCentavos: 18970 },
    { nome: 'Outros', percentualLargura: 18.7, valorCentavos: 12830 },
  ],
  notaFechadoContas: 'Fechado em 30 set',
  notaPrintCaju: 'Print de 30 set',
} as const;

// Conferência do print do Caju: números prontos, a revisão não executa a conta (ADR-0028).
export const CONFERENCIA_PRINT_DADOS = {
  totalNovasCentavos: 12230,
  saldoConfereCentavos: CONTAS_DADOS_PREVIA.caju.saldoCentavos,
  saldoErroCentavos: 43910,
  diferencaErroCentavos: 100,
} as const;

// "Gastos neste filtro" já pronto por mês, sem busca e com no máximo um filtro (conta ou categoria).
// Chaves: mês, depois conta ou categoria. Dado de prévia, não conta.
export const FILTRO_TODAS_PREVIA = 'Todas';
export const GASTOS_FILTRO_DADOS: Readonly<
  Record<
    string,
    { conta: Readonly<Record<string, number>>; categoria: Readonly<Record<string, number>> }
  >
> = {
  [MES_ATUAL_PREVIA]: {
    conta: {
      [FILTRO_TODAS_PREVIA]: -41332,
      'Nubank conta': 0,
      'Nubank cartão': -34712,
      Santander: -2190,
      Caju: -4430,
    },
    categoria: {
      Mercado: -18742,
      'Alimentação fora': -4430,
      Transporte: -2490,
      Assinaturas: -2190,
      Lazer: -7490,
      Outros: -5990,
      Receita: 0,
      Guardado: 0,
      Fatura: 0,
    },
  },
  [MES_ANTERIOR_PREVIA]: {
    conta: {
      [FILTRO_TODAS_PREVIA]: -27530,
      'Nubank conta': 0,
      'Nubank cartão': -21450,
      Santander: -2190,
      Caju: -3890,
    },
    categoria: {
      Mercado: -21450,
      'Alimentação fora': -3890,
      Transporte: 0,
      Assinaturas: -2190,
      Lazer: 0,
      Outros: 0,
      Receita: 0,
      Guardado: 0,
      Fatura: 0,
    },
  },
};
