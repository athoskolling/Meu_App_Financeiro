// Contrato congelado (ADR-0031): tudo o que uma tela pode pedir ao servidor.
// Parte B: usa a fonte de prévia (src/components/previa/fonte-previa.ts).
// Parte A: implementa a fonte real (src/infrastructure/fonte-real.ts).
// Quem escolhe é src/composicao/fonte.ts, pela variável FONTE_DADOS.
// As entradas chegam como o usuário digitou (ex.: valor "12,34"); validar e converter é da Parte A.

import type {
  ContasPatrimonioVM,
  EnviarPrintVM,
  FormularioLancamentoVM,
  ResumoPainelVM,
  ResumoSyncHeader,
  RevisarPrintVM,
  TransacoesVM,
} from './viewmodels';
import type { FormatoExportacao } from './rotas';

/**
 * Resultado de toda ação. Mensagens já escritas para o usuário, com ação quando houver (spec 14).
 * `redirecionarPara` é um endereço montado pelas funções de `paginas.ts`.
 */
export type ResultadoAcao =
  | { ok: true; mensagem?: string; redirecionarPara?: string }
  | { ok: false; mensagem: string; campos?: Readonly<Record<string, string>> };

export interface FiltrosTransacoes {
  /** `YYYY-MM`; ausente = mês atual. */
  mes?: string;
  /** Id da conta (`OpcaoVM.valor`); ausente = todas. */
  conta?: string;
  /** Id da categoria (`OpcaoVM.valor`); ausente = todas. */
  categoria?: string;
  busca?: string;
}

export interface ParametrosRevisao {
  /** Id da importação em revisão. */
  importId?: string;
}

export interface NovoLancamentoEntrada {
  contaId: string;
  /** `YYYY-MM-DD`. */
  data: string;
  descricao: string;
  /** Como digitado, sem sinal (ex.: "1.234,56"). */
  valor: string;
  sentido: 'saida' | 'entrada';
  categoriaId?: string;
}

export interface RecategorizarEntrada {
  transacaoId: string;
  categoriaId: string;
  alcance: 'so_esta' | 'sempre_estabelecimento';
}

export interface ExcluirTransacaoEntrada {
  transacaoId: string;
}

export interface EditarLinhaImportadaEntrada {
  importId: string;
  linhaId: string;
  data?: string;
  descricao?: string;
  valor?: string;
}

export interface AdicionarLinhaImportadaEntrada {
  importId: string;
  data: string;
  descricao: string;
  valor: string;
}

export interface DescartarLinhaImportadaEntrada {
  importId: string;
  linhaId: string;
}

export interface ConfirmarImportacaoEntrada {
  importId: string;
  /** Saldo mostrado no print, como digitado, quando o usuário informar. */
  saldoInformado?: string;
}

export interface SincronizarEntrada {
  /** Ausente = todas as conexões. */
  conexaoId?: string;
}

export interface ReceberPrintEntrada {
  imagem: Blob;
  /** `YYYY-MM-DD`. */
  capturadoEm: string;
}

export interface ArquivoExportado {
  nomeArquivo: string;
  tipoConteudo: string;
  conteudo: string;
}

export interface FonteDeDados {
  /** `previa` mostra a FaixaPrevia; `real` é o banco de verdade. */
  readonly modo: 'previa' | 'real';

  // Consultas: uma por tela.
  cabecalho(): Promise<ResumoSyncHeader>;
  painel(mes?: string): Promise<ResumoPainelVM>;
  transacoes(filtros: FiltrosTransacoes): Promise<TransacoesVM>;
  contas(): Promise<ContasPatrimonioVM>;
  formularioLancamento(): Promise<FormularioLancamentoVM>;
  enviarPrint(): Promise<EnviarPrintVM>;
  revisarPrint(parametros: ParametrosRevisao): Promise<RevisarPrintVM>;

  // Ações: uma por botão.
  criarLancamento(entrada: NovoLancamentoEntrada): Promise<ResultadoAcao>;
  recategorizar(entrada: RecategorizarEntrada): Promise<ResultadoAcao>;
  excluirTransacao(entrada: ExcluirTransacaoEntrada): Promise<ResultadoAcao>;
  receberPrint(entrada: ReceberPrintEntrada): Promise<ResultadoAcao>;
  editarLinhaImportada(entrada: EditarLinhaImportadaEntrada): Promise<ResultadoAcao>;
  adicionarLinhaImportada(entrada: AdicionarLinhaImportadaEntrada): Promise<ResultadoAcao>;
  descartarLinhaImportada(entrada: DescartarLinhaImportadaEntrada): Promise<ResultadoAcao>;
  confirmarImportacao(entrada: ConfirmarImportacaoEntrada): Promise<ResultadoAcao>;
  sincronizarAgora(entrada: SincronizarEntrada): Promise<ResultadoAcao>;
  exportar(formato: FormatoExportacao): Promise<ArquivoExportado>;
}
