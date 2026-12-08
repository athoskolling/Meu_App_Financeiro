'use client';

import { EstadoErro } from '../components/ui/EstadoErro';

interface ErroProps {
  // O Next.js 16.3+ entrega `retry`; versões anteriores entregam `reset`.
  reset: () => void;
  retry?: () => void;
}

export default function Erro({ reset, retry }: ErroProps) {
  return <EstadoErro aoTentarDeNovo={retry ?? reset} />;
}
