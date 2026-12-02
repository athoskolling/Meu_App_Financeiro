// Contrato congelado entre a Parte A (motor) e a Parte B (telas): ADR-0028 e ADR-0031.
// Só muda por ADR e branch estrutura/{slug}. Tipos puros: este arquivo não importa nada.
// Todos os valores monetários são strings já formatadas pelo servidor; a UI não calcula regra financeira.
// Campos opcionais marcados "ADR-0031" foram acrescentados para as ações; telas antigas seguem compilando.

/** Uma opção de lista (select, filtro): `valor` é o id que volta ao servidor; `rotulo` é o texto exibido. */
export interface OpcaoVM {
  valor: string;
  rotulo: string;
}

export type EstadoSelo = 'confere' | 'verificar' | 'nao_confere' | 'aguardando';

export interface ResumoSyncHeader {
  rotuloStatus: string;
  emPrevia?: boolean;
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
  /** ADR-0031: links prontos para o mês anterior e o seguinte (`?mes=YYYY-MM`). */
  hrefMesAnterior?: string;
  hrefMesSeguinte?: string;
  /** ADR-0031: comparação já escrita (ex.: "R$ 120,00 a menos que outubro · média de 6 meses R$ 3.100,00"). */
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
  /** ADR-0031: id da categoria atual, para recategorizar. */
  categoriaId?: string;
  /** ADR-0031: se a linha aceita exclusão pelo usuário. */
  podeExcluir?: boolean;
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
  /** ADR-0031: categorias para recategorizar (ids), além dos rótulos do filtro. */
  categoriasEditaveis?: OpcaoVM[];
  hrefMesAnterior?: string;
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
  /** ADR-0031: link para reconectar a conexão (MeuPluggy), quando expirada. */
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
  /** ADR-0031: links de exportação prontos (JSON e CSV). */
  exportacoes?: OpcaoVM[];
}

export interface EnviarPrintVM {
  ultimoPrintTexto: string;
  passos: readonly string[];
  avisoPrivacidade: string;
  hrefDestino: string;
  rotuloBotao: string;
  /** ADR-0031: "Próxima atualização recomendada" já escrita (spec 9.7). */
  proximaAtualizacaoTexto?: string;
}

export type EstadoRevisao = 'aguardando' | 'nao_confere' | 'confere' | 'confirmado';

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
  /** ADR-0031: destaque de baixa confiança ou valor suspeito, com o motivo já escrito. */
  baixaConfianca?: boolean;
  motivoDestaque?: string;
  /** ADR-0031: valores atuais para edição (texto como o usuário vê). */
  dataEdicao?: string;
  valorEdicao?: string;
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
  barrasPrevia: string[];
  estadosPrevia?: readonly EstadoPreviaVM[];
  /** ADR-0031: id da importação em revisão (ausente na prévia de demonstração). */
  importId?: string;
  /** ADR-0031: imagens do print para exibir ao lado das linhas. */
  imagens?: { href: string; alt: string }[];
  /** ADR-0031: resumo final "N lidas · M novas · K já existentes · J corrigidas". */
  resumoFinal?: string;
  /** ADR-0031: aviso de lacuna em relação ao último lançamento importado. */
  avisoLacuna?: string;
}

/** ADR-0031: tela de lançamento manual. */
export interface FormularioLancamentoVM {
  contas: OpcaoVM[];
  categorias: OpcaoVM[];
  /** Data sugerida, `YYYY-MM-DD` (hoje em America/Sao_Paulo). */
  dataPadrao: string;
  ultimosLancamentos: LinhaTransacaoVM[];
}
