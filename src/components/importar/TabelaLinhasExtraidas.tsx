import { hrefImportar, type LinhaExtraidaVM } from '../../contrato';
import { EstadoVazio } from '../ui/EstadoVazio';

interface TabelaLinhasExtraidasProps {
  linhas: LinhaExtraidaVM[];
  /** Quando ausente, a tabela é só leitura (importação já confirmada). */
  aoSalvarValor?: (linhaId: string, valor: string) => void;
  aoDescartar?: (linhaId: string) => void;
  ocupado?: boolean;
}

const CLASSE_BADGE_SITUACAO: Record<LinhaExtraidaVM['tomSituacao'], string> = {
  confere: 'bg-confere-fundo text-confere',
  aviso: 'bg-aviso-fundo text-aviso-texto',
  neutro: 'bg-superficie-recorte text-texto-medio',
};

// `data-estado` do selo de situação da linha.
const ESTADO_SITUACAO: Record<LinhaExtraidaVM['situacao'], string> = {
  Nova: 'nova',
  Revisar: 'revisar',
  Revisada: 'revisada',
  'Já importada': 'ja-importada',
};

const CLASSE_BOTAO_LINHA =
  'inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] border border-borda-campo bg-transparent px-3 text-[14px] font-medium text-texto transition-colors hover:bg-superficie-sutil focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque disabled:cursor-not-allowed disabled:opacity-60';

export function TabelaLinhasExtraidas({
  linhas,
  aoSalvarValor,
  aoDescartar,
  ocupado = false,
}: TabelaLinhasExtraidasProps) {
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

  const comAcoes = aoDescartar !== undefined || aoSalvarValor !== undefined;

  // data-rolagem="lateral-contida": rola de lado e contém os filhos absolutos (bug B10-1).
  return (
    <div data-rolagem="lateral-contida" className="relative mt-6 overflow-x-auto">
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
            {comAcoes ? (
              <th scope="col" className="py-2.5 pr-0 pl-3 font-medium">
                Ações
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr
              key={linha.id}
              data-destaque={linha.baixaConfianca ? 'baixa-confianca' : undefined}
              className={`border-t border-borda ${linha.baixaConfianca ? 'bg-aviso-fundo' : ''}`}
            >
              <td className="py-3 pr-3 pl-0 align-middle whitespace-nowrap text-texto-suave">
                {linha.dataCurta}
              </td>
              <td
                className={`p-3 align-middle ${linha.duplicada ? 'text-texto-suave' : 'font-medium text-texto'}`}
              >
                {linha.descricao}
                {linha.baixaConfianca && linha.motivoDestaque ? (
                  <span className="mt-0.5 block text-[13px] font-normal text-aviso-texto">
                    {linha.motivoDestaque}
                  </span>
                ) : null}
              </td>
              <td
                className={`p-3 text-right align-middle whitespace-nowrap ${linha.duplicada ? 'text-texto-suave' : 'font-semibold text-texto'}`}
              >
                {linha.edicao ? (
                  <form
                    className="inline-flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const campo = e.currentTarget.elements.namedItem('valor');
                      if (aoSalvarValor && campo instanceof HTMLInputElement) {
                        aoSalvarValor(linha.id, campo.value);
                      }
                    }}
                  >
                    <label className="inline-flex items-center gap-1.5 rounded-[8px] bg-aviso-fundo px-2 py-1">
                      <span className="font-semibold text-aviso-texto">{linha.edicao.prefixo}</span>
                      <input
                        data-alvo="44"
                        key={linha.edicao.chave}
                        name="valor"
                        type="text"
                        inputMode="decimal"
                        aria-label={linha.edicao.rotuloCampo}
                        defaultValue={linha.edicao.valorInicial}
                        disabled={ocupado || !aoSalvarValor}
                        className="min-h-[44px] w-[84px] rounded-[6px] border-[1.5px] border-aviso bg-sobre-primaria px-2 text-right text-[15px] font-semibold text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque"
                      />
                    </label>
                    {aoSalvarValor ? (
                      <button
                        data-alvo="44"
                        type="submit"
                        disabled={ocupado}
                        className={CLASSE_BOTAO_LINHA}
                      >
                        Salvar
                        <span data-leitor="apenas" className="sr-only">
                          {' '}
                          valor de {linha.descricao}
                        </span>
                      </button>
                    ) : null}
                  </form>
                ) : (
                  <span>{linha.valorFormatado}</span>
                )}
              </td>
              <td className="py-3 pr-0 pl-3 align-middle">
                <span
                  data-estado={ESTADO_SITUACAO[linha.situacao]}
                  className={`inline-block rounded px-2 py-[1px] text-[12px] font-semibold ${CLASSE_BADGE_SITUACAO[linha.tomSituacao]}`}
                >
                  {linha.situacao}
                </span>
              </td>
              {comAcoes ? (
                <td className="py-3 pr-0 pl-3 align-middle">
                  {aoDescartar && !linha.duplicada ? (
                    <button
                      data-alvo="44"
                      type="button"
                      disabled={ocupado}
                      onClick={() => aoDescartar(linha.id)}
                      className={CLASSE_BOTAO_LINHA}
                    >
                      Descartar
                      <span data-leitor="apenas" className="sr-only">
                        {' '}
                        linha {linha.descricao}
                      </span>
                    </button>
                  ) : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
