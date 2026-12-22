import { unstable_rethrow } from 'next/navigation';
import type { ResultadoAcao } from '../../contrato';

/**
 * Chama a ação e troca a falha de transporte por uma mensagem. Quando a ação redireciona, o Next
 * rejeita a promessa com um erro de controle: ele segue adiante, porque o lançamento foi gravado.
 */
export async function enviarLancamento(acao: () => Promise<ResultadoAcao>): Promise<ResultadoAcao> {
  try {
    return await acao();
  } catch (erro) {
    unstable_rethrow(erro);
    return {
      ok: false,
      mensagem:
        'Não foi possível confirmar o resultado. Atualize a página para ver o que foi gravado.',
    };
  }
}
