import { hrefImportar, type LinhaExtraidaVM } from '../../contrato';
import { EstadoVazio } from '../ui/EstadoVazio';

interface TabelaLinhasExtraidasProps {
  linhas: LinhaExtraidaVM[];
}

const CLASSE_BADGE_SITUACAO: Record<LinhaExtraidaVM['tomSituacao'], string> = {
  confere: 'bg-confere-fundo text-confere',
  aviso: 'bg-aviso-fundo text-aviso-texto',
  neutro: 'bg-superficie-recorte text-texto-medio',
};

export function TabelaLinhasExtraidas({ linhas }: TabelaLinhasExtraidasProps) {
  if (linhas.length === 0) {
    return (
      <EstadoVazio
        className="mt-6"
        titulo="Nenhuma linha foi lida no print."
        descricao="Tente outro print com a lista de lançamentos do Caju bem visível."
        acao={{ href: hrefImportar(), rotulo: 'Enviar outro print' }}
      />
    );
  }

  return (
    <div className="mt-6 overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse">
        <thead>
          <tr className="text-left text-[14px] text-texto-suave">
            <th scope="col" className="w-[72px] py-2.5 pr-3 pl-0 font-medium">
              Data
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Descrição
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              Valor
            </th>
            <th scope="col" className="py-2.5 pr-0 pl-3 font-medium">
              Situação
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr
              key={linha.id}
              className={`border-t border-borda ${linha.duplicada ? 'opacity-55' : ''}`}
            >
              <td className="py-3 pr-3 pl-0 align-middle whitespace-nowrap text-texto-suave">
                {linha.dataCurta}
              </td>
              <td className="p-3 align-middle font-medium text-texto">{linha.descricao}</td>
              <td className="p-3 text-right align-middle font-semibold whitespace-nowrap text-texto">
                {linha.edicao ? (
                  <label className="inline-flex items-center gap-1.5 rounded-[8px] bg-aviso-fundo px-2 py-1">
                    <span className="font-semibold text-aviso-texto">{linha.edicao.prefixo}</span>
                    <input
                      key={linha.edicao.chave}
                      type="text"
                      inputMode="decimal"
                      aria-label={linha.edicao.rotuloCampo}
                      defaultValue={linha.edicao.valorInicial}
                      className="min-h-[36px] w-[72px] rounded-[6px] border-[1.5px] border-aviso bg-sobre-primaria px-2 text-right text-[15px] font-semibold text-texto"
                    />
                  </label>
                ) : (
                  <span>{linha.valorFormatado}</span>
                )}
              </td>
              <td className="py-3 pr-0 pl-3 align-middle">
                <span
                  className={`inline-block rounded px-2 py-[1px] text-[12px] font-semibold ${CLASSE_BADGE_SITUACAO[linha.tomSituacao]}`}
                >
                  {linha.situacao}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
