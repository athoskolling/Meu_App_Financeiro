import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  ContasPatrimonioVM,
  EnviarPrintVM,
  FonteDeDados,
  ResumoPainelVM,
  ResumoSyncHeader,
  RevisarPrintVM,
  TransacoesVM,
} from '../../src/contrato';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { extrairLinks, extrairTags, obterAtributo, temAtributo, textoLimpo } from './html';

const { mockObterFonte } = vi.hoisted(() => ({
  mockObterFonte: vi.fn<() => Promise<FonteDeDados>>(),
}));

vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: mockObterFonte,
}));

import AppLayout from '../../src/app/(app)/layout';
import PaginaPainel from '../../src/app/(app)/page';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import PaginaContas from '../../src/app/(app)/contas/page';
import PaginaImportar from '../../src/app/(app)/importar/page';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import { TelaTransacoes } from '../../src/components/transacoes/TelaTransacoes';

const EXTENSOES_CODIGO = new Set(['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs']);
const IMPORT_PREVIA =
  /(?:from\s+['"][^'"]*components\/previa[^'"]*['"]|import\s*\(\s*['"][^'"]*components\/previa[^'"]*['"]\s*\)|require\s*\(\s*['"][^'"]*components\/previa[^'"]*['"]\s*\)|import\s+['"][^'"]*components\/previa[^'"]*['"])/;

function listarArquivosCodigo(diretorio: string): string[] {
  const arquivos: string[] = [];
  for (const entrada of readdirSync(diretorio, { withFileTypes: true })) {
    const caminho = path.join(diretorio, entrada.name);
    if (entrada.isDirectory()) {
      arquivos.push(...listarArquivosCodigo(caminho));
    } else if (EXTENSOES_CODIGO.has(path.extname(entrada.name))) {
      arquivos.push(caminho);
    }
  }
  return arquivos;
}

interface FonteFalsaOpcoes {
  modo: 'previa' | 'real';
  cabecalho?: ResumoSyncHeader;
  painel?: ResumoPainelVM;
  transacoes?: TransacoesVM;
  contas?: ContasPatrimonioVM;
  enviarPrint?: EnviarPrintVM;
  revisarPrint?: RevisarPrintVM;
}

function criarFonteFalsa(opcoes: FonteFalsaOpcoes) {
  const cabecalho = vi.fn<FonteDeDados['cabecalho']>(() =>
    Promise.resolve(
      opcoes.cabecalho ?? {
        rotuloStatus:
          opcoes.modo === 'real' ? 'Sincronizado hoje, 09:40' : 'Sincronizado hoje, 06:12',
        emPrevia: opcoes.modo === 'previa',
      },
    ),
  );
  const painel = vi.fn<FonteDeDados['painel']>((mes) =>
    opcoes.painel ? Promise.resolve(opcoes.painel) : fontePrevia.painel(mes),
  );
  const transacoes = vi.fn<FonteDeDados['transacoes']>((filtros) =>
    opcoes.transacoes ? Promise.resolve(opcoes.transacoes) : fontePrevia.transacoes(filtros),
  );
  const contas = vi.fn<FonteDeDados['contas']>(() =>
    opcoes.contas ? Promise.resolve(opcoes.contas) : fontePrevia.contas(),
  );
  const enviarPrint = vi.fn<FonteDeDados['enviarPrint']>(() =>
    opcoes.enviarPrint ? Promise.resolve(opcoes.enviarPrint) : fontePrevia.enviarPrint(),
  );
  const revisarPrint = vi.fn<FonteDeDados['revisarPrint']>((parametros) =>
    opcoes.revisarPrint
      ? Promise.resolve(opcoes.revisarPrint)
      : fontePrevia.revisarPrint(parametros),
  );

  const fonte: FonteDeDados = {
    ...fontePrevia,
    modo: opcoes.modo,
    cabecalho,
    painel,
    transacoes,
    contas,
    enviarPrint,
    revisarPrint,
  };

  return {
    fonte,
    espioes: { cabecalho, painel, transacoes, contas, enviarPrint, revisarPrint },
  };
}

describe('B1: Isolamento estático de src/app/ contra src/components/previa/', () => {
  it('nenhum arquivo em src/app/ importa src/components/previa/', () => {
    const raizApp = path.resolve(process.cwd(), 'src/app');
    const arquivos = listarArquivosCodigo(raizApp);
    const relativos = arquivos.map((a) =>
      path.relative(process.cwd(), a).replaceAll(path.sep, '/'),
    );

    expect(relativos).toContain('src/app/(app)/layout.tsx');
    expect(relativos).toContain('src/app/(app)/page.tsx');
    expect(relativos).toContain('src/app/(app)/transacoes/page.tsx');
    expect(relativos).toContain('src/app/(app)/contas/page.tsx');
    expect(relativos).toContain('src/app/(app)/importar/page.tsx');
    expect(relativos).toContain('src/app/(app)/importar/revisar/page.tsx');

    const violacoes: string[] = [];
    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      if (IMPORT_PREVIA.test(conteudo) || conteudo.includes('components/previa')) {
        violacoes.push(path.relative(process.cwd(), arquivo));
      }
    }

    expect(violacoes).toEqual([]);
  });
});

describe('B1: AppLayout e FaixaPrevia controlados pelo modo da FonteDeDados', () => {
  beforeEach(() => {
    mockObterFonte.mockReset();
  });

  it('oculta FaixaPrevia e usa cabeçalho da fonte quando fonte.modo === "real"', async () => {
    const { fonte, espioes } = criarFonteFalsa({
      modo: 'real',
      cabecalho: { rotuloStatus: 'Sincronizado hoje, 09:40', emPrevia: false },
    });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(
      await AppLayout({ children: <p>Conteúdo interno de teste</p> }),
    );
    const botaoSync = extrairTags(html, 'button').find(
      (b) => textoLimpo(b.conteudo) === 'Sincronizar agora',
    );

    expect(espioes.cabecalho).toHaveBeenCalledTimes(1);
    expect(html).toContain('Sincronizado hoje, 09:40');
    expect(html).toContain('Conteúdo interno de teste');
    expect(html).not.toContain('Prévia visual com dados fictícios');
    expect(extrairTags(html, 'div').some((d) => obterAtributo(d.attrs, 'role') === 'status')).toBe(
      false,
    );
    expect(botaoSync).toBeDefined();
    expect(obterAtributo(botaoSync!.attrs, 'aria-disabled')).toBeNull();
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('exibe FaixaPrevia e marca botão de sincronização como em prévia quando fonte.modo === "previa"', async () => {
    const { fonte, espioes } = criarFonteFalsa({
      modo: 'previa',
      cabecalho: { rotuloStatus: 'Sincronizado hoje, 06:12', emPrevia: true },
    });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(await AppLayout({ children: <p>Conteúdo prévia</p> }));
    const botaoSync = extrairTags(html, 'button').find(
      (b) => textoLimpo(b.conteudo) === 'Sincronizar agora',
    );

    expect(espioes.cabecalho).toHaveBeenCalledTimes(1);
    expect(html).toContain('Sincronizado hoje, 06:12');
    expect(html).toContain('Prévia visual com dados fictícios.');
    expect(extrairTags(html, 'div').some((d) => obterAtributo(d.attrs, 'role') === 'status')).toBe(
      true,
    );
    expect(botaoSync).toBeDefined();
    expect(obterAtributo(botaoSync!.attrs, 'aria-disabled')).toBe('true');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe('B1: Páginas assíncronas delegam à obterFonte() e renderizam links de mês do VM', () => {
  beforeEach(() => {
    mockObterFonte.mockReset();
  });

  it('PaginaPainel repassa ?mes=YYYY-MM válido e renderiza hrefMesAnterior e hrefMesSeguinte como links reais', async () => {
    const base = await fontePrevia.painel();
    const vmCustomizado: ResumoPainelVM = {
      ...base,
      mesTitulo: 'Agosto de 2026',
      podeVoltarMes: true,
      podeAvancarMes: true,
      hrefMesAnterior: '/?mes=2026-07',
      hrefMesSeguinte: '/?mes=2026-09',
    };
    const { fonte, espioes } = criarFonteFalsa({ modo: 'real', painel: vmCustomizado });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(
      await PaginaPainel({ searchParams: Promise.resolve({ mes: '2026-08' }) }),
    );
    const links = extrairTags(html, 'a');
    const linkAnterior = links.find((a) => obterAtributo(a.attrs, 'aria-label') === 'Mês anterior');
    const linkProximo = links.find((a) => obterAtributo(a.attrs, 'aria-label') === 'Próximo mês');

    expect(espioes.painel).toHaveBeenCalledWith('2026-08');
    expect(html).toContain('Agosto de 2026');
    expect(obterAtributo(linkAnterior?.attrs ?? '', 'href')).toBe('/?mes=2026-07');
    expect(obterAtributo(linkProximo?.attrs ?? '', 'href')).toBe('/?mes=2026-09');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it.each([
    { rotulo: 'mês 13', mes: '2026-13' },
    { rotulo: 'mês 00', mes: '2026-00' },
    { rotulo: 'texto solto', mes: 'outubro' },
    { rotulo: 'espaços extras', mes: ' 2026-09 ' },
    { rotulo: 'array', mes: ['2026-09'] },
    { rotulo: 'prototype key', mes: '__proto__' },
    { rotulo: 'XSS', mes: '<script>alert(1)</script>' },
  ])(
    'PaginaPainel descarta ?mes inválido ($rotulo) chamando fonte.painel(undefined)',
    async ({ mes }) => {
      const { fonte, espioes } = criarFonteFalsa({ modo: 'real' });
      mockObterFonte.mockResolvedValue(fonte);

      const html = renderToStaticMarkup(
        await PaginaPainel({ searchParams: Promise.resolve({ mes }) }),
      );

      expect(espioes.painel).toHaveBeenCalledWith(undefined);
      expect(html).not.toContain('<script>');
    },
  );

  it('PaginaTransacoes repassa mes, conta, categoria e q como busca e renderiza links de mês do VM', async () => {
    const base = await fontePrevia.transacoes({});
    const vmCustomizado: TransacoesVM = {
      ...base,
      mesTitulo: 'Agosto de 2026',
      rotuloMesAnterior: 'Carregar lançamentos de julho',
      hrefMesAnterior: '/transacoes?mes=2026-07',
      hrefMesSeguinte: '/transacoes?mes=2026-09',
    };
    const { fonte, espioes } = criarFonteFalsa({ modo: 'real', transacoes: vmCustomizado });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          mes: '2026-08',
          conta: 'Santander',
          categoria: 'Mercado',
          q: 'zaffari',
        }),
      }),
    );
    const links = extrairLinks(html);
    const navMeses = extrairTags(html, 'nav').find(
      (n) => obterAtributo(n.attrs, 'aria-label') === 'Navegação entre meses',
    );

    expect(espioes.transacoes).toHaveBeenCalledWith({
      mes: '2026-08',
      conta: 'Santander',
      categoria: 'Mercado',
      busca: 'zaffari',
    });
    expect(navMeses).toBeDefined();
    expect(links.find((l) => l.texto === 'Carregar lançamentos de julho')?.href).toBe(
      '/transacoes?mes=2026-07',
    );
    expect(links.find((l) => l.texto === 'Próximo mês')?.href).toBe('/transacoes?mes=2026-09');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('TelaTransacoes renderiza botão disabled quando não há hrefMesAnterior mas há rotuloMesAnterior', async () => {
    const base = await fontePrevia.transacoes({});
    const vmSemLinks: TransacoesVM = {
      ...base,
      rotuloMesAnterior: 'Sem meses anteriores',
      hrefMesAnterior: undefined,
      hrefMesSeguinte: undefined,
    };

    const html = renderToStaticMarkup(<TelaTransacoes vm={vmSemLinks} />);
    const botao = extrairTags(html, 'button').find(
      (b) => textoLimpo(b.conteudo) === 'Sem meses anteriores',
    );

    expect(botao).toBeDefined();
    expect(temAtributo(botao!.attrs, 'disabled')).toBe(true);
  });

  it('PaginaContas chama fonte.contas() e renderiza o ViewModel entregue', async () => {
    const base = await fontePrevia.contas();
    const vmCustomizado: ContasPatrimonioVM = {
      ...base,
      patrimonioFormatado: 'R$ 12.345,67',
      resumoConexoes: '1 de 5 conexões do MeuPluggy em uso.',
    };
    const { fonte, espioes } = criarFonteFalsa({ modo: 'real', contas: vmCustomizado });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(await PaginaContas());

    expect(espioes.contas).toHaveBeenCalledTimes(1);
    expect(html).toContain('R$ 12.345,67');
    expect(html).toContain('1 de 5 conexões do MeuPluggy em uso.');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('PaginaImportar chama fonte.enviarPrint() e renderiza o ViewModel entregue', async () => {
    const base = await fontePrevia.enviarPrint();
    const vmCustomizado: EnviarPrintVM = {
      ...base,
      ultimoPrintTexto: 'Último print real: 21 out.',
      rotuloBotao: 'Selecionar print real',
    };
    const { fonte, espioes } = criarFonteFalsa({ modo: 'real', enviarPrint: vmCustomizado });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(await PaginaImportar());

    expect(espioes.enviarPrint).toHaveBeenCalledTimes(1);
    expect(html).toContain('Último print real: 21 out.');
    expect(html).toContain('Selecionar print real');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('PaginaRevisarPrint repassa importId e estado (demo) para fonte.revisarPrint()', async () => {
    const base = await fontePrevia.revisarPrint({ demo: 'confere' });
    const vmCustomizado: RevisarPrintVM = {
      ...base,
      importId: 'imp-99',
      subtitulo: 'Importação imp-99 pronta para conferência.',
      estadosPrevia: undefined,
    };
    const { fonte, espioes } = criarFonteFalsa({ modo: 'real', revisarPrint: vmCustomizado });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({
        searchParams: Promise.resolve({ importId: 'imp-99', estado: 'confere' }),
      }),
    );

    expect(espioes.revisarPrint).toHaveBeenCalledWith({ importId: 'imp-99', demo: 'confere' });
    expect(html).toContain('Importação imp-99 pronta para conferência.');
    expect(html).not.toContain('Prévia dos estados:');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);

    await PaginaRevisarPrint({
      searchParams: Promise.resolve({ importId: '', estado: ['erro'] }),
    });
    expect(espioes.revisarPrint).toHaveBeenLastCalledWith({
      importId: undefined,
      demo: undefined,
    });
  });
});
