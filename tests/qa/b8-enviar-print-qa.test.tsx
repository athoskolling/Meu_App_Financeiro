import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConteudoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import type { EstadoEnviarPrint } from '../../src/components/importar/ConteudoEnviarPrint';
import { hojeEmSaoPaulo, MARGENS_INICIAIS } from '../../src/components/importar/envio-print';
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
  // O atributo `accept` do seletor é testado em tests/ui/enviar-print.test.tsx (uma vez só). Aqui fica
  // a lista do contrato, que o seletor usa.
  it('a lista de tipos aceitos do contrato (LIMITES_UPLOAD) é a esperada', () => {
    // Veio de qa/b10 (B17): a lista do contrato.
    expect(LIMITES_UPLOAD.tiposAceitos).toEqual([
      'image/png',
      'image/jpeg',
      'image/heic',
      'image/webp',
    ]);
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
  it('a tela não calcula totais nem saldos', () => {
    const tela = arquivosFonte('src/components/importar')
      .map((a) => ler(a))
      .join('\n');
    expect(tela).not.toMatch(/saldo\w*\s*[-+]=?/i);
  });
});
