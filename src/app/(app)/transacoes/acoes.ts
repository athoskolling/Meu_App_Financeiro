'use server';

// Ação do lançamento manual (B4). Só repassa o texto digitado para `criarLancamento` do contrato;
// validação e conversão do valor são da fonte de dados.

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { PAGINAS, type ResultadoAcao } from '../../../contrato';
import { obterFonte } from '../../../composicao/fonte';
import {
  destinoSeguro,
  montarEntradaLancamento,
} from '../../../components/lancamento/lancamento-form';

export async function criarLancamentoAcao(
  _anterior: ResultadoAcao | null,
  formData: FormData,
): Promise<ResultadoAcao> {
  let resultado: ResultadoAcao;
  try {
    const fonte = await obterFonte();
    resultado = await fonte.criarLancamento(montarEntradaLancamento(formData));
  } catch {
    return {
      ok: false,
      mensagem: 'Não foi possível salvar o lançamento agora. Tente de novo em instantes.',
    };
  }
  if (!resultado.ok) return resultado;
  revalidatePath(PAGINAS.transacoes);
  revalidatePath(PAGINAS.painel);
  const destino = destinoSeguro(resultado.redirecionarPara);
  if (destino) redirect(destino);
  return resultado;
}
