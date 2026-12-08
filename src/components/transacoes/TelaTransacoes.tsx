import Link from 'next/link';
import type { TransacoesVM } from '../../contrato';
import { BannerDivergencia } from './BannerDivergencia';
import { BarraFiltros } from './BarraFiltros';
import { TabelaTransacoes } from './TabelaTransacoes';

export function TelaTransacoes({ vm, mes }: { vm: TransacoesVM; mes?: string }) {
  const temNavegacaoMes = Boolean(vm.hrefMesAnterior || vm.hrefMesSeguinte || vm.rotuloMesAnterior);

  return (
    <section aria-labelledby="titulo-transacoes">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1
          id="titulo-transacoes"
          className="m-0 font-titulo text-[34px] font-semibold leading-[1.1] tracking-[-0.02em] text-texto sm:text-[44px]"
        >
          Transações
        </h1>
        <p className="m-0 text-texto-suave">{vm.mesTitulo}</p>
      </div>

      {vm.alertaDivergencia ? <BannerDivergencia alerta={vm.alertaDivergencia} /> : null}

      <BarraFiltros
        opcoesConta={vm.opcoesConta}
        opcoesCategoria={vm.opcoesCategoria}
        filtroConta={vm.filtroConta}
        filtroCategoria={vm.filtroCategoria}
        filtroBusca={vm.filtroBusca}
        mes={mes}
      />

      <div className="mt-7 flex flex-wrap justify-between gap-x-6 gap-y-1 border-b-2 border-texto pb-2.5">
        <span className="font-semibold text-texto">{vm.contagemTexto}</span>
        <span className="text-texto">
          Gastos neste filtro: <strong className="font-semibold">{vm.gastosFiltroTexto}</strong>{' '}
          <span className="text-texto-suave">(guardado e pagamento de fatura ficam de fora)</span>
        </span>
      </div>

      <TabelaTransacoes linhas={vm.linhas} mes={mes} />

      {temNavegacaoMes ? (
        <nav
          aria-label="Navegação entre meses"
          className="flex flex-wrap justify-center gap-3 border-t border-borda pt-7 pb-2"
        >
          {vm.hrefMesAnterior ? (
            <Link
              href={vm.hrefMesAnterior}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-texto bg-transparent px-6 text-[14px] font-semibold text-texto no-underline transition-colors hover:bg-superficie-sutil"
            >
              {vm.rotuloMesAnterior || 'Ver mês anterior'}
            </Link>
          ) : vm.rotuloMesAnterior ? (
            <button
              type="button"
              disabled
              className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center rounded-lg border-[1.5px] border-texto bg-transparent px-6 text-[14px] font-semibold text-texto opacity-45"
            >
              {vm.rotuloMesAnterior}
            </button>
          ) : null}

          {vm.hrefMesSeguinte ? (
            <Link
              href={vm.hrefMesSeguinte}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent px-6 text-[14px] font-semibold text-primaria no-underline transition-colors hover:bg-primaria-fundo/40"
            >
              Próximo mês
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
