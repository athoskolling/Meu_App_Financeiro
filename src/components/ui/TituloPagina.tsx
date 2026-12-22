import type { ReactNode, Ref } from 'react';

interface TituloPaginaProps {
  children: ReactNode;
  id?: string;
  /** `padrao` (44 px no desktop) para Transações, Contas e Revisar; `compacto` (40 px) para Enviar print. */
  tamanho?: 'padrao' | 'compacto';
  /** Margens e extras de cada tela (ex.: `m-0`, `mt-1 mb-0`). */
  className?: string;
  /** Só a tela Revisar usa: leva o foco ao título depois de uma ação. */
  tituloRef?: Ref<HTMLHeadingElement>;
  tabIndex?: number;
}

const BASE = 'font-titulo font-semibold tracking-[-0.02em] text-texto';
const POR_TAMANHO = {
  padrao: 'text-[34px] leading-[1.1] sm:text-[44px]',
  compacto: 'text-[34px] leading-[1.08] sm:text-[40px]',
} as const;

/** `<h1>` das telas principais; a combinação de classes vive aqui, num lugar só. */
export function TituloPagina({
  children,
  id,
  tamanho = 'padrao',
  className = 'm-0',
  tituloRef,
  tabIndex,
}: TituloPaginaProps) {
  return (
    <h1
      id={id}
      ref={tituloRef}
      tabIndex={tabIndex}
      className={`${className} ${BASE} ${POR_TAMANHO[tamanho]}`}
    >
      {children}
    </h1>
  );
}
