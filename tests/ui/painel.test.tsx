import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FonteDeDados } from '../../src/contrato';

// O teste da página usa uma fonte simulada, para provar que a página monta todos os blocos com
// o VM que recebe (e não só que ela abre).
const pagina = vi.hoisted(() => ({ fonte: null as FonteDeDados | null }));
vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: () => Promise.resolve(pagina.fonte!),
}));
import PaginaPainel, { metadata } from '../../src/app/(app)/page';
import { ResumoMes } from '../../src/components/painel/ResumoMes';
import { GraficoGastoDiario } from '../../src/components/painel/GraficoGastoDiario';
import { ListaCategorias } from '../../src/components/painel/ListaCategorias';
import { UltimasMovimentacoes } from '../../src/components/painel/UltimasMovimentacoes';
import { CardContasConferidas } from '../../src/components/painel/CardContasConferidas';
import { hrefContas, hrefPainel, hrefTransacoes } from '../../src/contrato';
import type {
  CategoriaGastoVM,
  ContaConferidaVM,
  DiaGastoVM,
  MovimentacaoRecenteVM,
  PendenciaPainelVM,
  ResumoPainelVM,
} from '../../src/contrato';
import {
  botaoPorAriaLabel,
  extrairLinks,
  extrairTags,
  obterAtributo,
  renderPagina,
  temAtributo,
  textoLimpo,
} from './html';
import { fonteSintetica } from './vm-sinteticos';

// Dados sintéticos: a tela é testada com o que a fonte entrega, não com a prévia.
const DIAS_DO_MES: DiaGastoVM[] = Array.from({ length: 31 }, (_, i) => ({
  dia: i + 1,
  alturaPx: 4 + (i % 5) * 3,
  estado: i + 1 < 14 ? 'passado' : i + 1 === 14 ? 'hoje' : 'futuro',
  rotuloEixo: i + 1 === 14 ? 'hoje' : undefined,
}));

const CATEGORIAS: CategoriaGastoVM[] = [
  { nome: 'Categoria Sintética A', percentualLargura: 60, valorFormatado: 'R$ 600,00' },
  { nome: 'Categoria Sintética B', percentualLargura: 25, valorFormatado: 'R$ 250,00' },
  { nome: 'Categoria Sintética C', percentualLargura: 10, valorFormatado: 'R$ 100,00' },
];

const MOVIMENTACOES: MovimentacaoRecenteVM[] = [
  {
    id: 'm-1',
    dataCurta: '10 out',
    descricao: 'Loja Sintética',
    metadados: 'Cartão · Mercado',
    valorFormatado: '−R$ 80,00',
    tipo: 'despesa',
  },
  {
    id: 'm-2',
    dataCurta: '11 out',
    descricao: 'Para a caixinha Teste',
    metadados: 'Caixinha',
    valorFormatado: 'R$ 0,00',
    tipo: 'fora_dos_gastos',
    badge: 'Guardado, fora dos gastos',
  },
];

const CONTAS_CONFERIDAS: ContaConferidaVM[] = [
  {
    id: 'c-1',
    nome: 'Conta Sintética Um',
    tipo: 'Conta',
    saldoFormatado: 'R$ 1.000,00',
    estadoSelo: 'confere',
    nota: 'Conferido hoje',
  },
  {
    id: 'c-2',
    nome: 'Conta Sintética Dois',
    tipo: 'Cartão',
    saldoFormatado: 'R$ 200,00',
    estadoSelo: 'verificar',
    nota: 'Falta conferir',
  },
];

const PENDENCIAS: PendenciaPainelVM[] = [
  {
    id: 'p-1',
    destaque: 'aviso',
    mensagem: 'Precisa de você: conferir a conta.',
    rotuloLink: 'Conferir',
    href: hrefTransacoes({ conta: 'c-2' }),
  },
];

const RESUMO: ResumoPainelVM = {
  mesTitulo: 'Março de 2026',
  subtitulo: 'Dia 14 de 31. Valores sintéticos.',
  hrefMesAnterior: hrefPainel({ mes: '2026-02' }),
  hrefMesSeguinte: hrefPainel({ mes: '2026-04' }),
  sobrouFormatado: 'R$ 500,00',
  entrouFormatado: '+R$ 3.000,00',
  saiuFormatado: '−R$ 2.500,00',
  notaCaixinhas: 'Caixinhas, R$ 100,00 à parte.',
  hrefCaixinhas: hrefContas(),
  maiorGastoTexto: 'Maior gasto: dia 7, R$ 412,00',
  descricaoGraficoDiario: 'Gasto por dia de março. Dia 7 foi o maior.',
  diasGasto: DIAS_DO_MES,
  categorias: CATEGORIAS,
  ultimasMovimentacoes: MOVIMENTACOES,
  contasConferidas: CONTAS_CONFERIDAS,
  pendencias: PENDENCIAS,
};

describe('T4.3a: Tela Painel e componentes puros', () => {
  it('página: título, um único h1 e os 5 blocos montados com o VM da fonte', async () => {
    expect(metadata.title).toBe('Painel · Meu Financeiro');
    pagina.fonte = fonteSintetica({ painel: () => Promise.resolve(RESUMO) });

    const html = await renderPagina(PaginaPainel());
    const grafico = extrairTags(html, 'div').find((d) => obterAtributo(d.attrs, 'role') === 'img');

    expect(extrairTags(html, 'h1')).toHaveLength(1);
    expect(textoLimpo(extrairTags(html, 'h1')[0]!.conteudo)).toBe(RESUMO.mesTitulo);
    expect(obterAtributo(grafico?.attrs ?? '', 'aria-label')).toBe(RESUMO.descricaoGraficoDiario);
    expect(html).toContain('Categoria Sintética A');
    expect(html).toContain('Últimas movimentações');
    expect(html).toContain('Loja Sintética');
    expect(html).toContain('Contas conferidas');
    expect(html).toContain('Conta Sintética Um');
  });

  it('1. resumo do mês: título, subtítulo, sobrou/entrou/saiu e links de mês e caixinhas', () => {
    const html = renderToStaticMarkup(<ResumoMes vm={RESUMO} />);
    const links = extrairLinks(html);
    const h1 = extrairTags(html, 'h1')[0];

    expect(textoLimpo(h1?.conteudo ?? '')).toBe('Março de 2026');
    expect(html).toContain('Dia 14 de 31. Valores sintéticos.');
    expect(html).toContain('Sobrou até agora');
    expect(html).toContain('R$ 500,00');
    expect(html).toContain('Entrou');
    expect(html).toContain('+R$ 3.000,00');
    expect(html).toContain('Saiu');
    expect(html).toContain('−R$ 2.500,00');
    expect(links.find((l) => l.href === hrefPainel({ mes: '2026-02' }))).toBeDefined();
    expect(links.find((l) => l.href === hrefPainel({ mes: '2026-04' }))).toBeDefined();
    expect(links.find((l) => l.href === '/contas')?.texto).toBe('Ver caixinhas');
  });

  it('2. GraficoGastoDiario: role="img", aria-label do VM e rótulo "hoje" no eixo (barras: t4.3a)', () => {
    const html = renderToStaticMarkup(
      <GraficoGastoDiario
        maiorGastoTexto={RESUMO.maiorGastoTexto}
        descricaoGraficoDiario={RESUMO.descricaoGraficoDiario}
        diasGasto={RESUMO.diasGasto}
      />,
    );
    const divs = extrairTags(html, 'div');
    const grafico = divs.find((d) => obterAtributo(d.attrs, 'role') === 'img');
    const eixo = divs.find((d) => obterAtributo(d.attrs, 'aria-hidden') === 'true');

    expect(html).toContain('Gasto por dia');
    expect(html).toContain('Maior gasto: dia 7, R$ 412,00');
    expect(grafico).toBeDefined();
    expect(obterAtributo(grafico!.attrs, 'aria-label')).toBe(RESUMO.descricaoGraficoDiario);
    expect(eixo).toBeDefined();
    expect(extrairTags(eixo!.conteudo, 'div').map((d) => textoLimpo(d.conteudo))).toContain('hoje');
  });

  it('4. UltimasMovimentacoes mostra as movimentações, o badge e o link "Ver todas" para /transacoes', () => {
    const html = renderToStaticMarkup(
      <UltimasMovimentacoes ultimasMovimentacoes={MOVIMENTACOES} />,
    );
    const linkTodas = extrairLinks(html).find((l) => l.href === '/transacoes');

    expect(html).toContain('Últimas movimentações');
    expect(linkTodas?.texto).toBe('Ver todas');
    expect(html).toContain('Loja Sintética');
    expect(html).toContain('−R$ 80,00');
    expect(html).toContain('Para a caixinha Teste');
    expect(html).toContain('Guardado, fora dos gastos');
  });

  it('4b. o valor de cada movimentação diz o tipo: receita, despesa ou fora dos gastos', () => {
    const tipos = ['receita', 'despesa', 'fora_dos_gastos'] as const;
    const movimentacoes = tipos.map((tipo) => ({
      ...MOVIMENTACOES[0]!,
      id: tipo,
      tipo,
      valorFormatado: `R$ ${tipo}`,
    }));
    const html = renderToStaticMarkup(
      <UltimasMovimentacoes ultimasMovimentacoes={movimentacoes} />,
    );
    const valores = extrairTags(html, 'span').filter((s) => obterAtributo(s.attrs, 'data-estado'));

    expect(
      valores.map((s) => [obterAtributo(s.attrs, 'data-estado'), textoLimpo(s.conteudo)]),
    ).toEqual(tipos.map((tipo) => [tipo, `R$ ${tipo}`]));
  });

  it('5. CardContasConferidas: <aside> rotulado, contas e link de pendência (selos: t4.3a)', () => {
    const html = renderToStaticMarkup(
      <CardContasConferidas contasConferidas={CONTAS_CONFERIDAS} pendencias={PENDENCIAS} />,
    );
    const aside = extrairTags(html, 'aside').find(
      (a) => obterAtributo(a.attrs, 'aria-label') === 'Conferência das contas',
    );
    const links = extrairLinks(html);

    expect(aside).toBeDefined();
    expect(html).toContain('Contas conferidas');
    expect(html).toContain('Conta Sintética Um');
    expect(html).toContain('Precisa de você: conferir a conta.');
    expect(links.find((l) => l.texto === 'Conferir')?.href).toBe(hrefTransacoes({ conta: 'c-2' }));
  });

  it('6. estado vazio (sem categorias, movimentações, contas ou pendências) renderiza sem quebrar', () => {
    const htmlResumo = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...RESUMO,
          hrefMesAnterior: undefined,
          hrefMesSeguinte: undefined,
          notaCaixinhas: '',
        }}
      />,
    );
    const htmlGrafico = renderToStaticMarkup(
      <GraficoGastoDiario
        maiorGastoTexto="Nenhum gasto registrado"
        descricaoGraficoDiario="Nenhum gasto registrado neste mês."
        diasGasto={[]}
      />,
    );
    const htmlCategorias = renderToStaticMarkup(<ListaCategorias categorias={[]} />);
    const htmlMovimentacoes = renderToStaticMarkup(
      <UltimasMovimentacoes ultimasMovimentacoes={[]} />,
    );
    const htmlCard = renderToStaticMarkup(
      <CardContasConferidas contasConferidas={[]} pendencias={[]} />,
    );

    expect(htmlResumo).toContain('Março de 2026');
    expect(htmlGrafico).toContain('role="img"');
    expect(htmlCategorias).toContain('Nenhum gasto registrado neste mês.');
    expect(extrairTags(htmlCategorias, 'ul')).toHaveLength(0);
    expect(htmlMovimentacoes).toContain('Nenhuma movimentação registrada neste mês.');
    expect(extrairTags(htmlMovimentacoes, 'ul')).toHaveLength(0);
    expect(extrairLinks(htmlMovimentacoes).find((l) => l.href === '/transacoes')?.texto).toBe(
      'Ver todas',
    );
    expect(htmlCard).toContain('Nenhuma conta cadastrada.');
    expect(htmlCard).toContain('Tudo em dia por aqui.');
    expect(extrairLinks(htmlCard).find((l) => l.href === hrefContas())?.texto).toBe('Ver contas');
    expect(extrairTags(htmlCard, 'ul')).toHaveLength(0);
  });

  it('7. navegação por mês: sem mês anterior, o botão fica desabilitado; com ele, vira link', () => {
    const semAnterior = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...RESUMO,
          hrefMesAnterior: undefined,
          hrefMesSeguinte: hrefPainel({ mes: '2026-04' }),
        }}
      />,
    );
    const comAnterior = renderToStaticMarkup(<ResumoMes vm={RESUMO} />);

    const botaoAnterior = botaoPorAriaLabel(semAnterior, 'Mês anterior');
    expect(botaoAnterior).toBeDefined();
    expect(temAtributo(botaoAnterior!.attrs, 'disabled')).toBe(true);
    expect(
      extrairLinks(comAnterior).find((l) => l.href === hrefPainel({ mes: '2026-02' })),
    ).toBeDefined();
    expect(botaoPorAriaLabel(comAnterior, 'Mês anterior')).toBeUndefined();
  });
});
