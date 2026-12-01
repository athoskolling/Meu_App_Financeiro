import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaEntrar, { metadata as entrarMetadata } from '../../src/app/entrar/page';
import { extrairTags, obterAtributo } from '../ui/html';

describe('QA T2.5: PaginaEntrar (bordas e segurança)', () => {
  it('tem metadata.title correto', () => {
    expect(entrarMetadata.title).toBe('Entrar · Meu Financeiro');
  });

  it('mantém form POST para /api/auth/login e não renderiza <header>', async () => {
    const html = renderToStaticMarkup(await PaginaEntrar({ searchParams: Promise.resolve({}) }));
    const form = extrairTags(html, 'form')[0];

    expect(form).toBeDefined();
    expect(obterAtributo(form!.attrs, 'method')?.toLowerCase()).toBe('post');
    expect(obterAtributo(form!.attrs, 'action')).toBe('/api/auth/login');
    expect(extrairTags(html, 'header')).toHaveLength(0);
  });

  it.each([
    { rotulo: 'ausente', params: {} },
    { rotulo: 'vazio', params: { erro: '' } },
    { rotulo: 'toString (prototype)', params: { erro: 'toString' } },
    { rotulo: 'constructor (prototype)', params: { erro: 'constructor' } },
    { rotulo: '__proto__ (prototype)', params: { erro: '__proto__' } },
    { rotulo: 'RECUSADO (maiúsculas)', params: { erro: 'RECUSADO' } },
    { rotulo: 'recusado com espaço', params: { erro: 'recusado ' } },
    { rotulo: 'array ["recusado"]', params: { erro: ['recusado'] } },
    { rotulo: 'XSS payload', params: { erro: '"><img src=x onerror=alert(1)>' } },
  ])('não exibe role="alert" nem reflete valor quando erro=$rotulo', async ({ params }) => {
    const html = renderToStaticMarkup(
      await PaginaEntrar({
        searchParams: Promise.resolve(params),
      }),
    );

    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('alert(1)');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('toString');
    expect(html).not.toContain('__proto__');
  });
});
