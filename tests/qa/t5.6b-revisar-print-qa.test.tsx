import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaRevisarPrint, { metadata } from '../../src/app/(app)/importar/revisar/page';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import { CardConferenciaSaldo } from '../../src/components/importar/CardConferenciaSaldo';
import { TabelaLinhasExtraidas } from '../../src/components/importar/TabelaLinhasExtraidas';
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import type { RevisarPrintVM } from '../../src/components/contratos/ui';

function criarVmRevisar(parcial: Partial<RevisarPrintVM>): RevisarPrintVM {
  return {
    ...obterRevisarPrintPrevia('aguardando'),
    ...parcial,
  };
}

describe('QA T5.6b: PaginaRevisarPrint (metadados, searchParams e segurança)', () => {
  it('expõe metadata.title exata e renderiza h1 único sem <header> duplicado', async () => {
    expect(metadata.title).toBe('Revisar print · Meu Financeiro');

    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({}) }),
    );

    const h1Matches = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g) ?? [];
    expect(h1Matches).toHaveLength(1);
    expect(h1Matches[0]).toMatch(/>Revisar print do Caju<\/h1>/);
    expect(html).not.toMatch(/<header\b/i);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it.each([
    { rotulo: 'array ["confere"]', entrada: ['confere'] as unknown as string },
    { rotulo: 'array ["erro", "confere"]', entrada: ['erro', 'confere'] as unknown as string },
    { rotulo: '__proto__', entrada: '__proto__' },
    { rotulo: 'constructor', entrada: 'constructor' },
    { rotulo: 'toString', entrada: 'toString' },
    { rotulo: 'valueOf', entrada: 'valueOf' },
    { rotulo: 'CONFERE (maiúsculas)', entrada: 'CONFERE' },
    { rotulo: 'vazio ""', entrada: '' },
    { rotulo: 'espaços " confere "', entrada: ' confere ' },
    { rotulo: 'payload HTML/XSS', entrada: '"><img src=x onerror=alert(1)>' },
  ])(
    'searchParams inválido ou malicioso ($rotulo) cai no padrão aguardando com botão disabled e nunca reflete o valor cru',
    async ({ entrada }) => {
      const html = renderToStaticMarkup(
        await PaginaRevisarPrint({
          searchParams: Promise.resolve({ estado: entrada }),
        }),
      );

      expect(html).toContain('Aguardando');
      expect(html).not.toContain('Revisada');
      expect(html).not.toContain('5 lançamentos confirmados e gravados.');
      expect(html).toMatch(/<button\b[^>]*disabled=""[^>]*>Confirmar 5 lançamentos<\/button>/);
      expect(html).toContain('value="31,5"');

      if (typeof entrada === 'string' && entrada.length > 0) {
        expect(html).not.toContain(entrada);
      }
      expect(html).not.toContain('alert(1)');
      expect(html).not.toContain('onerror');
    },
  );

  it('é idempotente em múltiplas renderizações para os 4 estados', async () => {
    for (const estado of [undefined, 'aguardando', 'erro', 'confere', 'confirmado']) {
      const html1 = renderToStaticMarkup(
        await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado }) }),
      );
      const html2 = renderToStaticMarkup(
        await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado }) }),
      );
      expect(html1).toBe(html2);
    }
  });
});

describe('QA T5.6b: Acessibilidade, semântica e fidelidade visual aos 4 estados', () => {
  it('renderiza link "← Voltar para enviar", seletor dos 4 estados com min-h-[44px], <figure> com role="img" e <figcaption>', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'aguardando' }) }),
    );

    const linkVoltar = html.match(/<a\b[^>]*href="\/importar"[^>]*>← Voltar para enviar<\/a>/);
    expect(linkVoltar).not.toBeNull();
    expect(linkVoltar?.[0]).toContain('min-h-[44px]');

    const navMatch = html.match(/<nav\b[^>]*aria-label="Estados da prévia"[^>]*>([\s\S]*?)<\/nav>/);
    expect(navMatch).not.toBeNull();
    const navHtml = navMatch?.[1] ?? '';

    for (const codigo of ['aguardando', 'erro', 'confere', 'confirmado']) {
      const linkEstado = navHtml.match(
        new RegExp(`<a\\b[^>]*href="/importar/revisar\\?estado=${codigo}"[^>]*>[\\s\\S]*?</a>`),
      );
      expect(linkEstado).not.toBeNull();
      expect(linkEstado?.[0]).toContain('min-h-[44px]');
    }
    const linkAguardando = navHtml.match(
      /<a\b[^>]*href="\/importar\/revisar\?estado=aguardando"[^>]*>Aguardando<\/a>/,
    );
    expect(linkAguardando?.[0]).toContain('aria-current="page"');

    const figureMatch = html.match(/<figure\b[^>]*>([\s\S]*?)<\/figure>/);
    expect(figureMatch).not.toBeNull();
    const figureHtml = figureMatch?.[1] ?? '';
    expect(figureHtml).toContain('role="img"');
    expect(figureHtml).toContain(
      'aria-label="Prévia recortada do print: lista de lançamentos, sem nome nem número do cartão"',
    );
    expect(figureHtml).toMatch(/<figcaption\b[^>]*>[\s\S]*Recorte feito no seu navegador/);
  });

  it('renderiza <section aria-label="Conferência de saldo"> e tabela com 4 <th scope="col">, input decimal e opacity-55 nas 2 duplicadas', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'aguardando' }) }),
    );

    expect(html).toMatch(/<section\b[^>]*aria-label="Conferência de saldo"/);

    const thMatches = [...html.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)];
    expect(thMatches).toHaveLength(4);
    for (const match of thMatches) {
      expect(match[1]).toContain('scope="col"');
    }
    expect(thMatches.map((m) => (m[2] ?? '').trim())).toEqual([
      'Data',
      'Descrição',
      'Valor',
      'Situação',
    ]);

    const inputMatch = html.match(
      /<input\b[^>]*aria-label="Valor de Restaurante Central em 12 out"[^>]*>/,
    );
    expect(inputMatch).not.toBeNull();
    expect(inputMatch?.[0]).toContain('inputMode="decimal"');
    expect(inputMatch?.[0]).toContain('value="31,5"');

    const linhasDuplicadas = html.match(/<tr\b[^>]*opacity-55[^>]*>/g) ?? [];
    expect(linhasDuplicadas).toHaveLength(2);
    const badgesJaImportada = html.match(/>Já importada<\/span>/g) ?? [];
    expect(badgesJaImportada).toHaveLength(2);
  });

  it('valida detalhes específicos dos estados erro, confere e confirmado', async () => {
    const htmlErro = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'erro' }) }),
    );
    expect(htmlErro).toContain('bg-aviso-fundo');
    expect(htmlErro).toContain('Não confere');
    expect(htmlErro).toContain('value="30,50"');
    expect(htmlErro).toMatch(/<button\b[^>]*disabled=""[^>]*>Confirmar 5 lançamentos<\/button>/);
    expect(htmlErro).toContain('>Descartar print</button>');
    expect(htmlErro).toContain('>Revisar</span>');

    const htmlConfere = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'confere' }) }),
    );
    expect(htmlConfere).toContain('bg-confere-fundo');
    expect(htmlConfere).toContain('Confere');
    expect(htmlConfere).toContain('value="31,50"');
    expect(htmlConfere).toContain('>Revisada</span>');
    expect(htmlConfere).not.toContain('Corrija a linha em destaque até o saldo conferir.');
    const btnConfere =
      htmlConfere.match(/<button\b[^>]*>Confirmar 5 lançamentos<\/button>/)?.[0] ?? '';
    expect(btnConfere).not.toBe('');
    expect(btnConfere).not.toContain('disabled');

    const htmlConfirmado = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'confirmado' }) }),
    );
    expect(htmlConfirmado).toContain('5 lançamentos confirmados e gravados.');
    expect(htmlConfirmado).toMatch(/<a\b[^>]*href="\/"[^>]*>Ver no painel<\/a>/);
    expect(htmlConfirmado).not.toContain('Confirmar 5 lançamentos');
    expect(htmlConfirmado).not.toContain('Descartar print');
    expect(htmlConfirmado).toContain('>Revisada</span>');
  });
});

describe('QA T5.6b: Bordas dos componentes com ViewModel sintético', () => {
  it('suporta contagens zeradas, listas vazias e ausência de mensagemBloqueio sem quebrar nem emitir hex', () => {
    const vm = criarVmRevisar({
      totalLidas: 0,
      totalNovas: 0,
      totalIgnoradas: 0,
      linhas: [],
      barrasPrevia: [],
      podeConfirmar: false,
      mensagemBloqueio: undefined,
      valorDestaqueInicial: '0,00',
    });

    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} />);
    expect(html).toContain('0</strong> linhas lidas');
    expect(html).toContain('0</strong> novas');
    expect(html).toContain('0</strong> já importadas, ignoradas');
    expect(html).toMatch(/<tbody>\s*<\/tbody>/);
    expect(html).toMatch(/<button\b[^>]*disabled=""[^>]*>Confirmar 5 lançamentos<\/button>/);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('renderiza CardConferenciaSaldo e TabelaLinhasExtraidas isoladamente para todos os selos e zero valores negativos calculados na UI', () => {
    for (const estadoSelo of ['aguardando', 'nao_confere', 'verificar', 'confere'] as const) {
      const htmlCard = renderToStaticMarkup(
        <CardConferenciaSaldo estadoSelo={estadoSelo} mensagem="Mensagem sintética." />,
      );
      expect(htmlCard).toContain('Conferência de saldo');
      expect(htmlCard).toContain('Mensagem sintética.');
      expect(htmlCard).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }

    const htmlTabela = renderToStaticMarkup(
      <TabelaLinhasExtraidas
        linhas={[]}
        estado="aguardando"
        valorDestaqueInicial="0,00"
        rotuloCampoDestaque="Valor sintético"
      />,
    );
    expect(htmlTabela).toContain('overflow-x-auto');
    expect(htmlTabela).toContain('min-w-[640px]');
    expect(htmlTabela).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
