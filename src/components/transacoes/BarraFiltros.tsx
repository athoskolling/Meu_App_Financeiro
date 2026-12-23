'use client';

import { PAGINAS, PARAMETROS_URL, type OpcaoVM } from '../../contrato';
import { BotaoSecundario } from '../ui/BotaoSecundario';

interface BarraFiltrosProps {
  opcoesConta: OpcaoVM[];
  opcoesCategoria: OpcaoVM[];
  /** Id da conta filtrada; ausente = todas. */
  filtroConta?: string;
  /** Id da categoria filtrada; ausente = todas. */
  filtroCategoria?: string;
  filtroBusca: string;
  mes?: string;
}

/** Campo em branco não vai para a URL: só os filtros preenchidos aparecem nela. */
export function tirarCamposVazios(dados: FormData): void {
  for (const [nome, valor] of [...dados]) if (valor === '') dados.delete(nome);
}

function limparUrl(formulario: HTMLFormElement | null) {
  if (!formulario) return;
  const aoMontarDados = (evento: FormDataEvent) => tirarCamposVazios(evento.formData);
  formulario.addEventListener('formdata', aoMontarDados);
  return () => formulario.removeEventListener('formdata', aoMontarDados);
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
      key={`${mes ?? ''}\0${filtroConta ?? ''}\0${filtroCategoria ?? ''}\0${filtroBusca}`}
      ref={limparUrl}
      method="get"
      action={PAGINAS.transacoes}
      className="mt-7 flex flex-wrap items-end gap-4"
    >
      {mes ? <input type="hidden" name={PARAMETROS_URL.mes} value={mes} /> : null}
      <div className="flex w-full flex-col gap-1 sm:w-auto">
        <label htmlFor="f-conta" className="text-[14px] text-texto-suave">
          Conta
        </label>
        <select
          data-alvo="44"
          id="f-conta"
          name={PARAMETROS_URL.conta}
          defaultValue={filtroConta ?? ''}
          className="min-h-[44px] w-full rounded-lg border border-borda-campo bg-superficie px-3 text-[15px] text-texto sm:min-w-[180px]"
        >
          <option value="">Todas as contas</option>
          {opcoesConta.map((conta) => (
            <option key={conta.valor} value={conta.valor}>
              {conta.rotulo}
            </option>
          ))}
        </select>
      </div>

      <div className="flex w-full flex-col gap-1 sm:w-auto">
        <label htmlFor="f-cat" className="text-[14px] text-texto-suave">
          Categoria
        </label>
        <select
          data-alvo="44"
          id="f-cat"
          name={PARAMETROS_URL.categoria}
          defaultValue={filtroCategoria ?? ''}
          className="min-h-[44px] w-full rounded-lg border border-borda-campo bg-superficie px-3 text-[15px] text-texto sm:min-w-[200px]"
        >
          <option value="">Todas as categorias</option>
          {opcoesCategoria.map((categoria) => (
            <option key={categoria.valor} value={categoria.valor}>
              {categoria.rotulo}
            </option>
          ))}
        </select>
      </div>

      <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-1">
        <label htmlFor="f-busca" className="text-[14px] text-texto-suave">
          Buscar na descrição
        </label>
        <input
          data-alvo="44"
          id="f-busca"
          name={PARAMETROS_URL.busca}
          type="search"
          defaultValue={filtroBusca}
          placeholder="Zaffari, Uber, Spotify"
          className="min-h-[44px] w-full rounded-lg border border-borda-campo bg-superficie px-3 text-[15px] text-texto placeholder:text-texto-suave"
        />
      </div>

      <BotaoSecundario type="submit" className="w-full px-[18px] sm:w-auto">
        Filtrar
      </BotaoSecundario>
    </form>
  );
}
