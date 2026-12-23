import type { ReactNode } from 'react';
import { hrefTransacoes, type LinhaTransacaoVM, type OpcaoVM } from '../../contrato';
import type { AcoesTransacoes } from './acoes-transacao';
import { AcoesTransacao } from './AcoesTransacao';
import { ProvedorAviso } from './AvisoAcoes';
import { EstadoVazio } from '../ui/EstadoVazio';
import { BadgeMovimentacao, CLASSE_VALOR_MOVIMENTACAO } from '../ui/Movimentacao';

interface TabelaTransacoesProps {
  linhas: LinhaTransacaoVM[];
  mes?: string;
  /** Categorias para recategorizar e as ações; sem elas a tabela é só de leitura. */
  categoriasEditaveis?: readonly OpcaoVM[];
  acoes?: AcoesTransacoes;
}

export function TabelaTransacoes({
  linhas,
  mes,
  categoriasEditaveis = [],
  acoes,
}: TabelaTransacoesProps) {
  // A região de aviso envolve também o estado vazio: excluir a última linha do filtro não
  // pode fazer a mensagem sumir.
  const envolver = (conteudo: ReactNode) =>
    acoes ? <ProvedorAviso>{conteudo}</ProvedorAviso> : conteudo;

  if (linhas.length === 0) {
    return envolver(
      <EstadoVazio
        className="mt-7"
        titulo="Nenhum lançamento com esses filtros."
        descricao="Apague a busca ou escolha outra conta ou categoria."
        acao={{ href: hrefTransacoes({ mes }), rotulo: 'Limpar filtros' }}
      />,
    );
  }

  const tabela = (
    // data-rolagem="lateral": a tabela larga rola de lado, sem alargar a página.
    <div data-rolagem="lateral" className="overflow-x-auto">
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
                {acoes ? (
                  <AcoesTransacao linha={linha} categorias={categoriasEditaveis} acoes={acoes} />
                ) : null}
              </td>
              <td className="px-3 py-3.5 align-top text-texto">{linha.categoria}</td>
              <td className="px-3 py-3.5 align-top text-texto">{linha.conta}</td>
              <td
                data-estado={linha.tipo}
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

  return envolver(tabela);
}
