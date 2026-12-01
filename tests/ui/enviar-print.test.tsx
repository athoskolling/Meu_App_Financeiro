import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaImportar, { metadata } from '../../src/app/(app)/importar/page';
import { TelaEnviarPrint } from '../../src/components/importar/TelaEnviarPrint';
import { ENVIAR_PRINT_PREVIA } from '../../src/components/previa/importar';
import type { EnviarPrintVM } from '../../src/components/contratos/ui';
import { extrairClasses, extrairLinks, extrairTags, obterAtributo, textoLimpo } from './html';

describe('T5.6a: Tela Enviar print do Caju (/importar)', () => {
  it('1. renderiza página /importar padrão com h1 único, texto de âncora e lista <ol> com os 3 passos exatos', () => {
    expect(metadata.title).toBe('Importar · Meu Financeiro');

    const html = renderToStaticMarkup(<PaginaImportar />);
    const h1s = extrairTags(html, 'h1');
    const ols = extrairTags(html, 'ol');
    const passos = extrairTags(ols[0]?.conteudo ?? '', 'li').map((li) => textoLimpo(li.conteudo));

    expect(h1s).toHaveLength(1);
    expect(textoLimpo(h1s[0]!.conteudo)).toBe('Enviar print do Caju');
    expect(html).toContain(
      'Último print: 12 out, cobre 6 a 12 out. O próximo precisa chegar até 19 out.',
    );
    expect(ols).toHaveLength(1);
    expect(passos).toEqual([
      'Abra o extrato no app do Caju e tire o print.',
      'Escolha o print aqui e ajuste o recorte.',
      'Revise as linhas lidas antes de confirmar.',
    ]);
    expect(extrairTags(html, 'nav')).toHaveLength(0);
    expect(extrairTags(html, 'header')).toHaveLength(0);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('2. renderiza área visual de recorte com role="img", aria-label, moldura tracejada e 4 alças ocultas para leitores de tela', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);
    const areaRecorte = extrairTags(html, 'div').find(
      (d) => obterAtributo(d.attrs, 'role') === 'img',
    );

    expect(areaRecorte).toBeDefined();
    expect(obterAtributo(areaRecorte!.attrs, 'aria-label')).toBe(
      'Área de recorte: arraste os cantos para deixar só a lista de lançamentos',
    );
    expect(extrairClasses(areaRecorte!.attrs)).toContain('bg-superficie-recorte');
    expect(extrairClasses(areaRecorte!.attrs)).toContain('border-borda');

    const divsInternas = extrairTags(areaRecorte!.conteudo, 'div');
    const moldura = divsInternas.find(
      (d) =>
        obterAtributo(d.attrs, 'aria-hidden') === 'true' &&
        extrairClasses(d.attrs).includes('border-dashed') &&
        extrairClasses(d.attrs).includes('border-primaria'),
    );
    const alcas = divsInternas.filter(
      (d) =>
        obterAtributo(d.attrs, 'aria-hidden') === 'true' &&
        extrairClasses(d.attrs).includes('bg-primaria'),
    );

    expect(moldura).toBeDefined();
    expect(alcas).toHaveLength(4);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('3. renderiza aviso de privacidade e CTA "Escolher print" apontando para /importar/revisar', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);
    const cta = extrairLinks(html).find((l) => l.texto === 'Escolher print');

    expect(html).toContain(
      'Deixe nome e número do cartão fora do recorte. A imagem não é guardada.',
    );
    expect(cta?.href).toBe('/importar/revisar');
    expect(cta?.className).toContain('bg-primaria');
    expect(cta?.className).toContain('text-sobre-primaria');
  });

  it('4. renderiza dinamicamente os campos do ViewModel fornecido', () => {
    const vmCustomizado: EnviarPrintVM = {
      ultimoPrintTexto: 'Último print: 20 out, cobre 13 a 19 out.',
      passos: ['Passo A', 'Passo B'],
      avisoPrivacidade: 'Aviso customizado de privacidade.',
      hrefDestino: '/importar/revisar?estado=confere',
      rotuloBotao: 'Selecionar imagem',
    };

    const html = renderToStaticMarkup(<TelaEnviarPrint vm={vmCustomizado} />);
    const cta = extrairLinks(html).find((l) => l.texto === 'Selecionar imagem');

    expect(html).toContain('Último print: 20 out, cobre 13 a 19 out.');
    expect(html).toContain('Passo A');
    expect(html).toContain('Passo B');
    expect(html).toContain('Aviso customizado de privacidade.');
    expect(cta?.href).toBe('/importar/revisar?estado=confere');
  });

  it('5. não quebra com lista de passos vazia, textos vazios ou textos longos sintéticos', () => {
    const htmlSemPassos = renderToStaticMarkup(
      <TelaEnviarPrint vm={{ ...ENVIAR_PRINT_PREVIA, passos: [] }} />,
    );
    expect(extrairTags(htmlSemPassos, 'ol')).toHaveLength(1);
    expect(extrairTags(htmlSemPassos, 'li')).toHaveLength(0);
    expect(htmlSemPassos).toContain('role="img"');
    expect(extrairLinks(htmlSemPassos).some((l) => l.href === '/importar/revisar')).toBe(true);
    expect(htmlSemPassos).not.toMatch(/#[0-9a-fA-F]{3,8}/);

    const htmlLongos = renderToStaticMarkup(
      <TelaEnviarPrint
        vm={{
          ...ENVIAR_PRINT_PREVIA,
          ultimoPrintTexto: '',
          passos: [
            'Passo sintético muito longo '.repeat(10).trim(),
            'Segundo passo sintético com pontuação: R$ 0,00 (0%).',
          ],
          avisoPrivacidade: 'Aviso sintético curto.',
        }}
      />,
    );
    expect(htmlLongos).toContain('Enviar print do Caju');
    expect(htmlLongos).toContain('Segundo passo sintético com pontuação: R$ 0,00 (0%).');
    expect(htmlLongos).toContain('Aviso sintético curto.');
    expect(htmlLongos).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
