import type { BackupResumoVM } from '../contratos/ui';

export function CardBackup({ backup }: { backup: BackupResumoVM }) {
  return (
    <section
      aria-label="Backup"
      className="rounded-[14px] border border-borda bg-superficie p-6 sm:p-7"
    >
      <h2 className="m-0 font-titulo text-[22px] font-semibold text-texto">Backup</h2>
      <p className="mt-1 text-[14px] text-texto-suave">{backup.mensagem}</p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          aria-disabled="true"
          title="Disponível após a implementação da exportação (T6.1)"
          className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center rounded-lg border-[1.5px] border-primaria bg-primaria px-4 text-[14px] font-semibold text-sobre-primaria opacity-75"
        >
          Exportar JSON
        </button>
        <button
          type="button"
          aria-disabled="true"
          title="Disponível após a implementação da exportação (T6.1)"
          className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent px-4 text-[14px] font-semibold text-primaria opacity-75"
        >
          Exportar CSV
        </button>
      </div>
    </section>
  );
}
