import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import { TelaTransacoes } from '../../src/components/transacoes/TelaTransacoes';
import { obterTransacoesPrevia } from '../../src/components/previa/transacoes';
import type { TransacoesVM } from '../../src/components/contratos/ui';

function extrairTbody(html: string): string {
  return /<tbody[\s\S]*?<\/tbody>/.exec(html)?.[0] ?? '';
}

function contarLinhasTbody(html: string): number {
  return (extrairTbody(html).match(/<tr\b/g) ?? []).length;
}

describe('QA T4.4a: Filtros individuais em /transacoes', () => {
  it('filtra por conta=Santander exibindo 2 lançamentos (Spotify e Pix recebido) e gasto −R$ 21,90', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ conta: 'Santander' }) }),
    );
    const tbody = extrairTbody(html);

    expect(contarLinhasTbody(html)).toBe(2);
    expect(html).toContain('2 lançamentos');
    expect(html).toContain('−R$ 21,90');
    expect(tbody).toContain('Spotify');
    expect(tbody).toContain('Pix recebido');
    expect(tbody).toContain('text-confere');
    expect(tbody).not.toContain('Zaffari Supermercados');
  });

  it('filtra por conta=Caju exibindo 2 lançamentos e gasto −R$ 44,30', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ conta: 'Caju' }) }),
    );
    const tbody = extrairTbody(html);

    expect(contarLinhasTbody(html)).toBe(2);
    expect(html).toContain('2 lançamentos');
    expect(html).toContain('−R$ 44,30');
    expect(tbody).toContain('Padaria Pão Quente');
    expect(tbody).toContain('Restaurante Central');
  });

  it('filtra por conta=Nubank cartão exibindo 4 lançamentos e gasto −R$ 347,12', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ conta: 'Nubank cartão' }) }),
    );
    const tbody = extrairTbody(html);

    expect(contarLinhasTbody(html)).toBe(4);
    expect(html).toContain('4 lançamentos');
    expect(html).toContain('−R$ 347,12');
    expect(tbody).toContain('Zaffari Supermercados');
    expect(tbody).toContain('Uber');
    expect(tbody).toContain('Fone Bluetooth');
    expect(tbody).toContain('Cinemark');
  });

  it('filtra por categoria=Mercado exibindo 1 lançamento no singular e gasto −R$ 187,42', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ categoria: 'Mercado' }) }),
    );
    const tbody = extrairTbody(html);

    expect(contarLinhasTbody(html)).toBe(1);
    expect(html).toContain('1 lançamento');
    expect(html).not.toContain('1 lançamentos');
    expect(html).toContain('−R$ 187,42');
    expect(tbody).toContain('Zaffari Supermercados');
  });

  it('filtra por categoria=Guardado exibindo 1 lançamento fora dos gastos e gasto R$ 0,00', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ categoria: 'Guardado' }) }),
    );
    const tbody = extrairTbody(html);

    expect(contarLinhasTbody(html)).toBe(1);
    expect(html).toContain('1 lançamento');
    expect(html).toContain('R$ 0,00');
    expect(tbody).toContain('Para a caixinha Viagem');
    expect(tbody).toContain('Guardado, fora dos gastos');
    expect(tbody).toContain('text-texto-suave');
  });
});

describe('QA T4.4a: Bordas de searchParams inválidos e maliciosos', () => {
  it('ignora arrays em conta/q e chaves de protótipo (__proto__, constructor) sem quebrar nem vazar dados', async () => {
    const htmlArray = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          conta: ['Nubank conta'],
          q: ['uber'],
        }),
      }),
    );
    expect(contarLinhasTbody(htmlArray)).toBe(10);
    expect(htmlArray).toContain('10 lançamentos');

    const htmlProto = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          conta: '__proto__',
          categoria: 'constructor',
        }),
      }),
    );
    expect(contarLinhasTbody(htmlProto)).toBe(10);
    expect(htmlProto).toContain('10 lançamentos');
    expect(htmlProto).not.toContain('__proto__');
    expect(htmlProto).not.toContain('constructor');
  });

  it('trata combinação com fallback de prévia no servidor sem somar valores na UI', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          conta: 'Nubank cartão',
          categoria: 'Mercado',
        }),
      }),
    );

    expect(contarLinhasTbody(html)).toBe(1);
    expect(html).toContain('1 lançamento');
    expect(html).toContain('Prévia (total no servidor)');
  });
});

describe('QA T4.4a: Busca case-insensitive e estado vazio', () => {
  it('busca case-insensitive e com espaços extras (zaffari e "  UBER  ") encontra 1 lançamento no singular', async () => {
    const htmlZaffari = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ q: 'zaffari' }) }),
    );
    expect(contarLinhasTbody(htmlZaffari)).toBe(1);
    expect(htmlZaffari).toContain('1 lançamento');
    expect(htmlZaffari).not.toContain('1 lançamentos');
    expect(extrairTbody(htmlZaffari)).toContain('Zaffari Supermercados');

    const htmlUber = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ q: '  UBER  ' }) }),
    );
    expect(contarLinhasTbody(htmlUber)).toBe(1);
    expect(htmlUber).toContain('1 lançamento');
    expect(htmlUber).not.toContain('1 lançamentos');
    expect(extrairTbody(htmlUber)).toContain('Uber');
  });

  it('exibe estado vazio completo com q="nao-existe" e não renderiza <table>', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ q: 'nao-existe' }) }),
    );

    expect(html).toContain('0 lançamentos');
    expect(html).toContain('R$ 0,00');
    expect(html).toContain('Nenhum lançamento com esses filtros.');
    expect(html).toMatch(/<a\b[^>]*href="\/transacoes"[^>]*>Limpar filtros<\/a>/);
    expect(html).not.toContain('<table');
  });
});

describe('QA T4.4a: Acessibilidade e estados opcionais de TelaTransacoes', () => {
  it('renderiza <table> com <th scope="col"> nas 5 colunas e botão de setembro com aria-disabled="true"', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );

    const ths = [...html.matchAll(/<th\b[^>]*scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) =>
      (m[1] ?? '').trim(),
    );
    expect(ths).toEqual(['Data', 'Descrição', 'Categoria', 'Conta', 'Valor']);
    expect(html).toContain('overflow-x-auto');
    expect(html).toContain('min-w-[760px]');
    expect(html).toMatch(
      /<button\b[^>]*aria-disabled="true"[^>]*>Carregar lançamentos de setembro<\/button>/,
    );
  });

  it('omite BannerDivergencia quando alertaDivergencia é undefined', () => {
    const vmSemAlerta: TransacoesVM = {
      ...obterTransacoesPrevia(),
      alertaDivergencia: undefined,
    };

    const html = renderToStaticMarkup(<TelaTransacoes vm={vmSemAlerta} />);
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('Filtrar Nubank conta');
  });
});
