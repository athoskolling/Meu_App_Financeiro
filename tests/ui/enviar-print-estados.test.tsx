import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConteudoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import type { EstadoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import {
  MARGENS_INICIAIS,
  SOBRA_MINIMA_PERCENTUAL,
  ajustarMargem,
  cabeNoLimite,
  calcularAreaRecorte,
  dataValida,
  maximoDaMargem,
  montarEnvio,
  removerMetadadosJpeg,
  temMetadadosJpeg,
  validarTipoDoArquivo,
} from '../../src/components/importar/envio-print';
import { ENVIAR_PRINT_PREVIA } from '../../src/components/previa/importar';
import { LIMITES_UPLOAD } from '../../src/contrato';
import { extrairTags, obterAtributo, textoLimpo } from './html';

function renderizar(estado: EstadoEnviarPrint): string {
  return renderToStaticMarkup(
    <ConteudoEnviarPrint
      vm={ENVIAR_PRINT_PREVIA}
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

function botao(html: string, texto: string) {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo) === texto);
}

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
    expect(botao(html, 'Enviar print')).toBeDefined();
    expect(botao(html, 'Escolher outro print')).toBeDefined();
    expect(botao(html, 'Enviar print')!.attrs).not.toMatch(/\sdisabled=""/);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('recortando com erro do servidor: mostra a mensagem recebida e mantém o envio disponível', () => {
    const html = renderizar({
      ...RECORTANDO,
      erro: 'Não consegui ler o print. Recorte só a lista.',
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain('Não consegui ler o print. Recorte só a lista.');
    expect(botao(html, 'Enviar print')!.attrs).not.toMatch(/\sdisabled=""/);
  });

  it('enviando: botão vira "Enviando…" e tudo fica desabilitado', () => {
    const html = renderizar({ ...RECORTANDO, tipo: 'enviando' });

    expect(botao(html, 'Enviando…')!.attrs).toMatch(/\sdisabled=""/);
    expect(botao(html, 'Escolher outro print')!.attrs).toMatch(/\sdisabled=""/);
    expect(html).toMatch(/<fieldset[^>]*disabled/);
  });

  it('cabe em 360px: sem larguras fixas acima disso nos controles', () => {
    const html = renderizar(RECORTANDO);
    expect(html).not.toMatch(/(?<!max-)w-\[(3[7-9]\d|[4-9]\d\d)px\]/);
    expect(html).toContain('max-w-[460px]');
  });
});

describe('B8: regras do envio', () => {
  it('aceita só os tipos de LIMITES_UPLOAD', () => {
    for (const tipo of LIMITES_UPLOAD.tiposAceitos) {
      expect(validarTipoDoArquivo({ type: tipo }).ok).toBe(true);
    }
    expect(validarTipoDoArquivo({ type: 'application/pdf' }).ok).toBe(false);
    expect(validarTipoDoArquivo({ type: '' }).ok).toBe(false);
  });

  it('respeita o tamanho máximo de LIMITES_UPLOAD', () => {
    expect(cabeNoLimite(LIMITES_UPLOAD.bytesMaximo)).toBe(true);
    expect(cabeNoLimite(LIMITES_UPLOAD.bytesMaximo + 1)).toBe(false);
  });

  it('recorte: margens viram pixels e sempre sobra área', () => {
    expect(calcularAreaRecorte(1000, 2000, MARGENS_INICIAIS)).toEqual({
      x: 0,
      y: 0,
      largura: 1000,
      altura: 2000,
    });
    expect(
      calcularAreaRecorte(1000, 2000, { topo: 10, base: 25, esquerda: 5, direita: 15 }),
    ).toEqual({ x: 50, y: 200, largura: 800, altura: 1300 });

    let m = ajustarMargem(MARGENS_INICIAIS, 'topo', 95);
    expect(m.topo).toBe(100 - SOBRA_MINIMA_PERCENTUAL);
    m = ajustarMargem(m, 'base', 50);
    expect(m.base).toBe(0);
    expect(maximoDaMargem(m, 'base')).toBe(0);
    expect(ajustarMargem(MARGENS_INICIAIS, 'direita', -3).direita).toBe(0);
    expect(ajustarMargem(MARGENS_INICIAIS, 'direita', Number.NaN).direita).toBe(0);
  });

  it('valida a data do print', () => {
    expect(dataValida('2026-10-28')).toBe(true);
    expect(dataValida('2026-02-30')).toBe(false);
    expect(dataValida('28/10/2026')).toBe(false);
    expect(dataValida('')).toBe(false);
  });

  it('um print por requisição: imagem JPEG e data nos campos do contrato', () => {
    const form = montarEnvio(new Blob([new Uint8Array([1])], { type: 'image/jpeg' }), '2026-10-28');

    expect(form.getAll('imagem')).toHaveLength(1);
    expect(form.get('capturadoEm')).toBe('2026-10-28');
    expect((form.get('imagem') as File).type).toBe(LIMITES_UPLOAD.tipoEnviado);
  });
});

/** JPEG sintético mínimo: SOI, JFIF, EXIF (APP1), XMP (APP1), comentário, quantização, SOS e EOI. */
function segmento(marcador: number, conteudo: number[]): number[] {
  const tamanho = conteudo.length + 2;
  return [0xff, marcador, tamanho >> 8, tamanho & 0xff, ...conteudo];
}

function jpegSintetico(): Uint8Array {
  const exif = [...'Exif\0\0']
    .map((c) => c.charCodeAt(0))
    .concat([0x49, 0x49, 0x2a, 0x00, 1, 2, 3]);
  const xmp = [...'http://ns.adobe.com/xap/1.0/\0'].map((c) => c.charCodeAt(0));
  const comentario = [...'GPS -23.5'].map((c) => c.charCodeAt(0));
  return new Uint8Array([
    0xff,
    0xd8,
    ...segmento(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...segmento(0xe1, exif),
    ...segmento(0xe1, xmp),
    ...segmento(0xfe, comentario),
    ...segmento(0xdb, [0, 1, 2, 3]),
    ...segmento(0xda, [1, 1, 0, 0, 63, 0]),
    0x12,
    0x34,
    0xff,
    0x00,
    0x56,
    0xff,
    0xd9,
  ]);
}

describe('B8: imagem enviada sem EXIF', () => {
  it('o JPEG de entrada tem metadados e o de saída não', () => {
    const entrada = jpegSintetico();
    expect(temMetadadosJpeg(entrada)).toBe(true);

    const saida = removerMetadadosJpeg(entrada);
    const texto = new TextDecoder('latin1').decode(saida);

    expect(temMetadadosJpeg(saida)).toBe(false);
    expect(texto).not.toContain('Exif');
    expect(texto).not.toContain('adobe');
    expect(texto).not.toContain('GPS');
    expect(saida.length).toBeLessThan(entrada.length);
  });

  it('preserva JFIF, tabelas e os dados da imagem até o fim', () => {
    const saida = removerMetadadosJpeg(jpegSintetico());

    expect(Array.from(saida.slice(0, 2))).toEqual([0xff, 0xd8]);
    expect(Array.from(saida.slice(-7))).toEqual([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]);
    expect(new TextDecoder('latin1').decode(saida)).toContain('JFIF');
    expect(saida.includes(0xdb)).toBe(true);
  });

  it('recusa arquivo que não é JPEG', () => {
    expect(() => removerMetadadosJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow();
  });
});
