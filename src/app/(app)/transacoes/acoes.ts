'use server';

// Ações da tela Transações (B5). Cada uma chama só a ação equivalente do contrato
// (`FonteDeDados`); nenhuma regra financeira fica aqui. Depois de gravar, a página é relida;
// como a URL não muda, os filtros e a busca (searchParams) continuam os mesmos.

import { revalidatePath } from 'next/cache';
import {
  PAGINAS,
  type ExcluirTransacaoEntrada,
  type RecategorizarEntrada,
  type ResultadoAcao,
} from '../../../contrato';
import { obterFonte } from '../../../composicao/fonte';

function atualizarTela(resultado: ResultadoAcao): ResultadoAcao {
  if (resultado.ok) revalidatePath(PAGINAS.transacoes);
  return resultado;
}

export async function recategorizarAcao(entrada: RecategorizarEntrada): Promise<ResultadoAcao> {
  const fonte = await obterFonte();
  return atualizarTela(await fonte.recategorizar(entrada));
}

export async function excluirTransacaoAcao(
  entrada: ExcluirTransacaoEntrada,
): Promise<ResultadoAcao> {
  const fonte = await obterFonte();
  return atualizarTela(await fonte.excluirTransacao(entrada));
}
