'use server';

// Ações da tela Revisar (B9). Cada uma chama só a ação equivalente do contrato (`FonteDeDados`);
// nenhuma regra financeira fica aqui. Na prévia, a fonte responde sem gravar nada.

import { revalidatePath } from 'next/cache';
import {
  PAGINAS,
  type AdicionarLinhaImportadaEntrada,
  type ConfirmarImportacaoEntrada,
  type EditarLinhaImportadaEntrada,
  type ResultadoAcao,
} from '../../../../contrato';
import type { ResultadoRevisao } from '../../../../components/importar/revisao-acoes';
import { obterFonte } from '../../../../composicao/fonte';

function atualizarTela(resultado: ResultadoAcao): ResultadoAcao {
  if (resultado.ok) revalidatePath(PAGINAS.revisao);
  return resultado;
}

export async function editarLinhaAcao(entrada: EditarLinhaImportadaEntrada) {
  const fonte = await obterFonte();
  return atualizarTela(await fonte.editarLinhaImportada(entrada));
}

export async function adicionarLinhaAcao(entrada: AdicionarLinhaImportadaEntrada) {
  const fonte = await obterFonte();
  return atualizarTela(await fonte.adicionarLinhaImportada(entrada));
}

export async function descartarLinhaAcao(entrada: { importId: string; linhaId: string }) {
  const fonte = await obterFonte();
  return atualizarTela(await fonte.descartarLinhaImportada(entrada));
}

function semPontoFinal(texto: string): string {
  return texto.trim().replace(/[.\s]+$/, '');
}

function plural(n: number, singular: string, pluralTexto: string): string {
  return n === 1 ? singular : pluralTexto;
}

/**
 * O contrato não tem "descartar importação" (exigiria ADR). Esta ação descarta só as linhas novas
 * que a tela mandou, uma a uma, e para no primeiro erro. A mensagem diz exatamente o que saiu.
 */
export async function descartarLinhasAcao(entrada: {
  importId: string;
  linhaIds: readonly string[];
}): Promise<ResultadoRevisao> {
  const total = entrada.linhaIds.length;
  let removidas = 0;
  let falha: string | null = null;
  let excecao = false;
  try {
    const fonte = await obterFonte();
    for (const linhaId of entrada.linhaIds) {
      const r = await fonte.descartarLinhaImportada({ importId: entrada.importId, linhaId });
      if (!r.ok) {
        falha = r.mensagem;
        break;
      }
      removidas = removidas + 1;
    }
  } catch {
    // Sem expor a mensagem técnica do erro.
    falha = null;
    excecao = true;
  }

  if (removidas > 0) revalidatePath(PAGINAS.revisao);

  if (falha === null && !excecao) {
    return {
      ok: true,
      mensagem: `${removidas} ${plural(removidas, 'linha nova descartada', 'linhas novas descartadas')}.`,
    };
  }
  if (excecao) {
    return {
      ok: false,
      mensagem:
        'Não foi possível confirmar quantas linhas foram descartadas. Atualize a página para ver o que foi gravado.',
      precisaAtualizar: true,
    };
  }
  const motivo = `A linha seguinte não pôde ser descartada: ${semPontoFinal(falha ?? '')}.`;
  if (removidas === 0) {
    return {
      ok: false,
      mensagem: `Nenhuma linha foi descartada: ${semPontoFinal(falha ?? '')}. Tente de novo.`,
    };
  }
  return {
    ok: false,
    mensagem: `${removidas} de ${total} ${total === 1 ? 'linha descartada' : 'linhas descartadas'}. ${motivo} Tente de novo.`,
  };
}

export async function confirmarImportacaoAcao(entrada: ConfirmarImportacaoEntrada) {
  const fonte = await obterFonte();
  return atualizarTela(await fonte.confirmarImportacao(entrada));
}

/** Só pede à tela para reler o estado real depois de um erro de transporte. */
// eslint-disable-next-line @typescript-eslint/require-await -- todo export de 'use server' precisa ser async
export async function atualizarRevisaoAcao(): Promise<ResultadoAcao> {
  revalidatePath(PAGINAS.revisao);
  return { ok: true };
}
