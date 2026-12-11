'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

export interface AvisoAcao {
  tipo: 'sucesso' | 'erro';
  texto: string;
}

const ContextoAviso = createContext<(aviso: AvisoAcao | null) => void>(() => undefined);

export function useDefinirAviso() {
  return useContext(ContextoAviso);
}

/**
 * Guarda o resultado da última ação fora da linha: ao excluir, a linha some da lista, mas a
 * mensagem continua na região `aria-live`, que existe na página desde o início.
 */
export function ProvedorAviso({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<AvisoAcao | null>(null);
  return (
    <ContextoAviso.Provider value={setAviso}>
      <div role="status" aria-live="polite" aria-atomic="true">
        {aviso ? (
          <p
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
