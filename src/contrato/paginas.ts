// Contrato (ADR-0032, item c): endereços das páginas e funções puras que montam os links.
// As duas partes usam só isto: ninguém escreve caminho nem `?parametro=` à mão.

export const PAGINAS = {
  painel: '/',
  transacoes: '/transacoes',
  contas: '/contas',
  importar: '/importar',
  revisao: '/importar/revisar',
  entrar: '/entrar',
} as const;

/** Nomes dos parâmetros de busca (query string) das páginas. Um nome só para cada coisa. */
export const PARAMETROS_URL = {
  mes: 'mes',
  conta: 'conta',
  categoria: 'categoria',
  busca: 'busca',
  importId: 'importId',
} as const;

type ValoresParametros = Partial<Record<keyof typeof PARAMETROS_URL, string | undefined>>;

function comParametros(caminho: string, valores: ValoresParametros): string {
  const params = new URLSearchParams();
  for (const chave of Object.keys(PARAMETROS_URL) as (keyof typeof PARAMETROS_URL)[]) {
    const valor = valores[chave];
    if (valor !== undefined && valor !== '') params.set(PARAMETROS_URL[chave], valor);
  }
  const query = params.toString();
  return query ? `${caminho}?${query}` : caminho;
}

/** `mes` é `YYYY-MM`; ausente = mês atual. */
export const hrefPainel = (opcoes: { mes?: string } = {}): string =>
  comParametros(PAGINAS.painel, { mes: opcoes.mes });

/** `conta` e `categoria` são ids (`OpcaoVM.valor`); ausente = todas. */
export const hrefTransacoes = (
  opcoes: { mes?: string; conta?: string; categoria?: string; busca?: string } = {},
): string =>
  comParametros(PAGINAS.transacoes, {
    mes: opcoes.mes,
    conta: opcoes.conta,
    categoria: opcoes.categoria,
    busca: opcoes.busca,
  });

export const hrefContas = (): string => PAGINAS.contas;

export const hrefImportar = (): string => PAGINAS.importar;

export const hrefRevisao = (opcoes: { importId?: string } = {}): string =>
  comParametros(PAGINAS.revisao, { importId: opcoes.importId });

export const hrefEntrar = (): string => PAGINAS.entrar;
