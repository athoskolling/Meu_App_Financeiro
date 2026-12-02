import type { PatrimonioResumoVM } from '../contratos/ui';

export function BlocoPatrimonio({ vm }: { vm: PatrimonioResumoVM }) {
  return (
    <section aria-label="Patrimônio" className="mt-7">
      <div className="text-[14px] text-texto-suave">Patrimônio hoje</div>
      <div className="font-titulo text-[44px] font-semibold leading-[1.05] tracking-[-0.02em] text-texto sm:text-[64px]">
        {vm.patrimonioFormatado}
      </div>

      <div
        role="img"
        aria-label={vm.descricaoBarra}
        className="mt-[18px] flex h-4 max-w-[760px] overflow-hidden rounded-[8px]"
      >
        <div style={{ width: `${vm.percentualContas}%` }} className="bg-primaria" />
        <div style={{ width: `${vm.percentualCaixinhas}%` }} className="bg-primaria-suave" />
      </div>

      <div className="mt-2.5 flex flex-wrap gap-x-8 gap-y-2 text-[14px] text-texto">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-primaria" />
          Contas, {vm.totalContasFormatado}
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-primaria-suave" />
          Caixinhas, {vm.totalCaixinhasFormatado}
        </span>
      </div>

      <p className="mt-3.5 max-w-[66ch] text-texto-suave">{vm.ressalva}</p>
    </section>
  );
}
