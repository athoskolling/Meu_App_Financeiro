import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaRevisarPrint, { metadata } from '../../src/app/(app)/importar/revisar/page';

describe('T5.6b: Tela Revisar print do Caju (/importar/revisar)', () => {
  it('1. renderiza estado padrão (aguardando) para searchParams vazio ou estado=aguardando com selo Aguardando, botão desabilitado e aviso de bloqueio', async () => {
    expect(metadata.title).toBe('Revisar print · Meu Financeiro');

    const htmlVazio = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({}) }),
    );
    const htmlAguardando = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'aguardando' }) }),
    );

    for (const html of [htmlVazio, htmlAguardando]) {
      expect(html).toMatch(/<h1\b[^>]*>Revisar print do Caju<\/h1>/);
      expect(html).toContain('← Voltar para enviar');
      expect(html).toContain('href="/importar"');
      expect(html).toContain('Aguardando');
      expect(html).toMatch(/<button\b[^>]*disabled=""[^>]*>Confirmar 5 lançamentos<\/button>/);
      expect(html).toContain('Corrija a linha em destaque até o saldo conferir.');
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }
  });

  it('2. renderiza estado=erro com selo Não confere, botão Confirmar 5 lançamentos desabilitado e mensagem de diferença', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'erro' }) }),
    );

    expect(html).toContain('Não confere');
    expect(html).toMatch(/<button\b[^>]*disabled=""[^>]*>Confirmar 5 lançamentos<\/button>/);
    expect(html).toContain('Diferença de R$ 1,00');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('3. renderiza estado=confere com selo Confere, botão Confirmar 5 lançamentos habilitado (sem disabled) e badge Revisada', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'confere' }) }),
    );

    expect(html).toContain('Confere');
    const botaoConfirmar =
      html.match(/<button\b[^>]*>Confirmar 5 lançamentos<\/button>/)?.[0] ?? '';
    expect(botaoConfirmar).not.toBe('');
    expect(botaoConfirmar).not.toContain('disabled');
    expect(html).toContain('Revisada');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('4. renderiza estado=confirmado com mensagem de confirmação gravada e link Ver no painel (href="/")', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'confirmado' }) }),
    );

    expect(html).toContain('5 lançamentos confirmados e gravados.');
    expect(html).toMatch(/<a\b[^>]*href="\/"[^>]*>Ver no painel<\/a>/);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('5. segurança XSS: estado inválido com payload de script cai no padrão Aguardando e nunca inclui alert(1) no HTML', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({
        searchParams: Promise.resolve({ estado: '<script>alert(1)</script>' }),
      }),
    );

    expect(html).toContain('Aguardando');
    expect(html).toMatch(/<button\b[^>]*disabled=""[^>]*>Confirmar 5 lançamentos<\/button>/);
    expect(html).not.toContain('alert(1)');
    expect(html).not.toContain('<script>');
  });
});
