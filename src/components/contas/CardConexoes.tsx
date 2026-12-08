import { EstadoVazio } from '../ui/EstadoVazio';
import type { ConexaoBancoVM } from '../../contrato';

interface CardConexoesProps {
  resumoConexoes: string;
  conexoes: ConexaoBancoVM[];
  notaConexoes: string;
}

export function CardConexoes({ resumoConexoes, conexoes, notaConexoes }: CardConexoesProps) {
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
        <ul className="mt-3 list-none p-0">
          {conexoes.map((conexao) => (
            <li
              key={conexao.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-borda py-3"
            >
              <div className="min-w-0 flex-1">
                <strong className="block font-semibold text-texto">{conexao.instituicao}</strong>
                <span
                  className={`block text-[13px] ${
                    conexao.expirada ? 'font-medium text-aviso' : 'text-texto-suave'
                  }`}
                >
                  {conexao.statusTexto}
                </span>
              </div>
              <button
                type="button"
                aria-disabled="true"
                title="Disponível após a integração com MeuPluggy (E3)"
                className="inline-flex min-h-[44px] shrink-0 cursor-not-allowed items-center justify-center rounded-lg border border-borda-campo bg-transparent px-3.5 text-[14px] font-medium text-texto opacity-75"
              >
                Reconectar
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-[14px] text-texto-suave">{notaConexoes}</p>
    </section>
  );
}
