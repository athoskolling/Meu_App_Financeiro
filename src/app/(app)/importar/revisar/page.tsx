import type { Metadata } from 'next';
import { TelaRevisarPrint } from '../../../../components/importar/TelaRevisarPrint';
import { obterRevisarPrintPrevia } from '../../../../components/previa/importar';

export const metadata: Metadata = {
  title: 'Revisar print · Meu Financeiro',
};

interface PaginaRevisarPrintProps {
  searchParams: Promise<{ estado?: string | string[] }>;
}

export default async function PaginaRevisarPrint({ searchParams }: PaginaRevisarPrintProps) {
  const { estado } = await searchParams;
  const codigoEstado = typeof estado === 'string' ? estado : undefined;
  const vm = obterRevisarPrintPrevia(codigoEstado);

  return <TelaRevisarPrint vm={vm} />;
}
