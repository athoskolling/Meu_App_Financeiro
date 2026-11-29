import type { ContaResumoVM } from '../contratos/ui';
import { SeloConferencia } from '../ui/SeloConferencia';

export function ListaContas({ contas }: { contas: ContaResumoVM[] }) {
  return (
    <section>
      <h2 className="m-0 font-titulo text-[24px] font-semibold text-texto">Contas</h2>

      {contas.length === 0 ? (
        <p className="mt-3 text-texto-suave">Nenhuma conta cadastrada.</p>
      ) : (
        <ul className="mt-2 list-none p-0">
          {contas.map((conta) => (
            <li
              key={conta.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-borda py-4"
            >
              <div className="min-w-[180px] flex-1">
                <div className="font-semibold text-texto">{conta.nome}</div>
                <div className="text-[13px] text-texto-suave">{conta.nota}</div>
              </div>
              <div className="flex items-center gap-4">
                <SeloConferencia estado={conta.estadoSelo} />
                <span className="min-w-[120px] text-right font-titulo text-[22px] font-semibold text-texto">
                  {conta.saldoFormatado}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
