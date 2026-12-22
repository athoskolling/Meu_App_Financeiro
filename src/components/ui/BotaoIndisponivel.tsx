import { useId, type ReactNode } from 'react';

interface BotaoIndisponivelProps {
  children: ReactNode;
  /** Por que ainda não funciona, em linguagem de usuário. Vai no `title` e num texto para leitor de tela. */
  motivo: string;
  className?: string;
}

/** Botão que ainda não faz nada: `aria-disabled`, sem ação, com o motivo à vista de quem usa leitor de tela. */
export function BotaoIndisponivel({ children, motivo, className = '' }: BotaoIndisponivelProps) {
  const idMotivo = useId();
  return (
    <>
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={idMotivo}
        title={motivo}
        className={className}
      >
        {children}
      </button>
      <span id={idMotivo} className="sr-only">
        {motivo}
      </span>
    </>
  );
}
