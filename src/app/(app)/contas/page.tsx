import type { Metadata } from 'next';
import { BlocoPatrimonio } from '../../../components/contas/BlocoPatrimonio';
import { CardBackup } from '../../../components/contas/CardBackup';
import { CardConexoes } from '../../../components/contas/CardConexoes';
import { ListaCaixinhas } from '../../../components/contas/ListaCaixinhas';
import { ListaContas } from '../../../components/contas/ListaContas';
import { obterFonte } from '../../../composicao/fonte';
import { sincronizarAgoraAcao } from './acoes';

export const metadata: Metadata = {
  title: 'Contas · Meu Financeiro',
};

export default async function PaginaContas() {
  const fonte = await obterFonte();
  const vm = await fonte.contas();

  return (
    <div>
      <h1 className="m-0 font-titulo text-[34px] font-semibold leading-[1.1] tracking-[-0.02em] text-texto sm:text-[44px]">
        Contas e patrimônio
      </h1>

      <BlocoPatrimonio vm={vm} />

      <div className="mt-12 flex flex-wrap gap-12">
        <div className="min-w-0 flex-[999_1_580px]">
          <ListaContas contas={vm.contas} />
          <ListaCaixinhas caixinhas={vm.caixinhas} />
        </div>

        <aside className="flex w-full max-w-[420px] flex-[1_1_320px] flex-col gap-6 self-start">
          <CardConexoes
            resumoConexoes={vm.resumoConexoes}
            conexoes={vm.conexoes}
            notaConexoes={vm.notaConexoes}
            acaoSincronizar={sincronizarAgoraAcao}
          />
          <CardBackup mensagem={vm.backupMensagem} />
        </aside>
      </div>
    </div>
  );
}
