// Regras puras da tela Revisar (B9): validação do que o usuário digitou antes de chamar as ações
// do contrato e mensagens de erro. Nada aqui calcula regra financeira; converter e validar o
// valor de verdade é da Parte A (contrato), aqui só se evita enviar campo vazio.

import type { AdicionarLinhaImportadaEntrada, ResultadoAcao } from '../../contrato';

export const ERRO_ACAO =
  'Não foi possível confirmar o resultado. Atualize a página para ver o que foi gravado.';

export interface CamposNovaLinha {
  data: string;
  descricao: string;
  valor: string;
}

export type ValidacaoNovaLinha =
  | { ok: true; entrada: Omit<AdicionarLinhaImportadaEntrada, 'importId'> }
  | { ok: false; mensagem: string; campo: keyof CamposNovaLinha };

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Confere ano, mês e dia (inclusive bissexto): a data tem de sobreviver à ida e volta. */
export function dataExiste(data: string): boolean {
  if (!DATA_ISO.test(data)) return false;
  const d = new Date(`${data}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data;
}

export function validarNovaLinha(campos: CamposNovaLinha): ValidacaoNovaLinha {
  const data = campos.data.trim();
  const descricao = campos.descricao.trim();
  const valor = campos.valor.trim();
  if (!dataExiste(data)) {
    return { ok: false, campo: 'data', mensagem: 'Informe uma data que exista, como 2026-10-12.' };
  }
  if (descricao === '') {
    return { ok: false, campo: 'descricao', mensagem: 'Escreva a descrição da linha.' };
  }
  if (valor === '') {
    return { ok: false, campo: 'valor', mensagem: 'Digite o valor da linha, por exemplo 12,50.' };
  }
  return { ok: true, entrada: { data, descricao, valor } };
}

/** Valor digitado na edição: vazio não é enviado. */
export function validarValorEditado(valor: string): ResultadoValidacaoValor {
  const limpo = valor.trim();
  if (limpo === '') {
    return { ok: false, mensagem: 'Digite o valor com duas casas, por exemplo 31,50.' };
  }
  return { ok: true, valor: limpo };
}

export type ResultadoValidacaoValor = { ok: true; valor: string } | { ok: false; mensagem: string };

/** Ids das linhas que o "Descartar linhas novas" remove: só as novas, nunca as já importadas. */
export function idsParaDescartar(
  linhas: readonly { id: string; duplicada: boolean }[],
): readonly string[] {
  return linhas.filter((l) => !l.duplicada).map((l) => l.id);
}

/** Uma chamada que falha em rede vira `ResultadoAcao` com mensagem clara, sem lançar. */
export async function executarAcao(chamada: () => Promise<ResultadoAcao>): Promise<ResultadoAcao> {
  try {
    return await chamada();
  } catch {
    return { ok: false, mensagem: ERRO_ACAO };
  }
}

/** Resultado local da Parte B: além do contrato, diz se a tela precisa reler o estado real. */
export type ResultadoRevisao = ResultadoAcao & { precisaAtualizar?: boolean };

/**
 * Como `executarAcao`, mas marca `precisaAtualizar` quando a resposta se perdeu (quem perdeu a
 * resposta não sabe o que foi gravado). Ações que já devolvem `precisaAtualizar` passam direto.
 */
export async function executarAcaoRevisao(
  chamada: () => Promise<ResultadoRevisao>,
): Promise<ResultadoRevisao> {
  try {
    return await chamada();
  } catch {
    return { ok: false, mensagem: ERRO_ACAO, precisaAtualizar: true };
  }
}

/** Para onde o foco vai quando a pergunta de descarte abre ou fecha. */
export function alvoDoFocoDescarte(
  estavaAberta: boolean,
  estaAberta: boolean,
): 'cancelar' | 'origem' | null {
  if (!estavaAberta && estaAberta) return 'cancelar';
  if (estavaAberta && !estaAberta) return 'origem';
  return null;
}
