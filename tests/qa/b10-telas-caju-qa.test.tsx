// QA B10 (ADR-0031): verificação independente das telas Enviar print (B8, B15) e Revisar print
// (B9, B16) contra a fonte de prévia. Lógica pura e renderização em string (sem jsdom).
// A verificação de navegador (Chromium, 1280 px e 360 px, upload real, screenshots) fica fora do
// repositório e está descrita no relatório da issue #184.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConteudoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import type {
  AcoesRevisao,
  EstadoPreviaTela,
} from '../../src/components/importar/TelaRevisarPrint';
import {
  ERRO_GRANDE,
  ERRO_REDE,
  LIMITE_ENVIO_BYTES,
  MARGENS_INICIAIS,
  ajustarMargem,
  calcularAreaRecorte,
  cabeNoLimite,
  dataValida,
  hojeEmSaoPaulo,
  lerResultadoEnvio,
  maximoDaMargem,
  removerMetadadosJpeg,
  temMetadadosJpeg,
} from '../../src/components/importar/envio-print';
import type { LadoRecorte, MargensRecorte } from '../../src/components/importar/envio-print';
import { prepararParaEnvio } from '../../src/components/importar/preparar-imagem';
import { obterEstadosPreviaRevisao } from '../../src/components/previa/importar';
import {
  CONFERENCIA_PRINT_DADOS,
  CONTAS_DADOS_PREVIA,
  LANCAMENTO_PADARIA_PREVIA,
  LANCAMENTO_RESTAURANTE_PREVIA,
  PRINT_CAJU_DADOS_PREVIA,
} from '../../src/components/previa/dados';
import { LIMITES_UPLOAD, ROTAS } from '../../src/contrato';
import { extrairTags, temAtributo, textoLimpo } from '../ui/html';
import { REVISAO_SINTETICA, revisaoSintetica, type CenarioRevisao } from '../ui/vm-sinteticos';

const RAIZ = process.cwd();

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

/** Ações falsas para a tela de revisão: nenhuma grava nada. */
const respostaOk = () => Promise.resolve({ ok: true as const });
const ACOES_FALSAS: AcoesRevisao = {
  editarLinha: respostaOk,
  adicionarLinha: respostaOk,
  descartarLinha: respostaOk,
  descartarLinhas: respostaOk,
  confirmar: respostaOk,
};

// ---------------------------------------------------------------------------------------------
// Critério 1: upload acima do limite é recusado no navegador
// ---------------------------------------------------------------------------------------------

describe('B10 QA critério 1: limite do envio no navegador', () => {
  it('o limite do navegador é 4.400.000 bytes e fica abaixo do limite do contrato', () => {
    expect(LIMITE_ENVIO_BYTES).toBe(4_400_000);
    expect(LIMITE_ENVIO_BYTES).toBeLessThan(LIMITES_UPLOAD.bytesMaximo);
  });

  it('a fronteira: 4.400.000 cabe, 4.400.001 não, 0 cabe', () => {
    expect(cabeNoLimite(0)).toBe(true);
    expect(cabeNoLimite(4_400_000)).toBe(true);
    expect(cabeNoLimite(4_400_001)).toBe(false);
  });

  it('propriedade: cabe se e só se o tamanho é <= 4.400.000 (2.000 valores sorteados e fronteiras)', () => {
    const rnd = gerador(20260412);
    const casos = [4_399_999, 4_400_000, 4_400_001, 4_500_000, 4_500_001, 1, 0];
    for (let i = 0; i < 2000; i++) casos.push(inteiroEntre(rnd, 0, 9_000_000));
    for (const n of casos) {
      expect(cabeNoLimite(n)).toBe(n <= 4_400_000);
    }
  });

  it('quando nenhuma combinação de qualidade e escala cabe, o preparo devolve null (nada sai do navegador)', async () => {
    // Todo JPEG "gerado" pelo canvas tem 5 MB: nenhuma das 20 tentativas (4 escalas x 5 qualidades) cabe.
    const chamadas: { escala: number; qualidade: number }[] = [];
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
      toBlob: (cb: (b: Blob | null) => void, _t: string, q: number) => {
        chamadas.push({ escala: largura, qualidade: q });
        const grande = new Uint8Array(5_000_000);
        grande.set([0xff, 0xd8, 0xff, 0xda, 0, 2]);
        cb(new Blob([grande]));
      },
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const saida = await prepararParaEnvio(
        { bitmap: {} as ImageBitmap, largura: 4000, altura: 3000 },
        MARGENS_INICIAIS,
      );
      expect(saida).toBeNull();
      expect(chamadas.length).toBe(4 * 5);
      const qualidades = [...new Set(chamadas.map((c) => c.qualidade))];
      expect(qualidades).toEqual([0.9, 0.8, 0.7, 0.6, 0.5]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('quando a primeira escala já cabe, nada é reduzido além do necessário', async () => {
    const chamadas: number[] = [];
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
      toBlob: (cb: (b: Blob | null) => void, _t: string, q: number) => {
        chamadas.push(q);
        const bytes = new Uint8Array(1_000_000);
        bytes.set([0xff, 0xd8, 0xff, 0xda, 0, 2]);
        cb(new Blob([bytes]));
      },
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const saida = await prepararParaEnvio(
        { bitmap: {} as ImageBitmap, largura: 800, altura: 600 },
        MARGENS_INICIAIS,
      );
      expect(saida?.size).toBe(1_000_000);
      expect(chamadas).toEqual([0.9]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('respostas do envio: 413 vira mensagem de "grande demais"; resposta sem mensagem vira erro de conexão', async () => {
    expect(await lerResultadoEnvio(new Response('', { status: 413 }))).toEqual({
      ok: false,
      mensagem: ERRO_GRANDE,
    });
    expect(
      await lerResultadoEnvio(
        new Response(JSON.stringify({ ok: false, mensagem: '' }), { status: 422 }),
      ),
    ).toEqual({ ok: false, mensagem: ERRO_REDE });
    expect(await lerResultadoEnvio(new Response('nao e json', { status: 200 }))).toEqual({
      ok: false,
      mensagem: ERRO_REDE,
    });
  });

  it('o seletor só aceita os tipos do contrato (PNG, JPEG, HEIC, WebP)', () => {
    const html = renderToStaticMarkup(
      <ConteudoEnviarPrint
        vm={{
          ultimoPrintTexto: 'x',
          passos: ['a'],
          avisoPrivacidade: 'b',
          hrefDestino: '/importar/revisar',
          rotuloBotao: 'Escolher print',
        }}
        estado={{ tipo: 'vazio' }}
        aoEscolherArquivo={() => {}}
        aoMudarMargem={() => {}}
        aoMudarData={() => {}}
        aoEnviar={() => {}}
        aoTrocarImagem={() => {}}
      />,
    );
    const input = extrairTags(html, 'input').find((t) => t.attrs.includes('id="arquivo-print"'));
    expect(input).toBeDefined();
    expect(/accept="([^"]+)"/.exec(input!.raw)?.[1]).toBe(LIMITES_UPLOAD.tiposAceitos.join(','));
    expect(LIMITES_UPLOAD.tiposAceitos).toEqual([
      'image/png',
      'image/jpeg',
      'image/heic',
      'image/webp',
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// Critério 2: saldo divergente bloqueia a confirmação
// ---------------------------------------------------------------------------------------------

describe('B10 QA critério 2: saldo divergente bloqueia a confirmação', () => {
  const novasDaPrevia = [
    LANCAMENTO_PADARIA_PREVIA.valorCentavos,
    LANCAMENTO_RESTAURANTE_PREVIA.valorCentavos,
    ...PRINT_CAJU_DADOS_PREVIA.linhasNovasExtra.map((l) => l.valorCentavos),
  ];
  const totalNovas = novasDaPrevia.reduce((s, v) => s + Math.abs(v), 0);
  const saldoAnterior = CONTAS_DADOS_PREVIA.caju.saldoSetembroCentavos;
  const saldoDoPrint = CONTAS_DADOS_PREVIA.caju.saldoCentavos;

  it('dados da prévia fecham a conta: saldo anterior - novas = saldo do print (cenário confere)', () => {
    expect(totalNovas).toBe(CONFERENCIA_PRINT_DADOS.totalNovasCentavos);
    expect(saldoAnterior - totalNovas).toBe(saldoDoPrint);
    expect(CONFERENCIA_PRINT_DADOS.saldoConfereCentavos).toBe(saldoDoPrint);
  });

  it('dados da prévia: no cenário erro (valor digitado 30,50 em vez de 31,50) a conta diverge pela diferença declarada', () => {
    const valorCorreto = -LANCAMENTO_RESTAURANTE_PREVIA.valorCentavos; // 3150 = 31,50
    const valorDigitadoErrado = PRINT_CAJU_DADOS_PREVIA.valorDestaqueErroCentavos; // 3050 = 30,50
    expect(valorDigitadoErrado).toBe(3050);
    const diferencaNasLinhas = valorCorreto - valorDigitadoErrado; // 100
    const totalComErro = totalNovas - diferencaNasLinhas;
    expect(saldoAnterior - totalComErro).toBe(CONFERENCIA_PRINT_DADOS.saldoErroCentavos);
    expect(CONFERENCIA_PRINT_DADOS.saldoErroCentavos - saldoDoPrint).toBe(
      CONFERENCIA_PRINT_DADOS.diferencaErroCentavos,
    );
    expect(CONFERENCIA_PRINT_DADOS.diferencaErroCentavos).toBe(diferencaNasLinhas);
  });

  it('a tela só libera o Confirmar quando o VM diz podeConfirmar (aguardando e erro bloqueiam; confere libera)', () => {
    const acoes = ACOES_FALSAS;
    const esperado: Record<string, boolean | 'sem-botao'> = {
      aguardando: true,
      erro: true,
      confere: false,
      confirmado: 'sem-botao',
    };
    for (const [codigo, bloqueado] of Object.entries(esperado)) {
      const vm = revisaoSintetica(codigo as CenarioRevisao);
      const html = renderToStaticMarkup(
        <TelaRevisarPrint
          vm={vm}
          acoes={acoes}
          estadosPrevia={obterEstadosPreviaRevisao(codigo)}
        />,
      );
      const botoes = extrairTags(html, 'button').filter((b) =>
        textoLimpo(b.conteudo).startsWith('Confirmar'),
      );
      if (bloqueado === 'sem-botao') {
        expect(botoes.length, codigo).toBe(0);
        continue;
      }
      expect(botoes.length, codigo).toBe(1);
      expect(temAtributo(botoes[0]!.attrs, 'disabled'), `${codigo} desabilitado`).toBe(bloqueado);
    }
  });

  it('saldo diverge: o motivo aparece na tela e o botão aponta para ele (aria-describedby)', () => {
    const acoes = ACOES_FALSAS;
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={revisaoSintetica('erro')} acoes={acoes} />,
    );
    expect(html).toContain('id="ajuda-confirmar"');
    expect(html).toContain('aria-describedby="ajuda-confirmar"');
    expect(html).toContain(REVISAO_SINTETICA.mensagemBloqueio);
    expect(html).toContain('Sintético: diferença de R$ 1,00.');
  });

  it('a interface não calcula saldo: os componentes de revisão não importam o domínio', () => {
    const arquivos = [
      'src/components/importar/TelaRevisarPrint.tsx',
      'src/components/importar/CardConferenciaSaldo.tsx',
      'src/components/importar/TabelaLinhasExtraidas.tsx',
      'src/components/importar/revisao-acoes.ts',
    ];
    for (const arquivo of arquivos) {
      const fonte = readFileSync(path.join(RAIZ, arquivo), 'utf8');
      expect(fonte, arquivo).not.toMatch(/from ['"][^'"]*\/domain\//);
    }
  });

  it('a prévia de revisão tem os quatro cenários com o rótulo esperado', () => {
    const rotulos = obterEstadosPreviaRevisao('erro').map((o: EstadoPreviaTela) => [
      o.rotulo,
      o.ativo,
    ]);
    expect(rotulos).toEqual([
      ['Aguardando', false],
      ['Saldo diverge', true],
      ['Saldo confere', false],
      ['Confirmado', false],
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// Critério 3 (estrutural): layout em 360 px e foco
// ---------------------------------------------------------------------------------------------

describe('B10 QA critério 3: layout em 360 px', () => {
  // [BUG B10-1] Verificado no Chromium a 360 px: com a tabela de revisão (linhas com botões "Descartar"
  // e "Salvar"), a página passa a ter 611 px de largura e rola para os lados. A causa: os `span.sr-only`
  // dos botões são `position: absolute` e o wrapper com `overflow-x-auto` não é `relative`, então eles
  // escapam do scroll da tabela e alargam o documento. Com `relative` no wrapper a largura volta a 360 px.
  it('[BUG B10-1] o wrapper com scroll horizontal da tabela é posicionado (relative), para os sr-only não escaparem', () => {
    const acoes = ACOES_FALSAS;
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={revisaoSintetica('erro')} acoes={acoes} />,
    );
    const wrappers = extrairTags(html, 'div').filter(
      (d) => temAtributo(d.attrs, 'class') && /overflow-x-auto/.test(d.attrs),
    );
    expect(wrappers.length).toBeGreaterThan(0);
    for (const w of wrappers) {
      expect(w.attrs).toMatch(/\brelative\b/);
    }
  });

  it('os botões "Descartar" e "Salvar" da tabela têm texto oculto para leitor de tela (sr-only) dentro do wrapper', () => {
    const fonte = readFileSync(
      path.join(RAIZ, 'src/components/importar/TabelaLinhasExtraidas.tsx'),
      'utf8',
    );
    expect(fonte).toMatch(/Descartar<span className="sr-only"> linha/);
    expect(fonte).toMatch(/Salvar<span className="sr-only"> valor de/);
  });
});

// ---------------------------------------------------------------------------------------------
// Data do print e fronteiras de calendário
// ---------------------------------------------------------------------------------------------

describe('B10 QA: data do print, fuso e ano bissexto', () => {
  it('hoje em São Paulo vira à meia-noite de Brasília (UTC-3), não à meia-noite UTC', () => {
    expect(hojeEmSaoPaulo(new Date('2026-12-11T02:59:59Z'))).toBe('2026-12-10');
    expect(hojeEmSaoPaulo(new Date('2026-12-11T03:00:00Z'))).toBe('2026-12-11');
    expect(hojeEmSaoPaulo(new Date('2026-03-01T02:30:00Z'))).toBe('2026-02-28');
  });

  it('datas: ano bissexto e fim de mês', () => {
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

// ---------------------------------------------------------------------------------------------
// Privacidade: EXIF e metadados (propriedade)
// ---------------------------------------------------------------------------------------------

describe('B10 QA: metadados do JPEG saem antes do envio (propriedade)', () => {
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

// ---------------------------------------------------------------------------------------------
// Recorte: propriedades (usadas pelos controles da tela)
// ---------------------------------------------------------------------------------------------

describe('B10 QA: recorte nunca deixa menos de 10% em nenhum eixo (propriedade)', () => {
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

// Sanidade: os lados do recorte são os mesmos nos testes e na tela (evita nome diferente).
describe('B10 QA: nomes dos controles de recorte', () => {
  it('os 4 controles usam os mesmos lados do tipo LadoRecorte', () => {
    const fonte = readFileSync(
      path.join(RAIZ, 'src/components/importar/ConteudoEnviarPrint.tsx'),
      'utf8',
    );
    for (const lado of LADOS) expect(fonte).toContain(`lado: '${lado}'`);
  });
});

// Rota do envio: a constante do contrato é a que o navegador chama.
describe('B10 QA: rota do envio', () => {
  it('a rota de envio do contrato é /api/importar/print', () => {
    expect(ROTAS.enviarPrint).toBe('/api/importar/print');
  });
});

// Rodada 2 (correção 1912e4f): toBlob que devolve null numa escala passa para a próxima, em vez de abortar.
describe('B10 QA r2: toBlob nulo tenta a próxima escala', () => {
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
