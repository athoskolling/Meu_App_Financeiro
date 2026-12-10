import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import { config } from '../../../src/proxy';

// Usa o matcher compilado de verdade pelo Next (path-to-regexp), não uma regex copiada.
const passaPelaGuarda = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe('matcher do proxy', () => {
  it.each([
    '/favicon.icoX',
    '/favicon.ico.evil',
    '/_next/staticX/a',
    '/_next/imageX',
    '/contas/123.png',
    '/',
    '/api/exportar',
  ])('%s passa pela guarda', (url) => {
    expect(passaPelaGuarda(url)).toBe(true);
  });

  it.each(['/favicon.ico', '/_next/static/chunks/a.js', '/_next/image?url=x', '/_next/image/a'])(
    '%s fica fora da guarda',
    (url) => {
      expect(passaPelaGuarda(url)).toBe(false);
    },
  );
});
