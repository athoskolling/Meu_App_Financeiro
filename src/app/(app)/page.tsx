import type { Metadata } from 'next';
import { CardContasConferidas } from '../../components/painel/CardContasConferidas';
import { GraficoGastoDiario } from '../../components/painel/GraficoGastoDiario';
import { ListaCategorias } from '../../components/painel/ListaCategorias';
import { ResumoMes } from '../../components/painel/ResumoMes';
import { UltimasMovimentacoes } from '../../components/painel/UltimasMovimentacoes';
import { obterFonte } from '../../composicao/fonte';
import { PARAMETROS_URL } from '../../contrato';
import { lerMesParametro } from './parametros';

export const metadata: Metadata = {
  title: 'Painel · Meu Financeiro',
};

interface PaginaPainelProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PaginaPainel({ searchParams }: PaginaPainelProps = {}) {
  const params = searchParams ? await searchParams : {};
  const mes = lerMesParametro(params[PARAMETROS_URL.mes]);
  const fonte = await obterFonte();
  const vm = await fonte.painel(mes);

  return (
    <div className="flex flex-wrap gap-12">
      <div className="min-w-0 flex-[999_1_620px]">
        <ResumoMes vm={vm} />
        <GraficoGastoDiario
          maiorGastoTexto={vm.maiorGastoTexto}
          descricaoGraficoDiario={vm.descricaoGraficoDiario}
          diasGasto={vm.diasGasto}
        />
        <ListaCategorias categorias={vm.categorias} />
        <UltimasMovimentacoes ultimasMovimentacoes={vm.ultimasMovimentacoes} />
      </div>

      <CardContasConferidas contasConferidas={vm.contasConferidas} pendencias={vm.pendencias} />
    </div>
  );
}
