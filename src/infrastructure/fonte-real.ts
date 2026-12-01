// Fonte real (ADR-0031): esqueleto da Parte A. Cada método é implementado pela issue indicada;
// até lá, lança ErroNaoImplementado. Só é usada com FONTE_DADOS=real (src/composicao/fonte.ts).

import type { FonteDeDados } from '../contrato';

export class ErroNaoImplementado extends Error {
  constructor(metodo: string, issue: string) {
    super(`FonteDeDados.${metodo} ainda não foi implementado na fonte real (issue ${issue}).`);
    this.name = 'ErroNaoImplementado';
  }
}

const falta = (metodo: string, issue: string) => () =>
  Promise.reject(new ErroNaoImplementado(metodo, issue));

export function criarFonteReal(): FonteDeDados {
  return {
    modo: 'real',
    cabecalho: falta('cabecalho', 'A23'),
    painel: falta('painel', 'A25'),
    transacoes: falta('transacoes', 'A26'),
    contas: falta('contas', 'A27'),
    formularioLancamento: falta('formularioLancamento', 'A5'),
    enviarPrint: falta('enviarPrint', 'A35'),
    revisarPrint: falta('revisarPrint', 'A35'),
    criarLancamento: falta('criarLancamento', 'A5'),
    recategorizar: falta('recategorizar', 'A26'),
    excluirTransacao: falta('excluirTransacao', 'A26'),
    receberPrint: falta('receberPrint', 'A35'),
    editarLinhaImportada: falta('editarLinhaImportada', 'A35'),
    adicionarLinhaImportada: falta('adicionarLinhaImportada', 'A35'),
    descartarLinhaImportada: falta('descartarLinhaImportada', 'A35'),
    confirmarImportacao: falta('confirmarImportacao', 'A35'),
    sincronizarAgora: falta('sincronizarAgora', 'A23'),
    exportar: falta('exportar', 'A28'),
  };
}
