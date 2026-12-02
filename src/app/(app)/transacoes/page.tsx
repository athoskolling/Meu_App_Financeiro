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
    conta: typeof params.conta === 'string' ? params.conta : undefined,
    categoria: typeof params.categoria === 'string' ? params.categoria : undefined,
    q: typeof params.q === 'string' ? params.q : undefined,
  });

  return <TelaTransacoes vm={vm} />;
}
