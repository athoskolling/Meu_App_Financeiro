import type { Metadata } from 'next';
import { TelaRevisarPrint } from '../../../../components/importar/TelaRevisarPrint';
import { obterFonte } from '../../../../composicao/fonte';
import { lerIdParametro, lerTextoParametro } from '../../parametros';

export const metadata: Metadata = {
  title: 'Revisar print · Meu Financeiro',
};

interface PaginaRevisarPrintProps {
  searchParams?: Promise<{
    estado?: string | string[];
    importId?: string | string[];
  }>;
}

export default async function PaginaRevisarPrint({ searchParams }: PaginaRevisarPrintProps = {}) {
  const params = searchParams ? await searchParams : {};
  const codigoEstado = lerTextoParametro(params.estado);
  const importId = lerIdParametro(params.importId);
  const fonte = await obterFonte();
  const vm = await fonte.revisarPrint({ importId, demo: codigoEstado });

  return <TelaRevisarPrint vm={vm} />;
}
