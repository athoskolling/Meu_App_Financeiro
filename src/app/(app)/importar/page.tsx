import type { Metadata } from 'next';
import { TelaEnviarPrint } from '../../../components/importar/TelaEnviarPrint';
import { obterFonte } from '../../../composicao/fonte';

export const metadata: Metadata = {
  title: 'Importar · Meu Financeiro',
};

export default async function PaginaImportar() {
  const fonte = await obterFonte();
  const vm = await fonte.enviarPrint();

  return <TelaEnviarPrint vm={vm} />;
}
