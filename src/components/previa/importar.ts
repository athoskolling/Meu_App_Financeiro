import type { EnviarPrintVM, LinhaExtraidaVM, RevisarPrintVM } from '../contratos/ui';

export const ENVIAR_PRINT_PREVIA: EnviarPrintVM = {
  ultimoPrintTexto: 'Último print: 12 out, cobre 6 a 12 out. O próximo precisa chegar até 19 out.',
  passos: [
    'Abra o extrato no app do Caju e tire o print.',
    'Escolha o print aqui e ajuste o recorte.',
    'Revise as linhas lidas antes de confirmar.',
  ],
  avisoPrivacidade: 'Deixe nome e número do cartão fora do recorte. A imagem não é guardada.',
  hrefDestino: '/importar/revisar',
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

function montarLinhasPrevia(revisada: boolean): LinhaExtraidaVM[] {
  return [
    {
      id: 'caju-1',
      dataCurta: '12 out',
      descricao: 'Padaria Pão Quente',
      valorFormatado: '−R$ 12,80',
      emRevisao: false,
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-2',
      dataCurta: '12 out',
      descricao: 'Restaurante Central',
      valorFormatado: '',
      emRevisao: true,
      duplicada: false,
      situacao: revisada ? 'Revisada' : 'Revisar',
      tomSituacao: revisada ? 'confere' : 'aviso',
    },
    {
      id: 'caju-3',
      dataCurta: '11 out',
      descricao: 'Mercado Dia a Dia',
      valorFormatado: '−R$ 46,20',
      emRevisao: false,
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-4',
      dataCurta: '10 out',
      descricao: 'Lanchonete do Zé',
      valorFormatado: '−R$ 19,00',
      emRevisao: false,
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-5',
      dataCurta: '9 out',
      descricao: 'Padaria Pão Quente',
      valorFormatado: '−R$ 12,80',
      emRevisao: false,
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-6',
      dataCurta: '8 out',
      descricao: 'Restaurante Central',
      valorFormatado: '−R$ 28,00',
      emRevisao: false,
      duplicada: true,
      situacao: 'Já importada',
      tomSituacao: 'neutro',
    },
    {
      id: 'caju-7',
      dataCurta: '7 out',
      descricao: 'Mercado Dia a Dia',
      valorFormatado: '−R$ 35,90',
      emRevisao: false,
      duplicada: true,
      situacao: 'Já importada',
      tomSituacao: 'neutro',
    },
  ];
}

const BASE_REVISAR_PRINT = {
  subtitulo: 'Enviado hoje, 14 out. Nada vai para as transações antes da sua confirmação.',
  totalLidas: 7,
  totalNovas: 5,
  totalIgnoradas: 2,
  textoCobertura: 'Cobre 6 a 12 out, sem lacuna com o print anterior',
  rotuloCampoDestaque: 'Valor de Restaurante Central em 12 out',
  textoAjudaDestaque:
    'O app leu o valor de Restaurante Central como 31,5?. Digite o valor certo com duas casas, por exemplo 31,50.',
  rotuloBotaoConfirmar: 'Confirmar 5 lançamentos',
  barrasPrevia: BARRAS_PREVIA_RECORTE,
} as const;

const CENARIO_AGUARDANDO: RevisarPrintVM = {
  ...BASE_REVISAR_PRINT,
  estado: 'aguardando',
  estadoSelo: 'aguardando',
  mensagemConferencia:
    'Falta confirmar o valor da linha em destaque. Sem ele, não dá para somar os lançamentos novos.',
  linhas: montarLinhasPrevia(false),
  valorDestaqueInicial: '31,5',
  podeConfirmar: false,
  mensagemBloqueio: 'Corrija a linha em destaque até o saldo conferir.',
};

const CENARIO_ERRO: RevisarPrintVM = {
  ...BASE_REVISAR_PRINT,
  estado: 'nao_confere',
  estadoSelo: 'nao_confere',
  mensagemConferencia:
    'A conta dá R$ 439,10, mas o print mostra R$ 438,10. Diferença de R$ 1,00. Revise o valor em destaque.',
  linhas: montarLinhasPrevia(false),
  valorDestaqueInicial: '30,50',
  podeConfirmar: false,
  mensagemBloqueio: 'Corrija a linha em destaque até o saldo conferir.',
};

const CENARIO_CONFERE: RevisarPrintVM = {
  ...BASE_REVISAR_PRINT,
  estado: 'confere',
  estadoSelo: 'confere',
  mensagemConferencia:
    'Saldo anterior R$ 560,40, menos R$ 122,30 em lançamentos novos, dá R$ 438,10. Esse é o saldo que aparece no print.',
  linhas: montarLinhasPrevia(true),
  valorDestaqueInicial: '31,50',
  podeConfirmar: true,
};

const CENARIO_CONFIRMADO: RevisarPrintVM = {
  ...BASE_REVISAR_PRINT,
  estado: 'confirmado',
  estadoSelo: 'confere',
  mensagemConferencia:
    'Saldo anterior R$ 560,40, menos R$ 122,30 em lançamentos novos, dá R$ 438,10. Esse é o saldo que aparece no print.',
  linhas: montarLinhasPrevia(true),
  valorDestaqueInicial: '31,50',
  podeConfirmar: false,
  mensagemConfirmado: '5 lançamentos confirmados e gravados.',
};

const CENARIOS_REVISAR_PRINT = new Map<string, RevisarPrintVM>([
  ['aguardando', CENARIO_AGUARDANDO],
  ['erro', CENARIO_ERRO],
  ['confere', CENARIO_CONFERE],
  ['confirmado', CENARIO_CONFIRMADO],
]);

export function obterRevisarPrintPrevia(estadoParam?: string): RevisarPrintVM {
  if (!estadoParam) {
    return CENARIO_AGUARDANDO;
  }
  return CENARIOS_REVISAR_PRINT.get(estadoParam) ?? CENARIO_AGUARDANDO;
}
