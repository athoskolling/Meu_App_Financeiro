import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResumoMes } from '../../src/components/painel/ResumoMes';
import { GraficoGastoDiario } from '../../src/components/painel/GraficoGastoDiario';
import { ListaCategorias } from '../../src/components/painel/ListaCategorias';
import { UltimasMovimentacoes } from '../../src/components/painel/UltimasMovimentacoes';
import { CardContasConferidas } from '../../src/components/painel/CardContasConferidas';
import { PAINEL_PREVIA } from '../../src/components/previa/painel';
import type { DiaGastoVM, ResumoMesVM } from '../../src/contrato';
import {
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
    podeVoltarMes: true,
    podeAvancarMes: false,
    sobrouFormatado: 'R$ 1.325,48',
    entrouFormatado: '+R$ 3.200,00',
    saiuFormatado: '−R$ 1.874,52',
    notaCaixinhas: 'Você guardou R$ 400,00.',
    hrefCaixinhas: '/contas',
    ...parcial,
  };
}

function botaoPorAriaLabel(html: string, ariaLabel: string) {
  return extrairTags(html, 'button').find(
    (btn) => obterAtributo(btn.attrs, 'aria-label') === ariaLabel,
  );
}

describe('QA T4.3a: ResumoMes (bordas de navegação e valores)', () => {
  it('aplica aria-label, Link com href quando habilitado e button disabled caso contrário', () => {
    const htmlAmbosDesabilitados = renderToStaticMarkup(
      <ResumoMes vm={criarResumoMes({ podeVoltarMes: false, podeAvancarMes: false })} />,
    );
    const btnAnteriorOff = botaoPorAriaLabel(htmlAmbosDesabilitados, 'Mês anterior');
    const btnProximoOff = botaoPorAriaLabel(htmlAmbosDesabilitados, 'Próximo mês');

    expect(btnAnteriorOff).toBeDefined();
    expect(btnProximoOff).toBeDefined();
    expect(temAtributo(btnAnteriorOff!.attrs, 'disabled')).toBe(true);
    expect(temAtributo(btnProximoOff!.attrs, 'disabled')).toBe(true);

    const htmlSemHref = renderToStaticMarkup(
      <ResumoMes vm={criarResumoMes({ podeVoltarMes: true, podeAvancarMes: true })} />,
    );
    expect(temAtributo(botaoPorAriaLabel(htmlSemHref, 'Mês anterior')!.attrs, 'disabled')).toBe(
      true,
    );
    expect(temAtributo(botaoPorAriaLabel(htmlSemHref, 'Próximo mês')!.attrs, 'disabled')).toBe(
      true,
    );

    const htmlAmbosHabilitados = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...criarResumoMes({ podeVoltarMes: true, podeAvancarMes: true }),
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
  it('renderiza exatamente 31 barras na prévia: 1 bg-destaque (hoje), 13 bg-primaria e 17 bg-barra-futuro', () => {
    const html = renderToStaticMarkup(
      <GraficoGastoDiario
        maiorGastoTexto={PAINEL_PREVIA.maiorGastoTexto}
        descricaoGraficoDiario={PAINEL_PREVIA.descricaoGraficoDiario}
        diasGasto={PAINEL_PREVIA.diasGasto}
      />,
    );
    const barras = extrairTags(html, 'div').filter(
      (d) => obterAtributo(d.attrs, 'data-dia') !== null,
    );

    expect(barras).toHaveLength(31);

    const hoje = barras.filter((b) => extrairClasses(b.attrs).includes('bg-destaque'));
    const passadas = barras.filter((b) => extrairClasses(b.attrs).includes('bg-primaria'));
    const futuras = barras.filter((b) => extrairClasses(b.attrs).includes('bg-barra-futuro'));

    expect(hoje).toHaveLength(1);
    expect(obterAtributo(hoje[0]!.attrs, 'data-dia')).toBe('14');
    expect(passadas).toHaveLength(13);
    expect(futuras).toHaveLength(17);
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

    expect(html).toContain('width:100%');
    expect(html).toContain('R$ 2.500,00');
    expect(html).toContain('width:0.4%');
    expect(html).toContain('R$ 0,99');
    expect(html).toContain('width:0%');
    expect(html).toContain('R$ 0,00');
  });
});

describe('QA T4.3a: UltimasMovimentacoes (cores semânticas exatas por tipo)', () => {
  it('aplica text-confere para receita, text-texto (não text-texto-suave) para despesa e text-texto-suave para fora_dos_gastos', () => {
    const html = renderToStaticMarkup(
      <UltimasMovimentacoes
        ultimasMovimentacoes={[
          {
            id: 'r1',
            dataCurta: '1 out',
            descricao: 'Salário',
            metadados: 'Santander',
            valorFormatado: '+R$ 3.200,00',
            tipo: 'receita',
          },
          {
            id: 'd1',
            dataCurta: '2 out',
            descricao: 'Mercado',
            metadados: 'Nubank cartão',
            valorFormatado: '−R$ 50,00',
            tipo: 'despesa',
          },
          {
            id: 'f1',
            dataCurta: '3 out',
            descricao: 'Caixinha',
            metadados: 'Nubank conta',
            valorFormatado: '−R$ 400,00',
            tipo: 'fora_dos_gastos',
            badge: 'Guardado, fora dos gastos',
          },
        ]}
      />,
    );

    const spans = extrairTags(html, 'span');
    const spanReceita = spans.find((s) => s.conteudo === '+R$ 3.200,00');
    const spanDespesa = spans.find((s) => s.conteudo === '−R$ 50,00');
    const spanFora = spans.find((s) => s.conteudo === '−R$ 400,00');

    expect(spanReceita).toBeDefined();
    expect(spanDespesa).toBeDefined();
    expect(spanFora).toBeDefined();

    expect(extrairClasses(spanReceita!.attrs)).toContain('text-confere');
    expect(extrairClasses(spanDespesa!.attrs)).toContain('text-texto');
    expect(extrairClasses(spanDespesa!.attrs)).not.toContain('text-texto-suave');
    expect(extrairClasses(spanFora!.attrs)).toContain('text-texto-suave');
    expect(extrairClasses(spanFora!.attrs)).not.toContain('text-texto');
    expect(html).toContain('Guardado, fora dos gastos');
  });
});

describe('QA T4.3a: CardContasConferidas (selos nao_confere/aguardando e pendências)', () => {
  it('renderiza selos nao_confere e aguardando e diferencia pendências aviso e neutro', () => {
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
        pendencias={PAINEL_PREVIA.pendencias}
      />,
    );
    const links = extrairLinks(html);

    expect(html).toContain('Não confere');
    expect(html).toContain('Aguardando');
    expect(html).toContain('bg-aviso-fundo');
    expect(html).toContain('text-aviso-texto');
    expect(html).toContain('bg-superficie-sutil');
    expect(links.some((l) => l.href === '/transacoes?conta=Nubank+conta')).toBe(true);
    expect(links.some((l) => l.href === '/importar')).toBe(true);
  });
});
