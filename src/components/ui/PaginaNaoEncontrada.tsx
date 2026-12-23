import Link from 'next/link';
import { hrefPainel } from '../../contrato';
import { TituloPagina } from './TituloPagina';

/** Conteúdo padrão do 404, usado tanto na raiz do app quanto dentro de (app). */
export function PaginaNaoEncontrada() {
  return (
    <section className="mx-auto max-w-[640px] px-4 py-16 sm:py-24">
      <p className="m-0 text-[14px] font-semibold tracking-[0.08em] text-texto-suave uppercase">
        Página não encontrada
      </p>
      <TituloPagina className="mt-2 mb-0">Não encontramos esta página</TituloPagina>
      <p className="mt-3 mb-0 text-texto">
        O endereço pode estar errado ou a página pode ter mudado de lugar.
      </p>
      <Link
        data-alvo="48"
        href={hrefPainel()}
        className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-[8px] border-0 bg-primaria px-6 text-[16px] font-semibold text-sobre-primaria no-underline transition-opacity hover:opacity-95"
      >
        Ir para o painel
      </Link>
    </section>
  );
}
