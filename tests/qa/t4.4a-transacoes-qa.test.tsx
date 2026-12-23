import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FiltrosTransacoes, FonteDeDados, TransacoesVM } from '../../src/contrato';
import { hrefTransacoes } from '../../src/contrato';

// B13: a página lê uma fonte sintética. O filtro em si é da fonte (a prévia o testa em
// x3-contrato-v2-qa e b7-acabamento-qa); aqui fica o que é da tela: repassar o filtro e mostrar
// a contagem e o total exatamente como vêm, sem somar nada.
const { espiaoTransacoes } = vi.hoisted(() => ({
  espiaoTransacoes: vi.fn<(f: FiltrosTransacoes) => Promise<TransacoesVM>>(),
}));
vi.mock('../../src/composicao/fonte', async () => {
  const { fonteSintetica } = await import('../ui/vm-sinteticos');
  const fonte: FonteDeDados = fonteSintetica({ transacoes: espiaoTransacoes });
  return { obterFonte: () => Promise.resolve(fonte) };
});

import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import { TelaTransacoes } from '../../src/components/transacoes/TelaTransacoes';
// Só para conferir a própria prévia (singular da contagem e chaves de protótipo).
import { obterTransacoesPrevia } from '../../src/components/previa/transacoes';
import {
  contarLinhasTbody,
  extrairTags,
  extrairTbody,
  obterAtributo,
  textoLimpo,
} from '../ui/html';
import { linhaTransacaoSintetica, transacoesSinteticas } from '../ui/vm-sinteticos';

describe('QA T4.4a: Filtros individuais em /transacoes', () => {
  it.each([
    {
      rotulo: 'conta',
      params: { conta: 'conta-sint-a' },
      esperado: { conta: 'conta-sint-a' },
      contagem: '2 lançamentos',
      gastos: '−R$ 21,90',
      linhas: 2,
    },
    {
      rotulo: 'outra conta',
      params: { conta: 'conta-sint-b' },
      esperado: { conta: 'conta-sint-b' },
      contagem: '4 lançamentos',
      gastos: '−R$ 347,12',
      linhas: 4,
    },
    {
      rotulo: 'categoria, no singular',
      params: { categoria: 'cat-sint' },
      esperado: { categoria: 'cat-sint' },
      contagem: '1 lançamento',
      gastos: '−R$ 187,42',
      linhas: 1,
    },
    {
      rotulo: 'busca com caixa e espaços',
      params: { busca: '  UBER  ' },
      esperado: { busca: '  UBER  ' },
      contagem: '1 lançamento',
      gastos: '−R$ 9,90',
      linhas: 1,
    },
  ])(
    'filtro por $rotulo: repassa o valor à fonte e mostra contagem e total do VM',
    async ({ params, esperado, contagem, gastos, linhas }) => {
      espiaoTransacoes.mockReset();
      espiaoTransacoes.mockResolvedValue(
        transacoesSinteticas({
          contagemTexto: contagem,
          gastosFiltroTexto: gastos,
          linhas: Array.from({ length: linhas }, (_, i) => linhaTransacaoSintetica(`f-${i}`)),
        }),
      );
      const html = renderToStaticMarkup(
        await PaginaTransacoes({ searchParams: Promise.resolve(params) }),
      );

      expect(espiaoTransacoes).toHaveBeenCalledWith({
        mes: undefined,
        conta: undefined,
        categoria: undefined,
        busca: undefined,
        ...esperado,
      });
      expect(contarLinhasTbody(html)).toBe(linhas);
      expect(html).toContain(contagem);
      expect(html).toContain(gastos);
    },
  );

  it('categoria fora dos gastos: a linha mostra o selo do VM e o total R$ 0,00 como veio', async () => {
    espiaoTransacoes.mockReset();
    espiaoTransacoes.mockResolvedValue(
      transacoesSinteticas({
        contagemTexto: '1 lançamento',
        gastosFiltroTexto: 'R$ 0,00',
        linhas: [
          linhaTransacaoSintetica('g-1', {
            descricao: 'Para a caixinha Sintética',
            valorFormatado: 'R$ 0,00',
            tipo: 'fora_dos_gastos',
            badge: 'Guardado, fora dos gastos',
            podeExcluir: false,
          }),
        ],
      }),
    );
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ categoria: 'cat-guardado' }) }),
    );
    const tbody = extrairTbody(html);

    expect(contarLinhasTbody(html)).toBe(1);
    expect(tbody).toContain('Para a caixinha Sintética');
    expect(tbody).toContain('Guardado, fora dos gastos');
    expect(html).toContain('R$ 0,00');
  });
});

describe('QA T4.4a: Bordas de searchParams inválidos e maliciosos (comportamento da prévia)', () => {
  it('chaves de protótipo (__proto__, constructor) não filtram nem quebram a prévia', () => {
    const base = obterTransacoesPrevia();
    const proto = obterTransacoesPrevia({ conta: '__proto__', categoria: 'constructor' });

    expect(proto.linhas.map((l) => l.id)).toEqual(base.linhas.map((l) => l.id));
    expect(proto.contagemTexto).toBe(base.contagemTexto);
    expect(proto.filtroConta).toBeUndefined();
    expect(proto.filtroCategoria).toBeUndefined();
  });

  it('a prévia escreve a contagem no singular quando a busca acha um só lançamento', () => {
    const unica = obterTransacoesPrevia()
      .linhas.map((l) => obterTransacoesPrevia({ busca: l.descricao }))
      .find((vm) => vm.linhas.length === 1);

    expect(unica).toBeDefined();
    expect(unica!.contagemTexto).toBe('1 lançamento');
  });
});

describe('QA T4.4a: Acessibilidade e estados opcionais de TelaTransacoes', () => {
  it('renderiza <table> com <th scope="col"> nas 5 colunas e o link do mês anterior do VM', () => {
    const html = renderToStaticMarkup(
      <TelaTransacoes
        vm={transacoesSinteticas({ hrefMesAnterior: hrefTransacoes({ mes: '2026-02' }) })}
      />,
    );
    const ths = extrairTags(html, 'th');
    const linkAnterior = extrairTags(html, 'a').find(
      (a) => textoLimpo(a.conteudo) === 'Ver mês anterior',
    );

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
      'Categoria',
      'Conta',
      'Valor',
    ]);
    expect(linkAnterior).toBeDefined();
    expect(obterAtributo(linkAnterior!.attrs, 'href')).toBe('/transacoes?mes=2026-02');
  });

  it('omite BannerDivergencia quando alertaDivergencia é undefined', () => {
    const html = renderToStaticMarkup(
      <TelaTransacoes vm={transacoesSinteticas({ alertaDivergencia: undefined })} />,
    );
    expect(html).not.toContain('role="status"');

    const comAlerta = renderToStaticMarkup(
      <TelaTransacoes
        vm={transacoesSinteticas({
          alertaDivergencia: {
            mensagem: 'Divergência sintética.',
            rotuloAcao: 'Filtrar conta sintética',
            hrefAcao: hrefTransacoes({ conta: 'conta-sint' }),
          },
        })}
      />,
    );
    expect(comAlerta).toContain('role="status"');
    expect(comAlerta).toContain('Filtrar conta sintética');
  });
});
