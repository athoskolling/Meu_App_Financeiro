import { ROTAS } from '../contrato';

interface BotaoSairProps {
  className?: string;
}

/** Encerra a sessão: formulário POST para a rota `sair` do contrato (sem JavaScript no navegador). */
export function BotaoSair({ className = '' }: BotaoSairProps) {
  return (
    <form method="post" action={ROTAS.sair} className="contents">
      <button
        type="submit"
        className={`cursor-pointer bg-transparent text-texto-suave hover:text-texto ${className}`}
      >
        Sair
      </button>
    </form>
  );
}
