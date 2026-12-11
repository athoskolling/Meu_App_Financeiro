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
}

/** Formulário cliente de sincronização manual com feedback acessível de sucesso ou erro. */
export function FormSincronizar({ acao = sincronizarAgoraAcao }: FormSincronizarProps) {
  const [estado, acaoForm, pendente] = useActionState<ResultadoAcao | null, FormData>(acao, null);

  return (
    <div className="mt-4">
      <form action={acaoForm}>
        <button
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

      {estado && estado.ok && estado.mensagem ? (
        <p className="mt-2 mb-0 text-[14px] text-texto-suave">{estado.mensagem}</p>
      ) : null}
    </div>
  );
}
