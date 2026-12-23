import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResumoMes } from '../../src/components/painel/ResumoMes';
import { GraficoGastoDiario } from '../../src/components/painel/GraficoGastoDiario';
import { ListaCategorias } from '../../src/components/painel/ListaCategorias';
import { CardContasConferidas } from '../../src/components/painel/CardContasConferidas';
import type { DiaGastoVM, PendenciaPainelVM, ResumoMesVM } from '../../src/contrato';
import { hrefImportar, hrefTransacoes } from '../../src/contrato';
import {
  botaoPorAriaLabel,
  extrairClasses,
  extrairLinks,
  extrairTags,
  obterAtributo,
  temAtributo,
  textoLimpo,
} from '../ui/html';

function criarResumoMes(parcial: Partial<ResumoMesVM> = {}): ResumoMesVM {
  return {
    mesTitulo: 'Outubro de 2026',
    subtitulo: 'Dia 14 de 31.',
    sobrouFormatado: 'R$ 1.325,48',
    entrouFormatado: '+R$ 3.200,00',
    saiuFormatado: '−R$ 1.874,52',
    notaCaixinhas: 'Você guardou R$ 400,00.',
    hrefCaixinhas: '/contas',
    ...parcial,
  };
}

const PENDENCIAS: PendenciaPainelVM[] = [
  {
    id: 'p-aviso',
    destaque: 'aviso',
    mensagem: 'Pendência sintética de aviso.',
    rotuloLink: 'Conferir',
    href: hrefTransacoes({ conta: 'conta-sint' }),
  },
  {
    id: 'p-neutro',
    destaque: 'neutro',
    mensagem: 'Pendência sintética neutra.',
    rotuloLink: 'Enviar print',
    href: hrefImportar(),
  },
];

describe('QA T4.3a: ResumoMes (bordas de navegação e valores)', () => {
  it('aplica aria-label, Link com href quando habilitado e button disabled caso contrário', () => {
    const htmlAmbosDesabilitados = renderToStaticMarkup(<ResumoMes vm={criarResumoMes()} />);
    const btnAnteriorOff = botaoPorAriaLabel(htmlAmbosDesabilitados, 'Mês anterior');
    const btnProximoOff = botaoPorAriaLabel(htmlAmbosDesabilitados, 'Próximo mês');

    expect(btnAnteriorOff).toBeDefined();
    expect(btnProximoOff).toBeDefined();
    expect(temAtributo(btnAnteriorOff!.attrs, 'disabled')).toBe(true);
    expect(temAtributo(btnProximoOff!.attrs, 'disabled')).toBe(true);

    const htmlSemHref = renderToStaticMarkup(<ResumoMes vm={criarResumoMes()} />);
    expect(temAtributo(botaoPorAriaLabel(htmlSemHref, 'Mês anterior')!.attrs, 'disabled')).toBe(
      true,
    );
    expect(temAtributo(botaoPorAriaLabel(htmlSemHref, 'Próximo mês')!.attrs, 'disabled')).toBe(
      true,
    );

    const htmlAmbosHabilitados = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...criarResumoMes(),
          hrefMesAnterior: '/?mes=2026-09',
          hrefMesSeguinte: '/?mes=2026-11',
        }}
      />,
    );
    const linksMes = extrairTags(htmlAmbosHabilitados, 'a');
    const linkAnterior = linksMes.find(
      (a) => obterAtributo(a.attrs, 'aria-label') === 'Mês anterior',
    );
    const linkProximo = linksMes.find(
      (a) => obterAtributo(a.attrs, 'aria-label') === 'Próximo mês',
    );

    expect(linkAnterior).toBeDefined();
    expect(linkProximo).toBeDefined();
    expect(obterAtributo(linkAnterior!.attrs, 'href')).toBe('/?mes=2026-09');
    expect(obterAtributo(linkProximo!.attrs, 'href')).toBe('/?mes=2026-11');
  });

  it('renderiza valores zero e negativos exatamente como vêm no ViewModel e oculta nota de caixinhas quando vazia', () => {
    const html = renderToStaticMarkup(
      <ResumoMes
        vm={criarResumoMes({
          mesTitulo: 'Fevereiro de 2024',
          sobrouFormatado: '−R$ 0,01',
          entrouFormatado: 'R$ 0,00',
          saiuFormatado: '−R$ 0,01',
          notaCaixinhas: '',
        })}
      />,
    );

    expect(html).toContain('Fevereiro de 2024');
    expect(html).toContain('−R$ 0,01');
    expect(html).toContain('R$ 0,00');
    expect(html).not.toContain('Ver caixinhas');
  });
});

describe('QA T4.3a: GraficoGastoDiario (31 barras, tokens e bordas de calendário)', () => {
  // Único arquivo das barras do gráfico (B13). A cor da barra é o único sinal de passado, hoje e
  // futuro: as classes ficam até a tela expor um data-estado (pedido para a Parte B).
  it('renderiza uma barra por dia (31) e a cor de cada estado: 1 hoje, 13 passados e 17 futuros', () => {
    const dias: DiaGastoVM[] = Array.from({ length: 31 }, (_, i) => ({
      dia: i + 1,
      alturaPx: 5,
      estado: i + 1 < 14 ? 'passado' : i + 1 === 14 ? 'hoje' : 'futuro',
    }));
    const html = renderToStaticMarkup(
      <GraficoGastoDiario maiorGastoTexto="x" descricaoGraficoDiario="y" diasGasto={dias} />,
    );
    const barras = extrairTags(html, 'div').filter(
      (d) => obterAtributo(d.attrs, 'data-dia') !== null,
    );
    const comCor = (cor: string) => barras.filter((b) => extrairClasses(b.attrs).includes(cor));

    expect(barras).toHaveLength(31);
    expect(comCor('bg-destaque').map((b) => obterAtributo(b.attrs, 'data-dia'))).toEqual(['14']);
    expect(comCor('bg-primaria')).toHaveLength(13);
    expect(comCor('bg-barra-futuro')).toHaveLength(17);
  });

  it('suporta mês de 29 dias (ano bissexto) e lista vazia sem renderizar eixo', () => {
    const fevBissexto: DiaGastoVM[] = Array.from({ length: 29 }, (_, idx) => ({
      dia: idx + 1,
      alturaPx: idx === 28 ? 42 : 3,
      estado: idx === 28 ? 'hoje' : 'passado',
      rotuloEixo: idx === 28 ? '29' : undefined,
    }));

    const htmlBissexto = renderToStaticMarkup(
      <GraficoGastoDiario
        maiorGastoTexto="Maior gasto: dia 29, R$ 150,00"
        descricaoGraficoDiario="Gasto por dia em fevereiro bissexto."
        diasGasto={fevBissexto}
      />,
    );
    const divsBissexto = extrairTags(htmlBissexto, 'div');
    const barrasBissexto = divsBissexto.filter((d) => obterAtributo(d.attrs, 'data-dia') !== null);
    const eixoBissexto = divsBissexto.find((d) => obterAtributo(d.attrs, 'aria-hidden') === 'true');
    const rotulosEixo = eixoBissexto
      ? extrairTags(eixoBissexto.conteudo, 'div').map((d) => textoLimpo(d.conteudo))
      : [];

    expect(barrasBissexto).toHaveLength(29);
    expect(htmlBissexto).toContain('height:42px');
    expect(rotulosEixo).toContain('29');

    const htmlVazio = renderToStaticMarkup(
      <GraficoGastoDiario
        maiorGastoTexto="Sem gastos"
        descricaoGraficoDiario="Nenhum gasto registrado."
        diasGasto={[]}
      />,
    );
    const divsVazio = extrairTags(htmlVazio, 'div');

    expect(divsVazio.some((d) => obterAtributo(d.attrs, 'role') === 'img')).toBe(true);
    expect(divsVazio.filter((d) => obterAtributo(d.attrs, 'data-dia') !== null)).toHaveLength(0);
    expect(divsVazio.some((d) => obterAtributo(d.attrs, 'aria-hidden') === 'true')).toBe(false);
  });
});

describe('QA T4.3a: ListaCategorias (larguras decimais e zero)', () => {
  it('aplica exatamente os valores formatados e percentuais de largura recebidos (incluindo 0% e decimais)', () => {
    const html = renderToStaticMarkup(
      <ListaCategorias
        categorias={[
          { nome: 'Moradia', percentualLargura: 100, valorFormatado: 'R$ 2.500,00' },
          { nome: 'Centavos', percentualLargura: 0.4, valorFormatado: 'R$ 0,99' },
          { nome: 'Zerada', percentualLargura: 0, valorFormatado: 'R$ 0,00' },
        ]}
      />,
    );

    // Veio de tests/ui/painel (B13): título e uma linha por categoria, com o nome.
    expect(html).toContain('Para onde foi');
    expect(extrairTags(html, 'li')).toHaveLength(3);
    for (const nome of ['Moradia', 'Centavos', 'Zerada']) expect(html).toContain(nome);
    expect(html).toContain('width:100%');
    expect(html).toContain('R$ 2.500,00');
    expect(html).toContain('width:0.4%');
    expect(html).toContain('R$ 0,99');
    expect(html).toContain('width:0%');
    expect(html).toContain('R$ 0,00');
  });
});

describe('QA T4.3a: CardContasConferidas (selos nao_confere/aguardando e pendências)', () => {
  it('cada conta mostra o seu selo e a pendência de aviso se distingue da neutra', () => {
    const html = renderToStaticMarkup(
      <CardContasConferidas
        contasConferidas={[
          {
            id: 'c1',
            nome: 'Santander',
            tipo: 'Conta corrente',
            saldoFormatado: 'R$ 0,00',
            estadoSelo: 'nao_confere',
            nota: 'Diferença',
          },
          {
            id: 'c2',
            nome: 'Caju',
            tipo: 'Benefício',
            saldoFormatado: 'R$ 100,00',
            estadoSelo: 'aguardando',
            nota: 'Aguardando print',
          },
        ]}
        pendencias={PENDENCIAS}
      />,
    );
    const links = extrairLinks(html);

    // Cada conta mostra o selo do seu estado (o selo em si é testado só em design-system).
    const itens = extrairTags(html, 'li');
    const itemDe = (texto: string) => itens.find((li) => textoLimpo(li.conteudo).includes(texto))!;
    expect(textoLimpo(itemDe('Santander').conteudo)).toContain('Não confere');
    expect(textoLimpo(itemDe('Caju').conteudo)).toContain('Aguardando');
    // Classe mantida (B13): o tom é o único sinal de pendência de aviso x neutra (#293 troca por data-*).
    const aviso = extrairClasses(itemDe('Pendência sintética de aviso.').attrs);
    const neutra = extrairClasses(itemDe('Pendência sintética neutra.').attrs);
    expect(aviso).toContain('bg-aviso-fundo');
    expect(neutra).not.toContain('bg-aviso-fundo');
    expect(neutra).toContain('bg-superficie-sutil');
    expect(links.some((l) => l.href === '/transacoes?conta=conta-sint')).toBe(true);
    expect(links.some((l) => l.href === '/importar')).toBe(true);
  });
});
