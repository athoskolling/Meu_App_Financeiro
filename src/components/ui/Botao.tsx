import type { ComponentProps } from 'react';

/** Contorno dos botões secundários; quem usa escolhe o espaçamento lateral. Serve também a links. */
export const CLASSE_BOTAO_SECUNDARIO =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent text-[14px] font-semibold text-primaria no-underline transition-colors hover:bg-superficie-sutil';

export function BotaoSecundario({
  className = 'px-[18px]',
  type = 'button',
  ...props
}: ComponentProps<'button'>) {
  return (
    <button
      {...props}
      type={type}
      className={`cursor-pointer ${CLASSE_BOTAO_SECUNDARIO} ${className}`}
    />
  );
}

/** Ação que ainda não funciona: continua no foco do teclado para o motivo poder ser lido. */
export function BotaoIndisponivel({ motivo, children }: { motivo: string; children: string }) {
  return (
    <button
      type="button"
      aria-disabled="true"
      title={motivo}
      className={`cursor-not-allowed px-[18px] ${CLASSE_BOTAO_SECUNDARIO}`}
    >
      {children}
    </button>
  );
}
