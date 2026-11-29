import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaImportar, { metadata } from '../../src/app/(app)/importar/page';
import { TelaEnviarPrint } from '../../src/components/importar/TelaEnviarPrint';
import { ENVIAR_PRINT_PREVIA } from '../../src/components/previa/importar';
import type { EnviarPrintVM } from '../../src/components/contratos/ui';

describe('T5.6a: Tela Enviar print do Caju (/importar)', () => {
  it('1. renderiza página /importar padrão com h1, texto de âncora e lista <ol> com os 3 passos exatos', () => {
    expect(metadata.title).toBe('Importar · Meu Financeiro');

    const html = renderToStaticMarkup(<PaginaImportar />);

    expect(html).toMatch(/<h1\b[^>]*>Enviar print do Caju<\/h1>/);
    expect(html).toContain(
      'Último print: 12 out, cobre 6 a 12 out. O próximo precisa chegar até 19 out.',
    );

    const olMatch = html.match(/<ol\b[^>]*>([\s\S]*?)<\/ol>/);
    expect(olMatch).not.toBeNull();
    const passos = [...(olMatch?.[1] ?? '').matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) =>
      (m[1] ?? '').replace(/<[^>]*>/g, '').trim(),
    );
    expect(passos).toEqual([
      'Abra o extrato no app do Caju e tire o print.',
      'Escolha o print aqui e ajuste o recorte.',
      'Revise as linhas lidas antes de confirmar.',
    ]);

    expect(html).not.toMatch(/<nav\b/i);
    expect(html).not.toMatch(/<header\b/i);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('2. renderiza área visual de recorte com role="img", aria-label, moldura tracejada e 4 alças', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);

    expect(html).toContain('role="img"');
    expect(html).toContain(
      'aria-label="Área de recorte: arraste os cantos para deixar só a lista de lançamentos"',
    );
    expect(html).toContain('bg-superficie-recorte');
    expect(html).toContain('border-borda');
    expect(html).toContain('border-dashed');
    expect(html).toContain('border-primaria');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('3. renderiza aviso de privacidade e CTA "Escolher print" apontando para /importar/revisar', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);

    expect(html).toContain(
      'Deixe nome e número do cartão fora do recorte. A imagem não é guardada.',
    );
    expect(html).toMatch(/<a\b[^>]*href="\/importar\/revisar"[^>]*>Escolher print<\/a>/);
    expect(html).toContain('bg-primaria');
    expect(html).toContain('text-sobre-primaria');
    expect(html).toContain('min-h-[52px]');
  });

  it('renderiza dinamicamente os campos do ViewModel fornecido', () => {
    const vmCustomizado: EnviarPrintVM = {
      ultimoPrintTexto: 'Último print: 20 out, cobre 13 a 19 out.',
      passos: ['Passo A', 'Passo B'],
      avisoPrivacidade: 'Aviso customizado de privacidade.',
      hrefDestino: '/importar/revisar?estado=confere',
      rotuloBotao: 'Selecionar imagem',
    };

    const html = renderToStaticMarkup(<TelaEnviarPrint vm={vmCustomizado} />);

    expect(html).toContain('Último print: 20 out, cobre 13 a 19 out.');
    expect(html).toContain('Passo A');
    expect(html).toContain('Passo B');
    expect(html).toContain('Aviso customizado de privacidade.');
    expect(html).toMatch(
      /<a\b[^>]*href="\/importar\/revisar\?estado=confere"[^>]*>Selecionar imagem<\/a>/,
    );
  });
});
