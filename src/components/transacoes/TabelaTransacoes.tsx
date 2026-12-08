import type { LinhaTransacaoVM } from '../../contrato';
import { EstadoVazio } from '../ui/EstadoVazio';
import { BadgeMovimentacao, CLASSE_VALOR_MOVIMENTACAO } from '../ui/Movimentacao';

export function TabelaTransacoes({ linhas, mes }: { linhas: LinhaTransacaoVM[]; mes?: string }) {
  if (linhas.length === 0) {
    return (
      <EstadoVazio
        className="mt-7"
        titulo="Nenhum lançamento com esses filtros."
        descricao="Apague a busca ou escolha outra conta ou categoria."
        acao={{ href: mes ? `/transacoes?mes=${mes}` : '/transacoes', rotulo: 'Limpar filtros' }}
      />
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
                {linha.badge ? <BadgeMovimentacao texto={linha.badge} /> : null}
              </td>
              <td className="px-3 py-3.5 align-top text-texto">{linha.categoria}</td>
              <td className="px-3 py-3.5 align-top text-texto">{linha.conta}</td>
              <td
                className={`py-3.5 pr-0 pl-3 text-right align-top font-semibold whitespace-nowrap ${CLASSE_VALOR_MOVIMENTACAO[linha.tipo]}`}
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
