'use server';

import { obterFonte } from '../../../composicao/fonte';
import type { ResultadoAcao } from '../../../contrato';

/** Dispara a sincronização das conexões bancárias na fonte ativa do servidor. */
export async function sincronizarAgoraAcao(): Promise<ResultadoAcao> {
  const fonte = await obterFonte();
  return fonte.sincronizarAgora({});
}
