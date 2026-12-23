import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaEntrar, { metadata } from '../../src/app/entrar/page';
import { extrairTags, obterAtributo, textoLimpo } from './html';

async function renderizarEntrar(erro?: string) {
  const elemento = await PaginaEntrar({
    searchParams: Promise.resolve(erro === undefined ? {} : { erro }),
  });
  return renderToStaticMarkup(elemento);
}

describe('PaginaEntrar', () => {
  // ?erro= (recusado, falha, desconhecido, <script>) e o formulário POST ficam no QA b3-sair-entrar.
  it('smoke: metadata, sem <header> e botão "Entrar com Google" que envia o formulário', async () => {
    expect(metadata.title).toBe('Entrar · Meu Financeiro');

    const html = await renderizarEntrar();
    const botaoSubmit = extrairTags(html, 'button').find(
      (btn) => textoLimpo(btn.conteudo) === 'Entrar com Google',
    );

    expect(extrairTags(html, 'header')).toHaveLength(0);
    expect(botaoSubmit).toBeDefined();
    expect(obterAtributo(botaoSubmit!.attrs, 'type')).toBe('submit');
  });

  it('exibe os textos principais do design', async () => {
    const html = await renderizarEntrar();

    expect(html).toContain('Suas contas, conferidas.');
    expect(extrairTags(html, 'span').some((s) => textoLimpo(s.conteudo) === 'Confere')).toBe(true);
    expect(html).toContain(
      'Só o e-mail do dono do app tem acesso. Qualquer outra conta Google é recusada.',
    );
  });
});
