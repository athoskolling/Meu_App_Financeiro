import Link from 'next/link';
import type { ResumoMesVM, ResumoPainelVM } from '../../contrato';

type ResumoMesComNavegacaoVM = ResumoMesVM &
  Pick<ResumoPainelVM, 'hrefMesAnterior' | 'hrefMesSeguinte'>;

interface ResumoMesProps {
  vm: ResumoMesComNavegacaoVM;
  hrefMesAnterior?: string;
  hrefMesSeguinte?: string;
}

function IconeSeta({ caminhoSeta }: { caminhoSeta: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        d={caminhoSeta}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BotaoMes({
  rotulo,
  habilitado,
  href,
  caminhoSeta,
}: {
  rotulo: string;
  habilitado: boolean;
  href?: string;
  caminhoSeta: string;
}) {
  if (habilitado && href) {
    return (
      <Link
        href={href}
        aria-label={rotulo}
        className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-lg border border-borda bg-superficie text-texto no-underline transition-colors hover:bg-superficie-sutil"
      >
        <IconeSeta caminhoSeta={caminhoSeta} />
      </Link>
    );
  }

  return (
    <button
      type="button"
      aria-label={rotulo}
      disabled
      className="inline-flex h-[44px] w-[44px] cursor-not-allowed items-center justify-center rounded-lg border border-borda bg-transparent text-texto opacity-45 transition-colors"
    >
      <IconeSeta caminhoSeta={caminhoSeta} />
    </button>
  );
}

export function ResumoMes({ vm, hrefMesAnterior, hrefMesSeguinte }: ResumoMesProps) {
  const linkAnterior = hrefMesAnterior ?? vm.hrefMesAnterior;
  const linkSeguinte = hrefMesSeguinte ?? vm.hrefMesSeguinte;

  return (
    <section aria-label="Resumo do mês">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="font-titulo text-[36px] font-semibold leading-[1.05] tracking-[-0.02em] text-texto sm:text-[56px]">
          {vm.mesTitulo}
        </h1>
        <div className="flex gap-1">
          <BotaoMes
            rotulo="Mês anterior"
            habilitado={vm.podeVoltarMes}
            href={linkAnterior}
            caminhoSeta="M11 3 5 9l6 6"
          />
          <BotaoMes
            rotulo="Próximo mês"
            habilitado={vm.podeAvancarMes}
            href={linkSeguinte}
            caminhoSeta="m7 3 6 6-6 6"
          />
        </div>
      </div>

      <p className="mt-1.5 text-texto-suave">{vm.subtitulo}</p>

      <div className="mt-9 flex flex-wrap items-end gap-x-10 gap-y-5 sm:gap-x-14">
        <div className="min-w-0">
          <div className="text-[14px] text-texto-suave">Sobrou até agora</div>
          <div className="font-titulo text-[38px] font-semibold leading-[1.1] tracking-[-0.02em] text-texto sm:text-[52px]">
            {vm.sobrouFormatado}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[14px] text-texto-suave">Entrou</div>
          <div className="font-titulo text-[26px] font-semibold leading-[1.2] text-confere sm:text-[30px]">
            {vm.entrouFormatado}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[14px] text-texto-suave">Saiu</div>
          <div className="font-titulo text-[26px] font-semibold leading-[1.2] text-texto sm:text-[30px]">
            {vm.saiuFormatado}
          </div>
        </div>
      </div>

      {vm.notaCaixinhas ? (
        <p className="mt-[18px] max-w-[62ch] text-texto">
          {vm.notaCaixinhas}{' '}
          <Link
            href={vm.hrefCaixinhas}
            className="font-medium text-destaque hover:text-destaque-forte hover:underline"
          >
            Ver caixinhas
          </Link>
        </p>
      ) : null}
    </section>
  );
}
