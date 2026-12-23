// Fonte real (ADR-0031): esqueleto da Parte A. Cada método é implementado pela issue indicada;
// até lá, lança ErroNaoImplementado. Só é usada com FONTE_DADOS=real (src/composicao/fonte.ts).

import { createHash } from 'node:crypto';
import {
  hrefTransacoes,
  type FonteDeDados,
  type FormularioLancamentoVM,
  type LinhaTransacaoVM,
  type NovoLancamentoEntrada,
  type ResultadoAcao,
} from '../contrato';
import {
  criarLancamentoManual,
  type LancamentoGravado,
  type RepositorioLancamentos,
} from '../application/lancamento-manual';
import { exportarDados, type RepositorioExportacao } from '../application/exportar';
import { criarRepositorioExportacao } from './database/exportacao';
import { banco } from './database/client';
import { criarRepositorioLancamentos } from './database/repositorio-lancamentos';
import { env } from './env';
import { log } from './log';
import type { Hash } from '../domain/transactions';
import { exibirBRL } from '../domain/money';
import type { RepositorioTransacoes } from '../application/transacoes';
import { criarMetodosTransacoes } from './fonte-transacoes';

export class ErroNaoImplementado extends Error {
  constructor(metodo: string, issue: string) {
    super(`FonteDeDados.${metodo} ainda não foi implementado na fonte real (issue ${issue}).`);
    this.name = 'ErroNaoImplementado';
  }
}

const falta = (metodo: string, issue: string) => () =>
  Promise.reject(new ErroNaoImplementado(metodo, issue));

/** Dependências substituíveis em teste; em produção vêm do banco e do node:crypto. */
export interface DependenciasFonteReal {
  repositorio?: () => RepositorioLancamentos;
  repositorioTransacoes?: () => RepositorioTransacoes;
  hash?: Hash;
  agora?: () => Date;
  exportacao?: () => RepositorioExportacao;
}

export const sha256: Hash = (entrada) => createHash('sha256').update(entrada, 'utf8').digest('hex');

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const LIMITE_ULTIMOS = 5;

/** Data civil de hoje em America/Sao_Paulo. */
export function hojeSaoPaulo(agora: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

function dataCurta(data: string): string {
  const [, mes, dia] = data.split('-');
  return `${Number(dia)} ${MESES[Number(mes) - 1] ?? ''}`;
}

function paraLinha(l: LancamentoGravado): LinhaTransacaoVM {
  const entrada = l.valor > 0;
  return {
    id: l.id,
    dataCurta: dataCurta(l.data),
    descricao: l.descricao,
    categoria: l.categoriaNome ?? 'Sem categoria',
    conta: l.contaNome,
    valorFormatado: exibirBRL(l.valor),
    tipo: entrada ? 'receita' : 'despesa',
    ...(l.categoriaId !== undefined ? { categoriaId: l.categoriaId } : {}),
    podeExcluir: true,
  };
}

export function criarFonteReal(deps: DependenciasFonteReal = {}): FonteDeDados {
  const hash = deps.hash ?? sha256;
  const agora = deps.agora ?? (() => new Date());
  let cache: RepositorioLancamentos | undefined;
  const repositorio = (): RepositorioLancamentos => {
    if (cache === undefined) {
      cache = deps.repositorio?.() ?? repositorioPadrao();
    }
    return cache;
  };

  const transacoes = criarMetodosTransacoes({
    ...(deps.repositorioTransacoes !== undefined
      ? { repositorioTransacoes: deps.repositorioTransacoes }
      : {}),
    hoje: () => hojeSaoPaulo(agora()),
  });

  return {
    modo: 'real',
    cabecalho: falta('cabecalho', 'A23'),
    painel: falta('painel', 'A25'),
    transacoes: transacoes.transacoes,
    contas: falta('contas', 'A27'),
    formularioLancamento: async (): Promise<FormularioLancamentoVM> => {
      const repo = repositorio();
      const [contas, categorias, ultimos] = await Promise.all([
        repo.listarContas(),
        repo.listarCategorias(),
        repo.ultimosLancamentos(LIMITE_ULTIMOS),
      ]).catch((e: unknown) => {
        // Sem valores, descrições nem e-mail: o log só guarda o nome e o código do erro.
        log.error('formulario_lancamento_falhou', e);
        throw e;
      });
      return {
        contas: contas.map((c) => ({ valor: c.id, rotulo: c.nome })),
        categorias: categorias.map((c) => ({ valor: c.id, rotulo: c.nome })),
        dataPadrao: hojeSaoPaulo(agora()),
        ultimosLancamentos: ultimos.map(paraLinha),
      };
    },
    enviarPrint: falta('enviarPrint', 'A35'),
    revisarPrint: falta('revisarPrint', 'A35'),
    criarLancamento: async (entrada: NovoLancamentoEntrada): Promise<ResultadoAcao> => {
      let r;
      try {
        r = await criarLancamentoManual({ repositorio: repositorio(), hash }, entrada);
      } catch (e) {
        log.error('criar_lancamento_falhou', e);
        return {
          ok: false,
          mensagem: 'Não foi possível salvar o lançamento agora. Tente de novo em instantes.',
        };
      }
      if (!r.ok) return { ok: false, mensagem: r.mensagem, campos: r.campos };
      // O redirecionamento apagaria o aviso de "havia um igual": nesse caso, fica no formulário.
      if (r.haviaIgual) return { ok: true, mensagem: r.mensagem };
      return { ok: true, mensagem: r.mensagem, redirecionarPara: hrefTransacoes() };
    },
    recategorizar: transacoes.recategorizar,
    excluirTransacao: transacoes.excluirTransacao,
    receberPrint: falta('receberPrint', 'A35'),
    editarLinhaImportada: falta('editarLinhaImportada', 'A35'),
    adicionarLinhaImportada: falta('adicionarLinhaImportada', 'A35'),
    descartarLinhaImportada: falta('descartarLinhaImportada', 'A35'),
    confirmarImportacao: falta('confirmarImportacao', 'A35'),
    sincronizarAgora: falta('sincronizarAgora', 'A23'),
    exportar: (formato) =>
      exportarDados(
        {
          repositorio:
            deps.exportacao?.() ?? criarRepositorioExportacao(banco(), env().OWNER_EMAIL),
          agora,
        },
        formato,
      ).catch((e: unknown) => {
        log.error('exportar_falhou', e);
        throw new Error('Não foi possível gerar a exportação agora. Tente de novo em instantes.');
      }),
  };
}

function repositorioPadrao(): RepositorioLancamentos {
  return criarRepositorioLancamentos(banco(), env().OWNER_EMAIL);
}
