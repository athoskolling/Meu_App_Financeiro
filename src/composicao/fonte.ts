// Composição (ADR-0031): o único lugar que conhece as duas implementações do contrato.
// Só muda por ADR e branch estrutura/{slug}.

import type { FonteDeDados } from '../contrato';

export type ModoFonte = FonteDeDados['modo'];

export function modoDaFonte(valor: string | undefined): ModoFonte {
  return valor?.trim() === 'real' ? 'real' : 'previa';
}

export async function obterFonte(
  valor: string | undefined = process.env.FONTE_DADOS,
): Promise<FonteDeDados> {
  if (modoDaFonte(valor) === 'real') {
    const { criarFonteReal } = await import('../infrastructure/fonte-real');
    return criarFonteReal();
  }
  const { fontePrevia } = await import('../components/previa/fonte-previa');
  return fontePrevia;
}
