import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaEntrar from '../../src/app/entrar/page';

describe('QA T2.5: PaginaEntrar (bordas e segurança de erro)', () => {
  it.each([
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
