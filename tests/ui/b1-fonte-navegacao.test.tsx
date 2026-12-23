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
import { extrairLinks, extrairTags, obterAtributo } from './html';

const { mockObterFonte } = vi.hoisted(() => ({
  mockObterFonte: vi.fn<() => Promise<FonteDeDados>>(),
}));

vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: mockObterFonte,
}));

import PaginaPainel from '../../src/app/(app)/page';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import PaginaContas from '../../src/app/(app)/contas/page';
import PaginaImportar from '../../src/app/(app)/importar/page';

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

describe('B1: Páginas assíncronas delegam à obterFonte() e renderizam links de mês do VM', () => {
  beforeEach(() => {
    mockObterFonte.mockReset();
  });

  it('PaginaPainel repassa ?mes=YYYY-MM válido e renderiza hrefMesAnterior e hrefMesSeguinte como links reais', async () => {
    const base = await fontePrevia.painel();
    const vmCustomizado: ResumoPainelVM = {
      ...base,
      mesTitulo: 'Agosto de 2026',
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
  });

  it('PaginaTransacoes repassa mes, conta, categoria e busca e renderiza links de mês do VM', async () => {
    const base = await fontePrevia.transacoes({});
    const vmCustomizado: TransacoesVM = {
      ...base,
      mesTitulo: 'Agosto de 2026',
      hrefMesAnterior: '/transacoes?mes=2026-07',
      hrefMesSeguinte: '/transacoes?mes=2026-09',
    };
    const { fonte, espioes } = criarFonteFalsa({ modo: 'real', transacoes: vmCustomizado });
    mockObterFonte.mockResolvedValue(fonte);

    const html = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({
          mes: '2026-08',
          conta: 'santander',
          categoria: 'cat-mercado',
          busca: 'zaffari',
        }),
      }),
    );
    const links = extrairLinks(html);
    const navMeses = extrairTags(html, 'nav').find(
      (n) => obterAtributo(n.attrs, 'aria-label') === 'Navegação entre meses',
    );

    expect(espioes.transacoes).toHaveBeenCalledWith({
      mes: '2026-08',
      conta: 'santander',
      categoria: 'cat-mercado',
      busca: 'zaffari',
    });
    expect(navMeses).toBeDefined();
    expect(links.find((l) => l.texto === 'Ver mês anterior')?.href).toBe('/transacoes?mes=2026-07');
    expect(links.find((l) => l.texto === 'Próximo mês')?.href).toBe('/transacoes?mes=2026-09');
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
  });
});
