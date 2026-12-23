import {
  hrefTransacoes,
  type AlertaDivergenciaVM,
  type LinhaTransacaoVM,
  type OpcaoVM,
  type TransacoesVM,
} from '../../contrato';
import {
  CONTAS_DADOS_PREVIA,
  FILTRO_TODAS_PREVIA,
  GASTOS_FILTRO_DADOS,
  LANCAMENTOS_OUTUBRO_DADOS,
  LANCAMENTOS_SETEMBRO_DADOS,
  MES_ANTERIOR_PREVIA,
  MES_ATUAL_PREVIA,
  type LancamentoDadoPrevia,
} from './dados';
import {
  formatarDataCurtaPrevia,
  formatarMesTituloPrevia,
  formatarMoedaPrevia,
  semAcento,
} from './formatar';

const TODAS = FILTRO_TODAS_PREVIA;
const TOTAL_NO_SERVIDOR = 'Prévia (total no servidor)';

const { santander, nubankConta, nubankCartao, caju } = CONTAS_DADOS_PREVIA;

export const OPCOES_CONTA_PREVIA: readonly OpcaoVM[] = [
  santander,
  nubankConta,
  nubankCartao,
  caju,
].map((conta) => ({ valor: conta.id, rotulo: conta.nomeFiltro }));

const CATEGORIAS_PREVIA = [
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

export const OPCOES_CATEGORIA_PREVIA: readonly OpcaoVM[] = CATEGORIAS_PREVIA.map((nome) => ({
  valor: `cat-${nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ /g, '-')}`,
  rotulo: nome,
}));

const rotuloDaConta = (id: string): string | undefined =>
  OPCOES_CONTA_PREVIA.find((o) => o.valor === id)?.rotulo;
const rotuloDaCategoria = (id: string): string | undefined =>
  OPCOES_CATEGORIA_PREVIA.find((o) => o.valor === id)?.rotulo;

const ALERTA_DIVERGENCIA_PREVIA: AlertaDivergenciaVM = {
  mensagem: `${nubankConta.nomeFiltro}: a soma dos lançamentos está ${formatarMoedaPrevia(nubankConta.divergencia.valorCentavos)} diferente do saldo do banco. O banco pode não ter enviado tudo.`,
  rotuloAcao: `Filtrar ${nubankConta.nomeFiltro}`,
  hrefAcao: hrefTransacoes({ conta: nubankConta.id }),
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
    podeExcluir: true,
  };
}

interface CenarioMesTransacoes {
  mes: string;
  mesTitulo: string;
  alertaDivergencia?: AlertaDivergenciaVM;
  linhas: readonly LinhaTransacaoVM[];
  hrefMesAnterior?: string;
  hrefMesSeguinte?: string;
}

const CENARIO_OUTUBRO: CenarioMesTransacoes = {
  mes: MES_ATUAL_PREVIA,
  mesTitulo: formatarMesTituloPrevia(MES_ATUAL_PREVIA),
  alertaDivergencia: ALERTA_DIVERGENCIA_PREVIA,
  linhas: LANCAMENTOS_OUTUBRO_DADOS.map(paraLinhaTransacao),
  hrefMesAnterior: hrefTransacoes({ mes: MES_ANTERIOR_PREVIA }),
};

const CENARIO_SETEMBRO: CenarioMesTransacoes = {
  mes: MES_ANTERIOR_PREVIA,
  mesTitulo: formatarMesTituloPrevia(MES_ANTERIOR_PREVIA),
  linhas: LANCAMENTOS_SETEMBRO_DADOS.map(paraLinhaTransacao),
  hrefMesSeguinte: hrefTransacoes({ mes: MES_ATUAL_PREVIA }),
};

const CENARIOS_POR_MES = new Map<string, CenarioMesTransacoes>([
  [MES_ATUAL_PREVIA, CENARIO_OUTUBRO],
  [MES_ANTERIOR_PREVIA, CENARIO_SETEMBRO],
]);

/** `conta` e `categoria` chegam como rótulos; `TODAS` = sem filtro (a tabela de prévia é indexada por rótulo). */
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
  busca?: string;
}

export function obterTransacoesPrevia(filtros: FiltrosTransacoesPrevia = {}): TransacoesVM {
  const cenario = (filtros.mes ? CENARIOS_POR_MES.get(filtros.mes) : undefined) ?? CENARIO_OUTUBRO;
  const rotuloConta = filtros.conta === undefined ? undefined : rotuloDaConta(filtros.conta);
  const rotuloCategoria =
    filtros.categoria === undefined ? undefined : rotuloDaCategoria(filtros.categoria);
  const filtroConta = rotuloConta === undefined ? undefined : filtros.conta;
  const filtroCategoria = rotuloCategoria === undefined ? undefined : filtros.categoria;
  const contaTexto = rotuloConta ?? TODAS;
  const categoriaTexto = rotuloCategoria ?? TODAS;
  const filtroBusca = filtros.busca ?? '';
  const termo = semAcento(filtroBusca.trim());

  const linhas = cenario.linhas.filter(
    (linha) =>
      (contaTexto === TODAS || linha.conta === contaTexto) &&
      (categoriaTexto === TODAS || linha.categoria === categoriaTexto) &&
      (!termo || semAcento(linha.descricao).includes(termo)),
  );

  const contagemTexto = linhas.length === 1 ? '1 lançamento' : `${linhas.length} lançamentos`;

  return {
    mesTitulo: cenario.mesTitulo,
    alertaDivergencia: cenario.alertaDivergencia,
    opcoesConta: [...OPCOES_CONTA_PREVIA],
    opcoesCategoria: [...OPCOES_CATEGORIA_PREVIA],
    ...(filtroConta !== undefined ? { filtroConta } : {}),
    ...(filtroCategoria !== undefined ? { filtroCategoria } : {}),
    filtroBusca,
    contagemTexto,
    gastosFiltroTexto: resolverGastosFiltroTexto(
      cenario,
      contaTexto,
      categoriaTexto,
      termo,
      linhas.length,
    ),
    linhas,
    categoriasEditaveis: [...OPCOES_CATEGORIA_PREVIA],
    hrefMesAnterior: cenario.hrefMesAnterior,
    hrefMesSeguinte: cenario.hrefMesSeguinte,
  };
}
