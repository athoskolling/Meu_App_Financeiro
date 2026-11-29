import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaImportar, { metadata } from '../../src/app/(app)/importar/page';
import { TelaEnviarPrint } from '../../src/components/importar/TelaEnviarPrint';
import { ENVIAR_PRINT_PREVIA } from '../../src/components/previa/importar';
import type { EnviarPrintVM } from '../../src/components/contratos/ui';

function criarVmEnviarPrint(parcial: Partial<EnviarPrintVM>): EnviarPrintVM {
  return {
    ...ENVIAR_PRINT_PREVIA,
    ...parcial,
  };
}

describe('QA T5.6a: PaginaImportar (página isolada e metadados)', () => {
  it('expõe metadata.title exata e renderiza h1 sem <nav> nem <header> duplicados', () => {
    expect(metadata.title).toBe('Importar · Meu Financeiro');

    const html = renderToStaticMarkup(<PaginaImportar />);

    const h1Matches = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g) ?? [];
    expect(h1Matches).toHaveLength(1);
    expect(h1Matches[0]).toMatch(/>Enviar print do Caju<\/h1>/);

    expect(html).not.toMatch(/<nav\b/i);
    expect(html).not.toMatch(/<header\b/i);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('é idempotente ao renderizar múltiplas vezes', () => {
    const html1 = renderToStaticMarkup(<PaginaImportar />);
    const html2 = renderToStaticMarkup(<PaginaImportar />);
    expect(html1).toBe(html2);
  });
});

describe('QA T5.6a: TelaEnviarPrint (estrutura, acessibilidade e bordas)', () => {
  it('renderiza exatamente 3 passos ordenados em <ol> na sequência correta', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);

    const olMatches = html.match(/<ol\b[^>]*>([\s\S]*?)<\/ol>/g) ?? [];
    expect(olMatches).toHaveLength(1);

    const itens = [...(olMatches[0]?.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g) ?? [])].map((m) =>
      (m[1] ?? '').replace(/<[^>]*>/g, '').trim(),
    );

    expect(itens).toEqual([
      'Abra o extrato no app do Caju e tire o print.',
      'Escolha o print aqui e ajuste o recorte.',
      'Revise as linhas lidas antes de confirmar.',
    ]);
  });

  it('renderiza área de recorte com role="img", aria-label, moldura tracejada e 4 alças ocultas para leitores de tela', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);

    const areaRecorteMatch = html.match(
      /<div\b[^>]*role="img"[^>]*aria-label="Área de recorte: arraste os cantos para deixar só a lista de lançamentos"[^>]*>([\s\S]*?)<\/div>\s*<p/,
    );
    expect(areaRecorteMatch).not.toBeNull();
    expect(html).toContain('border-2 border-dashed border-primaria');
    expect(html).toContain('bg-superficie-recorte');
    expect(html).toContain('border-borda');

    const alcas = html.match(/aria-hidden="true"[^>]*class="[^"]*bg-primaria[^"]*"/g) ?? [];
    expect(alcas).toHaveLength(4);
  });

  it('renderiza aviso de privacidade e CTA com min-h-[52px] apontando para /importar/revisar', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);

    expect(html).toContain(
      'Deixe nome e número do cartão fora do recorte. A imagem não é guardada.',
    );

    const ctaMatch = html.match(/<a\b([^>]*)>Escolher print<\/a>/);
    expect(ctaMatch).not.toBeNull();
    const attrs = ctaMatch?.[1] ?? '';
    expect(attrs).toContain('href="/importar/revisar"');
    expect(attrs).toContain('min-h-[52px]');
    expect(attrs).toContain('bg-primaria');
    expect(attrs).toContain('text-sobre-primaria');
  });

  it('não quebra com lista de passos vazia e mantém zero cores hexadecimais', () => {
    const vm = criarVmEnviarPrint({ passos: [] });
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={vm} />);

    expect(html).toMatch(/<ol\b[^>]*>\s*<\/ol>/);
    expect(html).not.toContain('<li');
    expect(html).toContain('role="img"');
    expect(html).toContain('href="/importar/revisar"');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('não quebra com entradas vazias ou textos longos sintéticos no ViewModel', () => {
    const vm = criarVmEnviarPrint({
      ultimoPrintTexto: '',
      passos: [
        'Passo sintético muito longo '.repeat(10).trim(),
        'Segundo passo sintético com pontuação: R$ 0,00 (0%).',
      ],
      avisoPrivacidade: 'Aviso sintético curto.',
    });

    const html = renderToStaticMarkup(<TelaEnviarPrint vm={vm} />);

    expect(html).toContain('Enviar print do Caju');
    expect(html).toContain('Segundo passo sintético com pontuação: R$ 0,00 (0%).');
    expect(html).toContain('Aviso sintético curto.');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
