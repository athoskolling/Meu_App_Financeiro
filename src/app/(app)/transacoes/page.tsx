import type { Metadata } from 'next';
import { SecaoNovoLancamento } from '../../../components/lancamento/SecaoNovoLancamento';
import { TelaTransacoes } from '../../../components/transacoes/TelaTransacoes';
import { obterFonte } from '../../../composicao/fonte';
import { PARAMETROS_URL } from '../../../contrato';
import { lerMesParametro, lerTextoParametro } from '../parametros';
import { excluirTransacaoAcao, recategorizarAcao } from './acoes';

export const metadata: Metadata = {
  title: 'Transações · Meu Financeiro',
};

interface PaginaTransacoesProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PaginaTransacoes({ searchParams }: PaginaTransacoesProps = {}) {
  const params = searchParams ? await searchParams : {};
  const mes = lerMesParametro(params[PARAMETROS_URL.mes]);
  const fonte = await obterFonte();
  const [vm, formulario] = await Promise.all([
    fonte.transacoes({
      mes,
      conta: lerTextoParametro(params[PARAMETROS_URL.conta]),
      categoria: lerTextoParametro(params[PARAMETROS_URL.categoria]),
      busca: lerTextoParametro(params[PARAMETROS_URL.busca]),
    }),
    fonte.formularioLancamento(),
  ]);

  return (
    <>
      <SecaoNovoLancamento vm={formulario} />
      <TelaTransacoes
        vm={vm}
        mes={mes}
        acoes={{ recategorizar: recategorizarAcao, excluir: excluirTransacaoAcao }}
      />
    </>
  );
}
