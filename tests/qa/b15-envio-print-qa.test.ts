// QA da B15 (#267): limite de bytes do envio, 413, erro de preparo e liberação de memória.
// Só lógica pura e stubs de canvas: o projeto não tem jsdom (vitest em ambiente node), então o
// comportamento da TelaEnviarPrint é verificado por leitura do código-fonte, marcado como tal.

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ERRO_GRANDE,
  ERRO_REDE,
  LIMITE_ENVIO_BYTES,
  MARGENS_INICIAIS,
  cabeNoLimite,
  lerResultadoEnvio,
} from '../../src/components/importar/envio-print';
import { prepararParaEnvio } from '../../src/components/importar/preparar-imagem';
import { LIMITES_UPLOAD } from '../../src/contrato';

const BYTES_MAXIMO_ORIGINAL = LIMITES_UPLOAD.bytesMaximo;
const contratoMutavel = LIMITES_UPLOAD as { bytesMaximo: number };

function comBytesMaximo<T>(valor: number, fn: () => T): T {
  const anterior = contratoMutavel.bytesMaximo;
  contratoMutavel.bytesMaximo = valor;
  try {
    return fn();
  } finally {
    contratoMutavel.bytesMaximo = anterior;
  }
}

function geradorDeterministico(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}

/** JPEG sintético: SOI + SOS e dados zerados. Não tem metadados, então o tamanho não muda. */
function jpeg(tamanho: number): Blob {
  const bytes = new Uint8Array(tamanho);
  bytes.set([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]);
  return new Blob([bytes]);
}

interface Chamada {
  largura: number;
  altura: number;
  qualidade: number;
  tipo: string;
}

/** Substitui `document` por um canvas falso que registra cada `toBlob`. */
function instalarCanvas(
  decidir: (chamada: number, qualidade: number) => Blob | null,
  opcoes: { semContexto?: boolean; desenhoFalha?: boolean } = {},
): { chamadas: Chamada[]; desenhos: number } {
  const registro = { chamadas: [] as Chamada[], desenhos: 0 };
  vi.stubGlobal('document', {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () =>
          opcoes.semContexto
            ? null
            : {
                fillStyle: '',
                fillRect: () => {},
                drawImage: () => {
                  registro.desenhos += 1;
                  if (opcoes.desenhoFalha) throw new Error('bitmap fechado');
                },
              },
        toBlob: (cb: (b: Blob | null) => void, tipo: string, qualidade: number) => {
          registro.chamadas.push({
            largura: canvas.width,
            altura: canvas.height,
            qualidade,
            tipo,
          });
          cb(decidir(registro.chamadas.length, qualidade));
        },
      };
      return canvas;
    },
  });
  return registro;
}

const imagem1000x800 = { bitmap: {} as ImageBitmap, largura: 1000, altura: 800 };

afterEach(() => {
  vi.unstubAllGlobals();
  contratoMutavel.bytesMaximo = BYTES_MAXIMO_ORIGINAL;
});

describe('B15 QA: limite de bytes do envio (cabeNoLimite)', () => {
  // Único lugar do limite do print (B13): saíram as cópias de b8, b10 e tests/ui/enviar-print-estados.
  it('o limite de envio é 4.400.000 e fica abaixo do limite do contrato', () => {
    expect(LIMITE_ENVIO_BYTES).toBe(4_400_000);
    expect(LIMITES_UPLOAD.bytesMaximo).toBe(4_500_000);
    expect(LIMITE_ENVIO_BYTES).toBeLessThan(LIMITES_UPLOAD.bytesMaximo);
  });

  it('borda exata: 4.400.000 cabe e 4.400.001 não cabe', () => {
    expect(cabeNoLimite(4_400_000)).toBe(true);
    expect(cabeNoLimite(4_400_001)).toBe(false);
  });

  it('zero e 1 byte cabem; 4.500.000 (limite do contrato) e 10 MB não cabem', () => {
    expect(cabeNoLimite(0)).toBe(true);
    expect(cabeNoLimite(1)).toBe(true);
    expect(cabeNoLimite(4_500_000)).toBe(false);
    expect(cabeNoLimite(10_000_000)).toBe(false);
  });

  it('bytesMaximo menor que 4.400.000 prevalece sobre a folga', () => {
    comBytesMaximo(4_000_000, () => {
      expect(cabeNoLimite(4_000_000)).toBe(true);
      expect(cabeNoLimite(4_000_001)).toBe(false);
    });
  });

  it('bytesMaximo maior que 4.400.000 não afasta o limite de envio', () => {
    comBytesMaximo(9_000_000, () => {
      expect(cabeNoLimite(4_400_000)).toBe(true);
      expect(cabeNoLimite(4_400_001)).toBe(false);
    });
  });

  it('propriedade: cabeNoLimite(x) é exatamente x <= min(4.400.000, bytesMaximo) (3.000 casos)', () => {
    const sorteio = geradorDeterministico(20261211);
    for (let i = 0; i < 3000; i += 1) {
      const bytes = Math.floor(sorteio() * 12_000_000);
      const maximo = 1 + Math.floor(sorteio() * 9_000_000);
      const esperado = bytes <= Math.min(4_400_000, maximo);
      const obtido = comBytesMaximo(maximo, () => cabeNoLimite(bytes));
      expect(obtido, `bytes=${bytes} bytesMaximo=${maximo}`).toBe(esperado);
    }
  });

  it('propriedade: nenhum tamanho entre 4.400.001 e 4.500.000 cabe (2.000 casos)', () => {
    const sorteio = geradorDeterministico(4_400_001);
    for (let i = 0; i < 2000; i += 1) {
      const bytes = 4_400_001 + Math.floor(sorteio() * 99_999);
      expect(cabeNoLimite(bytes), `bytes=${bytes}`).toBe(false);
    }
  });
});

describe('B15 QA: prepararParaEnvio (recompressão e erros)', () => {
  it('4.400.000 bytes passam na primeira qualidade (sem recomprimir)', async () => {
    const registro = instalarCanvas(() => jpeg(4_400_000));
    const saida = await prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS);
    expect(saida?.size).toBe(4_400_000);
    expect(saida?.type).toBe('image/jpeg');
    expect(registro.chamadas.map((c) => c.qualidade)).toEqual([0.9]);
  });

  it('4.400.001 bytes são recomprimidos: a 2ª qualidade (0.8) de 4.400.000 é enviada', async () => {
    const registro = instalarCanvas((n) => (n === 1 ? jpeg(4_400_001) : jpeg(4_400_000)));
    const saida = await prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS);
    expect(saida?.size).toBe(4_400_000);
    expect(registro.chamadas.map((c) => c.qualidade)).toEqual([0.9, 0.8]);
  });

  it('JPEG de 4.500.000 (limite do contrato) é recomprimido, não enviado como está', async () => {
    const registro = instalarCanvas((n) => (n === 1 ? jpeg(4_500_000) : jpeg(1_000_000)));
    const saida = await prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS);
    expect(saida?.size).toBe(1_000_000);
    expect(registro.chamadas.map((c) => c.qualidade)).toEqual([0.9, 0.8]);
  });

  it('bytesMaximo menor que 4.400.000 vira o alvo da recompressão', async () => {
    contratoMutavel.bytesMaximo = 4_000_000;
    const registro = instalarCanvas((n) => (n === 1 ? jpeg(4_200_000) : jpeg(3_900_000)));
    const saida = await prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS);
    expect(saida?.size).toBe(3_900_000);
    expect(registro.chamadas.map((c) => c.qualidade)).toEqual([0.9, 0.8]);
  });

  it('recompressão que nunca cabe termina em null: 20 tentativas (4 escalas x 5 qualidades)', async () => {
    const registro = instalarCanvas(() => jpeg(5_000_000));
    const saida = await prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS);
    expect(saida).toBeNull();
    expect(registro.chamadas).toHaveLength(20);
    expect(registro.chamadas.map((c) => c.qualidade)).toEqual([
      0.9, 0.8, 0.7, 0.6, 0.5, 0.9, 0.8, 0.7, 0.6, 0.5, 0.9, 0.8, 0.7, 0.6, 0.5, 0.9, 0.8, 0.7, 0.6,
      0.5,
    ]);
    const dimensoes = registro.chamadas.map((c) => `${c.largura}x${c.altura}`);
    expect([...new Set(dimensoes)]).toEqual(['1000x800', '750x600', '500x400', '350x280']);
  });

  it('toBlob devolvendo null vira null (a tela mostra ERRO_PREPARAR), sem exceção', async () => {
    instalarCanvas(() => null);
    await expect(prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS)).resolves.toBeNull();
  });

  it('toBlob devolvendo PNG (sem JPEG) vira null, sem exceção', async () => {
    instalarCanvas(
      () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]),
    );
    await expect(prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS)).resolves.toBeNull();
  });

  it('canvas sem contexto 2D vira null', async () => {
    instalarCanvas(() => jpeg(1_000), { semContexto: true });
    await expect(prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS)).resolves.toBeNull();
  });

  it('falha ao desenhar (ex.: bitmap já fechado) vira null, não exceção', async () => {
    instalarCanvas(() => jpeg(1_000), { desenhoFalha: true });
    await expect(prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS)).resolves.toBeNull();
  });

  it('imagem 1x1 nunca gera canvas com dimensão zero (escala 0,35)', async () => {
    const registro = instalarCanvas(() => jpeg(1_000));
    await prepararParaEnvio({ bitmap: {} as ImageBitmap, largura: 1, altura: 1 }, MARGENS_INICIAIS);
    for (const c of registro.chamadas) {
      expect(c.largura).toBeGreaterThanOrEqual(1);
      expect(c.altura).toBeGreaterThanOrEqual(1);
    }
  });

  it('idempotência: a mesma entrada dá o mesmo resultado, também em chamadas simultâneas', async () => {
    const decidir = (n: number) => (n === 1 ? jpeg(4_450_000) : jpeg(2_000_000));
    instalarCanvas(decidir);
    const [a, b] = await Promise.all([
      prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS),
      prepararParaEnvio(imagem1000x800, MARGENS_INICIAIS),
    ]);
    expect(a?.size).toBe(2_000_000);
    expect(b?.size).toBe(2_000_000);
  });
});

describe('B15 QA: resposta do envio (lerResultadoEnvio)', () => {
  it('413 mostra ERRO_GRANDE com corpo JSON, corpo de texto ou sem corpo', async () => {
    const respostas = [
      new Response(JSON.stringify({ ok: false, mensagem: 'A imagem é grande demais.' }), {
        status: 413,
      }),
      new Response('Request Entity Too Large', { status: 413 }),
      new Response(null, { status: 413 }),
    ];
    for (const resposta of respostas) {
      expect(await lerResultadoEnvio(resposta)).toEqual({ ok: false, mensagem: ERRO_GRANDE });
    }
  });

  it('413 não depende de json(): mesmo com json() falhando, mostra ERRO_GRANDE', async () => {
    const resultado = await lerResultadoEnvio({
      status: 413,
      json: () => Promise.reject(new SyntaxError('corpo inválido')),
    });
    expect(resultado).toEqual({ ok: false, mensagem: ERRO_GRANDE });
  });

  it('ERRO_GRANDE é a mensagem da issue e não fala em conexão', () => {
    expect(ERRO_GRANDE).toContain('O print ficou grande demais, recorte só a lista');
    expect(ERRO_GRANDE).not.toMatch(/conex/i);
  });

  it('400 e 422 com JSON ok:false mantêm a mensagem do servidor', async () => {
    const msg400 = 'Envie uma imagem do extrato e a data em que ela foi capturada.';
    const msg422 = 'Esta data não existe.';
    const r400 = await lerResultadoEnvio(
      new Response(JSON.stringify({ ok: false, mensagem: msg400 }), { status: 400 }),
    );
    const r422 = await lerResultadoEnvio(
      new Response(JSON.stringify({ ok: false, mensagem: msg422 }), { status: 422 }),
    );
    expect(r400).toEqual({ ok: false, mensagem: msg400 });
    expect(r422).toEqual({ ok: false, mensagem: msg422 });
  });

  it('5xx e 4xx sem JSON (HTML, texto, vazio) mostram ERRO_REDE, nunca ERRO_GRANDE', async () => {
    const respostas = [
      new Response('<html>Internal Error</html>', { status: 500 }),
      new Response('Bad Gateway', { status: 502 }),
      new Response(null, { status: 503 }),
      new Response('An error occurred with your deployment', { status: 504 }),
      new Response('<html>Unauthorized</html>', { status: 401 }),
    ];
    for (const resposta of respostas) {
      expect(await lerResultadoEnvio(resposta)).toEqual({ ok: false, mensagem: ERRO_REDE });
    }
  });

  it('200 com redirecionarPara passa adiante sem alterar', async () => {
    const resultado = await lerResultadoEnvio(
      new Response(JSON.stringify({ ok: true, redirecionarPara: '/importar/revisar' }), {
        status: 200,
      }),
    );
    expect(resultado).toEqual({ ok: true, redirecionarPara: '/importar/revisar' });
  });

  it('[BUG B15-1] 5xx com JSON sem campo mensagem deve mostrar ERRO_REDE, não uma tela sem mensagem', async () => {
    // Esperado: cair na mensagem de conexão, como nas outras respostas sem mensagem.
    // Obtido: devolve o JSON cru (sem `ok` nem `mensagem`), e a tela chama voltar(undefined),
    // o que não mostra alerta nenhum. Gravidade baixa: a rota atual sempre manda `mensagem`.
    const resultado = await lerResultadoEnvio(
      new Response(JSON.stringify({ error: 'boom' }), { status: 500 }),
    );
    expect(resultado).toEqual({ ok: false, mensagem: ERRO_REDE });
  });
});

describe('B15 QA: tela TelaEnviarPrint (leitura do código-fonte, sem jsdom)', () => {
  const lerFonte = (caminho: string) =>
    readFileSync(new URL(`../../${caminho}`, import.meta.url), 'utf8');
  const tela = lerFonte('src/components/importar/TelaEnviarPrint.tsx');
  const conteudo = lerFonte('src/components/importar/ConteudoEnviarPrint.tsx');

  it('preparo: o retorno nulo do preparo vai para ERRO_PREPARAR, e a exceção é capturada', () => {
    expect(tela).toMatch(/prepararParaEnvio\(imagem\.current, margens\)\.catch\(\(\) => null\)/);
    expect(tela).toMatch(/if \(!jpeg\) \{\s*voltar\(ERRO_PREPARAR\);/);
  });

  it('resposta: o envio passa por lerResultadoEnvio (413 tratado antes do JSON)', () => {
    expect(tela).toMatch(/const resultado = await lerResultadoEnvio\(resposta\);/);
    expect(tela).not.toMatch(/resposta\.json\(\)/);
  });

  it('erro de rede (fetch lançando) continua em ERRO_REDE e não em ERRO_PREPARAR', () => {
    expect(tela).toMatch(/\} catch \{\s*voltar\(ERRO_REDE\);/);
  });

  it('escolher: arquivo inválido chama liberar() antes de mostrar o erro', () => {
    expect(tela).toMatch(/if \(!validacao\.ok\) \{\s*liberar\(\);\s*setEstado\(/);
  });

  it('liberar(): revoga a URL da prévia, fecha o bitmap e zera as duas referências', () => {
    expect(tela).toMatch(
      /function liberar\(\) \{\s*if \(previaAtual\.current\) URL\.revokeObjectURL\(previaAtual\.current\);\s*previaAtual\.current = null;\s*imagem\.current\?\.bitmap\.close\(\);\s*imagem\.current = null;\s*\}/,
    );
  });

  it('seletor de arquivo fica desabilitado durante a leitura e o envio (impede corrida)', () => {
    expect(conteudo).toMatch(/disabled=\{enviando \|\| estado\.tipo === 'lendo'\}/);
  });

  it('LIMITE_ENVIO_BYTES e ERRO_GRANDE são usados pela tela e pelo preparo (sem valor duplicado)', () => {
    const preparo = lerFonte('src/components/importar/preparar-imagem.ts');
    expect(preparo).toMatch(/cabeNoLimite\(limpo\.length\)/);
    expect(tela).not.toMatch(/4[_.]?500[_.]?000|4[_.]?400[_.]?000/);
  });
});
