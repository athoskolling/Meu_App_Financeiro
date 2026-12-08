import type { ContasPatrimonioVM } from '../../contrato';
import {
  ATUALIZADA_HOJE_TEXTO,
  CAIXINHAS_DADOS_PREVIA,
  CONEXAO_ATUALIZADA_HOJE_TEXTO,
  CONEXOES_DADOS_PREVIA,
  CONTAS_DADOS_PREVIA,
} from './dados';
import {
  formatarDataCurtaPrevia,
  formatarMoedaPrevia,
  percentualInteiroPrevia,
  somarCentavos,
} from './formatar';

const { santander, nubankConta, nubankCartao, caju } = CONTAS_DADOS_PREVIA;

const TOTAL_CONTAS_CENTAVOS = somarCentavos([santander.saldoCentavos, nubankConta.saldoCentavos]);
const TOTAL_CAIXINHAS_CENTAVOS = somarCentavos(
  CAIXINHAS_DADOS_PREVIA.map((caixinha) => caixinha.valorCentavos),
);
const PATRIMONIO_CENTAVOS = somarCentavos([TOTAL_CONTAS_CENTAVOS, TOTAL_CAIXINHAS_CENTAVOS]);

const PERCENTUAL_CONTAS = percentualInteiroPrevia(TOTAL_CONTAS_CENTAVOS, PATRIMONIO_CENTAVOS);
const PERCENTUAL_CAIXINHAS = 100 - PERCENTUAL_CONTAS;

const TOTAL_CONTAS_FORMATADO = formatarMoedaPrevia(TOTAL_CONTAS_CENTAVOS);
const TOTAL_CAIXINHAS_FORMATADO = formatarMoedaPrevia(TOTAL_CAIXINHAS_CENTAVOS);

export const CONTAS_PREVIA: ContasPatrimonioVM = {
  patrimonioFormatado: formatarMoedaPrevia(PATRIMONIO_CENTAVOS),
  percentualContas: PERCENTUAL_CONTAS,
  percentualCaixinhas: PERCENTUAL_CAIXINHAS,
  descricaoBarra: `Contas: ${TOTAL_CONTAS_FORMATADO}, ${PERCENTUAL_CONTAS} por cento. Caixinhas: ${TOTAL_CAIXINHAS_FORMATADO}, ${PERCENTUAL_CAIXINHAS} por cento.`,
  totalContasFormatado: TOTAL_CONTAS_FORMATADO,
  totalCaixinhasFormatado: TOTAL_CAIXINHAS_FORMATADO,
  ressalva: `A fatura aberta (${formatarMoedaPrevia(nubankCartao.saldoCentavos)}) e o saldo do Caju (${formatarMoedaPrevia(caju.saldoCentavos)}) ficam de fora desta soma.`,
  contas: [
    {
      id: santander.id,
      nome: santander.nomeCompleto,
      nota: ATUALIZADA_HOJE_TEXTO,
      saldoFormatado: formatarMoedaPrevia(santander.saldoCentavos),
      estadoSelo: santander.estadoSelo,
    },
    {
      id: nubankConta.id,
      nome: nubankConta.nomeCompleto,
      nota: `Diferença de ${formatarMoedaPrevia(nubankConta.divergencia.valorCentavos)} desde ${formatarDataCurtaPrevia(nubankConta.divergencia.desdeData)}`,
      saldoFormatado: formatarMoedaPrevia(nubankConta.saldoCentavos),
      estadoSelo: nubankConta.estadoSelo,
    },
    {
      id: nubankCartao.id,
      nome: nubankCartao.nomeCompleto,
      nota: `Fatura aberta, fecha em ${formatarDataCurtaPrevia(nubankCartao.dataFechamentoOutubro)}`,
      saldoFormatado: formatarMoedaPrevia(nubankCartao.saldoCentavos),
      estadoSelo: nubankCartao.estadoSelo,
    },
    {
      id: caju.id,
      nome: caju.nomeCompleto,
      nota: `Último print em ${formatarDataCurtaPrevia(caju.ultimoPrintData)}`,
      saldoFormatado: formatarMoedaPrevia(caju.saldoCentavos),
      estadoSelo: caju.estadoSelo,
    },
  ],
  caixinhas: CAIXINHAS_DADOS_PREVIA.map((caixinha) => ({
    id: caixinha.id,
    nome: caixinha.nome,
    detalhe: caixinha.detalhe,
    valorFormatado: formatarMoedaPrevia(caixinha.valorCentavos),
  })),
  resumoConexoes: `${CONEXOES_DADOS_PREVIA.lista.length} de ${CONEXOES_DADOS_PREVIA.totalSlotsPluggy} conexões do MeuPluggy em uso.`,
  conexoes: CONEXOES_DADOS_PREVIA.lista.map((conexao) => ({
    id: conexao.id,
    instituicao: conexao.instituicao,
    statusTexto: CONEXAO_ATUALIZADA_HOJE_TEXTO,
    expirada: conexao.expirada,
  })),
  notaConexoes: CONEXOES_DADOS_PREVIA.notaConexoes,
  backupMensagem: `Último dump do banco: ${formatarDataCurtaPrevia(CONEXOES_DADOS_PREVIA.backup.ultimoDumpData)}. Hora de fazer o próximo em ${formatarDataCurtaPrevia(CONEXOES_DADOS_PREVIA.backup.proximoDumpData)}.`,
};
