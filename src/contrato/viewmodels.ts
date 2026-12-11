// Contrato congelado entre a Parte A (motor) e a Parte B (telas): ADR-0028, ADR-0031 e ADR-0032.
// Só muda por ADR e branch estrutura/{slug}. Tipos puros: este arquivo não importa nada.
// Todos os valores monetários são strings já formatadas pelo servidor; a UI não calcula regra financeira.
// Formato do dinheiro em todos os ViewModels (ADR-0032): saída `−R$ 12,80` (sinal de menos U+2212, não o
// hífen do teclado), entrada `+R$ 3.200,00`, zero `R$ 0,00`. Totais sem sentido de entrada ou saída
// (saldo, patrimônio) aparecem sem sinal.
// Links (`href*`, `redirecionarPara`) são montados pelas funções de `paginas.ts`, nunca à mão.

/** Uma opção de lista (select, filtro): `valor` é o id que volta ao servidor; `rotulo` é o texto exibido. */
export interface OpcaoVM {
  valor: string;
  rotulo: string;
}

export type EstadoSelo = 'confere' | 'verificar' | 'nao_confere' | 'aguardando';

export interface ResumoSyncHeader {
  rotuloStatus: string;
}

export type TipoMovimentacao = 'despesa' | 'receita' | 'fora_dos_gastos';

export interface DiaGastoVM {
  dia: number;
  alturaPx: number;
  estado: 'passado' | 'hoje' | 'futuro';
  rotuloEixo?: string;
}

export interface CategoriaGastoVM {
  nome: string;
  percentualLargura: number;
  valorFormatado: string;
}

export interface MovimentacaoRecenteVM {
  id: string;
  dataCurta: string;
  descricao: string;
  metadados: string;
  valorFormatado: string;
  tipo: TipoMovimentacao;
  badge?: string;
}

export interface ContaConferidaVM {
  id: string;
  nome: string;
  tipo: string;
  saldoFormatado: string;
  estadoSelo: EstadoSelo;
  nota: string;
}

export interface PendenciaPainelVM {
  id: string;
  destaque: 'aviso' | 'neutro';
  mensagem: string;
  rotuloLink: string;
  href: string;
}

export interface ResumoMesVM {
  mesTitulo: string;
  subtitulo: string;
  /** Link para o mês anterior; ausente = não há mês anterior. */
  hrefMesAnterior?: string;
  /** Link para o mês seguinte; ausente = não há mês seguinte. */
  hrefMesSeguinte?: string;
  sobrouFormatado: string;
  entrouFormatado: string;
  saiuFormatado: string;
  notaCaixinhas: string;
  hrefCaixinhas: string;
}

export interface ResumoPainelVM extends ResumoMesVM {
  maiorGastoTexto: string;
  descricaoGraficoDiario: string;
  diasGasto: DiaGastoVM[];
  categorias: CategoriaGastoVM[];
  ultimasMovimentacoes: MovimentacaoRecenteVM[];
  contasConferidas: ContaConferidaVM[];
  pendencias: PendenciaPainelVM[];
  /** Comparação já escrita (ex.: "R$ 120,00 a menos que outubro · média de 6 meses R$ 3.100,00"). */
  comparativoTexto?: string;
}

export interface AlertaDivergenciaVM {
  mensagem: string;
  rotuloAcao: string;
  hrefAcao: string;
}

export interface LinhaTransacaoVM {
  id: string;
  dataCurta: string;
  descricao: string;
  categoria: string;
  conta: string;
  valorFormatado: string;
  tipo: TipoMovimentacao;
  badge?: string;
  /** Id da categoria atual, para recategorizar. */
  categoriaId?: string;
  /** Se a linha aceita exclusão pelo usuário. */
  podeExcluir: boolean;
}

export interface TransacoesVM {
  mesTitulo: string;
  alertaDivergencia?: AlertaDivergenciaVM;
  /** Contas para o filtro (id e rótulo). Sem a opção "Todas": sem filtro = todas; a tela põe o seu texto. */
  opcoesConta: OpcaoVM[];
  /** Categorias para o filtro (id e rótulo). Sem a opção "Todas". */
  opcoesCategoria: OpcaoVM[];
  /** Id da conta filtrada; ausente = todas as contas. */
  filtroConta?: string;
  /** Id da categoria filtrada; ausente = todas as categorias. */
  filtroCategoria?: string;
  filtroBusca: string;
  contagemTexto: string;
  gastosFiltroTexto: string;
  linhas: LinhaTransacaoVM[];
  /** Categorias para recategorizar (ids). */
  categoriasEditaveis: OpcaoVM[];
  /** Link para o mês anterior; ausente = não há mês anterior. */
  hrefMesAnterior?: string;
  /** Link para o mês seguinte; ausente = não há mês seguinte. */
  hrefMesSeguinte?: string;
}

export interface ContaResumoVM {
  id: string;
  nome: string;
  nota: string;
  saldoFormatado: string;
  estadoSelo: EstadoSelo;
}

export interface CaixinhaVM {
  id: string;
  nome: string;
  detalhe: string;
  valorFormatado: string;
}

export interface ConexaoBancoVM {
  id: string;
  instituicao: string;
  statusTexto: string;
  expirada: boolean;
  /** Link para reconectar a conexão (MeuPluggy), quando expirada. */
  hrefReconectar?: string;
}

export interface PatrimonioResumoVM {
  patrimonioFormatado: string;
  percentualContas: number;
  percentualCaixinhas: number;
  descricaoBarra: string;
  totalContasFormatado: string;
  totalCaixinhasFormatado: string;
  ressalva: string;
}

export interface ContasPatrimonioVM extends PatrimonioResumoVM {
  contas: ContaResumoVM[];
  caixinhas: CaixinhaVM[];
  resumoConexoes: string;
  conexoes: ConexaoBancoVM[];
  notaConexoes: string;
  backupMensagem: string;
}

export interface EnviarPrintVM {
  ultimoPrintTexto: string;
  passos: readonly string[];
  avisoPrivacidade: string;
  hrefDestino: string;
  rotuloBotao: string;
}

export type EstadoRevisao = 'aguardando' | 'nao_confere' | 'confere' | 'confirmado';

export interface EdicaoValorVM {
  chave: string;
  /** Sinal e moeda mostrados antes do campo, já escritos: `−R$` (saída) ou `+R$` (entrada). */
  prefixo: string;
  /** Número como o usuário digita, sem sinal nem moeda (ex.: "31,50"). */
  valorInicial: string;
  rotuloCampo: string;
}

export interface LinhaExtraidaVM {
  id: string;
  dataCurta: string;
  descricao: string;
  /** Valor já escrito; ausente quando a linha é editável (`edicao`). */
  valorFormatado?: string;
  /** Valor em edição, com o sinal em `prefixo`; ausente quando a linha não é editável. */
  edicao?: EdicaoValorVM;
  duplicada: boolean;
  situacao: 'Nova' | 'Revisar' | 'Revisada' | 'Já importada';
  tomSituacao: 'confere' | 'aviso' | 'neutro';
  /** Destaque de baixa confiança ou valor suspeito, com o motivo já escrito. */
  baixaConfianca?: boolean;
  motivoDestaque?: string;
}

export type ConfirmacaoRevisaoVM =
  | { status: 'confirmado'; mensagem: string }
  | {
      status: 'pendente';
      podeConfirmar: boolean;
      rotuloBotao: string;
      mensagemBloqueio?: string;
    };

export interface RevisarPrintVM {
  /** Id da importação em revisão. */
  importId: string;
  estado: EstadoRevisao;
  subtitulo: string;
  totalLidas: number;
  totalNovas: number;
  totalIgnoradas: number;
  textoCobertura: string;
  estadoSelo: EstadoSelo;
  mensagemConferencia: string;
  linhas: LinhaExtraidaVM[];
  textoAjudaDestaque: string;
  confirmacao: ConfirmacaoRevisaoVM;
  /** Imagens do print para exibir ao lado das linhas. */
  imagens?: { href: string; alt: string }[];
  /** Resumo final "N lidas · M novas · K já existentes · J corrigidas". */
  resumoFinal?: string;
  /** Aviso de lacuna em relação ao último lançamento importado. */
  avisoLacuna?: string;
}

/** Tela de lançamento manual. */
export interface FormularioLancamentoVM {
  contas: OpcaoVM[];
  categorias: OpcaoVM[];
  /** Data sugerida, `YYYY-MM-DD` (hoje em America/Sao_Paulo). */
  dataPadrao: string;
  ultimosLancamentos: LinhaTransacaoVM[];
}
