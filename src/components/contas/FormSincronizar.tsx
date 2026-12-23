'use client';

import { useActionState } from 'react';
import { sincronizarAgoraAcao } from '../../app/(app)/contas/acoes';
import type { ResultadoAcao } from '../../contrato';

export type AcaoSincronizar = (
  estadoAnterior: ResultadoAcao | null,
  formData: FormData,
) => Promise<ResultadoAcao>;

interface FormSincronizarProps {
  acao?: AcaoSincronizar;
  className?: string;
}

/** Formulário cliente de sincronização manual com feedback acessível de sucesso ou erro. */
export function FormSincronizar({
  acao = sincronizarAgoraAcao,
  className = 'mt-4',
}: FormSincronizarProps) {
  const [estado, acaoForm, pendente] = useActionState<ResultadoAcao | null, FormData>(acao, null);
  const sucesso = estado?.ok ? estado.mensagem : undefined;

  return (
    <div className={className}>
      <form action={acaoForm}>
        <button
          data-alvo="44"
          type="submit"
          disabled={pendente}
          className={`inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] px-4 text-[14px] font-semibold ${
            pendente
              ? 'cursor-not-allowed border-primaria-desabilitada bg-primaria-desabilitada text-primaria-desabilitada-texto'
              : 'cursor-pointer border-primaria bg-transparent text-primaria transition-colors hover:bg-superficie-sutil'
          }`}
        >
          {pendente ? 'Sincronizando…' : 'Sincronizar agora'}
        </button>
      </form>

      {estado && !estado.ok ? (
        <p role="alert" className="mt-2 mb-0 text-[14px] font-medium text-erro">
          {estado.mensagem}
        </p>
      ) : null}

      {/* Fica sempre na página: leitor de tela só anuncia região que já existia. */}
      <p role="status" className={sucesso ? 'mt-2 mb-0 text-[14px] text-texto-suave' : 'sr-only'}>
        {sucesso}
      </p>
    </div>
  );
}
