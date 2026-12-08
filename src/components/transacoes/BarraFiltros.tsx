interface BarraFiltrosProps {
  opcoesConta: string[];
  opcoesCategoria: string[];
  filtroConta: string;
  filtroCategoria: string;
  filtroBusca: string;
  mes?: string;
}

export function BarraFiltros({
  opcoesConta,
  opcoesCategoria,
  filtroConta,
  filtroCategoria,
  filtroBusca,
  mes,
}: BarraFiltrosProps) {
  return (
    <form
      key={`${mes ?? ''}\0${filtroConta}\0${filtroCategoria}\0${filtroBusca}`}
      method="get"
      action="/transacoes"
      className="mt-7 flex flex-wrap items-end gap-4"
    >
      {mes ? <input type="hidden" name="mes" value={mes} /> : null}
      <div className="flex w-full flex-col gap-1 sm:w-auto">
        <label htmlFor="f-conta" className="text-[14px] text-texto-suave">
          Conta
        </label>
        <select
          id="f-conta"
          name="conta"
          defaultValue={filtroConta}
          className="min-h-[44px] w-full rounded-lg border border-borda-campo bg-superficie px-3 text-[15px] text-texto sm:min-w-[180px]"
        >
          {opcoesConta.map((conta) => (
            <option key={conta} value={conta}>
              {conta}
            </option>
          ))}
        </select>
      </div>

      <div className="flex w-full flex-col gap-1 sm:w-auto">
        <label htmlFor="f-cat" className="text-[14px] text-texto-suave">
          Categoria
        </label>
        <select
          id="f-cat"
          name="categoria"
          defaultValue={filtroCategoria}
          className="min-h-[44px] w-full rounded-lg border border-borda-campo bg-superficie px-3 text-[15px] text-texto sm:min-w-[200px]"
        >
          {opcoesCategoria.map((categoria) => (
            <option key={categoria} value={categoria}>
              {categoria}
            </option>
          ))}
        </select>
      </div>

      <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-1">
        <label htmlFor="f-busca" className="text-[14px] text-texto-suave">
          Buscar na descrição
        </label>
        <input
          id="f-busca"
          name="q"
          type="search"
          defaultValue={filtroBusca}
          placeholder="Zaffari, Uber, Spotify"
          className="min-h-[44px] w-full rounded-lg border border-borda-campo bg-superficie px-3 text-[15px] text-texto placeholder:text-texto-suave"
        />
      </div>

      <button
        type="submit"
        className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent px-[18px] text-[14px] font-semibold text-primaria transition-colors hover:bg-primaria-fundo/40 sm:w-auto"
      >
        Filtrar
      </button>
    </form>
  );
}
