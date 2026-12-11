import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaPainel, { metadata } from '../../src/app/(app)/page';
import { ResumoMes } from '../../src/components/painel/ResumoMes';
import { GraficoGastoDiario } from '../../src/components/painel/GraficoGastoDiario';
import { ListaCategorias } from '../../src/components/painel/ListaCategorias';
import { UltimasMovimentacoes } from '../../src/components/painel/UltimasMovimentacoes';
import { CardContasConferidas } from '../../src/components/painel/CardContasConferidas';
import { PAINEL_PREVIA } from '../../src/components/previa/painel';
import { extrairLinks, extrairTags, obterAtributo, textoLimpo } from './html';

describe('T4.3a: Tela Painel e componentes puros', () => {
  it('1. renderiza a página Painel com a fixture padrão de outubro/2026', async () => {
    expect(metadata.title).toBe('Painel · Meu Financeiro');

    const html = renderToStaticMarkup(await PaginaPainel());
    const h1 = extrairTags(html, 'h1')[0];
    const links = extrairLinks(html);

    expect(textoLimpo(h1?.conteudo ?? '')).toBe('Outubro de 2026');
    expect(html).toContain('Dia 14 de 31. Valores de todas as contas, já conferidos.');
    expect(html).toContain('Sobrou até agora');
    expect(html).toContain('R$ 1.325,48');
    expect(html).toContain('Entrou');
    expect(html).toContain('+R$ 3.200,00');
    expect(html).toContain('Saiu');
    expect(html).toContain('−R$ 1.874,52');
    expect(links.some((l) => l.href === '/?mes=2026-09')).toBe(true);
    expect(links.find((l) => l.href === '/contas')?.texto).toBe('Ver caixinhas');
    expect(links.some((l) => l.href === '/transacoes')).toBe(true);
    expect(links.some((l) => l.href === '/transacoes?conta=nubank-conta')).toBe(true);
    expect(links.some((l) => l.href === '/importar')).toBe(true);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('2. GraficoGastoDiario renderiza role="img", aria-label e 31 barras com tokens', () => {
    const html = renderToStaticMarkup(
      <GraficoGastoDiario
        maiorGastoTexto={PAINEL_PREVIA.maiorGastoTexto}
        descricaoGraficoDiario={PAINEL_PREVIA.descricaoGraficoDiario}
        diasGasto={PAINEL_PREVIA.diasGasto}
      />,
    );
    const divs = extrairTags(html, 'div');
    const grafico = divs.find((d) => obterAtributo(d.attrs, 'role') === 'img');
    const barras = divs.filter((d) => obterAtributo(d.attrs, 'data-dia') !== null);
    const eixo = divs.find((d) => obterAtributo(d.attrs, 'aria-hidden') === 'true');

    expect(html).toContain('Gasto por dia');
    expect(html).toContain('Maior gasto: dia 7, R$ 412,00');
    expect(grafico).toBeDefined();
    expect(obterAtributo(grafico!.attrs, 'aria-label')).toBe(PAINEL_PREVIA.descricaoGraficoDiario);
    expect(barras).toHaveLength(31);
    expect(html).toContain('bg-primaria');
    expect(html).toContain('bg-destaque');
    expect(html).toContain('bg-barra-futuro');
    expect(eixo).toBeDefined();
    expect(extrairTags(eixo!.conteudo, 'div').map((d) => textoLimpo(d.conteudo))).toContain('hoje');
  });

  it('3. ListaCategorias renderiza as 6 categorias da fixture com valores formatados', () => {
    const html = renderToStaticMarkup(<ListaCategorias categorias={PAINEL_PREVIA.categorias} />);

    expect(html).toContain('Para onde foi');
    expect(extrairTags(html, 'li')).toHaveLength(6);

    for (const categoria of PAINEL_PREVIA.categorias) {
      expect(html).toContain(categoria.nome);
      expect(html).toContain(categoria.valorFormatado);
      expect(html).toContain(`width:${categoria.percentualLargura}%`);
    }
  });

  it('4. UltimasMovimentacoes renderiza link /transacoes e badge "Guardado, fora dos gastos"', () => {
    const html = renderToStaticMarkup(
      <UltimasMovimentacoes ultimasMovimentacoes={PAINEL_PREVIA.ultimasMovimentacoes} />,
    );
    const linkTodas = extrairLinks(html).find((l) => l.href === '/transacoes');

    expect(html).toContain('Últimas movimentações');
    expect(linkTodas?.texto).toBe('Ver todas');
    expect(html).toContain('Zaffari Supermercados');
    expect(html).toContain('Para a caixinha Viagem');
    expect(html).toContain('Guardado, fora dos gastos');
    expect(html).toContain('bg-primaria-fundo');
    expect(html).toContain('text-primaria');
    expect(html).toContain('text-texto-suave');
  });

  it('5. CardContasConferidas renderiza <aside>, selos Confere/Verificar e link /importar', () => {
    const html = renderToStaticMarkup(
      <CardContasConferidas
        contasConferidas={PAINEL_PREVIA.contasConferidas}
        pendencias={PAINEL_PREVIA.pendencias}
      />,
    );
    const aside = extrairTags(html, 'aside').find(
      (a) => obterAtributo(a.attrs, 'aria-label') === 'Conferência das contas',
    );
    const links = extrairLinks(html);

    expect(aside).toBeDefined();
    expect(html).toContain('Contas conferidas');
    expect(html).toContain('Confere');
    expect(html).toContain('Verificar');
    expect(html).toContain('Precisa de você');
    expect(links.some((l) => l.href === '/transacoes?conta=nubank-conta')).toBe(true);
    expect(links.some((l) => l.href === '/importar')).toBe(true);
  });

  it('6. estado vazio (sem categorias, movimentações, contas ou pendências) renderiza sem quebrar', () => {
    const htmlResumo = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...PAINEL_PREVIA,
          hrefMesAnterior: undefined,
          hrefMesSeguinte: undefined,
          notaCaixinhas: '',
        }}
      />,
    );
    const htmlGrafico = renderToStaticMarkup(
      <GraficoGastoDiario
        maiorGastoTexto="Nenhum gasto registrado"
        descricaoGraficoDiario="Nenhum gasto registrado neste mês."
        diasGasto={[]}
      />,
    );
    const htmlCategorias = renderToStaticMarkup(<ListaCategorias categorias={[]} />);
    const htmlMovimentacoes = renderToStaticMarkup(
      <UltimasMovimentacoes ultimasMovimentacoes={[]} />,
    );
    const htmlCard = renderToStaticMarkup(
      <CardContasConferidas contasConferidas={[]} pendencias={[]} />,
    );

    expect(htmlResumo).toContain('Outubro de 2026');
    expect(htmlGrafico).toContain('role="img"');
    expect(htmlCategorias).toContain('Nenhum gasto registrado neste mês.');
    expect(extrairTags(htmlCategorias, 'ul')).toHaveLength(0);
    expect(htmlMovimentacoes).toContain('Nenhuma movimentação registrada neste mês.');
    expect(extrairTags(htmlMovimentacoes, 'ul')).toHaveLength(0);
    expect(extrairLinks(htmlMovimentacoes).find((l) => l.href === '/transacoes')?.texto).toBe(
      'Ver todas',
    );
    expect(htmlCard).toContain('Nenhuma conta cadastrada.');
    expect(htmlCard).toContain('Tudo em dia por aqui.');
    expect(extrairTags(htmlCard, 'ul')).toHaveLength(0);
  });

  it('7. navega para setembro/2026 via ?mes=2026-09 com link para o próximo mês', async () => {
    const html = renderToStaticMarkup(
      await PaginaPainel({ searchParams: Promise.resolve({ mes: '2026-09' }) }),
    );
    const h1 = extrairTags(html, 'h1')[0];
    const links = extrairLinks(html);
    const botoes = extrairTags(html, 'button');

    expect(textoLimpo(h1?.conteudo ?? '')).toBe('Setembro de 2026');
    expect(links.some((l) => l.href === '/?mes=2026-10')).toBe(true);
    expect(botoes.some((b) => obterAtributo(b.attrs, 'aria-label') === 'Mês anterior')).toBe(true);
    expect(html).toContain('Tudo em dia por aqui.');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
