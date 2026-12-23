import { useRef, useState } from 'react';
import { validarNovaLinha } from './revisao-acoes';
import type { CamposNovaLinha } from './revisao-acoes';
import type { AdicionarLinhaImportadaEntrada } from '../../contrato';

interface FormularioNovaLinhaProps {
  ocupado: boolean;
  /** Devolve `true` quando a linha foi adicionada (o formulário então limpa e fecha). */
  aoAdicionar: (entrada: Omit<AdicionarLinhaImportadaEntrada, 'importId'>) => Promise<boolean>;
}

function textoDoCampo(valor: FormDataEntryValue | null): string {
  return typeof valor === 'string' ? valor : '';
}

const CLASSE_CAMPO =
  'mt-1 min-h-[44px] w-full rounded-[8px] border border-borda-campo bg-superficie px-3 text-[16px] text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque';

export function FormularioNovaLinha({ ocupado, aoAdicionar }: FormularioNovaLinhaProps) {
  const [erro, setErro] = useState<string | null>(null);
  const detalhes = useRef<HTMLDetailsElement>(null);

  return (
    <details ref={detalhes} className="mt-5 rounded-[12px] border border-borda px-4 py-2">
      <summary
        data-alvo="44"
        className="flex min-h-[44px] cursor-pointer items-center font-semibold text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque"
      >
        Adicionar linha que o app não leu
      </summary>
      <form
        className="grid gap-3 pt-2 pb-3 sm:grid-cols-[150px_1fr_130px]"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const formulario = e.currentTarget;
          const dados = new FormData(e.currentTarget);
          const campos: CamposNovaLinha = {
            data: textoDoCampo(dados.get('data')),
            descricao: textoDoCampo(dados.get('descricao')),
            valor: textoDoCampo(dados.get('valor')),
          };
          const validacao = validarNovaLinha(campos);
          if (!validacao.ok) {
            setErro(validacao.mensagem);
            return;
          }
          setErro(null);
          void aoAdicionar(validacao.entrada).then((adicionada) => {
            if (!adicionada) return;
            formulario.reset();
            if (detalhes.current) detalhes.current.open = false;
          });
        }}
      >
        <div>
          <label htmlFor="nova-data" className="block text-[14px] font-semibold text-texto">
            Data
          </label>
          <input
            data-alvo="44"
            id="nova-data"
            name="data"
            type="date"
            disabled={ocupado}
            className={CLASSE_CAMPO}
          />
        </div>
        <div>
          <label htmlFor="nova-descricao" className="block text-[14px] font-semibold text-texto">
            Descrição
          </label>
          <input
            data-alvo="44"
            id="nova-descricao"
            name="descricao"
            type="text"
            disabled={ocupado}
            className={CLASSE_CAMPO}
          />
        </div>
        <div>
          <label htmlFor="nova-valor" className="block text-[14px] font-semibold text-texto">
            Valor
          </label>
          <input
            data-alvo="44"
            id="nova-valor"
            name="valor"
            type="text"
            inputMode="decimal"
            placeholder="12,50"
            disabled={ocupado}
            className={CLASSE_CAMPO}
          />
        </div>
        {erro ? (
          <p
            role="alert"
            className="m-0 rounded-[8px] border border-erro-borda bg-erro-fundo px-3 py-2 text-texto sm:col-span-3"
          >
            {erro}
          </p>
        ) : null}
        <div className="sm:col-span-3">
          <button
            data-alvo="44"
            type="submit"
            disabled={ocupado}
            className="min-h-[44px] cursor-pointer rounded-[8px] border-[1.5px] border-borda-campo bg-transparent px-5 text-[15px] font-semibold text-texto transition-colors hover:bg-superficie-sutil focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque disabled:cursor-not-allowed disabled:opacity-60"
          >
            Adicionar linha
          </button>
        </div>
      </form>
    </details>
  );
}
