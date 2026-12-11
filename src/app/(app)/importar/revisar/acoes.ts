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

/** O contrato não tem "descartar importação"; descarta as linhas novas uma a uma e para no 1º erro. */
export async function descartarLinhasAcao(entrada: {
  importId: string;
  linhaIds: readonly string[];
}): Promise<ResultadoAcao> {
  const fonte = await obterFonte();
  for (const linhaId of entrada.linhaIds) {
    const r = await fonte.descartarLinhaImportada({ importId: entrada.importId, linhaId });
    if (!r.ok) return atualizarTela(r);
  }
  return atualizarTela({ ok: true, mensagem: 'Print descartado. Nada foi gravado.' });
}

export async function confirmarImportacaoAcao(entrada: ConfirmarImportacaoEntrada) {
  const fonte = await obterFonte();
  return atualizarTela(await fonte.confirmarImportacao(entrada));
}
