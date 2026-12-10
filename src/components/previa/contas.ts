import type { ContasPatrimonioVM } from '../../contrato';
import {
  ATUALIZADA_HOJE_TEXTO,
  CAIXINHAS_DADOS_PREVIA,
  CONEXAO_ATUALIZADA_HOJE_TEXTO,
  CONEXOES_DADOS_PREVIA,
  CONTAS_DADOS_PREVIA,
  TOTAIS_CONTAS_PREVIA,
} from './dados';
import { formatarDataCurtaPrevia, formatarMoedaPrevia } from './formatar';

const { santander, nubankConta, nubankCartao, caju } = CONTAS_DADOS_PREVIA;

const {
  totalContasCentavos,
  totalCaixinhasCentavos,
  patrimonioCentavos,
  percentualContas,
  percentualCaixinhas,
} = TOTAIS_CONTAS_PREVIA;

const TOTAL_CONTAS_FORMATADO = formatarMoedaPrevia(totalContasCentavos);
const TOTAL_CAIXINHAS_FORMATADO = formatarMoedaPrevia(totalCaixinhasCentavos);

export const CONTAS_PREVIA: ContasPatrimonioVM = {
  patrimonioFormatado: formatarMoedaPrevia(patrimonioCentavos),
  percentualContas,
  percentualCaixinhas,
  descricaoBarra: `Contas: ${TOTAL_CONTAS_FORMATADO}, ${percentualContas} por cento. Caixinhas: ${TOTAL_CAIXINHAS_FORMATADO}, ${percentualCaixinhas} por cento.`,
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
