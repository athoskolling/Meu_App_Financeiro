import type { Metadata } from 'next';
import { obterTransacoesPrevia } from '../../../components/previa/transacoes';
import { TelaTransacoes } from '../../../components/transacoes/TelaTransacoes';

export const metadata: Metadata = {
  title: 'Transações · Meu Financeiro',
};

interface PaginaTransacoesProps {
  searchParams: Promise<{
    conta?: string | string[];
    categoria?: string | string[];
    q?: string | string[];
  }>;
}

export default async function PaginaTransacoes({ searchParams }: PaginaTransacoesProps) {
  const params = await searchParams;
  const vm = obterTransacoesPrevia({
    conta: params.conta,
    categoria: params.categoria,
    q: params.q,
  });

  return <TelaTransacoes vm={vm} />;
}
