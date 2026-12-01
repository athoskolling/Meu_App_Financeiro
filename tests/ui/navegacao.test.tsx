import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Navegacao, NavegacaoMobile } from '../../src/components/Navegacao';
import { extrairLinks, extrairTags, obterAtributo } from './html';

const CASOS_ROTA = [
  { atual: '/', esperado: ['page', null, null, null] },
  { atual: '/transacoes/abc', esperado: [null, 'page', null, null] },
  { atual: '/transacoes/', esperado: [null, 'page', null, null] },
  { atual: '/transacoes-novo', esperado: [null, null, null, null] },
  { atual: '/contas/123/detalhe', esperado: [null, null, 'page', null] },
  { atual: '/contasx', esperado: [null, null, null, null] },
  { atual: '/contas-2', esperado: [null, null, null, null] },
  { atual: '/importar', esperado: [null, null, null, 'page'] },
  { atual: '/importar/revisar', esperado: [null, null, null, 'page'] },
  { atual: '/importar2', esperado: [null, null, null, null] },
  { atual: '', esperado: [null, null, null, null] },
  { atual: '/desconhecida', esperado: [null, null, null, null] },
];

describe('Navegacao', () => {
  it('renderiza nav Principal com os 4 links na ordem correta', () => {
    const html = renderToStaticMarkup(<Navegacao atual="/" />);
    const navs = extrairTags(html, 'nav');
    const links = extrairLinks(html);

    expect(navs).toHaveLength(1);
    expect(obterAtributo(navs[0]!.attrs, 'aria-label')).toBe('Principal');
    expect(links.map((l) => l.href)).toEqual(['/', '/transacoes', '/contas', '/importar']);
    expect(links.map((l) => l.texto)).toEqual(['Painel', 'Transações', 'Contas', 'Importar']);
  });

  it.each(CASOS_ROTA)(
    'marca aria-current corretamente para atual="$atual"',
    ({ atual, esperado }) => {
      const html = renderToStaticMarkup(<Navegacao atual={atual} />);
      const links = extrairLinks(html);

      expect(links.map((l) => l.ariaCurrent)).toEqual(esperado);
    },
  );
});

describe('NavegacaoMobile', () => {
  it('renderiza nav mobile com os 4 links na ordem correta', () => {
    const html = renderToStaticMarkup(<NavegacaoMobile atual="/" />);
    const navs = extrairTags(html, 'nav');
    const links = extrairLinks(html);

    expect(navs).toHaveLength(1);
    expect(obterAtributo(navs[0]!.attrs, 'aria-label')).toBe('Navegação principal mobile');
    expect(links.map((l) => l.href)).toEqual(['/', '/transacoes', '/contas', '/importar']);
    expect(links.map((l) => l.texto)).toEqual(['Painel', 'Transações', 'Contas', 'Importar']);
  });

  it.each(CASOS_ROTA)(
    'marca aria-current corretamente no mobile para atual="$atual"',
    ({ atual, esperado }) => {
      const html = renderToStaticMarkup(<NavegacaoMobile atual={atual} />);
      const links = extrairLinks(html);

      expect(links.map((l) => l.ariaCurrent)).toEqual(esperado);
    },
  );
});
