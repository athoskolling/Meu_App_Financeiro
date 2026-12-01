// Contratos puros de ViewModel para as telas do Meu Financeiro (ADR-0028).
// Todos os valores monetários são strings já formatadas pelo servidor; a UI não calcula regra financeira.

export type EstadoSelo = 'confere' | 'verificar' | 'nao_confere' | 'aguardando';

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
  podeVoltarMes: boolean;
  podeAvancarMes: boolean;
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
}

export interface TransacoesVM {
  mesTitulo: string;
  alertaDivergencia?: AlertaDivergenciaVM;
  opcoesConta: string[];
  opcoesCategoria: string[];
  filtroConta: string;
  filtroCategoria: string;
  filtroBusca: string;
  contagemTexto: string;
  gastosFiltroTexto: string;
  linhas: LinhaTransacaoVM[];
  rotuloMesAnterior: string;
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

export interface EstadoPreviaVM {
  href: string;
  rotulo: string;
  ativo: boolean;
}

export interface EdicaoValorVM {
  chave: string;
  valorInicial: string;
  rotuloCampo: string;
}

export interface LinhaExtraidaVM {
  id: string;
  dataCurta: string;
  descricao: string;
  valorFormatado?: string;
  edicao?: EdicaoValorVM;
  duplicada: boolean;
  situacao: 'Nova' | 'Revisar' | 'Revisada' | 'Já importada';
  tomSituacao: 'confere' | 'aviso' | 'neutro';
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
  barrasPrevia: string[];
  estadosPrevia?: readonly EstadoPreviaVM[];
}
