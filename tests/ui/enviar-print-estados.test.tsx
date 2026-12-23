import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConteudoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import type { EstadoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import {
  MARGENS_INICIAIS,
  SOBRA_MINIMA_PERCENTUAL,
  ajustarMargem,
  ERRO_GRANDE,
  ERRO_REDE,
  cabeNoLimite,
  calcularAreaRecorte,
  lerResultadoEnvio,
  maximoDaMargem,
  montarEnvio,
} from '../../src/components/importar/envio-print';
import { prepararParaEnvio } from '../../src/components/importar/preparar-imagem';
import { LIMITES_UPLOAD } from '../../src/contrato';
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

  // Classe mantida de propósito (B13): a largura fixa só aparece na classe; sem um data-* na
  // tela, é o único sinal de que os controles cabem em 360 px.
  it('cabe em 360px: sem larguras fixas acima disso nos controles', () => {
    const html = renderizar(RECORTANDO);
    expect(html).not.toMatch(/(?<!max-)w-\[(3[7-9]\d|[4-9]\d\d)px\]/);
  });
});

describe('B8: regras do envio', () => {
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

  it('um print por requisição: imagem JPEG e data nos campos do contrato', () => {
    const form = montarEnvio(new Blob([new Uint8Array([1])], { type: 'image/jpeg' }), '2026-10-28');

    expect(form.getAll('imagem')).toHaveLength(1);
    expect(form.get('capturadoEm')).toBe('2026-10-28');
    expect((form.get('imagem') as File).type).toBe(LIMITES_UPLOAD.tipoEnviado);
  });
});

describe('B15: limite do envio, 413, erro de preparo e memória', () => {
  const lerFonte = (caminho: string) =>
    readFileSync(new URL(`../../${caminho}`, import.meta.url), 'utf8');

  it('JPEG entre 4.400.001 e 4.500.000 bytes é recusado e recomprimido', async () => {
    expect(cabeNoLimite(4_400_000)).toBe(true);
    expect(cabeNoLimite(4_400_001)).toBe(false);
    expect(cabeNoLimite(4_500_000)).toBe(false);

    // Com um canvas de mentira: a 1ª qualidade gera 4.450.000 bytes, a 2ª cabe.
    const tamanhos = [4_450_000, 1_000_000];
    const jpeg = (n: number) => {
      const b = new Uint8Array(n);
      b.set([0xff, 0xd8, 0xff, 0xda, 0, 2]);
      return new Blob([b]);
    };
    const chamadas: number[] = [];
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillRect: () => {}, drawImage: () => {}, fillStyle: '' }),
      toBlob: (cb: (b: Blob | null) => void, _t: string, q: number) => {
        chamadas.push(q);
        cb(jpeg(tamanhos.shift() ?? 1_000_000));
      },
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const saida = await prepararParaEnvio(
        { bitmap: {} as ImageBitmap, largura: 1000, altura: 1000 },
        MARGENS_INICIAIS,
      );
      expect(chamadas).toEqual([0.9, 0.8]);
      expect(saida?.size).toBe(1_000_000);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('resposta 413 mostra a mensagem específica, não a de conexão', async () => {
    const r = await lerResultadoEnvio(new Response('Request Entity Too Large', { status: 413 }));
    expect(r).toEqual({ ok: false, mensagem: ERRO_GRANDE });
    expect(ERRO_GRANDE).toContain('O print ficou grande demais, recorte só a lista');
    expect(ERRO_GRANDE).not.toContain('conexão');
    const corpoRuim = await lerResultadoEnvio(new Response('<html>', { status: 502 }));
    expect(corpoRuim).toEqual({ ok: false, mensagem: ERRO_REDE });
  });

  it('exceção no preparo vira null (ERRO_PREPARAR), não erro de rede', async () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillRect: () => {}, drawImage: () => {}, fillStyle: '' }),
      // toBlob devolve um PNG: removerMetadadosJpeg lança.
      toBlob: (cb: (b: Blob | null) => void) =>
        cb(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])])),
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const saida = await prepararParaEnvio(
        { bitmap: {} as ImageBitmap, largura: 10, altura: 10 },
        MARGENS_INICIAIS,
      );
      expect(saida).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
    const tela = lerFonte('src/components/importar/TelaEnviarPrint.tsx');
    expect(tela).toMatch(/prepararParaEnvio\([^)]*\)\.catch\(\(\) => null\)/);
    expect(tela).toMatch(/voltar\(ERRO_PREPARAR\)/);
  });

  it('arquivo inválido depois de uma imagem válida chama liberar()', () => {
    const tela = lerFonte('src/components/importar/TelaEnviarPrint.tsx');
    expect(tela).toMatch(/if \(!validacao\.ok\) \{\s*liberar\(\);\s*setEstado/);
  });
});
