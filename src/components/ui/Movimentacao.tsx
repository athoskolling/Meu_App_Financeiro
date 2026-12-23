import type { TipoMovimentacao } from '../../contrato';

/** O elemento que mostra o valor leva `data-estado`: receita | despesa | fora_dos_gastos. */
export const CLASSE_VALOR_MOVIMENTACAO: Record<TipoMovimentacao, string> = {
  receita: 'text-confere',
  despesa: 'text-texto',
  fora_dos_gastos: 'text-texto-suave',
};

export function BadgeMovimentacao({ texto }: { texto: string }) {
  return (
    <span className="mt-1 inline-block rounded bg-primaria-fundo px-2 py-0.5 text-[12px] font-semibold text-primaria">
      {texto}
    </span>
  );
}
