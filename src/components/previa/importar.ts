import type { EnviarPrintVM } from '../contratos/ui';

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
