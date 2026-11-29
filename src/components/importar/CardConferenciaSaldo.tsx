import type { EstadoSelo } from '../contratos/ui';
import { SeloConferencia } from '../ui/SeloConferencia';

export interface CardConferenciaSaldoProps {
  estadoSelo: EstadoSelo;
  mensagem: string;
}

const FUNDO_CONFERENCIA: Record<EstadoSelo, string> = {
  aguardando: 'bg-superficie-sutil',
  nao_confere: 'bg-aviso-fundo',
  verificar: 'bg-aviso-fundo',
  confere: 'bg-confere-fundo',
};

export function CardConferenciaSaldo({ estadoSelo, mensagem }: CardConferenciaSaldoProps) {
  return (
    <section
      aria-label="Conferência de saldo"
      className={`mt-5 rounded-[12px] px-5 py-[18px] ${FUNDO_CONFERENCIA[estadoSelo]}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SeloConferencia estado={estadoSelo} />
        <span className="font-semibold text-texto">Conferência de saldo</span>
      </div>
      <p className="mt-2 mb-0 max-w-[70ch] text-texto">{mensagem}</p>
    </section>
  );
}
