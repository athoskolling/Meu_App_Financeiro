import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import { extrairClasses, extrairTags, obterAtributo, textoLimpo } from '../ui/html';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const RAIZ = process.cwd();
const TELA = 'src/components/importar/TelaRevisarPrint.tsx';

function ler(relativo: string): string {
  return readFileSync(path.join(RAIZ, relativo), 'utf8');
}

const acoes = {
  editarLinha: vi.fn(),
  adicionarLinha: vi.fn(),
  descartarLinha: vi.fn(),
  descartarLinhas: vi.fn(),
  confirmar: vi.fn(),
};

describe('B16 QA r2: título como alvo de foco programático', () => {
  it('o <h1> tem tabIndex -1: fica fora da ordem do Tab, mas recebe foco pelo programa', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('confere')} acoes={acoes} />,
    );
    const h1 = extrairTags(html, 'h1')[0]!;
    expect(textoLimpo(h1.conteudo)).toBe('Revisar print do Caju');
    expect(obterAtributo(h1.attrs, 'tabindex')).toBe('-1');
  });

  it('o título é o único elemento com id "titulo-revisar" na página', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('erro')} acoes={acoes} />,
    );
    expect(html.match(/id="titulo-revisar"/g)).toHaveLength(1);
  });

  it('nenhum botão ou link da tela tem tabIndex positivo (não atrapalha a ordem do Tab)', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('erro')} acoes={acoes} />,
    );
    const positivos = [...html.matchAll(/tabindex="([1-9]\d*)"/g)];
    expect(positivos).toEqual([]);
  });

  it('o fallback para o título só existe quando a origem está desabilitada (guarda de disabled no efeito)', () => {
    const codigo = ler(TELA);
    expect(codigo).toMatch(
      /if \(origem && !origem\.disabled\) origem\.focus\(\);\s*else tituloRef\.current\?\.focus\(\);/,
    );
  });
});

describe('B16 QA r2: outline-none no título e o contorno de foco', () => {
  // Achado (informativo, baixa): o `:focus-visible` do globals.css está fora de camada, e o
  // `outline-none` do Tailwind está em @layer utilities. Declarações sem camada vencem as de
  // camada; então o `outline-none` do título não remove o contorno, e ele continua visível
  // quando o foco vem do teclado. Isso é bom para acessibilidade. O código, porém, sugere o
  // contrário, e o `outline-none` fica sem efeito.
  it('o contorno global de :focus-visible está fora de qualquer @layer (vence o outline-none)', () => {
    const css = ler('src/app/globals.css');
    expect(css).toMatch(/^:focus-visible \{\s*outline: 2px solid/m);
    expect(css).not.toMatch(/@layer[^{]*\{[^}]*:focus-visible/);
  });

  it('o <h1> renderizado tem outline-none (classe), e o contorno global continua valendo por cima', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('confere')} acoes={acoes} />,
    );
    const h1 = extrairTags(html, 'h1')[0]!;
    expect(extrairClasses(h1.attrs)).toContain('outline-none');
  });
});
