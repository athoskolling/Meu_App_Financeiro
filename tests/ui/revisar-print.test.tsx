import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaRevisarPrint, { metadata } from '../../src/app/(app)/importar/revisar/page';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import type { AcoesRevisao } from '../../src/components/importar/TelaRevisarPrint';
import type { EstadoRevisao, EstadoSelo, RevisarPrintVM } from '../../src/contrato';
import {
  botaoComInicio,
  botaoPorTexto,
  extrairLinks,
  extrairTags,
  extrairTbody,
  obterAtributo,
  renderPagina,
  temAtributo,
  textoLimpo,
} from './html';

// VM sintético por estado: a tela é testada com o que o servidor entrega, não com a prévia.
const ACOES: AcoesRevisao = {
  editarLinha: vi.fn(),
  adicionarLinha: vi.fn(),
  descartarLinha: vi.fn(),
  descartarLinhas: vi.fn(),
  confirmar: vi.fn(),
};

const ROTULO_CONFIRMAR = 'Confirmar 5 lançamentos';

const ROTULO_SELO: Record<EstadoSelo, string> = {
  aguardando: 'Aguardando',
  nao_confere: 'Não confere',
  confere: 'Confere',
  verificar: 'Verificar',
};

function vmSintetico(
  estado: EstadoRevisao,
  estadoSelo: EstadoSelo,
  extra: Partial<RevisarPrintVM> = {},
): RevisarPrintVM {
  const erro = estado === 'nao_confere';
  return {
    importId: `sintetico-${estado}`,
    estado,
    subtitulo: 'Subtítulo sintético da revisão.',
    totalLidas: 5,
    totalNovas: 4,
    totalIgnoradas: 1,
    textoCobertura: 'Cobre 1 a 7 out.',
    estadoSelo,
    mensagemConferencia: erro ? 'Diferença de R$ 1,00' : 'Saldo conferido.',
    linhas: [
      erro
        ? {
            id: 'linha-1',
            dataCurta: '06 out',
            descricao: 'Loja Sintética',
            edicao: {
              chave: 'valor-1',
              prefixo: '−R$',
              valorInicial: '30,50',
              rotuloCampo: 'Valor',
            },
            duplicada: false,
            situacao: 'Revisar',
            tomSituacao: 'aviso',
            baixaConfianca: true,
            motivoDestaque: 'O app não teve certeza deste valor. Confira com o print.',
          }
        : {
            id: 'linha-1',
            dataCurta: '06 out',
            descricao: 'Loja Sintética',
            edicao: {
              chave: 'valor-1',
              prefixo: '−R$',
              valorInicial: '31,50',
              rotuloCampo: 'Valor',
            },
            duplicada: false,
            situacao: 'Revisada',
            tomSituacao: 'confere',
          },
    ],
    textoAjudaDestaque: 'Ajuda sintética do destaque.',
    confirmacao:
      estado === 'confirmado'
        ? { status: 'confirmado', mensagem: '5 lançamentos confirmados e gravados.' }
        : {
            status: 'pendente',
            podeConfirmar: !erro && estado !== 'aguardando',
            rotuloBotao: ROTULO_CONFIRMAR,
            mensagemBloqueio:
              erro || estado === 'aguardando'
                ? 'Corrija a linha em destaque até o saldo conferir.'
                : undefined,
          },
    ...extra,
  };
}

// Selo é o <span> com o rótulo exato; o seletor de estados é um link, por isso não conta aqui.
function seloDe(html: string, estadoSelo: EstadoSelo) {
  return extrairTags(html, 'span').find((s) => textoLimpo(s.conteudo) === ROTULO_SELO[estadoSelo]);
}

describe('T5.6b: Tela Revisar print do Caju (/importar/revisar)', () => {
  it('smoke: a página Revisar print tem título, um único h1 e nenhum header', async () => {
    expect(metadata.title).toBe('Revisar print · Meu Financeiro');

    const html = await renderPagina(PaginaRevisarPrint({ searchParams: Promise.resolve({}) }));
    const h1s = extrairTags(html, 'h1');

    expect(h1s).toHaveLength(1);
    expect(textoLimpo(h1s[0]!.conteudo)).toBe('Revisar print do Caju');
    expect(extrairTags(html, 'header')).toHaveLength(0);
  });

  it('1. estado aguardando: selo "Aguardando" (span), Confirmar desabilitado, aviso de bloqueio e link Voltar', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={vmSintetico('aguardando', 'aguardando')} acoes={ACOES} />,
    );
    const botaoConfirmar = botaoComInicio(html, 'Confirmar');
    const linkVoltar = extrairLinks(html).find((l) => l.href === '/importar');

    expect(seloDe(html, 'aguardando')).toBeDefined();
    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(true);
    expect(html).toContain('Corrija a linha em destaque até o saldo conferir.');
    expect(linkVoltar?.texto).toBe('← Voltar para enviar');
  });

  it('2. estado nao_confere: selo "Não confere", Confirmar desabilitado, valor 30,50 e mensagem de diferença', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={vmSintetico('nao_confere', 'nao_confere')} acoes={ACOES} />,
    );
    const botaoConfirmar = botaoPorTexto(html, ROTULO_CONFIRMAR);
    const input = extrairTags(html, 'input')[0];

    expect(seloDe(html, 'nao_confere')).toBeDefined();
    expect(obterAtributo(input?.attrs ?? '', 'value')).toBe('30,50');
    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(true);
    expect(botaoPorTexto(html, 'Descartar linhas novas')).toBeDefined();
    expect(html).toContain('Diferença de R$ 1,00');
  });

  it('3. estado confere: selo "Confere", Confirmar habilitado, valor 31,50 e situação Revisada', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={vmSintetico('confere', 'confere')} acoes={ACOES} />,
    );
    const botaoConfirmar = botaoPorTexto(html, ROTULO_CONFIRMAR);
    const input = extrairTags(html, 'input')[0];

    expect(seloDe(html, 'confere')).toBeDefined();
    expect(obterAtributo(input?.attrs ?? '', 'value')).toBe('31,50');
    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(false);
    expect(html).toContain('Revisada');
    expect(html).not.toContain('Corrija a linha em destaque até o saldo conferir.');
  });

  it('4. estado confirmado: mensagem de confirmação gravada, link Ver no painel e sem botões de ação', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={vmSintetico('confirmado', 'confere')} acoes={ACOES} />,
    );
    const linkPainel = extrairLinks(html).find((l) => l.texto === 'Ver no painel');

    expect(html).toContain('5 lançamentos confirmados e gravados.');
    expect(linkPainel?.href).toBe('/');
    expect(botaoPorTexto(html, ROTULO_CONFIRMAR)).toBeUndefined();
    expect(botaoPorTexto(html, 'Descartar linhas novas')).toBeUndefined();
    expect(html).toContain('Revisada');
  });

  it('5. cada linha da revisão marca a sua situação em data-estado', () => {
    const base = vmSintetico('confere', 'confere').linhas[0]!;
    const situacoes = [
      ['Nova', 'nova'],
      ['Revisar', 'revisar'],
      ['Revisada', 'revisada'],
      ['Já importada', 'ja-importada'],
    ] as const;
    const html = renderToStaticMarkup(
      <TelaRevisarPrint
        vm={vmSintetico('confere', 'confere', {
          linhas: situacoes.map(([situacao], i) => ({ ...base, id: `l-${i}`, situacao })),
        })}
        acoes={ACOES}
      />,
    );
    const marcas = extrairTags(extrairTbody(html), 'span')
      .filter((s) => obterAtributo(s.attrs, 'data-estado'))
      .map((s) => [textoLimpo(s.conteudo), obterAtributo(s.attrs, 'data-estado')]);

    expect(marcas).toEqual(situacoes.map(([texto, estado]) => [texto, estado]));
  });
});
