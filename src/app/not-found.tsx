import type { Metadata } from 'next';
import { PaginaNaoEncontrada } from '../components/ui/PaginaNaoEncontrada';

export const metadata: Metadata = {
  title: 'Página não encontrada · Meu Financeiro',
};

export default function NaoEncontrado() {
  return (
    <main>
      <PaginaNaoEncontrada />
    </main>
  );
}
