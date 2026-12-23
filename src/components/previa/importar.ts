import type { EstadoPreviaTela } from '../importar/cenario-demonstracao';
import {
  hrefRevisao,
  type EnviarPrintVM,
  type LinhaExtraidaVM,
  type RevisarPrintVM,
} from '../../contrato';
import {
  CONFERENCIA_PRINT_DADOS,
  CONTAS_DADOS_PREVIA,
  DATA_HOJE_PREVIA,
  LANCAMENTO_PADARIA_PREVIA,
  LANCAMENTO_RESTAURANTE_PREVIA,
  PRINT_CAJU_DADOS_PREVIA,
} from './dados';
import {
  diaDaDataPrevia,
  formatarDataCurtaPrevia,
  formatarDecimalPrevia,
  formatarMoedaPrevia,
} from './formatar';

/**
 * Cenários de demonstração da tela de revisão (só da prévia, fora do contrato, ADR-0032).
 * Na prévia, o `importId` escolhe o cenário; outro valor cai em `aguardando`.
 */
export type CodigoEstadoRevisaoPrevia = 'aguardando' | 'erro' | 'confere' | 'confirmado';

const { caju } = CONTAS_DADOS_PREVIA;
const COBERTURA_TEXTO = `${diaDaDataPrevia(caju.coberturaInicioData)} a ${formatarDataCurtaPrevia(caju.ultimoPrintData)}`;

const LINHA_PADARIA = LANCAMENTO_PADARIA_PREVIA;
const LINHA_DESTAQUE = LANCAMENTO_RESTAURANTE_PREVIA;
const VALOR_DESTAQUE_CORRETO_CENTAVOS = -LINHA_DESTAQUE.valorCentavos;
const VALOR_DESTAQUE_ERRO_CENTAVOS = PRINT_CAJU_DADOS_PREVIA.valorDestaqueErroCentavos;

export const ENVIAR_PRINT_PREVIA: EnviarPrintVM = {
  ultimoPrintTexto: `Último print: ${formatarDataCurtaPrevia(caju.ultimoPrintData)}, cobre ${COBERTURA_TEXTO}. O próximo precisa chegar até ${formatarDataCurtaPrevia(caju.proximoPrintData)}.`,
  passos: [
    'Abra o extrato no app do Caju e tire o print.',
    'Escolha o print aqui e ajuste o recorte.',
    'Revise as linhas lidas antes de confirmar.',
  ],
  avisoPrivacidade: 'Deixe nome e número do cartão fora do recorte. A imagem não é guardada.',
  hrefDestino: hrefRevisao(),
  rotuloBotao: 'Escolher print',
};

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
        prefixo: LINHA_DESTAQUE.valorCentavos < 0 ? '−R$' : '+R$',
        valorInicial,
        rotuloCampo: ROTULO_CAMPO_DESTAQUE,
      },
      duplicada: false,
      situacao: revisada ? 'Revisada' : 'Revisar',
      tomSituacao: revisada ? 'confere' : 'aviso',
      ...(revisada
        ? {}
        : {
            baixaConfianca: true,
            motivoDestaque: 'O app não teve certeza deste valor. Confira com o print.',
          }),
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
} as const;

const MENSAGEM_SALDO_CONFERE = `Saldo anterior ${formatarMoedaPrevia(caju.saldoSetembroCentavos)}, menos ${formatarMoedaPrevia(CONFERENCIA_PRINT_DADOS.totalNovasCentavos)} em lançamentos novos, dá ${formatarMoedaPrevia(CONFERENCIA_PRINT_DADOS.saldoConfereCentavos)}. Esse é o saldo que aparece no print.`;

interface CenarioRevisar {
  codigo: CodigoEstadoRevisaoPrevia;
  rotulo: string;
  vm: Omit<RevisarPrintVM, 'importId'>;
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
      mensagemConferencia: `A conta dá ${formatarMoedaPrevia(CONFERENCIA_PRINT_DADOS.saldoErroCentavos)}, mas o print mostra ${formatarMoedaPrevia(caju.saldoCentavos)}. Diferença de ${formatarMoedaPrevia(CONFERENCIA_PRINT_DADOS.diferencaErroCentavos)}. Revise o valor em destaque.`,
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
      resumoFinal: `${TOTAL_LIDAS} lidas · ${TOTAL_NOVAS} novas · ${TOTAL_IGNORADAS} já existentes · 1 corrigida`,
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

function cenarioSelecionado(importId?: string): CenarioRevisar {
  return CENARIOS_POR_CODIGO.get(importId ?? '') ?? CENARIO_PADRAO;
}

export function obterRevisarPrintPrevia(importId?: string): RevisarPrintVM {
  const selecionado = cenarioSelecionado(importId);
  return { ...selecionado.vm, importId: selecionado.codigo };
}

export function obterEstadosPreviaRevisao(importId?: string): EstadoPreviaTela[] {
  const selecionado = cenarioSelecionado(importId);
  return CENARIOS_REVISAR.map((cenario) => ({
    href: hrefRevisao({ importId: cenario.codigo }),
    rotulo: cenario.rotulo,
    ativo: cenario.codigo === selecionado.codigo,
  }));
}
