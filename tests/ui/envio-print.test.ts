// Único arquivo da lógica de `envio-print.ts` e do recorte (datas, margens, metadados, envio).
// Limite de bytes, 413 e respostas do servidor: tests/qa/b15-envio-print-qa*.
import { describe, expect, it, vi } from 'vitest';
import {
  MARGENS_INICIAIS,
  SOBRA_MINIMA_PERCENTUAL,
  ajustarMargem,
  calcularAreaRecorte,
  dataValida,
  hojeEmSaoPaulo,
  maximoDaMargem,
  montarEnvio,
  removerMetadadosJpeg,
  temMetadadosJpeg,
  validarTipoDoArquivo,
} from '../../src/components/importar/envio-print';
import type { LadoRecorte, MargensRecorte } from '../../src/components/importar/envio-print';
import { prepararParaEnvio } from '../../src/components/importar/preparar-imagem';
import { LIMITES_UPLOAD } from '../../src/contrato';

// ---------- JPEG sintético (sem imagem real) ----------

function segmento(marcador: number, dados: number[]): number[] {
  const tamanho = dados.length + 2;
  return [0xff, marcador, (tamanho >> 8) & 0xff, tamanho & 0xff, ...dados];
}

const texto = (s: string) => [...s].map((c) => c.charCodeAt(0));

const SOI = [0xff, 0xd8];
const APP0_JFIF = segmento(0xe0, [...texto('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const APP1_EXIF = segmento(0xe1, [...texto('Exif\0\0'), ...texto('II*\0'), 8, 0, 0, 0, 0, 0, 0, 0]);
const APP2_ICC = segmento(0xe2, [...texto('ICC_PROFILE\0'), 1, 1, 0, 0, 0, 0]);
const APP13_IPTC = segmento(0xed, [...texto('Photoshop 3.0\0'), 0, 0]);
const COM = segmento(0xfe, texto('print sintetico de teste'));
const DQT = segmento(0xdb, [0, ...Array.from({ length: 64 }, () => 0x10)]);
const SOF0 = segmento(0xc0, [8, 0, 16, 0, 16, 1, 1, 0x11, 0]);
const SOS = segmento(0xda, [1, 1, 0, 0, 0x3f, 0]);
const DADOS_IMAGEM = [0x12, 0xff, 0x00, 0x34, 0xab, 0xff, 0x00, 0x99];
const EOI = [0xff, 0xd9];

const JPEG_COM_METADADOS = Uint8Array.from([
  ...SOI,
  ...APP0_JFIF,
  ...APP1_EXIF,
  ...APP2_ICC,
  ...APP13_IPTC,
  ...COM,
  ...DQT,
  ...SOF0,
  ...SOS,
  ...DADOS_IMAGEM,
  ...EOI,
]);
const JPEG_ESPERADO = Uint8Array.from([
  ...SOI,
  ...APP0_JFIF,
  ...DQT,
  ...SOF0,
  ...SOS,
  ...DADOS_IMAGEM,
  ...EOI,
]);

/** Gerador determinístico (LCG): os testes de propriedade rodam igual em toda execução. */
function gerador(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}

const inteiroEntre = (rnd: () => number, min: number, max: number) =>
  Math.floor(rnd() * (max - min + 1)) + min;

const LADOS: readonly LadoRecorte[] = ['topo', 'base', 'esquerda', 'direita'];

/** Monta um JPEG sintético: SOI, APP0 (JFIF), metadados dados, DQT/SOF falsos, SOS e EOI. */
function montarJpeg(metadados: readonly { marcador: number; corpo: string }[], dados: Uint8Array) {
  const partes: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  const segmento = (marcador: number, corpo: Uint8Array) => {
    const tamanho = corpo.length + 2;
    const out = new Uint8Array(4 + corpo.length);
    out.set([0xff, marcador, (tamanho >> 8) & 0xff, tamanho & 0xff], 0);
    out.set(corpo, 4);
    return out;
  };
  const enc = (texto: string) => new TextEncoder().encode(texto);
  partes.push(segmento(0xe0, enc('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')));
  for (const m of metadados) partes.push(segmento(m.marcador, enc(m.corpo)));
  partes.push(segmento(0xdb, new Uint8Array(65).fill(1))); // DQT falso
  partes.push(segmento(0xc0, new Uint8Array([8, 0, 1, 0, 1, 1, 1, 0x11, 0]))); // SOF0 falso
  partes.push(segmento(0xda, new Uint8Array([1, 1, 0, 0, 63, 0]))); // SOS
  partes.push(dados);
  partes.push(new Uint8Array([0xff, 0xd9]));
  const total = partes.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

const contem = (bytes: Uint8Array, texto: string) =>
  Buffer.from(bytes).includes(Buffer.from(texto, 'utf8'));

describe('envio-print: tipo de arquivo', () => {
  it('recusa GIF, PDF e arquivo sem tipo, com mensagem em português', () => {
    for (const type of ['image/gif', 'application/pdf', 'text/plain', '']) {
      const r = validarTipoDoArquivo({ type });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.mensagem).toMatch(/PNG, JPEG, HEIC ou WebP/);
    }
  });

  it('aceita exatamente os tipos de LIMITES_UPLOAD (e ignora caixa)', () => {
    for (const type of LIMITES_UPLOAD.tiposAceitos) {
      expect(validarTipoDoArquivo({ type }).ok).toBe(true);
    }
    expect(validarTipoDoArquivo({ type: 'IMAGE/PNG' }).ok).toBe(true);
  });
});

describe('envio-print: data do print', () => {
  it('hoje em São Paulo vira à meia-noite de Brasília (UTC-3), não à meia-noite UTC', () => {
    expect(hojeEmSaoPaulo(new Date('2026-12-11T02:59:59Z'))).toBe('2026-12-10');
    expect(hojeEmSaoPaulo(new Date('2026-12-11T03:00:00Z'))).toBe('2026-12-11');
    expect(hojeEmSaoPaulo(new Date('2026-03-01T02:30:00Z'))).toBe('2026-02-28');
  });

  it('dataValida: ano bissexto, fim de mês e formatos fora de YYYY-MM-DD', () => {
    expect(dataValida('2026-02-30')).toBe(false);
    expect(dataValida('28/10/2026')).toBe(false);
    expect(dataValida('2028-02-29')).toBe(true);
    expect(dataValida('2000-02-29')).toBe(true);
    expect(dataValida('2027-02-29')).toBe(false);
    expect(dataValida('1900-02-29')).toBe(false);
    expect(dataValida('2026-04-31')).toBe(false);
    expect(dataValida('2026-12-31')).toBe(true);
    expect(dataValida('2026-13-01')).toBe(false);
    expect(dataValida('2026-00-10')).toBe(false);
    expect(dataValida('2026-4-1')).toBe(false);
    expect(dataValida('')).toBe(false);
  });
});

describe('envio-print: recorte e corpo do envio', () => {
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

describe('envio-print: removerMetadadosJpeg', () => {
  it('o JPEG sintético de entrada tem metadados', () => {
    expect(temMetadadosJpeg(JPEG_COM_METADADOS)).toBe(true);
  });

  it('remove APP1 (EXIF), APP2, APP13 e COM e mantém JFIF, tabelas, SOF, SOS e dados', () => {
    const saida = removerMetadadosJpeg(JPEG_COM_METADADOS);
    expect(Array.from(saida)).toEqual(Array.from(JPEG_ESPERADO));
    expect(temMetadadosJpeg(saida)).toBe(false);
  });

  it('não corrompe: os dados da imagem (após SOS) seguem idênticos e terminam em EOI', () => {
    const saida = removerMetadadosJpeg(JPEG_COM_METADADOS);
    expect(saida[0]).toBe(0xff);
    expect(saida[1]).toBe(0xd8);
    expect(Array.from(saida.subarray(saida.length - 2))).toEqual([0xff, 0xd9]);
    const posSos = JPEG_COM_METADADOS.findIndex(
      (b, i) => b === 0xff && JPEG_COM_METADADOS[i + 1] === 0xda,
    );
    const corpoEntrada = Array.from(JPEG_COM_METADADOS.subarray(posSos));
    const corpoSaida = Array.from(saida.subarray(saida.length - corpoEntrada.length));
    expect(corpoSaida).toEqual(corpoEntrada);
  });

  it('é idempotente: limpar de novo não muda nada', () => {
    const uma = removerMetadadosJpeg(JPEG_COM_METADADOS);
    expect(Array.from(removerMetadadosJpeg(uma))).toEqual(Array.from(uma));
  });

  it('recusa o que não é JPEG', () => {
    expect(() => removerMetadadosJpeg(Uint8Array.from(texto('\x89PNG\r\n\x1a\n')))).toThrow();
  });
});

describe('envio-print: metadados do JPEG saem antes do envio (propriedade)', () => {
  it('remove EXIF, XMP, IPTC e comentários de JPEGs sintéticos, mantém JFIF e os dados, e é idempotente', () => {
    const rnd = gerador(7);
    const marcadores = [0xe1, 0xe2, 0xed, 0xfe, 0xe3];
    for (let caso = 0; caso < 60; caso++) {
      const metadados = Array.from({ length: inteiroEntre(rnd, 1, 4) }, (_, i) => ({
        marcador: marcadores[inteiroEntre(rnd, 0, marcadores.length - 1)]!,
        corpo: `SEGREDO-${caso}-${i}-localizacao`,
      }));
      const dados = new Uint8Array(inteiroEntre(rnd, 10, 400));
      for (let i = 0; i < dados.length; i++) dados[i] = inteiroEntre(rnd, 0, 255);
      const entrada = montarJpeg(metadados, dados);
      expect(temMetadadosJpeg(entrada)).toBe(true);

      const saida = removerMetadadosJpeg(entrada);
      expect(temMetadadosJpeg(saida)).toBe(false);
      for (const m of metadados) expect(contem(saida, m.corpo)).toBe(false);
      expect(contem(saida, 'JFIF')).toBe(true);
      // Os dados da imagem (depois do SOS) chegam intactos.
      expect(Buffer.from(saida).includes(Buffer.from(dados))).toBe(true);
      // Idempotente: limpar de novo não muda nada.
      expect(Buffer.from(removerMetadadosJpeg(saida))).toEqual(Buffer.from(saida));
    }
  });

  it('recusa o que não é JPEG (PNG e lixo) em vez de devolver bytes', () => {
    expect(() =>
      removerMetadadosJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])),
    ).toThrow();
    expect(() => removerMetadadosJpeg(new Uint8Array([0xff]))).toThrow();
  });
});

describe('envio-print: recorte nunca deixa menos de 10% em nenhum eixo (propriedade)', () => {
  it('qualquer sequência de ajustes (valores fora da faixa, NaN e Infinity) mantém as margens válidas', () => {
    const rnd = gerador(99);
    const valores = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -5,
      0,
      45.5,
      90,
      1000,
    ];
    let margens: MargensRecorte = MARGENS_INICIAIS;
    for (let i = 0; i < 5000; i++) {
      const lado = LADOS[inteiroEntre(rnd, 0, 3)]!;
      const valor =
        rnd() < 0.2 ? valores[inteiroEntre(rnd, 0, valores.length - 1)]! : rnd() * 160 - 30;
      margens = ajustarMargem(margens, lado, valor);
      for (const l of LADOS) {
        expect(margens[l]).toBeGreaterThanOrEqual(0);
        expect(margens[l]).toBeLessThanOrEqual(90);
        expect(Number.isInteger(margens[l])).toBe(true);
      }
      expect(margens.topo + margens.base).toBeLessThanOrEqual(90);
      expect(margens.esquerda + margens.direita).toBeLessThanOrEqual(90);
      expect(maximoDaMargem(margens, 'topo')).toBe(90 - margens.base);
    }
  });

  it('a área de recorte fica dentro da imagem e tem pelo menos 10% de cada lado (tamanhos reais)', () => {
    const rnd = gerador(31337);
    for (let i = 0; i < 1000; i++) {
      const largura = inteiroEntre(rnd, 100, 6000);
      const altura = inteiroEntre(rnd, 100, 8000);
      let m: MargensRecorte = MARGENS_INICIAIS;
      for (let k = 0; k < 8; k++) {
        m = ajustarMargem(m, LADOS[inteiroEntre(rnd, 0, 3)]!, rnd() * 100);
      }
      const area = calcularAreaRecorte(largura, altura, m);
      expect(area.x).toBeGreaterThanOrEqual(0);
      expect(area.y).toBeGreaterThanOrEqual(0);
      expect(area.largura).toBeGreaterThanOrEqual(1);
      expect(area.altura).toBeGreaterThanOrEqual(1);
      expect(area.x + area.largura).toBeLessThanOrEqual(largura);
      expect(area.y + area.altura).toBeLessThanOrEqual(altura);
      expect(area.largura).toBeGreaterThanOrEqual(largura * 0.1 - 1);
      expect(area.altura).toBeGreaterThanOrEqual(altura * 0.1 - 1);
    }
  });

  it('sem nenhum corte, a área é a imagem inteira', () => {
    expect(calcularAreaRecorte(1080, 2400, MARGENS_INICIAIS)).toEqual({
      x: 0,
      y: 0,
      largura: 1080,
      altura: 2400,
    });
  });
});

// Rodada 2 (correção 1912e4f): toBlob que devolve null numa escala passa para a próxima, em vez de abortar.
describe('envio-print: toBlob nulo tenta a próxima escala', () => {
  /** Canvas falso: `toBlob` devolve null nas escalas em `escalasNulas` (largura do canvas) e JPEG pequeno nas outras. */
  function canvasFalso(escalasNulas: readonly number[], tamanho = 1_000_000) {
    const chamadas: { largura: number; qualidade: number }[] = [];
    let largura = 0;
    const canvas = {
      get width() {
        return largura;
      },
      set width(v: number) {
        largura = v;
      },
      height: 0,
      getContext: () => ({ fillRect: () => {}, drawImage: () => {}, fillStyle: '' }),
      toBlob: (cb: (b: Blob | null) => void, _t: string, qualidade: number) => {
        chamadas.push({ largura, qualidade });
        if (escalasNulas.includes(largura)) {
          cb(null);
          return;
        }
        const bytes = new Uint8Array(tamanho);
        bytes.set([0xff, 0xd8, 0xff, 0xda, 0, 2]);
        cb(new Blob([bytes]));
      },
    };
    return { canvas, chamadas };
  }

  const imagem = { bitmap: {} as ImageBitmap, largura: 800, altura: 600 };

  it('toBlob nulo na escala 1 pula para a escala 0,75 e devolve o JPEG que coube', async () => {
    // Imagem 800x600 sem corte: escala 1 = 800 px de largura; escala 0,75 = 600 px.
    const { canvas, chamadas } = canvasFalso([800]);
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const saida = await prepararParaEnvio(imagem, MARGENS_INICIAIS);
      expect(saida).not.toBeNull();
      expect(saida?.size).toBe(1_000_000);
      // Na escala 1 só uma tentativa (a que veio nula); depois a escala 0,75 com a 1ª qualidade.
      expect(chamadas).toEqual([
        { largura: 800, qualidade: 0.9 },
        { largura: 600, qualidade: 0.9 },
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('toBlob nulo em todas as escalas: tenta as 4 escalas, uma vez cada, e devolve null sem lançar', async () => {
    const { canvas, chamadas } = canvasFalso([800, 600, 400, 280]);
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const saida = await prepararParaEnvio(imagem, MARGENS_INICIAIS);
      expect(saida).toBeNull();
      expect(chamadas.map((c) => c.largura)).toEqual([800, 600, 400, 280]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
