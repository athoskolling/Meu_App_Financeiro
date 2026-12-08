import type {
  CategoriaGastoVM,
  DiaGastoVM,
  MovimentacaoRecenteVM,
  ResumoPainelVM,
} from '../../contrato';
import {
  ATUALIZADA_HOJE_TEXTO,
  CONTAS_DADOS_PREVIA,
  DATA_HOJE_PREVIA,
  LANCAMENTOS_OUTUBRO_DADOS,
  LANCAMENTOS_SETEMBRO_DADOS,
  MES_ANTERIOR_PREVIA,
  MES_ATUAL_PREVIA,
  type LancamentoDadoPrevia,
} from './dados';
import {
  diaDaDataPrevia,
  diasNoMesPrevia,
  formatarDataCurtaPrevia,
  formatarMesTituloPrevia,
  formatarMoedaPrevia,
  nomeMesMinusculoPrevia,
  somarCentavos,
} from './formatar';
import { ROTAS_PREVIA } from './rotas';

const { santander, nubankConta, nubankCartao, caju } = CONTAS_DADOS_PREVIA;
const DIA_HOJE = diaDaDataPrevia(DATA_HOJE_PREVIA);

const ALTURAS_OUTUBRO: readonly number[] = [
  32, 3, 67, 17, 8, 51, 112, 20, 3, 38, 27, 3, 82, 55, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3,
  3, 3,
];
const ROTULOS_OUTUBRO = new Map<number, string>([
  [1, '1'],
  [7, '7'],
  [DIA_HOJE, 'hoje'],
  [21, '21'],
  [28, '28'],
]);

const ALTURAS_SETEMBRO: readonly number[] = [
  26, 14, 3, 42, 18, 54, 22, 3, 36, 12, 48, 61, 19, 3, 28, 40, 15, 112, 34, 3, 45, 18, 3, 52, 24,
  39, 16, 64, 22, 10,
];
const ROTULOS_SETEMBRO = new Map<number, string>([
  [1, '1'],
  [7, '7'],
  [14, '14'],
  [21, '21'],
  [28, '28'],
]);

function montarDiasGasto(
  alturas: readonly number[],
  rotulos: ReadonlyMap<number, string>,
  diaHoje?: number,
): DiaGastoVM[] {
  return alturas.map((alturaPx, indice) => {
    const dia = indice + 1;
    const estado: DiaGastoVM['estado'] =
      diaHoje === undefined
        ? 'passado'
        : dia < diaHoje
          ? 'passado'
          : dia === diaHoje
            ? 'hoje'
            : 'futuro';
    const rotuloEixo = rotulos.get(dia);
    return rotuloEixo === undefined
      ? { dia, alturaPx, estado }
      : { dia, alturaPx, estado, rotuloEixo };
  });
}

function montarCategorias(
  itens: readonly { nome: string; percentualLargura: number; valorCentavos: number }[],
): CategoriaGastoVM[] {
  return itens.map((c) => ({
    nome: c.nome,
    percentualLargura: c.percentualLargura,
    valorFormatado: formatarMoedaPrevia(c.valorCentavos),
  }));
}

function paraMovimentacaoPainel(lancamento: LancamentoDadoPrevia): MovimentacaoRecenteVM {
  const metadados =
    lancamento.tipo === 'fora_dos_gastos'
      ? lancamento.conta
      : `${lancamento.categoria} · ${lancamento.conta}`;
  return {
    id: lancamento.id,
    dataCurta: formatarDataCurtaPrevia(lancamento.data),
    descricao: lancamento.descricao,
    metadados,
    valorFormatado: formatarMoedaPrevia(lancamento.valorCentavos, { comSinal: true }),
    tipo: lancamento.tipo,
    ...(lancamento.tipo === 'fora_dos_gastos' && lancamento.badge
      ? { badge: lancamento.badge }
      : {}),
  };
}

function somarEntradasMes(lancamentos: readonly LancamentoDadoPrevia[]): number {
  return somarCentavos(lancamentos.filter((l) => l.tipo === 'receita').map((l) => l.valorCentavos));
}

function somarGuardadoMes(lancamentos: readonly LancamentoDadoPrevia[]): number {
  return -somarCentavos(
    lancamentos.filter((l) => l.categoria === 'Guardado').map((l) => l.valorCentavos),
  );
}

// Totais mensais da prévia (ADR-0028: painel mostra o resumo mensal pré-definido).
const CATEGORIAS_OUTUBRO_DADOS = [
  { nome: 'Mercado', percentualLargura: 100.0, valorCentavos: 61240 },
  { nome: 'Alimentação fora', percentualLargura: 65.5, valorCentavos: 40115 },
  { nome: 'Lazer', percentualLargura: 40.4, valorCentavos: 24727 },
  { nome: 'Transporte', percentualLargura: 38.9, valorCentavos: 23800 },
  { nome: 'Assinaturas', percentualLargura: 31.0, valorCentavos: 18970 },
  { nome: 'Outros', percentualLargura: 30.4, valorCentavos: 18600 },
] as const;

const ENTROU_OUTUBRO_CENTAVOS = somarEntradasMes(LANCAMENTOS_OUTUBRO_DADOS);
const SAIU_OUTUBRO_CENTAVOS = -somarCentavos(CATEGORIAS_OUTUBRO_DADOS.map((c) => c.valorCentavos));
const SOBROU_OUTUBRO_CENTAVOS = somarCentavos([ENTROU_OUTUBRO_CENTAVOS, SAIU_OUTUBRO_CENTAVOS]);
const GUARDADO_OUTUBRO_CENTAVOS = somarGuardadoMes(LANCAMENTOS_OUTUBRO_DADOS);
const MAIOR_GASTO_OUTUBRO = { dia: 7, valorCentavos: 41200 };
const DIAS_OUTUBRO = diasNoMesPrevia(MES_ATUAL_PREVIA);

export const PAINEL_PREVIA: ResumoPainelVM = {
  mesTitulo: formatarMesTituloPrevia(MES_ATUAL_PREVIA),
  subtitulo: `Dia ${DIA_HOJE} de ${DIAS_OUTUBRO}. Valores de todas as contas, já conferidos.`,
  podeVoltarMes: true,
  podeAvancarMes: false,
  hrefMesAnterior: ROTAS_PREVIA.painel(MES_ANTERIOR_PREVIA),
  sobrouFormatado: formatarMoedaPrevia(SOBROU_OUTUBRO_CENTAVOS),
  entrouFormatado: formatarMoedaPrevia(ENTROU_OUTUBRO_CENTAVOS, { comSinal: true }),
  saiuFormatado: formatarMoedaPrevia(SAIU_OUTUBRO_CENTAVOS, { comSinal: true }),
  notaCaixinhas: `Você guardou ${formatarMoedaPrevia(GUARDADO_OUTUBRO_CENTAVOS)} em caixinhas neste mês. Esse valor não entra nos gastos.`,
  hrefCaixinhas: ROTAS_PREVIA.contas(),
  maiorGastoTexto: `Maior gasto: dia ${MAIOR_GASTO_OUTUBRO.dia}, ${formatarMoedaPrevia(MAIOR_GASTO_OUTUBRO.valorCentavos)}`,
  descricaoGraficoDiario: `Gasto por dia em ${nomeMesMinusculoPrevia(MES_ATUAL_PREVIA)}. O maior gasto foi no dia ${MAIOR_GASTO_OUTUBRO.dia}, ${formatarMoedaPrevia(MAIOR_GASTO_OUTUBRO.valorCentavos)}. Os dias ${DIA_HOJE + 1} a ${DIAS_OUTUBRO} ainda não aconteceram.`,
  diasGasto: montarDiasGasto(ALTURAS_OUTUBRO, ROTULOS_OUTUBRO, DIA_HOJE),
  categorias: montarCategorias(CATEGORIAS_OUTUBRO_DADOS),
  ultimasMovimentacoes: LANCAMENTOS_OUTUBRO_DADOS.filter((l) => l.noPainel).map(
    paraMovimentacaoPainel,
  ),
  contasConferidas: [
    {
      id: santander.id,
      nome: santander.nomeCurto,
      tipo: santander.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(santander.saldoCentavos),
      estadoSelo: santander.estadoSelo,
      nota: ATUALIZADA_HOJE_TEXTO,
    },
    {
      id: nubankConta.id,
      nome: nubankConta.nomeCurto,
      tipo: nubankConta.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(nubankConta.saldoCentavos),
      estadoSelo: nubankConta.estadoSelo,
      nota: `Diferença de ${formatarMoedaPrevia(nubankConta.divergencia.valorCentavos)}: dados possivelmente incompletos`,
    },
    {
      id: nubankCartao.id,
      nome: nubankCartao.nomeCurto,
      tipo: nubankCartao.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(nubankCartao.saldoCentavos),
      estadoSelo: nubankCartao.estadoSelo,
      nota: `Fecha em ${formatarDataCurtaPrevia(nubankCartao.dataFechamentoOutubro)}`,
    },
    {
      id: caju.id,
      nome: caju.nomeCurto,
      tipo: caju.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(caju.saldoCentavos),
      estadoSelo: caju.estadoSelo,
      nota: `Último print em ${formatarDataCurtaPrevia(caju.ultimoPrintData)}`,
    },
  ],
  pendencias: [
    {
      id: 'pend-nubank',
      destaque: 'aviso',
      mensagem: `${nubankConta.nomeFiltro}: diferença de ${formatarMoedaPrevia(nubankConta.divergencia.valorCentavos)} desde ${formatarDataCurtaPrevia(nubankConta.divergencia.desdeData)}.`,
      rotuloLink: 'Ver lançamentos do período',
      href: ROTAS_PREVIA.transacoes({ conta: nubankConta.nomeFiltro }),
    },
    {
      id: 'pend-caju',
      destaque: 'neutro',
      mensagem: `Envie o próximo print do ${caju.nomeCurto} até ${formatarDataCurtaPrevia(caju.proximoPrintData)}.`,
      rotuloLink: 'Enviar print',
      href: ROTAS_PREVIA.importar(),
    },
  ],
};

const CATEGORIAS_SETEMBRO_DADOS = [
  { nome: 'Mercado', percentualLargura: 100.0, valorCentavos: 68520 },
  { nome: 'Alimentação fora', percentualLargura: 64.6, valorCentavos: 44250 },
  { nome: 'Lazer', percentualLargura: 45.2, valorCentavos: 31000 },
  { nome: 'Transporte', percentualLargura: 38.5, valorCentavos: 26400 },
  { nome: 'Assinaturas', percentualLargura: 27.7, valorCentavos: 18970 },
  { nome: 'Outros', percentualLargura: 18.7, valorCentavos: 12830 },
] as const;

const ENTROU_SETEMBRO_CENTAVOS = somarEntradasMes(LANCAMENTOS_SETEMBRO_DADOS);
const SAIU_SETEMBRO_CENTAVOS = -somarCentavos(
  CATEGORIAS_SETEMBRO_DADOS.map((c) => c.valorCentavos),
);
const SOBROU_SETEMBRO_CENTAVOS = somarCentavos([ENTROU_SETEMBRO_CENTAVOS, SAIU_SETEMBRO_CENTAVOS]);
const GUARDADO_SETEMBRO_CENTAVOS = somarGuardadoMes(LANCAMENTOS_SETEMBRO_DADOS);
const MAIOR_GASTO_SETEMBRO = { dia: 18, valorCentavos: 38900 };
const DIAS_SETEMBRO = diasNoMesPrevia(MES_ANTERIOR_PREVIA);

const PAINEL_SETEMBRO_PREVIA: ResumoPainelVM = {
  mesTitulo: formatarMesTituloPrevia(MES_ANTERIOR_PREVIA),
  subtitulo: `Mês fechado (${DIAS_SETEMBRO} dias). Valores de todas as contas, já conferidos.`,
  podeVoltarMes: false,
  podeAvancarMes: true,
  hrefMesSeguinte: ROTAS_PREVIA.painel(MES_ATUAL_PREVIA),
  sobrouFormatado: formatarMoedaPrevia(SOBROU_SETEMBRO_CENTAVOS),
  entrouFormatado: formatarMoedaPrevia(ENTROU_SETEMBRO_CENTAVOS, { comSinal: true }),
  saiuFormatado: formatarMoedaPrevia(SAIU_SETEMBRO_CENTAVOS, { comSinal: true }),
  notaCaixinhas: `Você guardou ${formatarMoedaPrevia(GUARDADO_SETEMBRO_CENTAVOS)} em caixinhas neste mês. Esse valor não entra nos gastos.`,
  hrefCaixinhas: ROTAS_PREVIA.contas(),
  maiorGastoTexto: `Maior gasto: dia ${MAIOR_GASTO_SETEMBRO.dia}, ${formatarMoedaPrevia(MAIOR_GASTO_SETEMBRO.valorCentavos)}`,
  descricaoGraficoDiario: `Gasto por dia em ${nomeMesMinusculoPrevia(MES_ANTERIOR_PREVIA)}. O maior gasto foi no dia ${MAIOR_GASTO_SETEMBRO.dia}, ${formatarMoedaPrevia(MAIOR_GASTO_SETEMBRO.valorCentavos)}. Todos os ${DIAS_SETEMBRO} dias fechados.`,
  diasGasto: montarDiasGasto(ALTURAS_SETEMBRO, ROTULOS_SETEMBRO),
  categorias: montarCategorias(CATEGORIAS_SETEMBRO_DADOS),
  ultimasMovimentacoes: LANCAMENTOS_SETEMBRO_DADOS.filter((l) => l.noPainel).map(
    paraMovimentacaoPainel,
  ),
  contasConferidas: [
    {
      id: santander.id,
      nome: santander.nomeCurto,
      tipo: santander.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(santander.saldoSetembroCentavos),
      estadoSelo: 'confere',
      nota: 'Fechado em 30 set',
    },
    {
      id: nubankConta.id,
      nome: nubankConta.nomeCurto,
      tipo: nubankConta.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(nubankConta.saldoSetembroCentavos),
      estadoSelo: 'confere',
      nota: 'Fechado em 30 set',
    },
    {
      id: nubankCartao.id,
      nome: nubankCartao.nomeCurto,
      tipo: nubankCartao.tipoSetembro,
      saldoFormatado: formatarMoedaPrevia(nubankCartao.saldoSetembroCentavos),
      estadoSelo: 'confere',
      nota: `Fechou em ${formatarDataCurtaPrevia(nubankCartao.dataFechamentoSetembro)}`,
    },
    {
      id: caju.id,
      nome: caju.nomeCurto,
      tipo: caju.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(caju.saldoSetembroCentavos),
      estadoSelo: 'confere',
      nota: 'Print de 30 set',
    },
  ],
  pendencias: [],
};

const PAINEIS_POR_MES = new Map<string, ResumoPainelVM>([
  [MES_ATUAL_PREVIA, PAINEL_PREVIA],
  [MES_ANTERIOR_PREVIA, PAINEL_SETEMBRO_PREVIA],
]);

export function obterPainelPrevia(mes?: string): ResumoPainelVM {
  return (mes ? PAINEIS_POR_MES.get(mes) : undefined) ?? PAINEL_PREVIA;
}
