import type { ReactNode } from 'react';
import { Cabecalho } from '../../components/Cabecalho';
import { NavegacaoAtual } from '../../components/NavegacaoAtual';
import { FaixaPrevia } from '../../components/ui/FaixaPrevia';
import { obterFonte } from '../../composicao/fonte';

// Telas de (app) dependem de FONTE_DADOS e dos dados atuais em runtime (sem pré-render estático).
export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const fonte = await obterFonte();
  const cabecalho = await fonte.cabecalho();

  return (
    <div className="min-h-screen">
      <Cabecalho statusSincronizacao={cabecalho.rotuloStatus} emPrevia={fonte.modo === 'previa'} />
      {fonte.modo === 'previa' ? <FaixaPrevia /> : null}
      <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-10 sm:py-10">
        {children}
      </main>
      <NavegacaoAtual variante="mobile" />
    </div>
  );
}
