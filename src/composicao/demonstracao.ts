// Composição da prévia (ADR-0032): o que só existe na demonstração e não faz parte do contrato.
// A fonte real nunca vê isto; as páginas pedem aqui e só recebem algo quando o modo é "previa".

import type { EstadoPreviaTela } from '../components/importar/TelaRevisarPrint';
import type { FonteDeDados } from '../contrato';

/** Seletor dos cenários de demonstração da revisão de print; `undefined` fora da prévia. */
export async function obterSeletorRevisaoPrevia(
  fonte: Pick<FonteDeDados, 'modo'>,
  importId?: string,
): Promise<readonly EstadoPreviaTela[] | undefined> {
  if (fonte.modo !== 'previa') return undefined;
  const { obterEstadosPreviaRevisao } = await import('../components/previa/importar');
  return obterEstadosPreviaRevisao(importId);
}
