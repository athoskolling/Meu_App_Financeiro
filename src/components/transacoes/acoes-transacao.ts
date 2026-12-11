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
      'Muda esta e as outras já existentes do mesmo estabelecimento que você não alterou à mão, e os próximos já chegam nessa categoria.',
  },
];

export const ERRO_ACAO_TRANSACAO =
  'Não foi possível confirmar o resultado. Atualize a página para ver o que foi gravado.';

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
  if (campos.transacaoId.trim() === '') {
    return { ok: false, mensagem: 'Não foi possível identificar a transação. Atualize a página.' };
  }
  if (campos.categoriaId.trim() === '') {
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
  const mensagem = typeof resultado.mensagem === 'string' ? resultado.mensagem.trim() : '';
  return mensagem === '' ? ERRO_ACAO_TRANSACAO : resultado.mensagem;
}
