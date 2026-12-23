import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConteudoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import type { EstadoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import {
  ajustarMargem,
  cabeNoLimite,
  dataValida,
  hojeEmSaoPaulo,
  MARGENS_INICIAIS,
  removerMetadadosJpeg,
  temMetadadosJpeg,
  validarTipoDoArquivo,
} from '../../src/components/importar/envio-print';
import { LIMITES_UPLOAD } from '../../src/contrato';
import { botaoPorTexto, extrairTags, obterAtributo, textoLimpo } from '../ui/html';
import { enviarPrintSintetico } from '../ui/vm-sinteticos';

const RAIZ = new URL('../../', import.meta.url);
const ler = (caminho: string) => readFileSync(new URL(caminho, RAIZ), 'utf8');

/** Todos os .ts/.tsx sob uma pasta, relativos à raiz do repo. */
function arquivosFonte(pasta: string): string[] {
  const saida: string[] = [];
  const percorrer = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      const caminho = join(dir, nome);
      if (statSync(caminho).isDirectory()) percorrer(caminho);
      else if (/\.(ts|tsx)$/.test(nome)) saida.push(relative(RAIZ.pathname, caminho));
    }
  };
  percorrer(join(RAIZ.pathname, pasta));
  return saida;
}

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

describe('QA B8: tipo de arquivo', () => {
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

  it('o accept do seletor vem de LIMITES_UPLOAD', () => {
    const html = renderizar({ tipo: 'vazio' });
    expect(html).toContain(`accept="${LIMITES_UPLOAD.tiposAceitos.join(',')}"`);
  });
});

describe('QA B8: tamanho máximo', () => {
  it('aceita até a folga do envio (4.400.000) e recusa um byte acima (B15)', () => {
    expect(LIMITES_UPLOAD.bytesMaximo).toBe(4_500_000);
    expect(cabeNoLimite(4_400_000)).toBe(true);
    expect(cabeNoLimite(4_400_001)).toBe(false);
    expect(cabeNoLimite(10_000_000)).toBe(false);
  });

  it('a fonte de preparação confere o limite antes de devolver o JPEG', () => {
    const fonte = ler('src/components/importar/preparar-imagem.ts');
    expect(fonte).toMatch(/cabeNoLimite\(limpo\.length\)/);
    expect(fonte).toMatch(/LIMITES_UPLOAD\.tipoEnviado/);
  });
});

describe('QA B8: data do print', () => {
  it('o campo de data não aceita data futura (max = hoje em São Paulo)', () => {
    const html = renderizar({
      tipo: 'recortando',
      previaUrl: 'blob:x',
      margens: MARGENS_INICIAIS,
      capturadoEm: hojeEmSaoPaulo(),
    });
    expect(html).toContain(`max="${hojeEmSaoPaulo()}"`);
  });

  it('a regra de envio recusa data futura (TelaEnviarPrint)', () => {
    const tela = ler('src/components/importar/TelaEnviarPrint.tsx');
    expect(tela).toMatch(/capturadoEm > hojeEmSaoPaulo\(\)/);
  });

  it('dataValida recusa datas inexistentes e formatos fora de YYYY-MM-DD', () => {
    expect(dataValida('2026-02-30')).toBe(false);
    expect(dataValida('2026-13-01')).toBe(false);
    expect(dataValida('28/10/2026')).toBe(false);
    expect(dataValida('')).toBe(false);
    expect(dataValida('2028-02-29')).toBe(true);
    expect(dataValida('2026-12-08')).toBe(true);
  });
});

describe('QA B8: removerMetadadosJpeg', () => {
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

describe('QA B8: arquivo com metadados gerados pelo navegador', () => {
  it('o pipeline de preparação é a única via de envio (sem enviar o arquivo original)', () => {
    const tela = ler('src/components/importar/TelaEnviarPrint.tsx');
    expect(tela).toMatch(/const jpeg = await prepararParaEnvio\(/);
    expect(tela).toMatch(/montarEnvio\(jpeg, capturadoEm\)/);
    expect(tela).not.toMatch(/montarEnvio\(arquivo/);
  });
});

describe('QA B8: erro do envio', () => {
  it('a tela mostra só a mensagem do ResultadoAcao, sem detalhe técnico', () => {
    const tela = ler('src/components/importar/TelaEnviarPrint.tsx');
    expect(tela).toMatch(/voltar\(resultado\.mensagem\)/);
    expect(tela).not.toMatch(/error\.message|String\(e|\.stack|console\./);
  });

  it('o alerta renderiza a mensagem recebida e nada mais, e o envio continua disponível', () => {
    const msg = 'Este print já foi enviado.';
    const html = renderizar({
      tipo: 'recortando',
      previaUrl: 'blob:x',
      margens: MARGENS_INICIAIS,
      capturadoEm: '2026-10-28',
      erro: msg,
    });
    const alerta = extrairTags(html, 'p').find((p) => obterAtributo(p.attrs, 'role') === 'alert');
    expect(textoLimpo(alerta?.conteudo ?? '')).toBe(msg);
    expect(html).not.toMatch(/TypeError|Error:|stack|Failed to fetch/);
    // Veio de tests/ui/enviar-print-estados (B13): o erro do servidor não trava o botão.
    expect(botaoPorTexto(html, 'Enviar print')!.attrs).not.toMatch(/\sdisabled=""/);
  });
});

describe('QA B8: regras de tela', () => {
  it('nenhum arquivo de src/components/importar importa domínio, banco ou Supabase', () => {
    for (const arquivo of arquivosFonte('src/components/importar')) {
      const fonte = ler(arquivo);
      expect(fonte, arquivo).not.toMatch(/from ['"][^'"]*\/domain\//);
      expect(fonte, arquivo).not.toMatch(/from ['"][^'"]*lib\/database/);
      expect(fonte, arquivo).not.toMatch(/@supabase|drizzle-orm/);
    }
  });

  it('a tela não calcula totais nem saldos', () => {
    const tela = arquivosFonte('src/components/importar')
      .map((a) => ler(a))
      .join('\n');
    expect(tela).not.toMatch(/saldo\w*\s*[-+]=?/i);
  });

  it('ajustarMargem nunca deixa a área com menos de 10% em nenhum eixo', () => {
    let m = MARGENS_INICIAIS;
    for (const lado of ['topo', 'base', 'esquerda', 'direita'] as const) {
      m = ajustarMargem(m, lado, 999);
    }
    expect(100 - m.topo - m.base).toBeGreaterThanOrEqual(10);
    expect(100 - m.esquerda - m.direita).toBeGreaterThanOrEqual(10);
    expect(ajustarMargem(MARGENS_INICIAIS, 'topo', Number.NaN).topo).toBe(0);
  });
});
