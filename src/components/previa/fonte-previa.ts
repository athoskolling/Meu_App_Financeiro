// Fonte de prévia (ADR-0031): implementa o contrato com os dados fictícios de docs/design/.
// É a fonte padrão (FONTE_DADOS ausente ou "previa") e o dublê dos testes de tela da Parte B.
// Nenhuma ação grava nada: todas respondem como se tivessem dado certo, avisando que é prévia.

import type { FonteDeDados, ResultadoAcao } from '../../contrato';
import { CONTAS_PREVIA } from './contas';
import { ENVIAR_PRINT_PREVIA, obterRevisarPrintPrevia } from './importar';
import { obterPainelPrevia } from './painel';
import { OPCOES_CATEGORIA_PREVIA, OPCOES_CONTA_PREVIA, obterTransacoesPrevia } from './transacoes';

const AVISO = 'Prévia: nada foi gravado.';
const ok = (extra: Omit<Extract<ResultadoAcao, { ok: true }>, 'ok'> = {}): ResultadoAcao => ({
  ok: true,
  mensagem: AVISO,
  ...extra,
});
const opcoes = (lista: readonly string[]) =>
  lista.filter((v) => v !== 'Todas').map((rotulo) => ({ valor: rotulo, rotulo }));

export const fontePrevia: FonteDeDados = {
  modo: 'previa',

  cabecalho: () => Promise.resolve({ rotuloStatus: 'Sincronizado hoje, 06:12', emPrevia: true }),
  painel: (mes) => Promise.resolve(obterPainelPrevia(mes)),
  transacoes: (f) =>
    Promise.resolve(
      obterTransacoesPrevia({ mes: f.mes, conta: f.conta, categoria: f.categoria, q: f.busca }),
    ),
  contas: () => Promise.resolve(CONTAS_PREVIA),
  formularioLancamento: () =>
    Promise.resolve({
      contas: opcoes(OPCOES_CONTA_PREVIA),
      categorias: opcoes(OPCOES_CATEGORIA_PREVIA),
      dataPadrao: '2026-10-28',
      ultimosLancamentos: obterTransacoesPrevia().linhas.slice(0, 5),
    }),
  enviarPrint: () => Promise.resolve(ENVIAR_PRINT_PREVIA),
  revisarPrint: (p) => Promise.resolve(obterRevisarPrintPrevia(p.demo)),

  criarLancamento: () => Promise.resolve(ok({ redirecionarPara: '/transacoes' })),
  recategorizar: () => Promise.resolve(ok()),
  excluirTransacao: () => Promise.resolve(ok()),
  receberPrint: () =>
    Promise.resolve(ok({ redirecionarPara: '/importar/revisar?estado=aguardando' })),
  editarLinhaImportada: () => Promise.resolve(ok()),
  adicionarLinhaImportada: () => Promise.resolve(ok()),
  descartarLinhaImportada: () => Promise.resolve(ok()),
  confirmarImportacao: () =>
    Promise.resolve(ok({ redirecionarPara: '/importar/revisar?estado=confirmado' })),
  sincronizarAgora: () => Promise.resolve(ok()),
  exportar: (formato) =>
    Promise.resolve(
      formato === 'json'
        ? {
            nomeArquivo: 'meu-financeiro-previa.json',
            tipoConteudo: 'application/json',
            conteudo: '{"previa":true}\n',
          }
        : {
            nomeArquivo: 'meu-financeiro-previa.csv',
            tipoConteudo: 'text/csv; charset=utf-8',
            conteudo: 'previa\ntrue\n',
          },
    ),
};
