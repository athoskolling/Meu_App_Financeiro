import type { Metadata } from 'next';
import { TelaTransacoes } from '../../../components/transacoes/TelaTransacoes';
import { obterFonte } from '../../../composicao/fonte';
import { lerMesParametro, lerTextoParametro } from '../parametros';

export const metadata: Metadata = {
  title: 'Transações · Meu Financeiro',
};

interface PaginaTransacoesProps {
  searchParams?: Promise<{
    mes?: string | string[];
    conta?: string | string[];
    categoria?: string | string[];
    q?: string | string[];
  }>;
}

export default async function PaginaTransacoes({ searchParams }: PaginaTransacoesProps = {}) {
  const params = searchParams ? await searchParams : {};
  const mes = lerMesParametro(params.mes);
  const fonte = await obterFonte();
  const vm = await fonte.transacoes({
    mes,
    conta: lerTextoParametro(params.conta),
    categoria: lerTextoParametro(params.categoria),
    busca: lerTextoParametro(params.q),
  });

  return <TelaTransacoes vm={vm} mes={mes} />;
}
