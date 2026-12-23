import { EstadoVazio } from '../ui/EstadoVazio';
import { FormSincronizar, type AcaoSincronizar } from './FormSincronizar';
import type { ConexaoBancoVM } from '../../contrato';

interface CardConexoesProps {
  resumoConexoes: string;
  conexoes: ConexaoBancoVM[];
  notaConexoes: string;
  acaoSincronizar?: AcaoSincronizar;
}

export function CardConexoes({
  resumoConexoes,
  conexoes,
  notaConexoes,
  acaoSincronizar,
}: CardConexoesProps) {
  return (
    <section
      aria-label="Conexões"
      className="rounded-[14px] border border-borda bg-superficie p-6 sm:p-7"
    >
      <h2 className="m-0 font-titulo text-[22px] font-semibold text-texto">
        Conexões com os bancos
      </h2>
      <p className="mt-1 text-[14px] text-texto-suave">{resumoConexoes}</p>

      {conexoes.length === 0 ? (
        <EstadoVazio
          className="mt-3"
          titulo="Nenhuma conexão configurada."
          descricao="Quando você conectar um banco, ele aparece aqui."
        />
      ) : (
        <>
          <ul className="mt-3 list-none p-0">
            {conexoes.map((conexao) => (
              <li
                key={conexao.id}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-borda py-3"
              >
                <div className="min-w-0 flex-1">
                  <strong className="block font-semibold text-texto">{conexao.instituicao}</strong>
                  {/* `data-estado` da conexão: expirada | ativa. */}
                  <span
                    data-estado={conexao.expirada ? 'expirada' : 'ativa'}
                    className={`block text-[13px] ${
                      conexao.expirada ? 'font-medium text-aviso' : 'text-texto-suave'
                    }`}
                  >
                    {conexao.statusTexto}
                  </span>
                </div>
                {conexao.expirada && conexao.hrefReconectar ? (
                  <a
                    data-alvo="44"
                    href={conexao.hrefReconectar}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-borda-campo bg-transparent px-3.5 text-[14px] font-medium text-texto no-underline transition-colors hover:bg-superficie-sutil"
                  >
                    Reconectar
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
          <FormSincronizar acao={acaoSincronizar} />
        </>
      )}

      <p className="mt-3 text-[14px] text-texto-suave">{notaConexoes}</p>
    </section>
  );
}
