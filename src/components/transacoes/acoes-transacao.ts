// Regras puras das ações da tela Transações (B5): textos dos alcances, validação do que o usuário
// escolheu e mensagens de erro. Nada aqui calcula regra financeira; recategorizar e excluir de
// verdade é da fonte de dados (contrato).

import type { ExcluirTransacaoEntrada, RecategorizarEntrada, ResultadoAcao } from '../../contrato';

export type AlcanceRecategorizacao = RecategorizarEntrada['alcance'];

export interface OpcaoAlcance {
  valor: AlcanceRecategorizacao;
  rotulo: string;
  explicacao: string;
}

export const OPCOES_ALCANCE: readonly OpcaoAlcance[] = [
  {
    valor: 'so_esta',
    rotulo: 'Só esta transação',
    explicacao: 'Muda a categoria só deste lançamento. Os outros ficam como estão.',
  },
  {
    valor: 'sempre_estabelecimento',
    rotulo: 'Sempre este estabelecimento',
    explicacao:
      'Muda este lançamento e guarda a regra: os próximos do mesmo estabelecimento já chegam nessa categoria.',
  },
];

export const ERRO_ACAO_TRANSACAO =
  'Não foi possível concluir. Nada foi alterado que você possa ter perdido: atualize a página e tente de novo.';

export const TEXTO_EXCLUSAO =
  'A exclusão é lógica: o lançamento sai da lista e dos totais, mas não é apagado de vez.';

/** Funções que a página entrega à tela (server actions); a tela não importa o servidor. */
export interface AcoesTransacoes {
  recategorizar: (entrada: RecategorizarEntrada) => Promise<ResultadoAcao>;
  excluir: (entrada: ExcluirTransacaoEntrada) => Promise<ResultadoAcao>;
}

export type ValidacaoRecategorizacao =
  { ok: true; entrada: RecategorizarEntrada } | { ok: false; mensagem: string };

export function validarRecategorizacao(campos: {
  transacaoId: string;
  categoriaId: string;
  categoriaAtualId?: string;
  alcance: string;
}): ValidacaoRecategorizacao {
  if (campos.categoriaId === '') {
    return { ok: false, mensagem: 'Escolha a nova categoria.' };
  }
  const alcance = OPCOES_ALCANCE.find((o) => o.valor === campos.alcance);
  if (!alcance) {
    return { ok: false, mensagem: 'Escolha se a mudança vale só para esta transação ou sempre.' };
  }
  if (campos.categoriaId === campos.categoriaAtualId && alcance.valor === 'so_esta') {
    return { ok: false, mensagem: 'Esta já é a categoria da transação. Escolha outra.' };
  }
  return {
    ok: true,
    entrada: {
      transacaoId: campos.transacaoId,
      categoriaId: campos.categoriaId,
      alcance: alcance.valor,
    },
  };
}

/** Resposta da ação com texto garantido: sucesso sem mensagem ganha uma frase padrão. */
export function mensagemDoResultado(resultado: ResultadoAcao, padraoOk: string): string {
  if (resultado.ok) return resultado.mensagem ?? padraoOk;
  return resultado.mensagem;
}
