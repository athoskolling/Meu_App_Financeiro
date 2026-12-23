// QA B17: a `key` do formulário de filtros (BarraFiltros) é o que zera o que foi digitado e não
// enviado quando a URL muda. O teste do dev (tests/ui/transacoes.test.tsx, teste 8) só troca a
// conta. Aqui cobrem-se as outras partes da chave: o mês e a busca vinda da URL.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { BarraFiltros } from '../../src/components/transacoes/BarraFiltros';
import { criarDomFalso } from '../ui/mini-dom';

const CONTA = { valor: 'nubank-conta', rotulo: 'Nubank conta' };
const CATEGORIA = { valor: 'cat-mercado', rotulo: 'Mercado' };

type Props = Parameters<typeof BarraFiltros>[0];

const BASE: Props = {
  opcoesConta: [CONTA],
  opcoesCategoria: [CATEGORIA],
  filtroBusca: 'uber',
};

describe('QA B17: chave do formulário de filtros', () => {
  it('a chave muda com o mês, a conta, a categoria e a busca, e fica igual quando nada muda', () => {
    const chave = (extra: Partial<Props>) => BarraFiltros({ ...BASE, ...extra }).key;
    const inicial = chave({});

    expect(chave({})).toBe(inicial);
    expect(chave({ mes: '2026-09' })).not.toBe(inicial);
    expect(chave({ mes: '2026-09' })).not.toBe(chave({ mes: '2026-10' }));
    expect(chave({ filtroConta: CONTA.valor })).not.toBe(inicial);
    expect(chave({ filtroCategoria: CATEGORIA.valor })).not.toBe(inicial);
    expect(chave({ filtroBusca: 'mercado' })).not.toBe(inicial);
    expect(chave({ filtroBusca: '' })).not.toBe(inicial);
  });

  it('ao mudar o mês ou a busca da URL, o que foi digitado e não enviado é zerado; sem troca, fica', async () => {
    const { documento, janela, raiz } = criarDomFalso();
    vi.stubGlobal('window', janela);
    vi.stubGlobal('document', documento);
    try {
      const tela = createRoot(raiz as unknown as Element);
      const mostrar = (extra: Partial<Props>) =>
        flushSync(() => tela.render(<BarraFiltros {...BASE} {...extra} />));
      const busca = () => raiz.porId('f-busca')!;

      mostrar({ mes: '2026-09' });
      expect(busca().value).toBe('uber');

      busca().value = 'digitado no mês 09';
      mostrar({ mes: '2026-09' });
      expect(busca().value).toBe('digitado no mês 09');

      mostrar({ mes: '2026-10' });
      expect(busca().value).toBe('uber');

      busca().value = 'digitado no mês 10';
      mostrar({ mes: '2026-10', filtroBusca: '' });
      expect(busca().value).toBe('');

      flushSync(() => tela.unmount());
      // O agendador do React ainda roda uma tarefa que lê `window`.
      await new Promise((ok) => setImmediate(ok));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
