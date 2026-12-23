import Link from 'next/link';
import { hrefTransacoes, type MovimentacaoRecenteVM } from '../../contrato';
import { EstadoVazio } from '../ui/EstadoVazio';
import { BadgeMovimentacao, CLASSE_VALOR_MOVIMENTACAO } from '../ui/Movimentacao';

export function UltimasMovimentacoes({
  ultimasMovimentacoes,
}: {
  ultimasMovimentacoes: MovimentacaoRecenteVM[];
}) {
  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-titulo text-[24px] font-semibold text-texto">Últimas movimentações</h2>
        <Link
          data-alvo="44"
          href={hrefTransacoes()}
          className="inline-flex min-h-[44px] items-center font-medium text-destaque hover:underline"
        >
          Ver todas
        </Link>
      </div>

      {ultimasMovimentacoes.length === 0 ? (
        <EstadoVazio
          className="mt-4"
          titulo="Nenhuma movimentação registrada neste mês."
          descricao="Assim que entrarem lançamentos, os mais recentes aparecem aqui."
          acao={{ href: hrefTransacoes(), rotulo: 'Ver transações' }}
        />
      ) : (
        <ul className="mt-3 list-none p-0">
          {ultimasMovimentacoes.map((mov) => (
            <li
              key={mov.id}
              className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-borda py-3.5 sm:grid-cols-[56px_minmax(0,1fr)_auto] sm:gap-4"
            >
              <span className="text-[14px] whitespace-nowrap text-texto-suave">
                {mov.dataCurta}
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-texto">{mov.descricao}</span>
                <span className="block text-[13px] text-texto-suave">{mov.metadados}</span>
                {mov.badge ? <BadgeMovimentacao texto={mov.badge} /> : null}
              </span>
              <span
                data-estado={mov.tipo}
                className={`text-right font-semibold whitespace-nowrap ${CLASSE_VALOR_MOVIMENTACAO[mov.tipo]}`}
              >
                {mov.valorFormatado}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
