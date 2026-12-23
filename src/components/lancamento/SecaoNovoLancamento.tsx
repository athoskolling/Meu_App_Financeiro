import type { FormularioLancamentoVM } from '../../contrato';
import { FormularioLancamento } from './FormularioLancamento';

export function SecaoNovoLancamento({ vm }: { vm: FormularioLancamentoVM }) {
  return (
    <details id="novo-lancamento" className="mb-6 rounded-[12px] border border-borda px-4 py-2">
      <summary
        data-alvo="44"
        className="flex min-h-[44px] cursor-pointer items-center font-semibold text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque"
      >
        Novo lançamento
      </summary>
      <FormularioLancamento vm={vm} />
    </details>
  );
}
