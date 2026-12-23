import { ROTAS } from '../contrato';

interface BotaoSairProps {
  className?: string;
  /** Alvo de toque mínimo em px; sai como `data-alvo` no botão. */
  'data-alvo'?: string;
}

/** Encerra a sessão: formulário POST para a rota `sair` do contrato (sem JavaScript no navegador). */
export function BotaoSair({ className = '', 'data-alvo': alvo }: BotaoSairProps) {
  return (
    <form method="post" action={ROTAS.sair} className="contents">
      <button
        type="submit"
        data-alvo={alvo}
        className={`cursor-pointer bg-transparent text-texto-suave hover:text-texto ${className}`}
      >
        Sair
      </button>
    </form>
  );
}
