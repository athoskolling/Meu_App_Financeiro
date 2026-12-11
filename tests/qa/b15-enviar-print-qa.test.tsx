import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EstadoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import {
  BYTES_ALVO_JPEG,
  MARGENS_INICIAIS,
  cabeComFolga,
  cabeNoLimite,
} from '../../src/components/importar/envio-print';
import { prepararParaEnvio } from '../../src/components/importar/preparar-imagem';
import { ENVIAR_PRINT_PREVIA } from '../../src/components/previa/importar';
import { LIMITES_UPLOAD } from '../../src/contrato';

function segmento(marcador: number, dados: number[]): number[] {
  const tamanho = dados.length + 2;
  return [0xff, marcador, (tamanho >> 8) & 0xff, tamanho & 0xff, ...dados];
}

function jpegSinteticoComTamanho(tamanhoTotal: number, comExif = false): Uint8Array {
  const app1 = comExif
    ? segmento(0xe1, [
        ...'Exif\0\0'.split('').map((c) => c.charCodeAt(0)),
        ...new Array<number>(92).fill(0),
      ])
    : [];
  const cabecalhoSos = segmento(0xda, [1, 1, 0, 0, 0x3f, 0]);
  const buf = new Uint8Array(tamanhoTotal);
  buf.fill(0x12);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  let pos = 2;
  if (app1.length > 0) {
    buf.set(app1, pos);
    pos += app1.length;
  }
  buf.set(cabecalhoSos, pos);
  buf[tamanhoTotal - 2] = 0xff;
  buf[tamanhoTotal - 1] = 0xd9;
  return buf;
}

describe('QA B15: BYTES_ALVO_JPEG e cabeComFolga', () => {
  it('define BYTES_ALVO_JPEG em 4.400.000 e mantém LIMITES_UPLOAD.bytesMaximo em 4.500.000', () => {
    expect(BYTES_ALVO_JPEG).toBe(4_400_000);
    expect(LIMITES_UPLOAD.bytesMaximo).toBe(4_500_000);
    expect(cabeNoLimite(4_500_000)).toBe(true);
    expect(cabeNoLimite(4_500_001)).toBe(false);
  });

  it('avalia corretamente todas as bordas em cabeComFolga', () => {
    expect(cabeComFolga(0)).toBe(true);
    expect(cabeComFolga(4_400_000)).toBe(true);
    expect(cabeComFolga(4_400_001)).toBe(false);
    expect(cabeComFolga(4_450_000)).toBe(false);
    expect(cabeComFolga(4_500_000)).toBe(false);
    expect(cabeComFolga(-1)).toBe(true);
    expect(cabeComFolga(Number.NaN)).toBe(false);
    expect(cabeComFolga(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('QA B15: bordas de prepararParaEnvio com cabeComFolga', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function criarImagemStub() {
    return {
      bitmap: { width: 1000, height: 2000, close: vi.fn() } as unknown as ImageBitmap,
      largura: 1000,
      altura: 2000,
    };
  }

  function stubCanvasComTamanhos(tamanhosPorChamada: (chamada: number) => number, comExif = false) {
    let chamadas = 0;
    const tentativas: { largura: number; altura: number; qualidade: number }[] = [];
    const contextoStub = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    const canvasStub = {
      width: 0,
      height: 0,
      getContext: () => contextoStub,
      toBlob: (cb: (blob: Blob | null) => void, _tipo: string, qualidade: number) => {
        chamadas += 1;
        tentativas.push({ largura: canvasStub.width, altura: canvasStub.height, qualidade });
        const bytes = jpegSinteticoComTamanho(tamanhosPorChamada(chamadas), comExif);
        cb(new Blob([bytes as BlobPart], { type: 'image/jpeg' }));
      },
    };
    vi.stubGlobal('document', {
      createElement: (tag: string) => (tag === 'canvas' ? canvasStub : {}),
    });
    return { tentativas, totalChamadas: () => chamadas };
  }

  it('aceita na primeira tentativa quando o JPEG limpo tem exatamente 4.400.000 bytes', async () => {
    const spy = stubCanvasComTamanhos(() => 4_400_000);
    const resultado = await prepararParaEnvio(criarImagemStub(), MARGENS_INICIAIS);

    expect(spy.totalChamadas()).toBe(1);
    expect(resultado).not.toBeNull();
    expect(resultado!.size).toBe(4_400_000);
  });

  it('rejeita 4.400.001 e 4.500.000 bytes e aceita na tentativa seguinte com 4.399.999', async () => {
    const tamanhos = [4_400_001, 4_500_000, 4_399_999];
    const spy = stubCanvasComTamanhos((n) => tamanhos[n - 1] ?? 4_399_999);
    const resultado = await prepararParaEnvio(criarImagemStub(), MARGENS_INICIAIS);

    expect(spy.totalChamadas()).toBe(3);
    expect(spy.tentativas.map((t) => t.qualidade)).toEqual([0.9, 0.8, 0.7]);
    expect(resultado).not.toBeNull();
    expect(resultado!.size).toBe(4_399_999);
  });

  it('retorna null quando todas as 20 tentativas excedem 4.400.000 bytes (mesmo <= 4.500.000)', async () => {
    const spy = stubCanvasComTamanhos(() => 4_400_001);
    const resultado = await prepararParaEnvio(criarImagemStub(), MARGENS_INICIAIS);

    expect(spy.totalChamadas()).toBe(20);
    expect(resultado).toBeNull();
  });

  it('remove metadados antes de conferir cabeComFolga (bruto > 4.400.000, limpo <= 4.400.000)', async () => {
    const spy = stubCanvasComTamanhos(() => 4_400_050, true);
    const resultado = await prepararParaEnvio(criarImagemStub(), MARGENS_INICIAIS);

    expect(spy.totalChamadas()).toBe(1);
    expect(resultado).not.toBeNull();
    expect(resultado!.size).toBeLessThanOrEqual(BYTES_ALVO_JPEG);
  });
});

describe('QA B15: TelaEnviarPrint — bordas de envio e liberação de memória', () => {
  afterEach(() => {
    vi.doUnmock('react');
    vi.doUnmock('../../src/components/importar/preparar-imagem');
    vi.doUnmock('../../src/components/importar/ConteudoEnviarPrint');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  async function montarTela(opcoes?: {
    prepararParaEnvio?: () => Promise<Blob | null>;
    lerImagem?: () => Promise<{ bitmap: { close: () => void }; largura: number; altura: number }>;
  }) {
    vi.resetModules();
    let estadoAtual: EstadoEnviarPrint = { tipo: 'vazio' };
    let inicializado = false;
    const refs: { current: unknown }[] = [];
    let indiceRef = 0;
    const eventos: string[] = [];

    type PropsConteudo = {
      estado: EstadoEnviarPrint;
      aoEscolherArquivo: (arquivo: File | null) => void;
      aoEnviar: () => void;
    };

    vi.doMock('react', () => ({
      useState: (inicial: EstadoEnviarPrint) => {
        if (!inicializado) {
          estadoAtual = inicial;
          inicializado = true;
        }
        const definir = (
          proximo: EstadoEnviarPrint | ((atual: EstadoEnviarPrint) => EstadoEnviarPrint),
        ) => {
          estadoAtual = typeof proximo === 'function' ? proximo(estadoAtual) : proximo;
          eventos.push(`estado:${estadoAtual.tipo}`);
        };
        return [estadoAtual, definir];
      },
      useRef: (inicial: unknown) => {
        if (!refs[indiceRef]) refs[indiceRef] = { current: inicial };
        return refs[indiceRef++];
      },
      useEffect: () => {},
    }));

    vi.doMock('../../src/components/importar/ConteudoEnviarPrint', () => ({
      ConteudoEnviarPrint: () => null,
    }));

    const closePadrao = vi.fn(() => {
      eventos.push('bitmap.close');
    });
    const lerImagemMock = vi.fn(
      opcoes?.lerImagem ??
        (() =>
          Promise.resolve({
            bitmap: { close: closePadrao },
            largura: 800,
            altura: 1200,
          })),
    );
    const prepararMock = vi.fn(
      opcoes?.prepararParaEnvio ??
        (() =>
          Promise.resolve(
            new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }),
          )),
    );

    vi.doMock('../../src/components/importar/preparar-imagem', () => ({
      lerImagem: lerImagemMock,
      prepararParaEnvio: prepararMock,
    }));

    const revokeMock = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {
      eventos.push('URL.revokeObjectURL');
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:qa-b15');

    const { TelaEnviarPrint } = await import('../../src/components/importar/TelaEnviarPrint');

    const renderizar = () => {
      indiceRef = 0;
      const elemento = TelaEnviarPrint({ vm: ENVIAR_PRINT_PREVIA }) as unknown as {
        props: PropsConteudo;
      };
      return elemento.props;
    };

    const escolherImagemValida = async () => {
      const props = renderizar();
      props.aoEscolherArquivo({ type: 'image/png' } as unknown as File);
      await vi.waitFor(() => expect(estadoAtual.tipo).toBe('recortando'));
      return renderizar();
    };

    return {
      estadoAtual: () => estadoAtual,
      eventos,
      closePadrao,
      revokeMock,
      prepararMock,
      renderizar,
      escolherImagemValida,
    };
  }

  it('prepararParaEnvio retornando null mostra ERRO_PREPARAR, não chama fetch e preserva recortando', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', { location: { assign: vi.fn() } });

    const tela = await montarTela({
      prepararParaEnvio: () => Promise.resolve(null),
    });
    const props = await tela.escolherImagemValida();
    const estadoAntes = tela.estadoAtual();
    props.aoEnviar();

    await vi.waitFor(() =>
      expect(tela.estadoAtual()).toEqual({
        ...estadoAntes,
        erro: 'Não consegui preparar a imagem. Recorte só a lista de lançamentos e tente de novo.',
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tela.closePadrao).not.toHaveBeenCalled();
    expect(tela.revokeMock).not.toHaveBeenCalled();
  });

  it('prepararParaEnvio lançando exceção mostra ERRO_PREPARAR e não entra no catch de rede', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', { location: { assign: vi.fn() } });

    const tela = await montarTela({
      prepararParaEnvio: () => Promise.reject(new DOMException('Out of memory')),
    });
    const props = await tela.escolherImagemValida();
    props.aoEnviar();

    await vi.waitFor(() =>
      expect(tela.estadoAtual()).toMatchObject({
        tipo: 'recortando',
        erro: 'Não consegui preparar a imagem. Recorte só a lista de lançamentos e tente de novo.',
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('HTTP 413 com corpo não-JSON mostra mensagem exata de tamanho sem tentar ler JSON', async () => {
    const jsonMock = vi.fn().mockRejectedValue(new SyntaxError('Unexpected token < in JSON'));
    const fetchMock = vi.fn().mockResolvedValue({ status: 413, json: jsonMock });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', { location: { assign: vi.fn() } });

    const tela = await montarTela();
    const props = await tela.escolherImagemValida();
    props.aoEnviar();

    await vi.waitFor(() =>
      expect(tela.estadoAtual()).toMatchObject({
        tipo: 'recortando',
        erro: 'O print ficou grande demais. Recorte só a lista e tente de novo.',
      }),
    );
    expect(jsonMock).not.toHaveBeenCalled();
  });

  it('HTTP 500 com corpo não-JSON cai em ERRO_REDE', async () => {
    const jsonMock = vi.fn().mockRejectedValue(new SyntaxError('Unexpected token < in JSON'));
    const fetchMock = vi.fn().mockResolvedValue({ status: 500, json: jsonMock });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', { location: { assign: vi.fn() } });

    const tela = await montarTela();
    const props = await tela.escolherImagemValida();
    props.aoEnviar();

    await vi.waitFor(() =>
      expect(tela.estadoAtual()).toMatchObject({
        tipo: 'recortando',
        erro: 'Não foi possível enviar agora. Confira sua conexão e toque em Enviar print.',
      }),
    );
    expect(jsonMock).toHaveBeenCalledTimes(1);
  });

  it('permite reenviar após 413 sem perder a imagem carregada', async () => {
    const assignMock = vi.fn();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ status: 413 })
      .mockResolvedValueOnce({
        status: 200,
        json: () => Promise.resolve({ ok: true, redirecionarPara: '/importar/revisar?importId=1' }),
      });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', { location: { assign: assignMock } });

    const tela = await montarTela();
    const props = await tela.escolherImagemValida();
    props.aoEnviar();

    await vi.waitFor(() =>
      expect(tela.estadoAtual()).toMatchObject({
        tipo: 'recortando',
        erro: 'O print ficou grande demais. Recorte só a lista e tente de novo.',
      }),
    );

    const propsAposErro = tela.renderizar();
    propsAposErro.aoEnviar();

    await vi.waitFor(() => expect(assignMock).toHaveBeenCalledWith('/importar/revisar?importId=1'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('escolher(null) com imagem aberta não libera memória e mantém estado recortando', async () => {
    const tela = await montarTela();
    const props = await tela.escolherImagemValida();
    tela.eventos.length = 0;

    props.aoEscolherArquivo(null);
    await Promise.resolve();

    expect(tela.estadoAtual()).toMatchObject({ tipo: 'recortando', previaUrl: 'blob:qa-b15' });
    expect(tela.closePadrao).not.toHaveBeenCalled();
    expect(tela.revokeMock).not.toHaveBeenCalled();
    expect(tela.eventos).toEqual([]);
  });

  it('escolher arquivo inválido libera antes de mudar o estado e segunda chamada não libera de novo', async () => {
    const tela = await montarTela();
    const props = await tela.escolherImagemValida();
    tela.eventos.length = 0;

    props.aoEscolherArquivo({ type: 'application/pdf' } as unknown as File);

    await vi.waitFor(() =>
      expect(tela.estadoAtual()).toEqual({
        tipo: 'vazio',
        erro: 'Este arquivo não é uma imagem aceita. Escolha um print em PNG, JPEG, HEIC ou WebP.',
      }),
    );
    expect(tela.eventos).toEqual(['URL.revokeObjectURL', 'bitmap.close', 'estado:vazio']);

    tela.eventos.length = 0;
    const propsVazio = tela.renderizar();
    propsVazio.aoEscolherArquivo({ type: '' } as unknown as File);

    await vi.waitFor(() => expect(tela.eventos).toEqual(['estado:vazio']));
    expect(tela.closePadrao).toHaveBeenCalledTimes(1);
    expect(tela.revokeMock).toHaveBeenCalledTimes(1);
  });
});
