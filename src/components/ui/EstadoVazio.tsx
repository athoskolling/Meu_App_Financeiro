import Link from 'next/link';

interface AcaoEstadoVazio {
  href: string;
  rotulo: string;
}

interface EstadoVazioProps {
  titulo: string;
  descricao?: string;
  acao?: AcaoEstadoVazio;
  className?: string;
}

/** Bloco visual para lista vazia: mensagem útil e, quando houver, uma ação. */
export function EstadoVazio({ titulo, descricao, acao, className = 'mt-4' }: EstadoVazioProps) {
  return (
    <div
      className={`rounded-[12px] border border-dashed border-borda bg-superficie-sutil px-5 py-6 ${className}`}
    >
      <p className="m-0 font-medium text-texto">{titulo}</p>
      {descricao ? <p className="mt-1 mb-0 text-[14px] text-texto-suave">{descricao}</p> : null}
      {acao ? (
        <Link
          data-alvo="44"
          href={acao.href}
          className="mt-3 inline-flex min-h-[44px] items-center font-semibold text-destaque no-underline underline-offset-2 hover:underline"
        >
          {acao.rotulo}
        </Link>
      ) : null}
    </div>
  );
}
