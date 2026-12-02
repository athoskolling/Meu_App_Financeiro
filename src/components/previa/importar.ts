import type { EnviarPrintVM, LinhaExtraidaVM, RevisarPrintVM } from '../../contrato';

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

const ROTULO_CAMPO_DESTAQUE = 'Valor de Restaurante Central em 12 out';
const ROTULO_BOTAO_CONFIRMAR = 'Confirmar 5 lançamentos';
const MENSAGEM_BLOQUEIO = 'Corrija a linha em destaque até o saldo conferir.';

function montarLinhasPrevia(
  codigo: string,
  revisada: boolean,
  valorInicial: string,
): LinhaExtraidaVM[] {
  return [
    {
      id: 'caju-1',
      dataCurta: '12 out',
      descricao: 'Padaria Pão Quente',
      valorFormatado: '−R$ 12,80',
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-2',
      dataCurta: '12 out',
      descricao: 'Restaurante Central',
      edicao: {
        chave: `${codigo}-${valorInicial}`,
        valorInicial,
        rotuloCampo: ROTULO_CAMPO_DESTAQUE,
      },
      duplicada: false,
      situacao: revisada ? 'Revisada' : 'Revisar',
      tomSituacao: revisada ? 'confere' : 'aviso',
    },
    {
      id: 'caju-3',
      dataCurta: '11 out',
      descricao: 'Mercado Dia a Dia',
      valorFormatado: '−R$ 46,20',
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-4',
      dataCurta: '10 out',
      descricao: 'Lanchonete do Zé',
      valorFormatado: '−R$ 19,00',
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-5',
      dataCurta: '9 out',
      descricao: 'Padaria Pão Quente',
      valorFormatado: '−R$ 12,80',
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'caju-6',
      dataCurta: '8 out',
      descricao: 'Restaurante Central',
      valorFormatado: '−R$ 28,00',
      duplicada: true,
      situacao: 'Já importada',
      tomSituacao: 'neutro',
    },
    {
      id: 'caju-7',
      dataCurta: '7 out',
      descricao: 'Mercado Dia a Dia',
      valorFormatado: '−R$ 35,90',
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
  textoAjudaDestaque:
    'O app leu o valor de Restaurante Central como 31,5?. Digite o valor certo com duas casas, por exemplo 31,50.',
  barrasPrevia: BARRAS_PREVIA_RECORTE,
} as const;

interface CenarioRevisar {
  codigo: string;
  rotulo: string;
  vm: Omit<RevisarPrintVM, 'estadosPrevia'>;
}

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
      mensagemConferencia:
        'A conta dá R$ 439,10, mas o print mostra R$ 438,10. Diferença de R$ 1,00. Revise o valor em destaque.',
      linhas: montarLinhasPrevia('erro', false, '30,50'),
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
      mensagemConferencia:
        'Saldo anterior R$ 560,40, menos R$ 122,30 em lançamentos novos, dá R$ 438,10. Esse é o saldo que aparece no print.',
      linhas: montarLinhasPrevia('confere', true, '31,50'),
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
      mensagemConferencia:
        'Saldo anterior R$ 560,40, menos R$ 122,30 em lançamentos novos, dá R$ 438,10. Esse é o saldo que aparece no print.',
      linhas: montarLinhasPrevia('confirmado', true, '31,50'),
      confirmacao: {
        status: 'confirmado',
        mensagem: '5 lançamentos confirmados e gravados.',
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
      href: `/importar/revisar?estado=${cenario.codigo}`,
      rotulo: cenario.rotulo,
      ativo: cenario.codigo === selecionado.codigo,
    })),
  };
}
