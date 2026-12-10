// Caminhos e construtores de links internos da fonte de prévia (escritos uma única vez).

const CAMINHO_PAINEL = '/';
const CAMINHO_TRANSACOES = '/transacoes';
const CAMINHO_CONTAS = '/contas';
const CAMINHO_IMPORTAR = '/importar';
const CAMINHO_REVISAR_IMPORTACAO = '/importar/revisar';

export type CodigoEstadoRevisaoPrevia = 'aguardando' | 'erro' | 'confere' | 'confirmado';

function comParametros(caminho: string, entradas: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [chave, valor] of Object.entries(entradas)) {
    if (valor !== undefined && valor !== '') {
      params.set(chave, valor);
    }
  }
  const query = params.toString();
  return query ? `${caminho}?${query}` : caminho;
}

export const ROTAS_PREVIA = {
  painel: (mes?: string) => comParametros(CAMINHO_PAINEL, { mes }),
  transacoes: (filtros: { mes?: string; conta?: string } = {}) =>
    comParametros(CAMINHO_TRANSACOES, { mes: filtros.mes, conta: filtros.conta }),
  contas: () => CAMINHO_CONTAS,
  importar: () => CAMINHO_IMPORTAR,
  revisarImportacao: (estado?: CodigoEstadoRevisaoPrevia) =>
    comParametros(CAMINHO_REVISAR_IMPORTACAO, { estado }),
} as const;
