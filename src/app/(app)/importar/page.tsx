import type { Metadata } from 'next';
import { TelaEnviarPrint } from '../../../components/importar/TelaEnviarPrint';
import { ENVIAR_PRINT_PREVIA } from '../../../components/previa/importar';

export const metadata: Metadata = {
  title: 'Importar · Meu Financeiro',
};

export default function PaginaImportar() {
  return <TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />;
}
