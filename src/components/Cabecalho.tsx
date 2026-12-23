import Link from 'next/link';
import { hrefPainel } from '../contrato';
import { BotaoSair } from './BotaoSair';
import { Logo } from './Logo';
import { BotaoIndisponivel } from './ui/BotaoIndisponivel';
import { NavegacaoAtual } from './NavegacaoAtual';
import { FormSincronizar } from './contas/FormSincronizar';

const CLASSE_SINCRONIZAR =
  'inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border-[1.5px] border-primaria bg-transparent px-[18px] text-[14px] font-semibold text-primaria';

interface CabecalhoProps {
  statusSincronizacao?: string;
  emPrevia?: boolean;
}

export function Cabecalho({ statusSincronizacao, emPrevia = false }: CabecalhoProps = {}) {
  return (
    <header className="flex flex-wrap items-center gap-x-10 gap-y-2 border-b border-borda px-4 py-3.5 sm:px-10">
      <Link
        data-alvo="44"
        href={hrefPainel()}
        className="inline-flex min-h-[44px] shrink-0 items-center no-underline"
      >
        <Logo />
      </Link>
      {/* data-tela="desktop": escondido abaixo de `sm` (no celular vale a barra de baixo). */}
      <div data-tela="desktop" className="hidden sm:flex sm:min-w-0 sm:flex-1">
        <NavegacaoAtual />
      </div>
      {statusSincronizacao ? (
        <div
          data-tela="desktop"
          className="hidden sm:flex sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2"
        >
          <span className="text-[13px] text-texto-suave">{statusSincronizacao}</span>
          {emPrevia ? (
            <BotaoIndisponivel
              data-alvo="44"
              motivo="Disponível quando a conexão com o banco estiver pronta"
              className={CLASSE_SINCRONIZAR}
            >
              Sincronizar agora
            </BotaoIndisponivel>
          ) : (
            <FormSincronizar className="" />
          )}
        </div>
      ) : null}
      <div data-tela="desktop" className="ml-auto hidden sm:flex">
        <BotaoSair
          data-alvo="44"
          className="inline-flex min-h-[44px] items-center rounded-lg border-[1.5px] border-borda px-[18px] text-[14px] font-semibold"
        />
      </div>
    </header>
  );
}
