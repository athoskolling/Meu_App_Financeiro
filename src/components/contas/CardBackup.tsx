import { FORMATOS_EXPORTACAO, ROTAS, type FormatoExportacao } from '../../contrato';

const ESTILO_POR_FORMATO: Record<FormatoExportacao, { rotulo: string; classes: string }> = {
  json: {
    rotulo: 'Exportar JSON',
    classes: 'bg-primaria text-sobre-primaria transition-opacity hover:opacity-95',
  },
  csv: {
    rotulo: 'Exportar CSV',
    classes: 'bg-transparent text-primaria transition-colors hover:bg-superficie-sutil',
  },
};

export function CardBackup({ mensagem }: { mensagem: string }) {
  return (
    <section
      aria-label="Backup"
      className="rounded-[14px] border border-borda bg-superficie p-6 sm:p-7"
    >
      <h2 className="m-0 font-titulo text-[22px] font-semibold text-texto">Backup</h2>
      <p className="mt-1 text-[14px] text-texto-suave">{mensagem}</p>

      <div className="mt-4 flex flex-wrap gap-2">
        {FORMATOS_EXPORTACAO.map((formato) => {
          const { rotulo, classes } = ESTILO_POR_FORMATO[formato];
          return (
            <a
              data-alvo="44"
              key={formato}
              href={`${ROTAS.exportar}?formato=${formato}`}
              download
              className={`inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-primaria px-4 text-[14px] font-semibold no-underline ${classes}`}
            >
              {rotulo}
            </a>
          );
        })}
      </div>
    </section>
  );
}
