'use server';

import { revalidatePath } from 'next/cache';
import { obterFonte } from '../../../composicao/fonte';
import type { ResultadoAcao } from '../../../contrato';

/** Dispara a sincronização das conexões bancárias na fonte ativa do servidor. */
export async function sincronizarAgoraAcao(): Promise<ResultadoAcao> {
  let resultado: ResultadoAcao;
  try {
    const fonte = await obterFonte();
    resultado = await fonte.sincronizarAgora({});
  } catch {
    // O botão fica no cabeçalho de todas as telas: uma exceção aqui trocaria a tela inteira.
    return { ok: false, mensagem: 'Não foi possível sincronizar agora. Tente de novo.' };
  }
  // Saldos, lançamentos e o status do cabeçalho mudam em todas as telas.
  if (resultado.ok) revalidatePath('/', 'layout');
  return resultado;
}
