interface EstadoCarregandoProps {
  rotulo?: string;
}

const LINHAS_ESQUELETO = [86, 64, 74, 52] as const;

/**
 * Estado de carregamento leve para o `loading.tsx` das rotas.
 * Um leitor de tela ouve o `role="status"`; o esqueleto visual fica escondido dele.
 */
export function EstadoCarregando({ rotulo = 'Carregando…' }: EstadoCarregandoProps = {}) {
  return (
    <section aria-busy="true" aria-live="polite" className="py-10">
      <p role="status" className="m-0 font-medium text-texto">
        {rotulo}
      </p>
      <div aria-hidden="true" className="mt-6 flex flex-col gap-4">
        <span className="block h-9 w-2/3 max-w-[320px] rounded bg-esqueleto-forte" />
        {LINHAS_ESQUELETO.map((largura, indice) => (
          <span
            key={indice}
            className="block h-3 rounded bg-esqueleto"
            style={{ width: `${largura}%` }}
          />
        ))}
        <span className="block h-3 w-1/2 rounded bg-esqueleto" />
      </div>
    </section>
  );
}
