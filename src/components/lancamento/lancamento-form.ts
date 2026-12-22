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

const ORIGEM_INTERNA = 'http://interno.invalid';

/** Só aceita caminhos internos; devolve o caminho normalizado ou `undefined`. */
export function destinoSeguro(caminho: string | undefined): string | undefined {
  if (caminho === undefined || !caminho.startsWith('/')) return undefined;
  // eslint-disable-next-line no-control-regex -- recusa barra invertida e caracteres de controle de propósito
  if (/[\\\u0000-\u001f\u007f]/.test(caminho)) return undefined;
  try {
    const url = new URL(caminho, ORIGEM_INTERNA);
    if (url.origin !== ORIGEM_INTERNA) return undefined;
    const normalizado = `${url.pathname}${url.search}${url.hash}`;
    // A normalização pode produzir "//", que o navegador leria como outro site.
    if (normalizado.startsWith('//')) return undefined;
    return new URL(normalizado, ORIGEM_INTERNA).origin === ORIGEM_INTERNA ? normalizado : undefined;
  } catch {
    return undefined;
  }
}

/** Ordem dos campos na tela; o foco vai para o primeiro com erro. */
const ORDEM_CAMPOS = ['sentido', 'contaId', 'data', 'descricao', 'valor', 'categoriaId'] as const;

/** Nome do primeiro campo (na ordem da tela) que tem erro, ou `undefined`. */
export function alvoDoFocoErro(
  campos: Readonly<Record<string, string>> | undefined,
): (typeof ORDEM_CAMPOS)[number] | undefined {
  if (!campos) return undefined;
  return ORDEM_CAMPOS.find((nome) => Boolean(campos[nome]));
}
