import Link from 'next/link';
import type { ReactNode } from 'react';

type Tom = 'primaria' | 'texto';

interface BotaoSecundarioProps {
  children: ReactNode;
  /** Com `href` vira link (`next/link`); sem ele, `<button>`. */
  href?: string;
  type?: 'button' | 'submit';
  /** Cor da borda e do texto: `primaria` (ação principal da tela) ou `texto` (neutro). */
  tom?: Tom;
  /** Largura e espaçamento de cada uso (ex.: `px-6`, `w-full sm:w-auto`). */
  className?: string;
}

const BASE =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] bg-transparent text-[14px] font-semibold transition-colors';

const POR_TOM: Record<Tom, string> = {
  primaria: 'border-primaria text-primaria hover:bg-primaria-fundo/40',
  texto: 'border-texto text-texto hover:bg-superficie-sutil',
};

/** Botão de contorno, para `<button>` ou link. O foco visível vem do estilo global. */
export function BotaoSecundario({
  children,
  href,
  type = 'button',
  tom = 'primaria',
  className = '',
}: BotaoSecundarioProps) {
  const classes = `${BASE} ${POR_TOM[tom]} ${className}`;
  if (href) {
    return (
      <Link href={href} data-alvo="44" className={`${classes} no-underline`}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} data-alvo="44" className={`${classes} cursor-pointer`}>
      {children}
    </button>
  );
}
