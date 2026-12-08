import type { EnviarPrintVM, LinhaExtraidaVM, RevisarPrintVM } from '../../contrato';
import {
  CONTAS_DADOS_PREVIA,
  DATA_HOJE_PREVIA,
  LANCAMENTOS_OUTUBRO_DADOS,
  PRINT_CAJU_DADOS_PREVIA,
} from './dados';
import {
  diaDaDataPrevia,
  formatarDataCurtaPrevia,
  formatarDecimalPrevia,
  formatarMoedaPrevia,
  somarCentavos,
} from './formatar';
import { type CodigoEstadoRevisaoPrevia, ROTAS_PREVIA } from './rotas';

const { caju } = CONTAS_DADOS_PREVIA;
const COBERTURA_TEXTO = `${diaDaDataPrevia(caju.coberturaInicioData)} a ${formatarDataCurtaPrevia(caju.ultimoPrintData)}`;

const LINHA_PADARIA = LANCAMENTOS_OUTUBRO_DADOS.find((l) => l.id === 'tx-3')!;
const LINHA_DESTAQUE = LANCAMENTOS_OUTUBRO_DADOS.find((l) => l.id === 'tx-4')!;
const VALOR_DESTAQUE_CORRETO_CENTAVOS = -LINHA_DESTAQUE.valorCentavos;
const VALOR_DESTAQUE_ERRO_CENTAVOS = PRINT_CAJU_DADOS_PREVIA.valorDestaqueErroCentavos;

const TOTAL_NOVAS_EXTRAS_CENTAVOS = -somarCentavos(
  PRINT_CAJU_DADOS_PREVIA.linhasNovasExtra.map((l) => l.valorCentavos),
);
const TOTAL_NOVAS_CORRETO_CENTAVOS = somarCentavos([
  -LINHA_PADARIA.valorCentavos,
  VALOR_DESTAQUE_CORRETO_CENTAVOS,
  TOTAL_NOVAS_EXTRAS_CENTAVOS,
]);
const TOTAL_NOVAS_ERRO_CENTAVOS = somarCentavos([
  -LINHA_PADARIA.valorCentavos,
  VALOR_DESTAQUE_ERRO_CENTAVOS,
  TOTAL_NOVAS_EXTRAS_CENTAVOS,
]);
const SALDO_CONFERIDO_CENTAVOS = somarCentavos([
  caju.saldoSetembroCentavos,
  -TOTAL_NOVAS_CORRETO_CENTAVOS,
]);
const SALDO_ERRO_CENTAVOS = somarCentavos([caju.saldoSetembroCentavos, -TOTAL_NOVAS_ERRO_CENTAVOS]);
const DIFERENCA_ERRO_CENTAVOS = somarCentavos([SALDO_ERRO_CENTAVOS, -caju.saldoCentavos]);

export const ENVIAR_PRINT_PREVIA: EnviarPrintVM = {
  ultimoPrintTexto: `Último print: ${formatarDataCurtaPrevia(caju.ultimoPrintData)}, cobre ${COBERTURA_TEXTO}. O próximo precisa chegar até ${formatarDataCurtaPrevia(caju.proximoPrintData)}.`,
  passos: [
    'Abra o extrato no app do Caju e tire o print.',
    'Escolha o print aqui e ajuste o recorte.',
    'Revise as linhas lidas antes de confirmar.',
  ],
  avisoPrivacidade: 'Deixe nome e número do cartão fora do recorte. A imagem não é guardada.',
  hrefDestino: ROTAS_PREVIA.revisarImportacao(),
  rotuloBotao: 'Escolher print',
};

const BARRAS_PREVIA_RECORTE: string[] = [
  '62%',
  '48%',
  '70%',
  '54%',
  '66%',
  '44%',
  '58%',
  '72%',
  '50%',
];

const ROTULO_CAMPO_DESTAQUE = `Valor de ${LINHA_DESTAQUE.descricao} em ${formatarDataCurtaPrevia(LINHA_DESTAQUE.data)}`;
const TOTAL_NOVAS = 2 + PRINT_CAJU_DADOS_PREVIA.linhasNovasExtra.length;
const TOTAL_IGNORADAS = PRINT_CAJU_DADOS_PREVIA.linhasAnterioresDuplicadas.length;
const TOTAL_LIDAS = TOTAL_NOVAS + TOTAL_IGNORADAS;
const ROTULO_BOTAO_CONFIRMAR = `Confirmar ${TOTAL_NOVAS} lançamentos`;
const MENSAGEM_BLOQUEIO = 'Corrija a linha em destaque até o saldo conferir.';

function montarLinhasPrevia(
  codigo: string,
  revisada: boolean,
  valorInicial: string,
): LinhaExtraidaVM[] {
  return [
    {
      id: 'caju-1',
      dataCurta: formatarDataCurtaPrevia(LINHA_PADARIA.data),
      descricao: LINHA_PADARIA.descricao,
      valorFormatado: formatarMoedaPrevia(LINHA_PADARIA.valorCentavos, { comSinal: true }),
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-2',
      dataCurta: formatarDataCurtaPrevia(LINHA_DESTAQUE.data),
      descricao: LINHA_DESTAQUE.descricao,
      edicao: {
        chave: `${codigo}-${valorInicial}`,
        valorInicial,
        rotuloCampo: ROTULO_CAMPO_DESTAQUE,
      },
      duplicada: false,
      situacao: revisada ? 'Revisada' : 'Revisar',
      tomSituacao: revisada ? 'confere' : 'aviso',
    },
    ...PRINT_CAJU_DADOS_PREVIA.linhasNovasExtra.map((linha) => ({
      id: linha.id,
      dataCurta: formatarDataCurtaPrevia(linha.data),
      descricao: linha.descricao,
      valorFormatado: formatarMoedaPrevia(linha.valorCentavos, { comSinal: true }),
      duplicada: false,
      situacao: 'Nova' as const,
      tomSituacao: 'confere' as const,
    })),
    ...PRINT_CAJU_DADOS_PREVIA.linhasAnterioresDuplicadas.map((linha) => ({
      id: linha.id,
      dataCurta: formatarDataCurtaPrevia(linha.data),
      descricao: linha.descricao,
      valorFormatado: formatarMoedaPrevia(linha.valorCentavos, { comSinal: true }),
      duplicada: true,
      situacao: 'Já importada' as const,
      tomSituacao: 'neutro' as const,
    })),
  ];
}

const BASE_REVISAR_PRINT = {
  subtitulo: `Enviado hoje, ${formatarDataCurtaPrevia(DATA_HOJE_PREVIA)}. Nada vai para as transações antes da sua confirmação.`,
  totalLidas: TOTAL_LIDAS,
  totalNovas: TOTAL_NOVAS,
  totalIgnoradas: TOTAL_IGNORADAS,
  textoCobertura: `Cobre ${COBERTURA_TEXTO}, sem lacuna com o print anterior`,
  textoAjudaDestaque: `O app leu o valor de ${LINHA_DESTAQUE.descricao} como 31,5?. Digite o valor certo com duas casas, por exemplo ${formatarDecimalPrevia(VALOR_DESTAQUE_CORRETO_CENTAVOS)}.`,
  barrasPrevia: BARRAS_PREVIA_RECORTE,
} as const;

const MENSAGEM_SALDO_CONFERE = `Saldo anterior ${formatarMoedaPrevia(caju.saldoSetembroCentavos)}, menos ${formatarMoedaPrevia(TOTAL_NOVAS_CORRETO_CENTAVOS)} em lançamentos novos, dá ${formatarMoedaPrevia(SALDO_CONFERIDO_CENTAVOS)}. Esse é o saldo que aparece no print.`;

interface CenarioRevisar {
  codigo: CodigoEstadoRevisaoPrevia;
  rotulo: string;
  vm: Omit<RevisarPrintVM, 'estadosPrevia'>;
}

const VALOR_CORRETO_TEXTO = formatarDecimalPrevia(VALOR_DESTAQUE_CORRETO_CENTAVOS);

const CENARIOS_REVISAR: readonly [CenarioRevisar, ...CenarioRevisar[]] = [
  {
    codigo: 'aguardando',
    rotulo: 'Aguardando',
    vm: {
      ...BASE_REVISAR_PRINT,
      estado: 'aguardando',
      estadoSelo: 'aguardando',
      mensagemConferencia:
        'Falta confirmar o valor da linha em destaque. Sem ele, não dá para somar os lançamentos novos.',
      linhas: montarLinhasPrevia('aguardando', false, '31,5'),
      confirmacao: {
        status: 'pendente',
        podeConfirmar: false,
        rotuloBotao: ROTULO_BOTAO_CONFIRMAR,
        mensagemBloqueio: MENSAGEM_BLOQUEIO,
      },
    },
  },
  {
    codigo: 'erro',
    rotulo: 'Saldo diverge',
    vm: {
      ...BASE_REVISAR_PRINT,
      estado: 'nao_confere',
      estadoSelo: 'nao_confere',
      mensagemConferencia: `A conta dá ${formatarMoedaPrevia(SALDO_ERRO_CENTAVOS)}, mas o print mostra ${formatarMoedaPrevia(caju.saldoCentavos)}. Diferença de ${formatarMoedaPrevia(DIFERENCA_ERRO_CENTAVOS)}. Revise o valor em destaque.`,
      linhas: montarLinhasPrevia(
        'erro',
        false,
        formatarDecimalPrevia(VALOR_DESTAQUE_ERRO_CENTAVOS),
      ),
      confirmacao: {
        status: 'pendente',
        podeConfirmar: false,
        rotuloBotao: ROTULO_BOTAO_CONFIRMAR,
        mensagemBloqueio: MENSAGEM_BLOQUEIO,
      },
    },
  },
  {
    codigo: 'confere',
    rotulo: 'Saldo confere',
    vm: {
      ...BASE_REVISAR_PRINT,
      estado: 'confere',
      estadoSelo: 'confere',
      mensagemConferencia: MENSAGEM_SALDO_CONFERE,
      linhas: montarLinhasPrevia('confere', true, VALOR_CORRETO_TEXTO),
      confirmacao: {
        status: 'pendente',
        podeConfirmar: true,
        rotuloBotao: ROTULO_BOTAO_CONFIRMAR,
      },
    },
  },
  {
    codigo: 'confirmado',
    rotulo: 'Confirmado',
    vm: {
      ...BASE_REVISAR_PRINT,
      estado: 'confirmado',
      estadoSelo: 'confere',
      mensagemConferencia: MENSAGEM_SALDO_CONFERE,
      linhas: montarLinhasPrevia('confirmado', true, VALOR_CORRETO_TEXTO),
      confirmacao: {
        status: 'confirmado',
        mensagem: `${TOTAL_NOVAS} lançamentos confirmados e gravados.`,
      },
    },
  },
];

const CENARIO_PADRAO = CENARIOS_REVISAR[0];
const CENARIOS_POR_CODIGO = new Map<string, CenarioRevisar>(
  CENARIOS_REVISAR.map((cenario) => [cenario.codigo, cenario]),
);

export function obterRevisarPrintPrevia(estadoParam?: string): RevisarPrintVM {
  const selecionado = CENARIOS_POR_CODIGO.get(estadoParam ?? '') ?? CENARIO_PADRAO;
  return {
    ...selecionado.vm,
    estadosPrevia: CENARIOS_REVISAR.map((cenario) => ({
      href: ROTAS_PREVIA.revisarImportacao(cenario.codigo),
      rotulo: cenario.rotulo,
      ativo: cenario.codigo === selecionado.codigo,
    })),
  };
}
