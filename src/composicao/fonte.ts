// Composição (ADR-0031): o único lugar que conhece as duas implementações do contrato.
// FONTE_DADOS ausente ou "previa" → dados fictícios (Parte B); "real" → banco (Parte A).
// Só muda por ADR e branch estrutura/{slug}.

import type { FonteDeDados } from '../contrato';

export type ModoFonte = FonteDeDados['modo'];

/** Lê o modo sem lançar: qualquer valor diferente de "real" cai na prévia. */
export function modoDaFonte(valor: string | undefined): ModoFonte {
  return valor?.trim() === 'real' ? 'real' : 'previa';
}

/** A fonte de dados das telas e das rotas de API, escolhida por FONTE_DADOS. */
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
