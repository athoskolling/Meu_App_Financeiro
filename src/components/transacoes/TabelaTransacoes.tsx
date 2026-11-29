import Link from 'next/link';
import type { LinhaTransacaoVM } from '../contratos/ui';

const CLASSE_VALOR_TRANSACAO: Record<LinhaTransacaoVM['tipo'], string> = {
  receita: 'text-confere',
  despesa: 'text-texto',
  fora_dos_gastos: 'text-texto-suave',
};

export function TabelaTransacoes({ linhas }: { linhas: LinhaTransacaoVM[] }) {
  if (linhas.length === 0) {
    return (
      <div className="border-t border-borda py-10">
        <p className="m-0 font-medium text-texto">Nenhum lançamento com esses filtros.</p>
        <p className="mt-1 mb-4 text-texto-suave">
          Apague a busca ou escolha outra conta ou categoria.
        </p>
        <Link
          href="/transacoes"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent px-[18px] text-[14px] font-semibold text-primaria no-underline transition-colors hover:bg-primaria-fundo/40"
        >
          Limpar filtros
        </Link>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse">
        <thead>
          <tr className="text-left text-[14px] text-texto-suave">
            <th scope="col" className="w-[72px] py-3 pr-3 pl-0 font-medium">
              Data
            </th>
            <th scope="col" className="p-3 font-medium">
              Descrição
            </th>
            <th scope="col" className="p-3 font-medium">
              Categoria
            </th>
            <th scope="col" className="p-3 font-medium">
              Conta
            </th>
            <th scope="col" className="py-3 pr-0 pl-3 text-right font-medium">
              Valor
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.id} className="border-t border-borda">
              <td className="py-3.5 pr-3 pl-0 align-top whitespace-nowrap text-texto-suave">
                {linha.dataCurta}
              </td>
              <td className="px-3 py-3.5 align-top">
                <span className="block font-medium text-texto">{linha.descricao}</span>
                {linha.badge ? (
                  <span className="mt-1 inline-block rounded bg-primaria-fundo px-2 py-[1px] text-[12px] font-semibold text-primaria">
                    {linha.badge}
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-3.5 align-top text-texto">{linha.categoria}</td>
              <td className="px-3 py-3.5 align-top text-texto">{linha.conta}</td>
              <td
                className={`py-3.5 pr-0 pl-3 text-right align-top font-semibold whitespace-nowrap ${CLASSE_VALOR_TRANSACAO[linha.tipo]}`}
              >
                {linha.valorFormatado}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
