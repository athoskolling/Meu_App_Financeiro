import type { ContasPatrimonioVM } from '../contratos/ui';

export const CONTAS_PREVIA: ContasPatrimonioVM = {
  patrimonioFormatado: 'R$ 8.050,40',
  percentualContas: 41,
  percentualCaixinhas: 59,
  descricaoBarra: 'Contas: R$ 3.300,40, 41 por cento. Caixinhas: R$ 4.750,00, 59 por cento.',
  totalContasFormatado: 'R$ 3.300,40',
  totalCaixinhasFormatado: 'R$ 4.750,00',
  ressalva: 'A fatura aberta (R$ 612,30) e o saldo do Caju (R$ 438,10) ficam de fora desta soma.',
  contas: [
    {
      id: 'santander',
      nome: 'Santander, conta corrente',
      nota: 'Atualizada hoje, 06:12',
      saldoFormatado: 'R$ 1.284,07',
      estadoSelo: 'confere',
    },
    {
      id: 'nubank-conta',
      nome: 'Nubank, conta',
      nota: 'Diferença de R$ 23,90 desde 9 out',
      saldoFormatado: 'R$ 2.016,33',
      estadoSelo: 'verificar',
    },
    {
      id: 'nubank-cartao',
      nome: 'Nubank, cartão',
      nota: 'Fatura aberta, fecha em 20 out',
      saldoFormatado: 'R$ 612,30',
      estadoSelo: 'confere',
    },
    {
      id: 'caju',
      nome: 'Caju, benefício alimentação',
      nota: 'Último print em 12 out',
      saldoFormatado: 'R$ 438,10',
      estadoSelo: 'confere',
    },
  ],
  caixinhas: [
    {
      id: 'reserva',
      nome: 'Reserva de emergência',
      detalhe: 'Caixinha do Nubank, lida como CDB, atualizada hoje',
      valorFormatado: 'R$ 2.350,00',
    },
    {
      id: 'viagem',
      nome: 'Viagem',
      detalhe: 'Caixinha do Nubank, lida como CDB, atualizada hoje',
      valorFormatado: 'R$ 1.620,00',
    },
    {
      id: 'notebook',
      nome: 'Notebook',
      detalhe: 'Caixinha do Nubank, lida como CDB, atualizada hoje',
      valorFormatado: 'R$ 780,00',
    },
  ],
  resumoConexoes: '2 de 5 conexões do MeuPluggy em uso.',
  conexoes: [
    {
      id: 'santander',
      instituicao: 'Santander',
      statusTexto: 'Ativa, atualizada hoje 06:12',
      expirada: false,
    },
    {
      id: 'nubank',
      instituicao: 'Nubank',
      statusTexto: 'Ativa, atualizada hoje 06:12',
      expirada: false,
    },
  ],
  notaConexoes: 'Se o banco pedir uma nova autorização, o botão Reconectar leva ao MeuPluggy.',
  backup: {
    mensagem: 'Último dump do banco: 18 set. Hora de fazer o próximo em 18 out.',
  },
};
