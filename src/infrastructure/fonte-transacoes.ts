// Métodos da fonte real para a tela de transações (A26): lista, recategorizar e excluir.
// Fica fora de fonte-real.ts para não colidir com as outras issues; lá só entra a ligação.

import type {
  ExcluirTransacaoEntrada,
  FiltrosTransacoes,
  RecategorizarEntrada,
  ResultadoAcao,
  TransacoesVM,
} from '../contrato';
import {
  excluirTransacaoLogica,
  listarTransacoes,
  recategorizarTransacao,
  type RepositorioTransacoes,
  type ResultadoTransacao,
} from '../application/transacoes';
import { banco } from './database/client';
import { criarRepositorioTransacoes } from './database/repositorio-transacoes';
import { env } from './env';
import { log } from './log';

export interface DependenciasTransacoesFonte {
  repositorioTransacoes?: () => RepositorioTransacoes;
  /** Data civil de hoje em America/Sao_Paulo. */
  hoje: () => string;
}

const ERRO_GENERICO = 'Não foi possível concluir agora. Tente de novo em instantes.';

function paraAcao(r: ResultadoTransacao, redirecionarPara: string): ResultadoAcao {
  if (!r.ok) {
    return {
      ok: false,
      mensagem: r.mensagem,
      ...(r.campos !== undefined ? { campos: r.campos } : {}),
    };
  }
  return { ok: true, mensagem: r.mensagem, redirecionarPara };
}

export function criarMetodosTransacoes(deps: DependenciasTransacoesFonte) {
  let cache: RepositorioTransacoes | undefined;
  const repositorio = (): RepositorioTransacoes => {
    cache ??=
      deps.repositorioTransacoes?.() ?? criarRepositorioTransacoes(banco(), env().OWNER_EMAIL);
    return cache;
  };
  const dependencias = () => ({ repositorio: repositorio(), hoje: deps.hoje() });

  return {
    transacoes: async (filtros: FiltrosTransacoes): Promise<TransacoesVM> => {
      try {
        return await listarTransacoes(dependencias(), filtros);
      } catch (e) {
        // Sem valores nem descrições: o log só guarda o nome e o código do erro.
        log.error('transacoes_falhou', e);
        throw e;
      }
    },
    recategorizar: async (entrada: RecategorizarEntrada): Promise<ResultadoAcao> => {
      try {
        return paraAcao(await recategorizarTransacao(dependencias(), entrada), '/transacoes');
      } catch (e) {
        log.error('recategorizar_falhou', e);
        return { ok: false, mensagem: ERRO_GENERICO };
      }
    },
    excluirTransacao: async (entrada: ExcluirTransacaoEntrada): Promise<ResultadoAcao> => {
      try {
        return paraAcao(await excluirTransacaoLogica(dependencias(), entrada), '/transacoes');
      } catch (e) {
        log.error('excluir_transacao_falhou', e);
        return { ok: false, mensagem: ERRO_GENERICO };
      }
    },
  };
}
