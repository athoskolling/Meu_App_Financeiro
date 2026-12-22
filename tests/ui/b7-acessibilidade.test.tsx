import { readFileSync, readdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NaoEncontrado from '../../src/app/not-found';
import { Cabecalho } from '../../src/components/Cabecalho';
import { FormSincronizar } from '../../src/components/contas/FormSincronizar';
import { extrairTags, obterAtributo, textoLimpo } from './html';

const css = readFileSync('src/app/globals.css', 'utf8');

function luminancia(token: string): number {
  const hex = new RegExp(`--color-${token}: #([0-9a-f]{6});`).exec(css)?.[1];
  if (!hex) throw new Error(`Token sem cor: ${token}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro! + 0.05) / (escuro! + 0.05);
}

describe('B7: contraste dos tokens (WCAG 2.2 AA)', () => {
  it.each([
    ['texto', 'fundo'],
    ['texto-medio', 'fundo'],
    ['texto-suave', 'fundo'],
    ['texto-suave', 'superficie'],
    ['texto-suave', 'superficie-sutil'],
    ['texto-medio', 'superficie-sutil'],
    ['sobre-primaria', 'primaria'],
    ['sobre-primaria', 'destaque'],
    ['primaria', 'primaria-fundo'],
    ['primaria-desabilitada-texto', 'primaria-desabilitada'],
    ['confere', 'fundo'],
    ['texto', 'confere-fundo'],
    ['erro', 'fundo'],
    ['erro', 'erro-fundo'],
    ['aviso', 'fundo'],
    ['aviso', 'aviso-fundo'],
    ['aviso-texto', 'aviso-fundo'],
    ['destaque', 'superficie'],
    ['destaque', 'fundo'],
    ['destaque', 'superficie-sutil'],
  ])('texto %s sobre %s tem pelo menos 4,5:1', (texto, fundo) => {
    expect(contraste(texto, fundo)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['borda-campo', 'superficie'],
    ['borda-campo', 'fundo'],
    ['destaque', 'fundo'],
  ])('contorno %s sobre %s tem pelo menos 3:1', (contorno, fundo) => {
    expect(contraste(contorno, fundo)).toBeGreaterThanOrEqual(3);
  });
});

describe('B7: estrutura e ações', () => {
  it('o 404 da raiz fica dentro de main', () => {
    const [main] = extrairTags(renderToStaticMarkup(<NaoEncontrado />), 'main');
    expect(main?.conteudo).toContain('Não encontramos esta página');
  });

  it('com a fonte real, Sincronizar agora do cabeçalho envia um formulário', () => {
    const html = renderToStaticMarkup(<Cabecalho statusSincronizacao="Sincronizado hoje" />);
    const botao = extrairTags(html, 'button').find(
      (b) => textoLimpo(b.conteudo) === 'Sincronizar agora',
    );
    expect(obterAtributo(botao!.attrs, 'type')).toBe('submit');
  });

  it('a região de aviso da sincronização existe antes da resposta', () => {
    const [status] = extrairTags(renderToStaticMarkup(<FormSincronizar />), 'p');
    expect(obterAtributo(status!.attrs, 'role')).toBe('status');
    expect(textoLimpo(status!.conteudo)).toBe('');
  });
});

describe('B7: contraste do vermelho de destaque', () => {
  it.each([
    ['destaque', 'fundo'],
    ['destaque', 'superficie'],
    ['sobre-primaria', 'destaque'],
    ['sobre-primaria', 'erro'],
  ])('%s sobre %s tem pelo menos 4,5:1', (texto, fundo) => {
    expect(contraste(texto, fundo)).toBeGreaterThanOrEqual(4.5);
  });

  it('o tom claro (destaque-forte), abaixo de 4,5:1, não é usado com texto', () => {
    const telas = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((nome) => nome.endsWith('.tsx'))
      .filter((nome) => readFileSync(`src/${nome}`, 'utf8').includes('destaque-forte'));
    expect(telas).toEqual([]);
  });
});
