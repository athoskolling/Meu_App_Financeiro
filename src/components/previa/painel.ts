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
  PAINEL_OUTUBRO_DADOS,
  PAINEL_SETEMBRO_DADOS,
  type LancamentoDadoPrevia,
} from './dados';
import {
  diaDaDataPrevia,
  diasNoMesPrevia,
  formatarDataCurtaPrevia,
  formatarMesTituloPrevia,
  formatarMoedaPrevia,
  nomeMesMinusculoPrevia,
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

// Totais mensais da prévia: textos e centavos prontos em dados.ts (ADR-0028, nada é somado aqui).
const OUTUBRO = PAINEL_OUTUBRO_DADOS;
const DIAS_OUTUBRO = diasNoMesPrevia(MES_ATUAL_PREVIA);

export const PAINEL_PREVIA: ResumoPainelVM = {
  mesTitulo: formatarMesTituloPrevia(MES_ATUAL_PREVIA),
  subtitulo: `Dia ${DIA_HOJE} de ${DIAS_OUTUBRO}. Valores de todas as contas, já conferidos.`,
  podeVoltarMes: true,
  podeAvancarMes: false,
  hrefMesAnterior: ROTAS_PREVIA.painel(MES_ANTERIOR_PREVIA),
  sobrouFormatado: formatarMoedaPrevia(OUTUBRO.sobrouCentavos),
  entrouFormatado: formatarMoedaPrevia(OUTUBRO.entrouCentavos, { comSinal: true }),
  saiuFormatado: formatarMoedaPrevia(OUTUBRO.saiuCentavos, { comSinal: true }),
  notaCaixinhas: `Você guardou ${formatarMoedaPrevia(OUTUBRO.guardadoCentavos)} em caixinhas neste mês. Esse valor não entra nos gastos.`,
  hrefCaixinhas: ROTAS_PREVIA.contas(),
  maiorGastoTexto: `Maior gasto: dia ${OUTUBRO.maiorGasto.dia}, ${formatarMoedaPrevia(OUTUBRO.maiorGasto.valorCentavos)}`,
  descricaoGraficoDiario: `Gasto por dia em ${nomeMesMinusculoPrevia(MES_ATUAL_PREVIA)}. O maior gasto foi no dia ${OUTUBRO.maiorGasto.dia}, ${formatarMoedaPrevia(OUTUBRO.maiorGasto.valorCentavos)}. Os dias ${DIA_HOJE + 1} a ${DIAS_OUTUBRO} ainda não aconteceram.`,
  diasGasto: montarDiasGasto(ALTURAS_OUTUBRO, ROTULOS_OUTUBRO, DIA_HOJE),
  categorias: montarCategorias(OUTUBRO.categorias),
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

const SETEMBRO = PAINEL_SETEMBRO_DADOS;
const DIAS_SETEMBRO = diasNoMesPrevia(MES_ANTERIOR_PREVIA);

const PAINEL_SETEMBRO_PREVIA: ResumoPainelVM = {
  mesTitulo: formatarMesTituloPrevia(MES_ANTERIOR_PREVIA),
  subtitulo: `Mês fechado (${DIAS_SETEMBRO} dias). Valores de todas as contas, já conferidos.`,
  podeVoltarMes: false,
  podeAvancarMes: true,
  hrefMesSeguinte: ROTAS_PREVIA.painel(MES_ATUAL_PREVIA),
  sobrouFormatado: formatarMoedaPrevia(SETEMBRO.sobrouCentavos),
  entrouFormatado: formatarMoedaPrevia(SETEMBRO.entrouCentavos, { comSinal: true }),
  saiuFormatado: formatarMoedaPrevia(SETEMBRO.saiuCentavos, { comSinal: true }),
  notaCaixinhas: `Você guardou ${formatarMoedaPrevia(SETEMBRO.guardadoCentavos)} em caixinhas neste mês. Esse valor não entra nos gastos.`,
  hrefCaixinhas: ROTAS_PREVIA.contas(),
  maiorGastoTexto: `Maior gasto: dia ${SETEMBRO.maiorGasto.dia}, ${formatarMoedaPrevia(SETEMBRO.maiorGasto.valorCentavos)}`,
  descricaoGraficoDiario: `Gasto por dia em ${nomeMesMinusculoPrevia(MES_ANTERIOR_PREVIA)}. O maior gasto foi no dia ${SETEMBRO.maiorGasto.dia}, ${formatarMoedaPrevia(SETEMBRO.maiorGasto.valorCentavos)}. Todos os ${DIAS_SETEMBRO} dias fechados.`,
  diasGasto: montarDiasGasto(ALTURAS_SETEMBRO, ROTULOS_SETEMBRO),
  categorias: montarCategorias(SETEMBRO.categorias),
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
      nota: SETEMBRO.notaFechadoContas,
    },
    {
      id: nubankConta.id,
      nome: nubankConta.nomeCurto,
      tipo: nubankConta.tipoPainel,
      saldoFormatado: formatarMoedaPrevia(nubankConta.saldoSetembroCentavos),
      estadoSelo: 'confere',
      nota: SETEMBRO.notaFechadoContas,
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
      nota: SETEMBRO.notaPrintCaju,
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
