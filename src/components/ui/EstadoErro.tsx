'use client';

interface EstadoErroProps {
  aoTentarDeNovo: () => void;
}

/**
 * Erro da fonte de dados em linguagem de gente: sem código HTTP, sem stack e sem detalhe técnico.
 * O botão pede para o Next.js tentar buscar e renderizar a tela de novo.
 */
export function EstadoErro({ aoTentarDeNovo }: EstadoErroProps) {
  return (
    <section
      role="alert"
      aria-labelledby="titulo-erro-fonte"
      className="my-10 max-w-[640px] rounded-[14px] border border-erro-borda bg-erro-fundo p-6 sm:p-7"
    >
      <h1
        id="titulo-erro-fonte"
        className="m-0 font-titulo text-[26px] font-semibold leading-[1.15] text-texto"
      >
        Não foi possível carregar esta tela
      </h1>
      <p className="mt-2 mb-0 text-texto">
        A fonte de dados não respondeu agora. Confira sua conexão e tente de novo.
      </p>
      <p className="mt-1 mb-0 text-[14px] text-texto-suave">
        Nada foi perdido: seus lançamentos continuam salvos.
      </p>
      <button
        type="button"
        onClick={aoTentarDeNovo}
        className="mt-5 inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-[8px] border-0 bg-primaria px-6 text-[16px] font-semibold text-sobre-primaria transition-opacity hover:opacity-95"
      >
        Tentar de novo
      </button>
    </section>
  );
}
