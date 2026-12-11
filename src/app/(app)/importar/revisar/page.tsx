import type { Metadata } from 'next';
import { TelaRevisarPrint } from '../../../../components/importar/TelaRevisarPrint';
import { obterFonte } from '../../../../composicao/fonte';
import { obterSeletorRevisaoPrevia } from '../../../../composicao/demonstracao';
import { PARAMETROS_URL } from '../../../../contrato';
import { lerIdParametro } from '../../parametros';
import {
  adicionarLinhaAcao,
  atualizarRevisaoAcao,
  confirmarImportacaoAcao,
  descartarLinhaAcao,
  descartarLinhasAcao,
  editarLinhaAcao,
} from './acoes';

export const metadata: Metadata = {
  title: 'Revisar print · Meu Financeiro',
};

interface PaginaRevisarPrintProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PaginaRevisarPrint({ searchParams }: PaginaRevisarPrintProps = {}) {
  const params = searchParams ? await searchParams : {};
  const importId = lerIdParametro(params[PARAMETROS_URL.importId]);
  const fonte = await obterFonte();
  const vm = await fonte.revisarPrint({ importId });

  // O seletor de cenários é da prévia (fora do contrato, ADR-0032): a fonte real nunca o vê.
  const estadosPrevia = await obterSeletorRevisaoPrevia(fonte, importId);

  return (
    <TelaRevisarPrint
      vm={vm}
      estadosPrevia={estadosPrevia}
      acoes={{
        editarLinha: editarLinhaAcao,
        adicionarLinha: adicionarLinhaAcao,
        descartarLinha: descartarLinhaAcao,
        descartarLinhas: descartarLinhasAcao,
        confirmar: confirmarImportacaoAcao,
        atualizar: atualizarRevisaoAcao,
      }}
    />
  );
}
