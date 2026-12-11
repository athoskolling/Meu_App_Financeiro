import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaTransacoes, { metadata } from '../../src/app/(app)/transacoes/page';
import { BarraFiltros } from '../../src/components/transacoes/BarraFiltros';
import {
  contarLinhasTbody,
  extrairLinks,
  extrairTags,
  extrairTbody,
  obterAtributo,
  temAtributo,
  textoLimpo,
} from './html';

describe('T4.4a: Tela Transações (/transacoes)', () => {
  it('1. renderiza página sem filtros com título, banner de divergência, 10 lançamentos e badges', async () => {
    expect(metadata.title).toBe('Transações · Meu Financeiro');

    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );
    const h1 = extrairTags(html, 'h1')[0];
    const linkDivergencia = extrairLinks(html).find(
      (l) => l.href === '/transacoes?conta=nubank-conta',
    );

    expect(textoLimpo(h1?.conteudo ?? '')).toBe('Transações');
    expect(html).toContain('Outubro de 2026');
    expect(html).toContain(
      'Nubank conta: a soma dos lançamentos está R$ 23,90 diferente do saldo do banco. O banco pode não ter enviado tudo.',
    );
    expect(linkDivergencia?.texto).toBe('Filtrar Nubank conta');

    expect(html).toContain('10 lançamentos');
    expect(html).toContain('−R$ 413,32');
    expect(contarLinhasTbody(html)).toBe(10);

    expect(html).toContain('Na fatura aberta');
    expect(html).toContain('Guardado, fora dos gastos');
    expect(html).toContain('Parcela 1 de 3');
    expect(html).toContain('Pagamento de fatura, fora dos gastos');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('2. filtra por conta=Nubank conta exibindo apenas as 2 linhas da conta e contagem correspondente', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ conta: 'nubank-conta' }) }),
    );
    const corpoTabela = extrairTbody(html);

    expect(contarLinhasTbody(html)).toBe(2);
    expect(html).toContain('2 lançamentos');
    expect(html).toContain('R$ 0,00');
    expect(corpoTabela).toContain('Para a caixinha Viagem');
    expect(corpoTabela).toContain('Pagamento da fatura de setembro');
    expect(corpoTabela).not.toContain('Zaffari Supermercados');
    expect(corpoTabela).not.toContain('Spotify');
  });

  it('3. exibe estado vazio sem <table> e com link Limpar filtros para /transacoes quando busca não encontra resultados', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ busca: 'inexistente-xyz' }) }),
    );
    const linkLimpar = extrairLinks(html).find((l) => l.texto === 'Limpar filtros');

    expect(html).toContain('0 lançamentos');
    expect(html).toContain('R$ 0,00');
    expect(html).toContain('Nenhum lançamento com esses filtros.');
    expect(html).toContain('Apague a busca ou escolha outra conta ou categoria.');
    expect(linkLimpar?.href).toBe('/transacoes');
    expect(extrairTags(html, 'table')).toHaveLength(0);
  });

  it('4. acessibilidade: associa labels for="f-conta", for="f-cat" e for="f-busca" aos respectivos campos', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );
    const labels = extrairTags(html, 'label');
    const selects = extrairTags(html, 'select');
    const inputs = extrairTags(html, 'input');

    const labelConta = labels.find((l) => obterAtributo(l.attrs, 'for') === 'f-conta');
    const selectConta = selects.find((s) => obterAtributo(s.attrs, 'id') === 'f-conta');
    const labelCat = labels.find((l) => obterAtributo(l.attrs, 'for') === 'f-cat');
    const selectCat = selects.find((s) => obterAtributo(s.attrs, 'id') === 'f-cat');
    const labelBusca = labels.find((l) => obterAtributo(l.attrs, 'for') === 'f-busca');
    const inputBusca = inputs.find((i) => obterAtributo(i.attrs, 'id') === 'f-busca');

    expect(textoLimpo(labelConta?.conteudo ?? '')).toBe('Conta');
    expect(obterAtributo(selectConta?.attrs ?? '', 'name')).toBe('conta');
    expect(textoLimpo(labelCat?.conteudo ?? '')).toBe('Categoria');
    expect(obterAtributo(selectCat?.attrs ?? '', 'name')).toBe('categoria');
    expect(textoLimpo(labelBusca?.conteudo ?? '')).toBe('Buscar na descrição');
    expect(obterAtributo(inputBusca?.attrs ?? '', 'name')).toBe('busca');
  });

  it('5. segurança XSS: escapa payload em searchParams q sem renderizar tag <script> crua no HTML', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({ busca: '<script>alert(1)</script>' }),
      }),
    );

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('6. BarraFiltros altera key do <form> quando filtros mudam e reflete opções selecionadas e busca', () => {
    const elemInicial = BarraFiltros({
      opcoesConta: [{ valor: 'nubank-conta', rotulo: 'Nubank conta' }],
      opcoesCategoria: [{ valor: 'cat-mercado', rotulo: 'Mercado' }],
      filtroBusca: '',
    });

    const elemFiltrado = BarraFiltros({
      opcoesConta: [{ valor: 'nubank-conta', rotulo: 'Nubank conta' }],
      opcoesCategoria: [{ valor: 'cat-mercado', rotulo: 'Mercado' }],
      filtroConta: 'nubank-conta',
      filtroCategoria: 'cat-mercado',
      filtroBusca: 'uber',
    });

    expect(elemInicial.key).not.toBeNull();
    expect(elemFiltrado.key).not.toBe(elemInicial.key);

    const htmlFiltrado = renderToStaticMarkup(elemFiltrado);
    const opcoesSelecionadasFiltrado = extrairTags(htmlFiltrado, 'option')
      .filter((o) => temAtributo(o.attrs, 'selected'))
      .map((o) => obterAtributo(o.attrs, 'value'));
    const inputFiltrado = extrairTags(htmlFiltrado, 'input').find(
      (i) => obterAtributo(i.attrs, 'id') === 'f-busca',
    );

    expect(opcoesSelecionadasFiltrado).toEqual(['nubank-conta', 'cat-mercado']);
    expect(obterAtributo(inputFiltrado?.attrs ?? '', 'value')).toBe('uber');

    const htmlLimpo = renderToStaticMarkup(elemInicial);
    const opcoesSelecionadasLimpo = extrairTags(htmlLimpo, 'option')
      .filter((o) => temAtributo(o.attrs, 'selected'))
      .map((o) => obterAtributo(o.attrs, 'value'));
    const inputLimpo = extrairTags(htmlLimpo, 'input').find(
      (i) => obterAtributo(i.attrs, 'id') === 'f-busca',
    );

    // Sem filtro, a opção "Todas" (valor vazio) é a selecionada.
    expect(opcoesSelecionadasLimpo).toEqual(['', '']);
    expect(obterAtributo(inputLimpo?.attrs ?? '', 'value')).toBe('');
  });

  it('7. navega para ?mes=2026-09 com link para próximo mês e preserva mes no formulário e em Limpar filtros', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-09' }) }),
    );
    const links = extrairLinks(html);
    const inputMes = extrairTags(html, 'input').find(
      (i) => obterAtributo(i.attrs, 'name') === 'mes',
    );

    expect(html).toContain('Setembro de 2026');
    expect(contarLinhasTbody(html)).toBe(5);
    expect(html).toContain('5 lançamentos');
    expect(html).toContain('−R$ 275,30');
    expect(links.find((l) => l.texto === 'Próximo mês')?.href).toBe('/transacoes?mes=2026-10');
    expect(obterAtributo(inputMes?.attrs ?? '', 'type')).toBe('hidden');
    expect(obterAtributo(inputMes?.attrs ?? '', 'value')).toBe('2026-09');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);

    const htmlVazioSetembro = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({ mes: '2026-09', busca: 'inexistente-xyz' }),
      }),
    );
    const linkLimpar = extrairLinks(htmlVazioSetembro).find((l) => l.texto === 'Limpar filtros');
    expect(linkLimpar?.href).toBe('/transacoes?mes=2026-09');
  });
});
