import Link from 'next/link';
import type { EnviarPrintVM } from '../contratos/ui';

export interface TelaEnviarPrintProps {
  vm: EnviarPrintVM;
}

export function TelaEnviarPrint({ vm }: TelaEnviarPrintProps) {
  return (
    <section className="mx-auto flex w-full max-w-[460px] flex-col">
      <h1 className="m-0 font-titulo text-[34px] font-semibold leading-[1.08] tracking-[-0.02em] text-texto sm:text-[40px]">
        Enviar print do Caju
      </h1>

      <p className="mt-2 mb-0 text-texto-medio">{vm.ultimoPrintTexto}</p>

      <ol className="mt-4 mb-0 flex list-decimal flex-col gap-1 pl-5 text-texto">
        {vm.passos.map((passo) => (
          <li key={passo}>{passo}</li>
        ))}
      </ol>

      <div
        role="img"
        aria-label="Área de recorte: arraste os cantos para deixar só a lista de lançamentos"
        className="relative mt-5 min-h-[220px] rounded-[12px] border border-borda bg-superficie-recorte sm:min-h-[260px]"
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-6 top-[22px] bottom-[22px] rounded-[6px] border-2 border-dashed border-primaria"
        />
        <div
          aria-hidden="true"
          className="absolute top-4 left-[18px] h-3.5 w-3.5 rounded-[3px] bg-primaria"
        />
        <div
          aria-hidden="true"
          className="absolute top-4 right-[18px] h-3.5 w-3.5 rounded-[3px] bg-primaria"
        />
        <div
          aria-hidden="true"
          className="absolute bottom-4 left-[18px] h-3.5 w-3.5 rounded-[3px] bg-primaria"
        />
        <div
          aria-hidden="true"
          className="absolute right-[18px] bottom-4 h-3.5 w-3.5 rounded-[3px] bg-primaria"
        />
      </div>

      <p className="mt-2.5 mb-0 text-[13px] text-texto-suave">{vm.avisoPrivacidade}</p>

      <Link
        href={vm.hrefDestino}
        className="mt-3.5 flex min-h-[52px] w-full items-center justify-center rounded-[10px] bg-primaria px-4 text-[16px] font-semibold text-sobre-primaria no-underline transition-opacity hover:opacity-95"
      >
        {vm.rotuloBotao}
      </Link>
    </section>
  );
}
