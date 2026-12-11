import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaRevisarPrint, { metadata } from '../../src/app/(app)/importar/revisar/page';
import { extrairLinks, extrairTags, obterAtributo, temAtributo, textoLimpo } from './html';

function botaoPorTexto(html: string, texto: string) {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo) === texto);
}

describe('T5.6b: Tela Revisar print do Caju (/importar/revisar)', () => {
  it('1. renderiza estado padrão (aguardando) para searchParams vazio ou estado=aguardando com selo Aguardando, botão desabilitado e aviso de bloqueio', async () => {
    expect(metadata.title).toBe('Revisar print · Meu Financeiro');

    const htmlVazio = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({}) }),
    );
    const htmlAguardando = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'aguardando' }) }),
    );

    for (const html of [htmlVazio, htmlAguardando]) {
      const h1s = extrairTags(html, 'h1');
      const linkVoltar = extrairLinks(html).find((l) => l.href === '/importar');
      const botaoConfirmar = botaoPorTexto(html, 'Confirmar 5 lançamentos');

      expect(h1s).toHaveLength(1);
      expect(textoLimpo(h1s[0]!.conteudo)).toBe('Revisar print do Caju');
      expect(extrairTags(html, 'header')).toHaveLength(0);
      expect(linkVoltar?.texto).toBe('← Voltar para enviar');
      expect(html).toContain('Aguardando');
      expect(botaoConfirmar).toBeDefined();
      expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(true);
      expect(html).toContain('Corrija a linha em destaque até o saldo conferir.');
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }
  });

  it('2. renderiza estado=erro com selo Não confere, botão Confirmar desabilitado, valor 30,50 e mensagem de diferença', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'erro' }) }),
    );
    const botaoConfirmar = botaoPorTexto(html, 'Confirmar 5 lançamentos');
    const botaoDescartar = botaoPorTexto(html, 'Descartar linhas novas');
    const input = extrairTags(html, 'input')[0];

    expect(html).toContain('bg-aviso-fundo');
    expect(html).toContain('Não confere');
    expect(obterAtributo(input?.attrs ?? '', 'value')).toBe('30,50');
    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(true);
    expect(botaoDescartar).toBeDefined();
    expect(html).toContain('Revisar');
    expect(html).toContain('Diferença de R$ 1,00');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('3. renderiza estado=confere com selo Confere, botão Confirmar habilitado, valor 31,50 e badge Revisada', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confere' }) }),
    );
    const botaoConfirmar = botaoPorTexto(html, 'Confirmar 5 lançamentos');
    const input = extrairTags(html, 'input')[0];

    expect(html).toContain('bg-confere-fundo');
    expect(html).toContain('Confere');
    expect(obterAtributo(input?.attrs ?? '', 'value')).toBe('31,50');
    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(false);
    expect(html).toContain('Revisada');
    expect(html).not.toContain('Corrija a linha em destaque até o saldo conferir.');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('4. renderiza estado=confirmado com mensagem de confirmação gravada, link Ver no painel e sem botões de ação', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confirmado' }) }),
    );
    const linkPainel = extrairLinks(html).find((l) => l.texto === 'Ver no painel');

    expect(html).toContain('5 lançamentos confirmados e gravados.');
    expect(linkPainel?.href).toBe('/');
    expect(botaoPorTexto(html, 'Confirmar 5 lançamentos')).toBeUndefined();
    expect(botaoPorTexto(html, 'Descartar linhas novas')).toBeUndefined();
    expect(html).toContain('Revisada');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('5. segurança XSS: estado inválido com payload de script cai no padrão Aguardando e nunca inclui alert(1) no HTML', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({
        searchParams: Promise.resolve({ importId: '<script>alert(1)</script>' }),
      }),
    );
    const botaoConfirmar = botaoPorTexto(html, 'Confirmar 5 lançamentos');

    expect(html).toContain('Aguardando');
    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(true);
    expect(html).not.toContain('alert(1)');
    expect(html).not.toContain('<script>');
  });
});
