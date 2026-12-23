import Link from 'next/link';
import { hrefContas, hrefImportar, hrefPainel, hrefTransacoes, PAGINAS } from '../contrato';
import { BotaoSair } from './BotaoSair';

const ITENS_NAVEGACAO = [
  { href: hrefPainel(), rotulo: 'Painel' },
  { href: hrefTransacoes(), rotulo: 'Transações' },
  { href: hrefContas(), rotulo: 'Contas' },
  { href: hrefImportar(), rotulo: 'Importar' },
] as const;

function estaAtivo(atual: string, href: string): boolean {
  if (href === PAGINAS.painel) {
    return atual === PAGINAS.painel;
  }
  return atual === href || atual.startsWith(`${href}/`);
}

interface ListaNavegacaoProps {
  atual: string;
  ariaLabel: string;
  navClassName: string;
  linkBaseClassName: string;
  /** Alvo de toque mínimo dos links, em px (`data-alvo`). */
  linkAlvo: string;
  linkAtivoClassName: string;
  linkInativoClassName: string;
  comSair?: boolean;
  /** `data-rolagem="lateral"`: os itens rolam de lado quando não cabem. */
  rolagem?: 'lateral';
  /** `data-tela="celular"`: só aparece abaixo de `sm`. */
  tela?: 'celular';
}

function ListaNavegacao({
  atual,
  ariaLabel,
  navClassName,
  linkBaseClassName,
  linkAlvo,
  linkAtivoClassName,
  linkInativoClassName,
  comSair = false,
  rolagem,
  tela,
}: ListaNavegacaoProps) {
  return (
    <nav aria-label={ariaLabel} data-rolagem={rolagem} data-tela={tela} className={navClassName}>
      {ITENS_NAVEGACAO.map(({ href, rotulo }) => {
        const ativo = estaAtivo(atual, href);
        return (
          <Link
            key={href}
            href={href}
            data-alvo={linkAlvo}
            aria-current={ativo ? 'page' : undefined}
            className={`${linkBaseClassName} ${ativo ? linkAtivoClassName : linkInativoClassName}`}
          >
            {rotulo}
          </Link>
        );
      })}
      {comSair ? (
        <BotaoSair
          data-alvo="56"
          className="flex min-h-[56px] flex-1 items-center justify-center border-0 px-3 text-[14px] font-medium"
        />
      ) : null}
    </nav>
  );
}

export function Navegacao({ atual }: { atual: string }) {
  return (
    <ListaNavegacao
      data-alvo="44"
      atual={atual}
      ariaLabel="Principal"
      rolagem="lateral"
      navClassName="-m-1 flex min-w-0 max-w-full flex-[1_1_320px] items-center gap-x-7 overflow-x-auto p-1"
      linkBaseClassName="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap border-b-2 py-3 text-[15px] no-underline transition-colors"
      linkAlvo="44"
      linkAtivoClassName="border-destaque font-semibold text-texto"
      linkInativoClassName="border-transparent font-medium text-texto-suave hover:text-texto"
    />
  );
}

export function NavegacaoMobile({ atual }: { atual: string }) {
  return (
    <ListaNavegacao
      data-alvo="56"
      atual={atual}
      ariaLabel="Navegação principal mobile"
      navClassName="fixed inset-x-0 bottom-0 z-20 flex border-t border-borda bg-superficie sm:hidden"
      linkBaseClassName="flex min-h-[56px] flex-1 items-center justify-center text-[14px] no-underline transition-colors"
      linkAlvo="56"
      linkAtivoClassName="font-semibold text-texto shadow-[inset_0_3px_0_0_var(--color-destaque)]"
      linkInativoClassName="font-medium text-texto-suave hover:text-texto"
      comSair
      tela="celular"
    />
  );
}
