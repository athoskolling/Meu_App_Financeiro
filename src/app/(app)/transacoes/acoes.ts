'use server';

// Ações da tela Transações (B4 e B5). Cada uma valida a entrada e chama só a ação equivalente do
// contrato (`FonteDeDados`); nenhuma regra financeira fica aqui. Depois de gravar, a página é
// relida; como a URL não muda, os filtros e a busca (searchParams) continuam os mesmos.

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  PAGINAS,
  type ExcluirTransacaoEntrada,
  type RecategorizarEntrada,
  type ResultadoAcao,
} from '../../../contrato';
import { obterFonte } from '../../../composicao/fonte';
import {
  destinoSeguro,
  montarEntradaLancamento,
} from '../../../components/lancamento/lancamento-form';
import {
  ERRO_ACAO_TRANSACAO,
  OPCOES_ALCANCE,
  mensagemDoResultado,
} from '../../../components/transacoes/acoes-transacao';

function atualizarTela(resultado: ResultadoAcao): ResultadoAcao {
  if (resultado.ok) {
    revalidatePath(PAGINAS.transacoes);
    return resultado;
  }
  return { ...resultado, mensagem: mensagemDoResultado(resultado, ERRO_ACAO_TRANSACAO) };
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : '';
}

const ENTRADA_INVALIDA: ResultadoAcao = {
  ok: false,
  mensagem:
    'Não foi possível identificar a transação ou a categoria. Atualize a página e tente de novo.',
};

export async function recategorizarAcao(entrada: RecategorizarEntrada): Promise<ResultadoAcao> {
  const alcanceValido = OPCOES_ALCANCE.some(
    (o) => o.valor === (entrada as { alcance?: unknown })?.alcance,
  );
  if (texto(entrada?.transacaoId) === '' || texto(entrada?.categoriaId) === '' || !alcanceValido) {
    return ENTRADA_INVALIDA;
  }
  try {
    const fonte = await obterFonte();
    return atualizarTela(
      await fonte.recategorizar({
        transacaoId: texto(entrada.transacaoId),
        categoriaId: texto(entrada.categoriaId),
        alcance: entrada.alcance,
      }),
    );
  } catch {
    return { ok: false, mensagem: ERRO_ACAO_TRANSACAO };
  }
}

export async function excluirTransacaoAcao(
  entrada: ExcluirTransacaoEntrada,
): Promise<ResultadoAcao> {
  if (texto(entrada?.transacaoId) === '') return ENTRADA_INVALIDA;
  try {
    const fonte = await obterFonte();
    return atualizarTela(await fonte.excluirTransacao({ transacaoId: texto(entrada.transacaoId) }));
  } catch {
    return { ok: false, mensagem: ERRO_ACAO_TRANSACAO };
  }
}

// Lançamento manual (B4): só repassa o texto digitado; validar e converter o valor é da fonte.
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
  // Já nesta tela, redirecionar só apagaria a confirmação; a lista é relida pelo revalidatePath.
  if (destino && destino !== PAGINAS.transacoes) redirect(destino);
  return resultado;
}
