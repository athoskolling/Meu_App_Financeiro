import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  FonteDeDados,
  ResumoMesVM,
  ResumoPainelVM,
  ResumoSyncHeader,
  RevisarPrintVM,
  TransacoesVM,
} from '../../src/contrato';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import {
  extrairClasses,
  extrairLinks,
  extrairTags,
  obterAtributo,
  temAtributo,
  textoLimpo,
} from '../ui/html';

const { mockObterFonte } = vi.hoisted(() => ({
  mockObterFonte: vi.fn<() => Promise<FonteDeDados>>(),
}));

vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: mockObterFonte,
}));

import AppLayout, { dynamic as appLayoutDynamic } from '../../src/app/(app)/layout';
import PaginaPainel from '../../src/app/(app)/page';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import PaginaContas from '../../src/app/(app)/contas/page';
import PaginaImportar from '../../src/app/(app)/importar/page';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import { lerIdParametro, lerMesParametro, lerTextoParametro } from '../../src/app/(app)/parametros';
import { ResumoMes } from '../../src/components/painel/ResumoMes';
import { TelaTransacoes } from '../../src/components/transacoes/TelaTransacoes';

const EXTENSOES_CODIGO = new Set(['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs']);
const REFERENCIA_PREVIA =
  /(?:from\s+['"][^'"]*previa[^'"]*['"]|import\s*\(\s*['"][^'"]*previa[^'"]*['"]\s*\)|require\s*\(\s*['"][^'"]*previa[^'"]*['"]\s*\)|import\s+['"][^'"]*previa[^'"]*['"])/;
const HEX_SOLTO = /#[0-9a-fA-F]{3,8}\b/;

function listarArquivos(diretorio: string, ignorarPasta?: string): string[] {
  const arquivos: string[] = [];
  for (const entrada of readdirSync(diretorio, { withFileTypes: true })) {
    const caminho = path.join(diretorio, entrada.name);
    if (entrada.isDirectory()) {
      if (ignorarPasta && entrada.name === ignorarPasta) continue;
      arquivos.push(...listarArquivos(caminho, ignorarPasta));
    } else if (EXTENSOES_CODIGO.has(path.extname(entrada.name))) {
      arquivos.push(caminho);
    }
  }
  return arquivos;
}

function criarFonteFalsa(
  modo: 'previa' | 'real',
  sobrescritas: {
    cabecalho?: ResumoSyncHeader;
    painel?: ResumoPainelVM;
    transacoes?: TransacoesVM;
    revisarPrint?: RevisarPrintVM;
  } = {},
) {
  const cabecalho = vi.fn<FonteDeDados['cabecalho']>(() =>
    Promise.resolve(
      sobrescritas.cabecalho ?? {
        rotuloStatus: modo === 'real' ? 'Sincronizado há 2 min' : 'Sincronizado hoje, 06:12',
        emPrevia: modo === 'previa',
      },
    ),
  );
  const painel = vi.fn<FonteDeDados['painel']>((mes) =>
    sobrescritas.painel ? Promise.resolve(sobrescritas.painel) : fontePrevia.painel(mes),
  );
  const transacoes = vi.fn<FonteDeDados['transacoes']>((filtros) =>
    sobrescritas.transacoes
      ? Promise.resolve(sobrescritas.transacoes)
      : fontePrevia.transacoes(filtros),
  );
  const contas = vi.fn<FonteDeDados['contas']>(() => fontePrevia.contas());
  const enviarPrint = vi.fn<FonteDeDados['enviarPrint']>(() => fontePrevia.enviarPrint());
  const revisarPrint = vi.fn<FonteDeDados['revisarPrint']>((params) =>
    sobrescritas.revisarPrint
      ? Promise.resolve(sobrescritas.revisarPrint)
      : fontePrevia.revisarPrint(params),
  );

  const fonte: FonteDeDados = {
    ...fontePrevia,
    modo,
    cabecalho,
    painel,
    transacoes,
    contas,
    enviarPrint,
    revisarPrint,
  };

  return { fonte, espioes: { cabecalho, painel, transacoes, contas, enviarPrint, revisarPrint } };
}

function criarResumoMes(parcial: Partial<ResumoMesVM> = {}): ResumoMesVM {
  return {
    mesTitulo: 'Outubro de 2026',
    subtitulo: 'Dia 14 de 31.',
    podeVoltarMes: true,
    podeAvancarMes: false,
    sobrouFormatado: 'R$ 1.325,48',
    entrouFormatado: '+R$ 3.200,00',
    saiuFormatado: '−R$ 1.874,52',
    notaCaixinhas: '',
    hrefCaixinhas: '/contas',
    ...parcial,
  };
}

describe('QA B1: Isolamento estático (direto e indireto) e invariantes visuais', () => {
  it('nenhum arquivo em src/app/ ou em src/components/ (fora de previa/) importa ou reexporta previa/', () => {
    const arquivosApp = listarArquivos(path.resolve(process.cwd(), 'src/app'));
    const arquivosComponentes = listarArquivos(
      path.resolve(process.cwd(), 'src/components'),
      'previa',
    );

    const violacoes: string[] = [];
    for (const arquivo of [...arquivosApp, ...arquivosComponentes]) {
      const conteudo = readFileSync(arquivo, 'utf8');
      if (REFERENCIA_PREVIA.test(conteudo) || conteudo.includes('components/previa')) {
        violacoes.push(path.relative(process.cwd(), arquivo));
      }
    }

    expect(arquivosApp.length).toBeGreaterThanOrEqual(8);
    expect(arquivosComponentes.length).toBeGreaterThan(0);
    expect(violacoes).toEqual([]);
  });

  it('AppLayout exporta dynamic = "force-dynamic" para respeitar FONTE_DADOS em runtime', () => {
    expect(appLayoutDynamic).toBe('force-dynamic');
  });

  it('zero cores hexadecimais soltas nos arquivos TS/TSX de src/app/ e src/components/', () => {
    const arquivos = [
      ...listarArquivos(path.resolve(process.cwd(), 'src/app')),
      ...listarArquivos(path.resolve(process.cwd(), 'src/components')),
    ];

    const violacoes: string[] = [];
    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      if (HEX_SOLTO.test(conteudo)) {
        violacoes.push(path.relative(process.cwd(), arquivo));
      }
    }

    expect(violacoes).toEqual([]);
  });
});

describe('QA B1: AppLayout, Cabecalho e FaixaPrevia em bordas de modo real vs previa', () => {
  beforeEach(() => {
    mockObterFonte.mockReset();
  });

  it('no modo real com emPrevia=false ou omitido, oculta FaixaPrevia e habilita botão Sincronizar agora', async () => {
    for (const cabecalho of [
      { rotuloStatus: 'Sincronizado há 2 min', emPrevia: false },
      { rotuloStatus: 'Sincronizado hoje, 10:15' },
    ]) {
      const { fonte } = criarFonteFalsa('real', { cabecalho });
      mockObterFonte.mockResolvedValue(fonte);

      const html = renderToStaticMarkup(await AppLayout({ children: <div>Ok</div> }));
      const botaoSync = extrairTags(html, 'button').find(
        (b) => textoLimpo(b.conteudo) === 'Sincronizar agora',
      );

      expect(html).toContain(cabecalho.rotuloStatus);
      expect(html).not.toContain('Prévia visual com dados fictícios');
      expect(
        extrairTags(html, 'div').some((d) => obterAtributo(d.attrs, 'role') === 'status'),
      ).toBe(false);
      expect(botaoSync).toBeDefined();
      expect(obterAtributo(botaoSync!.attrs, 'aria-disabled')).toBeNull();
      expect(obterAtributo(botaoSync!.attrs, 'title')).toBeNull();
    }
  });

  it('exibição de FaixaPrevia depende estritamente de fonte.modo === "previa" (independente de cabecalho.emPrevia)', async () => {
    const casoRealIncoerente = criarFonteFalsa('real', {
      cabecalho: { rotuloStatus: 'Sincronizado agora', emPrevia: true },
    });
    mockObterFonte.mockResolvedValueOnce(casoRealIncoerente.fonte);
    const htmlReal = renderToStaticMarkup(await AppLayout({ children: <div>Real</div> }));
    expect(htmlReal).not.toContain('Prévia visual com dados fictícios');

    const casoPreviaSemFlag = criarFonteFalsa('previa', {
      cabecalho: { rotuloStatus: 'Prévia sem flag', emPrevia: false },
    });
    mockObterFonte.mockResolvedValueOnce(casoPreviaSemFlag.fonte);
    const htmlPrevia = renderToStaticMarkup(await AppLayout({ children: <div>Previa</div> }));
    expect(htmlPrevia).toContain('Prévia visual com dados fictícios.');
  });
});

describe('QA B1: Sanitização de parâmetros e proteção contra entradas malformadas/XSS', () => {
  beforeEach(() => {
    mockObterFonte.mockReset();
  });

  it('lerMesParametro aceita limites válidos (01 e 12) e rejeita bordas inválidas, arrays e XSS', () => {
    expect(lerMesParametro('2026-01')).toBe('2026-01');
    expect(lerMesParametro('2026-12')).toBe('2026-12');
    expect(lerMesParametro('2026-09')).toBe('2026-09');

    const invalidos: Array<string | string[] | undefined> = [
      undefined,
      '',
      '   ',
      '2026-00',
      '2026-13',
      '2026-9',
      '26-09',
      '2026-09-01',
      '2026-09\n',
      '2026-09&conta=Caju',
      ['2026-09', '2026-08'],
      ['2026-09'],
      'javascript:alert(1)',
      '"><script>alert(1)</script>',
      '../2026-09',
      '__proto__',
    ];

    for (const valor of invalidos) {
      expect(lerMesParametro(valor)).toBeUndefined();
    }
  });

  it('lerTextoParametro e lerIdParametro descartam arrays e lerIdParametro descarta string vazia', () => {
    expect(lerTextoParametro('uber')).toBe('uber');
    expect(lerTextoParametro('')).toBe('');
    expect(lerTextoParametro(['uber', 'ifood'])).toBeUndefined();
    expect(lerTextoParametro(undefined)).toBeUndefined();

    expect(lerIdParametro('imp-123')).toBe('imp-123');
    expect(lerIdParametro('')).toBeUndefined();
    expect(lerIdParametro(['imp-1', 'imp-2'])).toBeUndefined();
    expect(lerIdParametro(undefined)).toBeUndefined();
  });

  it('PaginaPainel descarta array com múltiplos meses e payloads XSS chamando fonte.painel(undefined)', async () => {
    const casos: Array<string | string[]> = [
      ['2026-09', '2026-08'],
      '2026-00',
      '2026-13',
      'javascript:alert(1)',
      '2026-09"><img src=x onerror=alert(1)>',
    ];

    for (const mes of casos) {
      const { fonte, espioes } = criarFonteFalsa('real');
      mockObterFonte.mockResolvedValue(fonte);

      const html = renderToStaticMarkup(
        await PaginaPainel({ searchParams: Promise.resolve({ mes }) }),
      );

      expect(espioes.painel).toHaveBeenCalledWith(undefined);
      expect(html).not.toContain('javascript:');
      expect(html).not.toContain('onerror=');
    }
  });

  it('PaginaTransacoes descarta mes malformado (sem vazar em input hidden ou Limpar filtros) e descarta arrays em filtros', async () => {
    const base = await fontePrevia.transacoes({ mes: '2026-10', busca: 'inexistente' });
    const { fonte, espioes } = criarFonteFalsa('real', { transacoes: base });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          mes: ['2026-09', '2026-08'],
          conta: ['Santander', 'Caju'],
          categoria: ['Mercado'],
          q: ['zaffari'],
        }),
      }),
    );

    expect(espioes.transacoes).toHaveBeenCalledWith({
      mes: undefined,
      conta: undefined,
      categoria: undefined,
      busca: undefined,
    });
    expect(
      extrairTags(html, 'input').some((input) => obterAtributo(input.attrs, 'name') === 'mes'),
    ).toBe(false);
    expect(extrairLinks(html).find((l) => l.texto === 'Limpar filtros')?.href).toBe('/transacoes');

    const htmlXss = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          mes: 'javascript:alert(1)',
          q: 'inexistente',
        }),
      }),
    );
    expect(espioes.transacoes).toHaveBeenLastCalledWith({
      mes: undefined,
      conta: undefined,
      categoria: undefined,
      busca: 'inexistente',
    });
    expect(htmlXss).not.toContain('javascript:');
    expect(extrairLinks(htmlXss).find((l) => l.texto === 'Limpar filtros')?.href).toBe(
      '/transacoes',
    );
  });

  it('PaginaTransacoes com mes=2026-09 + filtro ativo preserva mes no form e no link Limpar filtros', async () => {
    mockObterFonte.mockResolvedValue(fontePrevia);

    const htmlComResultados = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({ mes: '2026-09', conta: 'Nubank conta' }),
      }),
    );
    const inputMes = extrairTags(htmlComResultados, 'input').find(
      (i) => obterAtributo(i.attrs, 'name') === 'mes',
    );
    expect(obterAtributo(inputMes?.attrs ?? '', 'type')).toBe('hidden');
    expect(obterAtributo(inputMes?.attrs ?? '', 'value')).toBe('2026-09');
    expect(htmlComResultados).toContain('Setembro de 2026');
    expect(htmlComResultados).toContain('Para a caixinha Reserva');
    expect(htmlComResultados).toContain('R$ 0,00');

    const htmlSemResultados = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          mes: '2026-09',
          conta: 'Caju',
          categoria: 'Transporte',
        }),
      }),
    );
    const linkLimpar = extrairLinks(htmlSemResultados).find((l) => l.texto === 'Limpar filtros');
    expect(linkLimpar?.href).toBe('/transacoes?mes=2026-09');
    expect(htmlSemResultados).toContain('Nenhum lançamento com esses filtros.');
  });

  it('PaginaRevisarPrint combina importId + estado e descarta arrays/vazios; chamada sem props usa undefined', async () => {
    const { fonte, espioes } = criarFonteFalsa('real');
    mockObterFonte.mockResolvedValue(fonte);

    await PaginaRevisarPrint({
      searchParams: Promise.resolve({ importId: 'imp-2026-10', estado: 'erro' }),
    });
    expect(espioes.revisarPrint).toHaveBeenLastCalledWith({
      importId: 'imp-2026-10',
      demo: 'erro',
    });

    await PaginaRevisarPrint({
      searchParams: Promise.resolve({
        importId: ['imp-1', 'imp-2'],
        estado: ['confere', 'erro'],
      }),
    });
    expect(espioes.revisarPrint).toHaveBeenLastCalledWith({
      importId: undefined,
      demo: undefined,
    });

    await PaginaRevisarPrint();
    expect(espioes.revisarPrint).toHaveBeenLastCalledWith({
      importId: undefined,
      demo: undefined,
    });
  });

  it('PaginaContas e PaginaImportar consultam obterFonte() em modo real sem depender de previa', async () => {
    const { fonte, espioes } = criarFonteFalsa('real');
    mockObterFonte.mockResolvedValue(fonte);

    await PaginaContas();
    await PaginaImportar();

    expect(espioes.contas).toHaveBeenCalledTimes(1);
    expect(espioes.enviarPrint).toHaveBeenCalledTimes(1);
  });
});

describe('QA B1: Bordas de navegação de mês em ResumoMes e TelaTransacoes', () => {
  it('ResumoMes não renderiza link quando podeVoltarMes/podeAvancarMes é false mesmo com href preenchido', () => {
    const html = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...criarResumoMes({ podeVoltarMes: false, podeAvancarMes: false }),
          hrefMesAnterior: '/?mes=2026-09',
          hrefMesSeguinte: '/?mes=2026-11',
        }}
      />,
    );

    const linksMes = extrairTags(html, 'a').filter((a) => {
      const label = obterAtributo(a.attrs, 'aria-label');
      return label === 'Mês anterior' || label === 'Próximo mês';
    });
    const botoes = extrairTags(html, 'button');

    expect(linksMes).toHaveLength(0);
    expect(botoes).toHaveLength(2);
    expect(botoes.every((b) => temAtributo(b.attrs, 'disabled'))).toBe(true);
  });

  it('ResumoMes não renderiza link quando href é string vazia e mantém alvo tátil 44x44 nos links ativos', () => {
    const htmlVazio = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...criarResumoMes({ podeVoltarMes: true, podeAvancarMes: true }),
          hrefMesAnterior: '',
          hrefMesSeguinte: '',
        }}
      />,
    );
    expect(extrairTags(htmlVazio, 'button')).toHaveLength(2);

    const htmlAtivo = renderToStaticMarkup(
      <ResumoMes
        vm={{
          ...criarResumoMes({ podeVoltarMes: true, podeAvancarMes: true }),
          hrefMesAnterior: '/?mes=2026-09',
          hrefMesSeguinte: '/?mes=2026-11',
        }}
      />,
    );
    const linksMes = extrairTags(htmlAtivo, 'a').filter((a) => {
      const label = obterAtributo(a.attrs, 'aria-label');
      return label === 'Mês anterior' || label === 'Próximo mês';
    });

    expect(linksMes).toHaveLength(2);
    for (const link of linksMes) {
      const classes = extrairClasses(link.attrs);
      expect(classes).toContain('h-[44px]');
      expect(classes).toContain('w-[44px]');
    }
  });

  it('TelaTransacoes omite <nav> quando não há links nem rótulo, e usa fallback "Ver mês anterior" quando rótulo é vazio', async () => {
    const base = await fontePrevia.transacoes({});

    const htmlSemNav = renderToStaticMarkup(
      <TelaTransacoes
        vm={{
          ...base,
          rotuloMesAnterior: '',
          hrefMesAnterior: undefined,
          hrefMesSeguinte: undefined,
        }}
      />,
    );
    expect(extrairTags(htmlSemNav, 'nav')).toHaveLength(0);

    const htmlFallbackRotulo = renderToStaticMarkup(
      <TelaTransacoes
        vm={{
          ...base,
          rotuloMesAnterior: '',
          hrefMesAnterior: '/transacoes?mes=2026-08',
          hrefMesSeguinte: undefined,
        }}
      />,
    );
    const linksFallback = extrairLinks(htmlFallbackRotulo);
    expect(linksFallback.find((l) => l.href === '/transacoes?mes=2026-08')?.texto).toBe(
      'Ver mês anterior',
    );

    const htmlSoProximo = renderToStaticMarkup(
      <TelaTransacoes
        vm={{
          ...base,
          rotuloMesAnterior: '',
          hrefMesAnterior: undefined,
          hrefMesSeguinte: '/transacoes?mes=2026-10',
        }}
      />,
    );
    const navSoProximo = extrairTags(htmlSoProximo, 'nav').find(
      (n) => obterAtributo(n.attrs, 'aria-label') === 'Navegação entre meses',
    );
    expect(navSoProximo).toBeDefined();
    expect(extrairTags(navSoProximo!.conteudo, 'button')).toHaveLength(0);
    expect(extrairLinks(navSoProximo!.conteudo)).toEqual([
      expect.objectContaining({ href: '/transacoes?mes=2026-10', texto: 'Próximo mês' }),
    ]);
  });

  it('fontePrevia entrega setembro completo (30 dias, sem pendências, totais pré-computados) e fallback para mês desconhecido', async () => {
    const painelSet = await fontePrevia.painel('2026-09');
    expect(painelSet.mesTitulo).toBe('Setembro de 2026');
    expect(painelSet.diasGasto).toHaveLength(30);
    expect(painelSet.podeVoltarMes).toBe(false);
    expect(painelSet.podeAvancarMes).toBe(true);
    expect(painelSet.hrefMesAnterior).toBeUndefined();
    expect(painelSet.hrefMesSeguinte).toBe('/?mes=2026-10');
    expect(painelSet.pendencias).toHaveLength(0);

    const painelDesconhecido = await fontePrevia.painel('2025-01');
    expect(painelDesconhecido.mesTitulo).toBe('Outubro de 2026');
    expect(painelDesconhecido.hrefMesAnterior).toBe('/?mes=2026-09');

    const txComboSet = await fontePrevia.transacoes({
      mes: '2026-09',
      conta: 'Santander',
      categoria: 'Assinaturas',
    });
    expect(txComboSet.linhas).toHaveLength(1);
    expect(txComboSet.gastosFiltroTexto).toBe('Prévia (total no servidor)');
    expect(txComboSet.hrefMesAnterior).toBeUndefined();
    expect(txComboSet.hrefMesSeguinte).toBe('/transacoes?mes=2026-10');
  });
});
