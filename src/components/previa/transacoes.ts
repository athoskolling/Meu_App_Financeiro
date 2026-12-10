import type { AlertaDivergenciaVM, LinhaTransacaoVM, TransacoesVM } from '../../contrato';
import {
  CONTAS_DADOS_PREVIA,
  GASTOS_FILTRO_DADOS,
  LANCAMENTOS_OUTUBRO_DADOS,
  LANCAMENTOS_SETEMBRO_DADOS,
  MES_ANTERIOR_PREVIA,
  MES_ATUAL_PREVIA,
  type LancamentoDadoPrevia,
} from './dados';
import { formatarDataCurtaPrevia, formatarMesTituloPrevia, formatarMoedaPrevia } from './formatar';
import { ROTAS_PREVIA } from './rotas';

const TODAS = 'Todas';
const TOTAL_NO_SERVIDOR = 'Prévia (total no servidor)';

const { santander, nubankConta, nubankCartao, caju } = CONTAS_DADOS_PREVIA;

export const OPCOES_CONTA_PREVIA = [
  TODAS,
  santander.nomeFiltro,
  nubankConta.nomeFiltro,
  nubankCartao.nomeFiltro,
  caju.nomeFiltro,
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

const CONTAS_VALIDAS: ReadonlySet<string> = new Set(OPCOES_CONTA_PREVIA);
const CATEGORIAS_VALIDAS: ReadonlySet<string> = new Set(OPCOES_CATEGORIA_PREVIA);

const ALERTA_DIVERGENCIA_PREVIA: AlertaDivergenciaVM = {
  mensagem: `${nubankConta.nomeFiltro}: a soma dos lançamentos está ${formatarMoedaPrevia(nubankConta.divergencia.valorCentavos)} diferente do saldo do banco. O banco pode não ter enviado tudo.`,
  rotuloAcao: `Filtrar ${nubankConta.nomeFiltro}`,
  hrefAcao: ROTAS_PREVIA.transacoes({ conta: nubankConta.nomeFiltro }),
};

function paraLinhaTransacao(lancamento: LancamentoDadoPrevia): LinhaTransacaoVM {
  return {
    id: lancamento.id,
    dataCurta: formatarDataCurtaPrevia(lancamento.data),
    descricao: lancamento.descricao,
    categoria: lancamento.categoria,
    conta: lancamento.conta,
    valorFormatado: formatarMoedaPrevia(lancamento.valorCentavos, { comSinal: true }),
    tipo: lancamento.tipo,
    ...(lancamento.badge ? { badge: lancamento.badge } : {}),
  };
}

interface CenarioMesTransacoes {
  mes: string;
  mesTitulo: string;
  alertaDivergencia?: AlertaDivergenciaVM;
  linhas: readonly LinhaTransacaoVM[];
  rotuloMesAnterior: string;
  hrefMesAnterior?: string;
  hrefMesSeguinte?: string;
}

const CENARIO_OUTUBRO: CenarioMesTransacoes = {
  mes: MES_ATUAL_PREVIA,
  mesTitulo: formatarMesTituloPrevia(MES_ATUAL_PREVIA),
  alertaDivergencia: ALERTA_DIVERGENCIA_PREVIA,
  linhas: LANCAMENTOS_OUTUBRO_DADOS.map(paraLinhaTransacao),
  rotuloMesAnterior: 'Carregar lançamentos de setembro',
  hrefMesAnterior: ROTAS_PREVIA.transacoes({ mes: MES_ANTERIOR_PREVIA }),
};

const CENARIO_SETEMBRO: CenarioMesTransacoes = {
  mes: MES_ANTERIOR_PREVIA,
  mesTitulo: formatarMesTituloPrevia(MES_ANTERIOR_PREVIA),
  linhas: LANCAMENTOS_SETEMBRO_DADOS.map(paraLinhaTransacao),
  rotuloMesAnterior: '',
  hrefMesSeguinte: ROTAS_PREVIA.transacoes({ mes: MES_ATUAL_PREVIA }),
};

const CENARIOS_POR_MES = new Map<string, CenarioMesTransacoes>([
  [MES_ATUAL_PREVIA, CENARIO_OUTUBRO],
  [MES_ANTERIOR_PREVIA, CENARIO_SETEMBRO],
]);

function resolverGastosFiltroTexto(
  cenario: CenarioMesTransacoes,
  conta: string,
  categoria: string,
  busca: string,
  totalLinhas: number,
): string {
  if (totalLinhas === 0) {
    return formatarMoedaPrevia(0);
  }
  if (!busca && (categoria === TODAS || conta === TODAS)) {
    const tabela = GASTOS_FILTRO_DADOS[cenario.mes];
    const gastos =
      categoria === TODAS
        ? tabela?.conta[conta]
        : conta === TODAS
          ? tabela?.categoria[categoria]
          : undefined;
    if (gastos !== undefined) return formatarMoedaPrevia(gastos, { comSinal: true });
  }
  return TOTAL_NO_SERVIDOR;
}

interface FiltrosTransacoesPrevia {
  mes?: string;
  conta?: string;
  categoria?: string;
  q?: string;
}

export function obterTransacoesPrevia(filtros: FiltrosTransacoesPrevia = {}): TransacoesVM {
  const cenario = (filtros.mes ? CENARIOS_POR_MES.get(filtros.mes) : undefined) ?? CENARIO_OUTUBRO;
  const filtroConta = filtros.conta && CONTAS_VALIDAS.has(filtros.conta) ? filtros.conta : TODAS;
  const filtroCategoria =
    filtros.categoria && CATEGORIAS_VALIDAS.has(filtros.categoria) ? filtros.categoria : TODAS;
  const filtroBusca = filtros.q ?? '';
  const termo = filtroBusca.trim().toLowerCase();

  const linhas = cenario.linhas.filter(
    (linha) =>
      (filtroConta === TODAS || linha.conta === filtroConta) &&
      (filtroCategoria === TODAS || linha.categoria === filtroCategoria) &&
      (!termo || linha.descricao.toLowerCase().includes(termo)),
  );

  const contagemTexto = linhas.length === 1 ? '1 lançamento' : `${linhas.length} lançamentos`;

  return {
    mesTitulo: cenario.mesTitulo,
    alertaDivergencia: cenario.alertaDivergencia,
    opcoesConta: [...OPCOES_CONTA_PREVIA],
    opcoesCategoria: [...OPCOES_CATEGORIA_PREVIA],
    filtroConta,
    filtroCategoria,
    filtroBusca,
    contagemTexto,
    gastosFiltroTexto: resolverGastosFiltroTexto(
      cenario,
      filtroConta,
      filtroCategoria,
      termo,
      linhas.length,
    ),
    linhas,
    rotuloMesAnterior: cenario.rotuloMesAnterior,
    hrefMesAnterior: cenario.hrefMesAnterior,
    hrefMesSeguinte: cenario.hrefMesSeguinte,
  };
}
