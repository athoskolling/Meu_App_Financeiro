// Lógica pura do formulário de lançamento manual. Não converte nem valida valores:
// o texto digitado vai como está para o servidor (validar e converter é da Parte A).

import type { NovoLancamentoEntrada } from '../../contrato';

export interface ValoresLancamento {
  contaId: string;
  data: string;
  descricao: string;
  valor: string;
  sentido: 'saida' | 'entrada';
  categoriaId: string;
}

function texto(dados: FormData, nome: string): string {
  const v = dados.get(nome);
  return typeof v === 'string' ? v : '';
}

/** Lê os campos do formulário como o usuário digitou. */
export function lerValoresLancamento(dados: FormData): ValoresLancamento {
  return {
    contaId: texto(dados, 'contaId'),
    data: texto(dados, 'data'),
    descricao: texto(dados, 'descricao'),
    valor: texto(dados, 'valor'),
    sentido: texto(dados, 'sentido') === 'entrada' ? 'entrada' : 'saida',
    categoriaId: texto(dados, 'categoriaId'),
  };
}

/** Monta a entrada do contrato; categoria vazia vira ausente. */
export function montarEntradaLancamento(dados: FormData): NovoLancamentoEntrada {
  const v = lerValoresLancamento(dados);
  const entrada: NovoLancamentoEntrada = {
    contaId: v.contaId,
    data: v.data,
    descricao: v.descricao,
    valor: v.valor,
    sentido: v.sentido,
  };
  return v.categoriaId === '' ? entrada : { ...entrada, categoriaId: v.categoriaId };
}

/** Só aceita caminhos internos vindos do servidor. */
export function destinoSeguro(caminho: string | undefined): string | undefined {
  if (caminho === undefined) return undefined;
  return caminho.startsWith('/') && !caminho.startsWith('//') ? caminho : undefined;
}
