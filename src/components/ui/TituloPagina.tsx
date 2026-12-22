import type { ComponentProps } from 'react';

const TAMANHOS = {
  padrao: 'leading-[1.1] sm:text-[44px]',
  menor: 'leading-[1.08] sm:text-[40px]',
} as const;

interface TituloPaginaProps extends Omit<ComponentProps<'h1'>, 'className'> {
  tamanho?: keyof typeof TAMANHOS;
  margem?: string;
}

/** Título principal (`h1`) de uma tela. */
export function TituloPagina({ tamanho = 'padrao', margem = 'm-0', ...props }: TituloPaginaProps) {
  return (
    <h1
      {...props}
      className={`${margem} font-titulo text-[34px] font-semibold tracking-[-0.02em] text-texto outline-none ${TAMANHOS[tamanho]}`}
    />
  );
}
