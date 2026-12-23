import Link from 'next/link';
import type { AlertaDivergenciaVM } from '../../contrato';

export function BannerDivergencia({ alerta }: { alerta: AlertaDivergenciaVM }) {
  return (
    <div
      role="status"
      className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[10px] bg-aviso-fundo px-[18px] py-3.5 text-aviso-texto"
    >
      <span>{alerta.mensagem}</span>
      <Link
        data-alvo="44"
        href={alerta.hrefAcao}
        className="inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-aviso-texto bg-transparent px-4 text-[14px] font-semibold text-aviso-texto no-underline transition-colors hover:bg-superficie/40"
      >
        {alerta.rotuloAcao}
      </Link>
    </div>
  );
}
