import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import { CardConferenciaSaldo } from '../../src/components/importar/CardConferenciaSaldo';
import { TabelaLinhasExtraidas } from '../../src/components/importar/TabelaLinhasExtraidas';
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import type { RevisarPrintVM } from '../../src/contrato';
import {
  contarLinhasTbody,
  extrairLinks,
  extrairTags,
  obterAtributo,
  temAtributo,
  textoLimpo,
} from '../ui/html';

function criarVmRevisar(parcial: Partial<RevisarPrintVM>): RevisarPrintVM {
  return {
    ...obterRevisarPrintPrevia('aguardando'),
    ...parcial,
  };
}

describe('QA T5.6b: PaginaRevisarPrint (searchParams inválidos e segurança)', () => {
  it.each([
    { rotulo: 'array ["confere"]', entrada: ['confere'] as unknown as string },
    { rotulo: 'array ["erro", "confere"]', entrada: ['erro', 'confere'] as unknown as string },
    { rotulo: '__proto__', entrada: '__proto__' },
    { rotulo: 'constructor', entrada: 'constructor' },
    { rotulo: 'toString', entrada: 'toString' },
    { rotulo: 'valueOf', entrada: 'valueOf' },
    { rotulo: 'CONFERE (maiúsculas)', entrada: 'CONFERE' },
    { rotulo: 'vazio ""', entrada: '' },
    { rotulo: 'espaços " confere "', entrada: ' confere ' },
    { rotulo: 'payload HTML/XSS', entrada: '"><img src=x onerror=alert(1)>' },
  ])(
    'searchParams inválido ou malicioso ($rotulo) cai no padrão aguardando com botão disabled e nunca reflete o valor cru',
    async ({ entrada }) => {
      const html = renderToStaticMarkup(
        await PaginaRevisarPrint({
          searchParams: Promise.resolve({ importId: entrada }),
        }),
      );
      const botaoConfirmar = extrairTags(html, 'button').find(
        (b) => textoLimpo(b.conteudo) === 'Confirmar 5 lançamentos',
      );
      const input = extrairTags(html, 'input')[0];

      expect(html).toContain('Aguardando');
      expect(html).not.toContain('Revisada');
      expect(html).not.toContain('5 lançamentos confirmados e gravados.');
      expect(botaoConfirmar).toBeDefined();
      expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(true);
      expect(obterAtributo(input?.attrs ?? '', 'value')).toBe('31,5');

      if (typeof entrada === 'string' && entrada.length > 0) {
        expect(html).not.toContain(entrada);
      }
      expect(html).not.toContain('alert(1)');
      expect(html).not.toContain('onerror');
    },
  );
});

describe('QA T5.6b: Acessibilidade e semântica de TelaRevisarPrint', () => {
  it('renderiza seletor dos 4 estados com aria-current="page" no ativo, <figure> com role="img" e <figcaption>', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'aguardando' }) }),
    );

    const nav = extrairTags(html, 'nav').find(
      (n) => obterAtributo(n.attrs, 'aria-label') === 'Estados da prévia',
    );
    expect(nav).toBeDefined();

    const linksNav = extrairLinks(nav!.conteudo);
    expect(linksNav.map((l) => l.href)).toEqual([
      '/importar/revisar?importId=aguardando',
      '/importar/revisar?importId=erro',
      '/importar/revisar?importId=confere',
      '/importar/revisar?importId=confirmado',
    ]);
    expect(linksNav.map((l) => l.ariaCurrent)).toEqual(['page', null, null, null]);

    const figure = extrairTags(html, 'figure')[0];
    expect(figure).toBeDefined();
    const imgRecorte = extrairTags(figure!.conteudo, 'div').find(
      (d) => obterAtributo(d.attrs, 'role') === 'img',
    );
    expect(imgRecorte).toBeDefined();
    expect(obterAtributo(imgRecorte!.attrs, 'aria-label')).toBe(
      'Prévia recortada do print: lista de lançamentos, sem nome nem número do cartão',
    );
    const figcaption = extrairTags(figure!.conteudo, 'figcaption')[0];
    expect(figcaption?.conteudo).toContain('Recorte feito no seu navegador');
  });

  it('renderiza <section aria-label="Conferência de saldo">, tabela com 5 <th scope="col"> (a última, "Ações", desde a B9), input decimal e 2 linhas duplicadas', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'aguardando' }) }),
    );

    const secaoConferencia = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Conferência de saldo',
    );
    expect(secaoConferencia).toBeDefined();

    const ths = extrairTags(html, 'th');
    expect(ths).toHaveLength(5);
    expect(ths.map((th) => obterAtributo(th.attrs, 'scope'))).toEqual([
      'col',
      'col',
      'col',
      'col',
      'col',
    ]);
    expect(ths.map((th) => textoLimpo(th.conteudo))).toEqual([
      'Data',
      'Descrição',
      'Valor',
      'Situação',
      'Ações',
    ]);

    const input = extrairTags(html, 'input').find(
      (i) => obterAtributo(i.attrs, 'aria-label') === 'Valor de Restaurante Central em 12 out',
    );
    expect(input).toBeDefined();
    expect(obterAtributo(input!.attrs, 'inputMode')).toBe('decimal');
    expect(obterAtributo(input!.attrs, 'value')).toBe('31,5');

    const badgesJaImportada = extrairTags(html, 'span').filter(
      (s) => textoLimpo(s.conteudo) === 'Já importada',
    );
    expect(badgesJaImportada).toHaveLength(2);
  });
});

describe('QA T5.6b: Bordas dos componentes com ViewModel sintético', () => {
  it('suporta contagens zeradas, listas vazias e ausência de mensagemBloqueio sem quebrar nem emitir hex', () => {
    const vm = criarVmRevisar({
      totalLidas: 0,
      totalNovas: 0,
      totalIgnoradas: 0,
      linhas: [],
      confirmacao: {
        status: 'pendente',
        podeConfirmar: false,
        rotuloBotao: 'Confirmar 5 lançamentos',
      },
    });

    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} />);
    const botaoConfirmar = extrairTags(html, 'button').find(
      (b) => textoLimpo(b.conteudo) === 'Confirmar 5 lançamentos',
    );

    const texto = textoLimpo(html);
    expect(texto).toContain('0 linhas lidas');
    expect(texto).toContain('0 novas');
    expect(texto).toContain('0 já importadas, ignoradas');
    expect(contarLinhasTbody(html)).toBe(0);
    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(true);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('omite <nav aria-label="Estados da prévia"> quando estadosPrevia está ausente ou vazio (cenário real de produção)', () => {
    for (const estadosPrevia of [undefined, [] as const]) {
      const vm = criarVmRevisar({});
      const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} estadosPrevia={estadosPrevia} />);
      const navPrevia = extrairTags(html, 'nav').find(
        (n) => obterAtributo(n.attrs, 'aria-label') === 'Estados da prévia',
      );

      expect(navPrevia).toBeUndefined();
      expect(html).not.toContain('Prévia dos estados:');
    }
  });

  it('renderiza CardConferenciaSaldo para os 4 selos e TabelaLinhasExtraidas vazia sem emitir hex', () => {
    for (const estadoSelo of ['aguardando', 'nao_confere', 'verificar', 'confere'] as const) {
      const htmlCard = renderToStaticMarkup(
        <CardConferenciaSaldo estadoSelo={estadoSelo} mensagem="Mensagem sintética." />,
      );
      expect(htmlCard).toContain('Conferência de saldo');
      expect(htmlCard).toContain('Mensagem sintética.');
      expect(htmlCard).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }

    const htmlTabela = renderToStaticMarkup(<TabelaLinhasExtraidas linhas={[]} />);
    // #174 (B2): só no cenário de lista vazia a tabela dá lugar ao EstadoVazio; com linhas, a tabela segue igual.
    expect(extrairTags(htmlTabela, 'table')).toHaveLength(0);
    expect(htmlTabela).toContain('Nenhuma linha foi lida no print.');
    expect(htmlTabela).toContain('Enviar outro print');
    expect(htmlTabela).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('TabelaLinhasExtraidas suporta múltiplas linhas com edicao simultâneas, prioriza edicao sobre valorFormatado e tolera linha sem ambos', () => {
    const html = renderToStaticMarkup(
      <TabelaLinhasExtraidas
        linhas={[
          {
            id: 'l-edit-1',
            dataCurta: '12 out',
            descricao: 'Restaurante A',
            valorFormatado: '−R$ 99,99',
            edicao: {
              chave: 'k1',
              prefixo: '−R$',
              valorInicial: '31,5',
              rotuloCampo: 'Valor de Restaurante A em 12 out',
            },
            duplicada: false,
            situacao: 'Revisar',
            tomSituacao: 'aviso',
          },
          {
            id: 'l-edit-2',
            dataCurta: '11 out',
            descricao: 'Padaria B',
            edicao: {
              chave: 'k2',
              prefixo: '−R$',
              valorInicial: '14,20',
              rotuloCampo: 'Valor de Padaria B em 11 out',
            },
            duplicada: false,
            situacao: 'Revisada',
            tomSituacao: 'confere',
          },
          {
            id: 'l-leitura',
            dataCurta: '10 out',
            descricao: 'Mercado C',
            valorFormatado: '−R$ 42,00',
            duplicada: true,
            situacao: 'Já importada',
            tomSituacao: 'neutro',
          },
          {
            id: 'l-vazia',
            dataCurta: '9 out',
            descricao: 'Lançamento sem valor',
            duplicada: false,
            situacao: 'Nova',
            tomSituacao: 'confere',
          },
        ]}
      />,
    );

    const inputs = extrairTags(html, 'input');
    expect(contarLinhasTbody(html)).toBe(4);
    expect(inputs).toHaveLength(2);
    expect(
      inputs.map((input) => ({
        ariaLabel: obterAtributo(input.attrs, 'aria-label'),
        value: obterAtributo(input.attrs, 'value'),
        inputMode: obterAtributo(input.attrs, 'inputMode'),
      })),
    ).toEqual([
      {
        ariaLabel: 'Valor de Restaurante A em 12 out',
        value: '31,5',
        inputMode: 'decimal',
      },
      {
        ariaLabel: 'Valor de Padaria B em 11 out',
        value: '14,20',
        inputMode: 'decimal',
      },
    ]);
    expect(html).not.toContain('−R$ 99,99');
    expect(html).toContain('−R$ 42,00');
    expect(html).not.toContain('undefined');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('omite mensagemBloqueio quando confirmacao pendente permite confirmar', () => {
    const vm = criarVmRevisar({
      confirmacao: {
        status: 'pendente',
        podeConfirmar: true,
        rotuloBotao: 'Confirmar 5 lançamentos',
        mensagemBloqueio: 'Aviso que não deve aparecer quando liberado.',
      },
    });

    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} />);
    const botaoConfirmar = extrairTags(html, 'button').find(
      (b) => textoLimpo(b.conteudo) === 'Confirmar 5 lançamentos',
    );

    expect(botaoConfirmar).toBeDefined();
    expect(temAtributo(botaoConfirmar!.attrs, 'disabled')).toBe(false);
    expect(html).not.toContain('Aviso que não deve aparecer quando liberado.');
  });
});
