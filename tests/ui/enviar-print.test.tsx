import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaImportar, { metadata } from '../../src/app/(app)/importar/page';
import { TelaEnviarPrint } from '../../src/components/importar/TelaEnviarPrint';
import { LIMITES_UPLOAD, hrefRevisao } from '../../src/contrato';
import type { EnviarPrintVM } from '../../src/contrato';
import { extrairTags, obterAtributo, renderPagina, temAtributo, textoLimpo } from './html';

// VM sintético: a tela é testada com os campos que a fonte entrega, não com a prévia.
const VM_SINTETICO: EnviarPrintVM = {
  ultimoPrintTexto:
    'Último print sintético: 01 out, cobre 1 a 7 out. O próximo precisa chegar até 8 out.',
  passos: ['Passo sintético um.', 'Passo sintético dois.', 'Passo sintético três.'],
  avisoPrivacidade: 'Aviso sintético de privacidade.',
  hrefDestino: hrefRevisao({ importId: 'sintetico' }),
  rotuloBotao: 'Escolher print',
};

describe('T5.6a: Tela Enviar print do Caju (/importar)', () => {
  it('smoke: a página /importar tem título, um único h1 e nenhuma nav nem header', async () => {
    expect(metadata.title).toBe('Importar · Meu Financeiro');

    const html = await renderPagina(PaginaImportar());

    expect(extrairTags(html, 'h1')).toHaveLength(1);
    expect(extrairTags(html, 'nav')).toHaveLength(0);
    expect(extrairTags(html, 'header')).toHaveLength(0);
  });

  it('1. a tela mostra o h1, o texto de âncora e a lista <ol> com os passos do VM, na ordem', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={VM_SINTETICO} />);
    const h1s = extrairTags(html, 'h1');
    const ols = extrairTags(html, 'ol');
    const passos = extrairTags(ols[0]?.conteudo ?? '', 'li').map((li) => textoLimpo(li.conteudo));

    expect(h1s).toHaveLength(1);
    expect(textoLimpo(h1s[0]!.conteudo)).toBe('Enviar print do Caju');
    expect(html).toContain(VM_SINTETICO.ultimoPrintTexto);
    expect(ols).toHaveLength(1);
    expect(passos).toEqual(VM_SINTETICO.passos);
  });

  it('2. no estado vazio mostra o espaço do print, o aviso de privacidade e o rótulo "Escolher print" ligado ao seletor de arquivo', () => {
    const html = renderToStaticMarkup(<TelaEnviarPrint vm={VM_SINTETICO} />);
    const input = extrairTags(html, 'input').find((i) => obterAtributo(i.attrs, 'type') === 'file');
    const rotulo = extrairTags(html, 'label').find(
      (l) => textoLimpo(l.conteudo) === 'Escolher print',
    );

    expect(html).toContain('Nenhum print escolhido ainda.');
    expect(html).toContain(VM_SINTETICO.avisoPrivacidade);
    expect(input).toBeDefined();
    expect(obterAtributo(input!.attrs, 'id')).toBe('arquivo-print');
    expect(obterAtributo(input!.attrs, 'accept')).toBe(LIMITES_UPLOAD.tiposAceitos.join(','));
    expect(temAtributo(input!.attrs, 'multiple')).toBe(false);
    expect(obterAtributo(rotulo!.attrs, 'for')).toBe('arquivo-print');
    expect(extrairTags(html, 'img')).toHaveLength(0);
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

    expect(html).toContain(vmCustomizado.ultimoPrintTexto);
    expect(html).toContain('Passo A');
    expect(html).toContain('Passo B');
    expect(html).toContain('Aviso customizado de privacidade.');
    expect(html).toContain('Selecionar imagem');
    expect(hrefRevisao({ importId: 'confere' })).toBe('/importar/revisar?importId=confere');
  });

  it('4. não quebra com lista de passos vazia, textos vazios ou textos longos sintéticos', () => {
    const htmlSemPassos = renderToStaticMarkup(
      <TelaEnviarPrint vm={{ ...VM_SINTETICO, passos: [] }} />,
    );
    expect(extrairTags(htmlSemPassos, 'ol')).toHaveLength(1);
    expect(extrairTags(htmlSemPassos, 'li')).toHaveLength(0);
    expect(htmlSemPassos).toContain('Escolher print');

    const htmlLongos = renderToStaticMarkup(
      <TelaEnviarPrint
        vm={{
          ...VM_SINTETICO,
          ultimoPrintTexto: '',
          passos: ['Passo sintético muito longo '.repeat(10).trim()],
          avisoPrivacidade: 'Aviso sintético curto.',
        }}
      />,
    );
    expect(htmlLongos).toContain('Enviar print do Caju');
    expect(htmlLongos).toContain('Aviso sintético curto.');
  });
});
