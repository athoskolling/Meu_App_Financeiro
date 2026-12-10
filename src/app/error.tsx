'use client';

import { EstadoErro } from '../components/ui/EstadoErro';

interface ErroProps {
  // No Next.js 16.5 instalado, `retry` (estável desde 16.3.0) rebusca e renderiza de novo; `reset` só limpa o erro. O `?? reset` é só salvaguarda.
  reset: () => void;
  retry?: () => void;
}

export default function Erro({ reset, retry }: ErroProps) {
  return <EstadoErro aoTentarDeNovo={retry ?? reset} />;
}
