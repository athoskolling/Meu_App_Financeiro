'use client';

import { EstadoErro } from '../../components/ui/EstadoErro';

interface ErroDaAppProps {
  // O Next.js 16.3+ entrega `retry`; versões anteriores entregam `reset`.
  reset: () => void;
  retry?: () => void;
}

export default function ErroDaApp({ reset, retry }: ErroDaAppProps) {
  return <EstadoErro aoTentarDeNovo={retry ?? reset} />;
}
