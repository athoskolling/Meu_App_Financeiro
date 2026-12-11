import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaImportar, { metadata } from '../../src/app/(app)/importar/page';
import { TelaEnviarPrint } from '../../src/components/importar/TelaEnviarPrint';
import { ENVIAR_PRINT_PREVIA } from '../../src/components/previa/importar';
import { LIMITES_UPLOAD, hrefRevisao } from '../../src/contrato';
import type { EnviarPrintVM } from '../../src/contrato';
import { extrairClasses, extrairTags, obterAtributo, textoLimpo } from './html';

describe('T5.6a: Tela Enviar print do Caju (/importar)', () => {
  it('1. renderiza página /importar padrão com h1 único, texto de âncora e lista <ol> com os 3 passos exatos', async () => {
    expect(metadata.title).toBe('Importar · Meu Financeiro');

    const html = renderToStaticMarkup(await PaginaImportar());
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

  it('2. no estado vazio mostra o espaço do print, o aviso de privacidade e o botão "Escolher print" ligado ao seletor de arquivo', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={ENVIAR_PRINT_PREVIA} />);
    const input = extrairTags(html, 'input').find((i) => obterAtributo(i.attrs, 'type') === 'file');
    const rotulo = extrairTags(html, 'label').find(
      (l) => textoLimpo(l.conteudo) === 'Escolher print',
    );

    expect(html).toContain('Nenhum print escolhido ainda.');
    expect(html).toContain(
      'Deixe nome e número do cartão fora do recorte. A imagem não é guardada.',
    );
    expect(input).toBeDefined();
    expect(obterAtributo(input!.attrs, 'id')).toBe('arquivo-print');
    expect(obterAtributo(input!.attrs, 'accept')).toBe(LIMITES_UPLOAD.tiposAceitos.join(','));
    expect(input!.attrs).not.toMatch(/\bmultiple\b/);
    expect(obterAtributo(rotulo!.attrs, 'for')).toBe('arquivo-print');
    expect(extrairClasses(rotulo!.attrs)).toContain('bg-primaria');
    expect(extrairClasses(rotulo!.attrs)).toContain('min-h-[52px]');
    expect(extrairTags(html, 'img')).toHaveLength(0);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('3. renderiza dinamicamente os campos do ViewModel fornecido, inclusive a frase do próximo print em ultimoPrintTexto', () => {
    const vmCustomizado: EnviarPrintVM = {
      ultimoPrintTexto:
        'Último print: 20 out, cobre 13 a 19 out. O próximo precisa chegar até 26 out.',
      passos: ['Passo A', 'Passo B'],
      avisoPrivacidade: 'Aviso customizado de privacidade.',
      hrefDestino: hrefRevisao({ importId: 'confere' }),
      rotuloBotao: 'Selecionar imagem',
    };

    const html = renderToStaticMarkup(<TelaEnviarPrint vm={vmCustomizado} />);

    expect(html).toContain(
      'Último print: 20 out, cobre 13 a 19 out. O próximo precisa chegar até 26 out.',
    );
    expect(html).toContain('Passo A');
    expect(html).toContain('Passo B');
    expect(html).toContain('Aviso customizado de privacidade.');
    expect(html).toContain('Selecionar imagem');
    expect(hrefRevisao({ importId: 'confere' })).toBe('/importar/revisar?importId=confere');
  });

  it('4. não quebra com lista de passos vazia, textos vazios ou textos longos sintéticos', () => {
    const htmlSemPassos = renderToStaticMarkup(
      <TelaEnviarPrint vm={{ ...ENVIAR_PRINT_PREVIA, passos: [] }} />,
    );
    expect(extrairTags(htmlSemPassos, 'ol')).toHaveLength(1);
    expect(extrairTags(htmlSemPassos, 'li')).toHaveLength(0);
    expect(htmlSemPassos).toContain('Escolher print');

    const htmlLongos = renderToStaticMarkup(
      <TelaEnviarPrint
        vm={{
          ...ENVIAR_PRINT_PREVIA,
          ultimoPrintTexto: '',
          passos: ['Passo sintético muito longo '.repeat(10).trim()],
          avisoPrivacidade: 'Aviso sintético curto.',
        }}
      />,
    );
    expect(htmlLongos).toContain('Enviar print do Caju');
    expect(htmlLongos).toContain('Aviso sintético curto.');
    expect(htmlLongos).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
