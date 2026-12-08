import type { CaixinhaVM } from '../../contrato';
import { EstadoVazio } from '../ui/EstadoVazio';

export function ListaCaixinhas({ caixinhas }: { caixinhas: CaixinhaVM[] }) {
  return (
    <section className="mt-12">
      <h2 className="m-0 font-titulo text-[24px] font-semibold text-texto">
        Caixinhas e investimentos
      </h2>
      <p className="mt-1 max-w-[66ch] text-texto-suave">
        Lidas do banco como investimentos. Mover dinheiro para elas não conta como gasto.
      </p>

      {caixinhas.length === 0 ? (
        <EstadoVazio
          className="mt-4"
          titulo="Nenhuma caixinha cadastrada."
          descricao="As caixinhas aparecem aqui quando o banco enviar os investimentos."
        />
      ) : (
        <ul className="mt-2 list-none p-0">
          {caixinhas.map((caixinha) => (
            <li
              key={caixinha.id}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-borda py-4"
            >
              <div className="min-w-0">
                <div className="font-semibold text-texto">{caixinha.nome}</div>
                <div className="text-[13px] text-texto-suave">{caixinha.detalhe}</div>
              </div>
              <span className="font-titulo text-[22px] font-semibold whitespace-nowrap text-texto">
                {caixinha.valorFormatado}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3.5 max-w-[66ch] text-[14px] text-texto-suave">
        Alguma caixinha não apareceu? Ela ainda não é enviada pela conexão. Os saldos continuam
        certos nas contas.
      </p>
    </section>
  );
}
