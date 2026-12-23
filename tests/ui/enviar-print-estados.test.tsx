import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConteudoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import type { EstadoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import { botaoPorTexto, extrairTags, obterAtributo, textoLimpo } from './html';
import { enviarPrintSintetico } from './vm-sinteticos';

function renderizar(estado: EstadoEnviarPrint): string {
  return renderToStaticMarkup(
    <ConteudoEnviarPrint
      vm={enviarPrintSintetico()}
      estado={estado}
      aoEscolherArquivo={vi.fn()}
      aoMudarMargem={vi.fn()}
      aoMudarData={vi.fn()}
      aoEnviar={vi.fn()}
      aoTrocarImagem={vi.fn()}
    />,
  );
}

const RECORTANDO: EstadoEnviarPrint = {
  tipo: 'recortando',
  previaUrl: 'blob:sintetico',
  margens: { topo: 20, base: 10, esquerda: 5, direita: 0 },
  capturadoEm: '2026-10-28',
};

describe('B8: estados da tela Enviar print', () => {
  it('vazio com erro de arquivo: alerta em português e botão de escolher', () => {
    const html = renderizar({ tipo: 'vazio', erro: 'Este arquivo não é uma imagem aceita.' });
    const alerta = extrairTags(html, 'p').find((p) => obterAtributo(p.attrs, 'role') === 'alert');

    expect(textoLimpo(alerta!.conteudo)).toBe('Este arquivo não é uma imagem aceita.');
    expect(html).toContain('Escolher print');
  });

  it('lendo: anuncia status e bloqueia o seletor', () => {
    const html = renderizar({ tipo: 'lendo' });
    const input = extrairTags(html, 'input').find((i) => obterAtributo(i.attrs, 'type') === 'file');

    expect(html).toContain('role="status"');
    expect(html).toContain('Abrindo a imagem…');
    expect(input!.attrs).toMatch(/\sdisabled=""/);
  });

  it('recortando: prévia, moldura nas margens, 4 controles rotulados, data e botões', () => {
    const html = renderizar(RECORTANDO);
    const moldura = html.match(/data-recorte="moldura"[^>]*style="([^"]*)"/);
    const rotulos = extrairTags(html, 'label').map((l) => textoLimpo(l.conteudo));
    const faixas = extrairTags(html, 'input').filter(
      (i) => obterAtributo(i.attrs, 'type') === 'range',
    );

    expect(html).toContain('src="blob:sintetico"');
    expect(moldura?.[1]).toContain('top:20%');
    expect(moldura?.[1]).toContain('bottom:10%');
    expect(moldura?.[1]).toContain('left:5%');
    expect(rotulos).toEqual(
      expect.arrayContaining([
        'Cortar em cima',
        'Cortar embaixo',
        'Cortar à esquerda',
        'Cortar à direita',
        'Data do print',
      ]),
    );
    expect(faixas).toHaveLength(4);
    expect(html).toContain('value="2026-10-28"');
    expect(botaoPorTexto(html, 'Enviar print')).toBeDefined();
    expect(botaoPorTexto(html, 'Escolher outro print')).toBeDefined();
    expect(botaoPorTexto(html, 'Enviar print')!.attrs).not.toMatch(/\sdisabled=""/);
  });

  it('enviando: botão vira "Enviando…" e tudo fica desabilitado', () => {
    const html = renderizar({ ...RECORTANDO, tipo: 'enviando' });

    expect(botaoPorTexto(html, 'Enviando…')!.attrs).toMatch(/\sdisabled=""/);
    expect(botaoPorTexto(html, 'Escolher outro print')!.attrs).toMatch(/\sdisabled=""/);
    expect(html).toMatch(/<fieldset[^>]*disabled/);
  });
});
