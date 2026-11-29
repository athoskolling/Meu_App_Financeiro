import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaTransacoes, { metadata } from '../../src/app/(app)/transacoes/page';

describe('T4.4a: Tela Transações (/transacoes)', () => {
  it('1. renderiza página sem filtros com título, banner de divergência, 10 lançamentos e badges', async () => {
    expect(metadata.title).toBe('Transações · Meu Financeiro');

    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );

    expect(html).toMatch(/<h1\b[^>]*>Transações<\/h1>/);
    expect(html).toContain('Outubro de 2026');
    expect(html).toContain(
      'Nubank conta: a soma dos lançamentos está R$ 23,90 diferente do saldo do banco. O banco pode não ter enviado tudo.',
    );
    expect(html).toContain('href="/transacoes?conta=Nubank+conta"');
    expect(html).toContain('Filtrar Nubank conta');

    expect(html).toContain('10 lançamentos');
    expect(html).toContain('−R$ 413,32');

    const corpoTabela = /<tbody[\s\S]*?<\/tbody>/.exec(html)?.[0] ?? '';
    const linhas = corpoTabela.match(/<tr\b/g) ?? [];
    expect(linhas).toHaveLength(10);

    expect(html).toContain('Na fatura aberta');
    expect(html).toContain('Guardado, fora dos gastos');
    expect(html).toContain('Parcela 1 de 3');
    expect(html).toContain('Pagamento de fatura, fora dos gastos');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('2. filtra por conta=Nubank conta exibindo apenas as 2 linhas da conta e contagem correspondente', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ conta: 'Nubank conta' }) }),
    );

    const corpoTabela = /<tbody[\s\S]*?<\/tbody>/.exec(html)?.[0] ?? '';
    const linhas = corpoTabela.match(/<tr\b/g) ?? [];
    expect(linhas).toHaveLength(2);

    expect(html).toContain('2 lançamentos');
    expect(html).toContain('R$ 0,00');
    expect(corpoTabela).toContain('Para a caixinha Viagem');
    expect(corpoTabela).toContain('Pagamento da fatura de setembro');
    expect(corpoTabela).not.toContain('Zaffari Supermercados');
    expect(corpoTabela).not.toContain('Spotify');
  });

  it('3. exibe estado vazio e link Limpar filtros apontando para /transacoes quando busca não encontra resultados', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ q: 'inexistente-xyz' }) }),
    );

    expect(html).toContain('0 lançamentos');
    expect(html).toContain('Nenhum lançamento com esses filtros.');
    expect(html).toContain('Apague a busca ou escolha outra conta ou categoria.');
    expect(html).toMatch(/<a\b[^>]*href="\/transacoes"[^>]*>Limpar filtros<\/a>/);
  });

  it('4. acessibilidade: associa labels for="f-conta", for="f-cat" e for="f-busca" aos respectivos campos', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );

    expect(html).toMatch(/<label\b[^>]*for="f-conta"[^>]*>Conta<\/label>/);
    expect(html).toMatch(/<select\b[^>]*id="f-conta"[^>]*name="conta"/);
    expect(html).toMatch(/<label\b[^>]*for="f-cat"[^>]*>Categoria<\/label>/);
    expect(html).toMatch(/<select\b[^>]*id="f-cat"[^>]*name="categoria"/);
    expect(html).toMatch(/<label\b[^>]*for="f-busca"[^>]*>Buscar na descrição<\/label>/);
    expect(html).toMatch(/<input\b[^>]*id="f-busca"[^>]*name="q"/);
  });

  it('5. segurança XSS: escapa payload em searchParams q sem renderizar tag <script> crua no HTML', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({ q: '<script>alert(1)</script>' }),
      }),
    );

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('6. BarraFiltros define key composta no <form> e atualiza defaultValue quando os filtros mudam', async () => {
    const { BarraFiltros } = await import('../../src/components/transacoes/BarraFiltros');

    const elemInicial = BarraFiltros({
      opcoesConta: ['Todas as contas', 'Nubank conta'],
      opcoesCategoria: ['Todas as categorias', 'Mercado'],
      filtroConta: 'Todas as contas',
      filtroCategoria: 'Todas as categorias',
      filtroBusca: '',
    });

    const elemFiltrado = BarraFiltros({
      opcoesConta: ['Todas as contas', 'Nubank conta'],
      opcoesCategoria: ['Todas as categorias', 'Mercado'],
      filtroConta: 'Nubank conta',
      filtroCategoria: 'Mercado',
      filtroBusca: 'uber',
    });

    expect(elemInicial.key).toBe('Todas as contas\0Todas as categorias\0');
    expect(elemFiltrado.key).toBe('Nubank conta\0Mercado\0uber');
    expect(elemFiltrado.key).not.toBe(elemInicial.key);

    const htmlFiltrado = renderToStaticMarkup(elemFiltrado);
    expect(htmlFiltrado).toMatch(/<option[^>]*value="Nubank conta"[^>]*selected=""/);
    expect(htmlFiltrado).toMatch(/<option[^>]*value="Mercado"[^>]*selected=""/);
    expect(htmlFiltrado).toMatch(/<input[^>]*id="f-busca"[^>]*value="uber"/);

    const htmlLimpo = renderToStaticMarkup(elemInicial);
    expect(htmlLimpo).toMatch(/<option[^>]*value="Todas as contas"[^>]*selected=""/);
    expect(htmlLimpo).toMatch(/<input[^>]*id="f-busca"[^>]*value=""/);
  });
});
