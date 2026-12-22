'use client';

import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export interface AvisoAcao {
  tipo: 'sucesso' | 'erro';
  texto: string;
}

interface ControleAviso {
  definir: (aviso: AvisoAcao) => void;
  /** Tira o resultado da ação anterior quando outra começa. */
  limpar: () => void;
  /** Leva o foco do teclado à região de aviso (a folha de ações fecha e a linha excluída já não existe). */
  focar: () => void;
}

const ContextoAviso = createContext<ControleAviso>({
  definir: () => undefined,
  limpar: () => undefined,
  focar: () => undefined,
});

export function useDefinirAviso() {
  return useContext(ContextoAviso);
}

/**
 * Guarda o resultado da última ação fora da linha: ao excluir, a linha some da lista, mas a
 * mensagem continua na região `aria-live`, que existe na página desde o início. Cada aviso novo
 * remonta o parágrafo (`key`), então duas mensagens iguais seguidas são anunciadas de novo.
 */
export function ProvedorAviso({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<{ aviso: AvisoAcao | null; n: number }>({
    aviso: null,
    n: 0,
  });
  const regiao = useRef<HTMLDivElement>(null);
  const controle = useMemo<ControleAviso>(
    () => ({
      definir: (aviso) => setEstado((atual) => ({ aviso, n: atual.n + 1 })),
      limpar: () => setEstado((atual) => ({ ...atual, aviso: null })),
      focar: () => regiao.current?.focus(),
    }),
    [],
  );
  const { aviso, n } = estado;
  return (
    <ContextoAviso.Provider value={controle}>
      <div
        ref={regiao}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque"
      >
        {aviso ? (
          <p
            key={n}
            className={`mt-4 mb-0 rounded-[8px] border px-3 py-2 font-medium text-texto ${
              aviso.tipo === 'erro'
                ? 'border-erro-borda bg-erro-fundo'
                : 'border-confere bg-confere-fundo'
            }`}
          >
            {aviso.texto}
          </p>
        ) : null}
      </div>
      {children}
    </ContextoAviso.Provider>
  );
}
