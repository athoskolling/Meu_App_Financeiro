// ViewModels e fonte sintéticos para os testes de tela (B13, #206).
// Nada aqui vem de src/components/previa/: os números, nomes e textos são inventados e de
// propósito diferentes dos da prévia (ex.: 3 linhas novas, não 5). Assim, um teste de tela
// falha quando a tela quebra, e não quando alguém muda os dados fictícios da prévia.
// Cada teste pode sobrescrever os campos de que precisa, para deixar o dado à vista na asserção.
import type {
  ContasPatrimonioVM,
  EnviarPrintVM,
  FonteDeDados,
  FormularioLancamentoVM,
  LinhaExtraidaVM,
  LinhaTransacaoVM,
  ResultadoAcao,
  ResumoPainelVM,
  RevisarPrintVM,
  TransacoesVM,
} from '../../src/contrato';
import { hrefContas, hrefPainel, hrefRevisao, hrefTransacoes } from '../../src/contrato';

// ---------- Revisar print ----------

export type CenarioRevisao = 'aguardando' | 'erro' | 'confere' | 'confirmado';

export const REVISAO_SINTETICA = {
  totalNovas: 3,
  totalIgnoradas: 2,
  rotuloConfirmar: 'Confirmar 3 lançamentos',
  mensagemBloqueio: 'Sintético: corrija a linha em destaque.',
  motivoDestaque: 'Sintético: valor com pouca confiança.',
  descricaoDestaque: 'Restaurante Sintético',
  rotuloCampoDestaque: 'Valor de Restaurante Sintético em 06 out',
  mensagemConfirmado: '3 lançamentos sintéticos gravados.',
  resumoFinal: '5 lidas · 3 novas · 2 já existentes · 1 corrigida',
} as const;

function linhasRevisao(cenario: CenarioRevisao): LinhaExtraidaVM[] {
  const revisada = cenario === 'confere' || cenario === 'confirmado';
  const valorInicial = cenario === 'erro' ? '20,50' : cenario === 'aguardando' ? '21,5' : '21,50';
  return [
    {
      id: 'sint-nova-1',
      dataCurta: '05 out',
      descricao: 'Padaria Sintética',
      valorFormatado: '−R$ 7,00',
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'sint-destaque',
      dataCurta: '06 out',
      descricao: REVISAO_SINTETICA.descricaoDestaque,
      edicao: {
        chave: `sint-${cenario}`,
        prefixo: '−R$',
        valorInicial,
        rotuloCampo: REVISAO_SINTETICA.rotuloCampoDestaque,
      },
      duplicada: false,
      situacao: revisada ? 'Revisada' : 'Revisar',
      tomSituacao: revisada ? 'confere' : 'aviso',
      ...(revisada
        ? {}
        : { baixaConfianca: true, motivoDestaque: REVISAO_SINTETICA.motivoDestaque }),
    },
    {
      id: 'sint-nova-2',
      dataCurta: '07 out',
      descricao: 'Mercado Sintético',
      valorFormatado: '−R$ 3,00',
      duplicada: false,
      situacao: 'Nova',
      tomSituacao: 'confere',
    },
    {
      id: 'sint-dup-1',
      dataCurta: '01 out',
      descricao: 'Lanche Sintético Antigo',
      valorFormatado: '−R$ 4,00',
      duplicada: true,
      situacao: 'Já importada',
      tomSituacao: 'neutro',
    },
    {
      id: 'sint-dup-2',
      dataCurta: '02 out',
      descricao: 'Café Sintético Antigo',
      valorFormatado: '−R$ 2,00',
      duplicada: true,
      situacao: 'Já importada',
      tomSituacao: 'neutro',
    },
  ];
}

/** Revisão sintética por cenário, com a mesma forma que a fonte entrega (3 novas, 2 já importadas). */
export function revisaoSintetica(
  cenario: CenarioRevisao,
  extra: Partial<RevisarPrintVM> = {},
): RevisarPrintVM {
  const bloqueada = cenario === 'aguardando' || cenario === 'erro';
  const estado =
    cenario === 'erro' ? 'nao_confere' : cenario === 'confirmado' ? 'confirmado' : cenario;
  const estadoSelo =
    cenario === 'erro' ? 'nao_confere' : cenario === 'aguardando' ? 'aguardando' : 'confere';
  return {
    importId: `sint-${cenario}`,
    estado,
    subtitulo: 'Subtítulo sintético da revisão.',
    totalLidas: REVISAO_SINTETICA.totalNovas + REVISAO_SINTETICA.totalIgnoradas,
    totalNovas: REVISAO_SINTETICA.totalNovas,
    totalIgnoradas: REVISAO_SINTETICA.totalIgnoradas,
    textoCobertura: 'Cobre 1 a 7 out (sintético).',
    estadoSelo,
    mensagemConferencia:
      cenario === 'erro' ? 'Sintético: diferença de R$ 1,00.' : 'Sintético: saldo conferido.',
    linhas: linhasRevisao(cenario),
    textoAjudaDestaque: 'Ajuda sintética do destaque.',
    confirmacao:
      cenario === 'confirmado'
        ? { status: 'confirmado', mensagem: REVISAO_SINTETICA.mensagemConfirmado }
        : {
            status: 'pendente',
            podeConfirmar: !bloqueada,
            rotuloBotao: REVISAO_SINTETICA.rotuloConfirmar,
            ...(bloqueada ? { mensagemBloqueio: REVISAO_SINTETICA.mensagemBloqueio } : {}),
          },
    ...(cenario === 'confirmado' ? { resumoFinal: REVISAO_SINTETICA.resumoFinal } : {}),
    ...extra,
  };
}

// ---------- Transações ----------

export function linhaTransacaoSintetica(
  id: string,
  extra: Partial<LinhaTransacaoVM> = {},
): LinhaTransacaoVM {
  return {
    id,
    dataCurta: '03 out',
    descricao: `Loja Sintética ${id}`,
    categoria: 'Categoria Sintética',
    conta: 'Conta Sintética',
    valorFormatado: '−R$ 10,00',
    tipo: 'despesa',
    categoriaId: 'cat-sint',
    podeExcluir: true,
    ...extra,
  };
}

export function transacoesSinteticas(extra: Partial<TransacoesVM> = {}): TransacoesVM {
  return {
    mesTitulo: 'Março de 2026',
    opcoesConta: [{ valor: 'conta-sint', rotulo: 'Conta Sintética' }],
    opcoesCategoria: [{ valor: 'cat-sint', rotulo: 'Categoria Sintética' }],
    filtroBusca: '',
    contagemTexto: '2 lançamentos',
    gastosFiltroTexto: '−R$ 20,00',
    linhas: [linhaTransacaoSintetica('t-1'), linhaTransacaoSintetica('t-2')],
    categoriasEditaveis: [
      { valor: 'cat-sint', rotulo: 'Categoria Sintética' },
      { valor: 'cat-outra', rotulo: 'Outra Sintética' },
    ],
    hrefMesAnterior: hrefTransacoes({ mes: '2026-02' }),
    hrefMesSeguinte: hrefTransacoes({ mes: '2026-04' }),
    ...extra,
  };
}

// ---------- Lançamento, Enviar print, Contas, Painel ----------

export function formularioSintetico(
  extra: Partial<FormularioLancamentoVM> = {},
): FormularioLancamentoVM {
  return {
    contas: [
      { valor: 'conta-sint-a', rotulo: 'Conta Sintética A' },
      { valor: 'conta-sint-b', rotulo: 'Conta Sintética B' },
    ],
    categorias: [{ valor: 'cat-sint', rotulo: 'Categoria Sintética' }],
    dataPadrao: '2026-03-14',
    ultimosLancamentos: [],
    ...extra,
  };
}

export function enviarPrintSintetico(extra: Partial<EnviarPrintVM> = {}): EnviarPrintVM {
  return {
    ultimoPrintTexto: 'Último print sintético: 01 mar.',
    passos: ['Passo sintético um.', 'Passo sintético dois.'],
    avisoPrivacidade: 'Aviso sintético de privacidade.',
    hrefDestino: hrefRevisao({ importId: 'sint' }),
    rotuloBotao: 'Escolher print',
    ...extra,
  };
}

export function contasSinteticas(extra: Partial<ContasPatrimonioVM> = {}): ContasPatrimonioVM {
  return {
    patrimonioFormatado: 'R$ 1.000,00',
    percentualContas: 40,
    percentualCaixinhas: 60,
    descricaoBarra: 'Barra sintética do patrimônio.',
    totalContasFormatado: 'R$ 400,00',
    totalCaixinhasFormatado: 'R$ 600,00',
    ressalva: 'Ressalva sintética.',
    contas: [
      {
        id: 'conta-sint',
        nome: 'Conta Sintética',
        nota: 'Nota sintética',
        saldoFormatado: 'R$ 400,00',
        estadoSelo: 'confere',
      },
    ],
    caixinhas: [],
    resumoConexoes: '1 de 5 conexões sintéticas em uso.',
    conexoes: [
      {
        id: 'banco-sint',
        instituicao: 'Banco Sintético',
        statusTexto: 'Ativa (sintético)',
        expirada: false,
      },
    ],
    notaConexoes: 'Nota sintética de conexões.',
    backupMensagem: 'Backup sintético.',
    ...extra,
  };
}

export function painelSintetico(extra: Partial<ResumoPainelVM> = {}): ResumoPainelVM {
  return {
    mesTitulo: 'Março de 2026',
    subtitulo: 'Subtítulo sintético.',
    hrefMesAnterior: hrefPainel({ mes: '2026-02' }),
    hrefMesSeguinte: hrefPainel({ mes: '2026-04' }),
    sobrouFormatado: 'R$ 500,00',
    entrouFormatado: '+R$ 3.000,00',
    saiuFormatado: '−R$ 2.500,00',
    notaCaixinhas: '',
    hrefCaixinhas: hrefContas(),
    maiorGastoTexto: 'Maior gasto sintético.',
    descricaoGraficoDiario: 'Gráfico sintético.',
    diasGasto: [],
    categorias: [],
    ultimasMovimentacoes: [],
    contasConferidas: [],
    pendencias: [],
    ...extra,
  };
}

// ---------- Fonte ----------

const OK: ResultadoAcao = { ok: true, mensagem: 'Sintético: ok.' };

/**
 * Fonte sintética completa (todas as consultas devolvem os VMs acima; as ações dão certo).
 * Passe só o que o teste precisa trocar, por exemplo um `vi.fn` para espiar a chamada.
 */
export function fonteSintetica(sobrescritas: Partial<FonteDeDados> = {}): FonteDeDados {
  return {
    modo: 'real',
    cabecalho: () => Promise.resolve({ rotuloStatus: 'Sincronizado (sintético)' }),
    painel: () => Promise.resolve(painelSintetico()),
    transacoes: () => Promise.resolve(transacoesSinteticas()),
    contas: () => Promise.resolve(contasSinteticas()),
    formularioLancamento: () => Promise.resolve(formularioSintetico()),
    enviarPrint: () => Promise.resolve(enviarPrintSintetico()),
    revisarPrint: () => Promise.resolve(revisaoSintetica('aguardando')),
    criarLancamento: () => Promise.resolve(OK),
    recategorizar: () => Promise.resolve(OK),
    excluirTransacao: () => Promise.resolve(OK),
    receberPrint: () => Promise.resolve(OK),
    editarLinhaImportada: () => Promise.resolve(OK),
    adicionarLinhaImportada: () => Promise.resolve(OK),
    descartarLinhaImportada: () => Promise.resolve(OK),
    confirmarImportacao: () => Promise.resolve(OK),
    sincronizarAgora: () => Promise.resolve(OK),
    exportar: (formato) =>
      Promise.resolve({
        nomeArquivo: `sintetico.${formato}`,
        tipoConteudo: 'text/plain',
        conteudo: 'sintetico',
      }),
    ...sobrescritas,
  };
}
