import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { revalidatePath } from 'next/cache';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import { descartarLinhasAcao } from '../../src/app/(app)/importar/revisar/acoes';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import {
  dataExiste,
  executarAcao,
  idsParaDescartar,
} from '../../src/components/importar/revisao-acoes';
import { obterFonte } from '../../src/composicao/fonte';
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import { PAGINAS, type FonteDeDados, type ResultadoAcao } from '../../src/contrato';
import { extrairLinks, extrairTags, obterAtributo, temAtributo, textoLimpo } from '../ui/html';

// Mesmo recorte do arquivo da rodada 1: só as Server Actions usam fonte e cache falsos.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../src/composicao/fonte', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/composicao/fonte')>();
  return { ...real, obterFonte: vi.fn(real.obterFonte) };
});

const RAIZ = process.cwd();
const ARQUIVOS_ACAO_E_TELA = [
  'src/app/(app)/importar/revisar/acoes.ts',
  'src/components/importar/TelaRevisarPrint.tsx',
  'src/components/importar/FormularioNovaLinha.tsx',
  'src/components/importar/TabelaLinhasExtraidas.tsx',
];

function lerArquivo(relativo: string): string {
  return readFileSync(path.join(RAIZ, relativo), 'utf8');
}

function fonteComDescarte(descartar: unknown): void {
  const fonte = { modo: 'previa', descartarLinhaImportada: descartar } as unknown as FonteDeDados;
  vi.mocked(obterFonte).mockResolvedValueOnce(fonte);
}

function botao(html: string, inicio: string) {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo).startsWith(inicio));
}

const OK: ResultadoAcao = { ok: true };

describe('B9 QA r2: descarte em lote (linhas novas) com falha no servidor', () => {
  it('falha na 2ª de 3: conta 1, revalida, mensagem honesta sem "nada foi gravado"', async () => {
    vi.mocked(revalidatePath).mockClear();
    const descartar = vi
      .fn()
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' });
    fonteComDescarte(descartar);
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/^1 de 3 /);
    expect(r.mensagem).not.toMatch(/nada foi gravado/i);
    expect(revalidatePath).toHaveBeenCalledWith(PAGINAS.revisao);
    expect(descartar).toHaveBeenCalledTimes(2);
  });

  it('exceção do servidor na 2ª de 3: conta 1 e não lança para o cliente', async () => {
    vi.mocked(revalidatePath).mockClear();
    const descartar = vi.fn().mockResolvedValueOnce(OK).mockRejectedValueOnce(new Error('falha X'));
    fonteComDescarte(descartar);
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/^Não foi possível confirmar quantas linhas foram descartadas/);
    expect(revalidatePath).toHaveBeenCalledWith(PAGINAS.revisao);
  });

  it('exceção logo na 1ª linha: não afirma que nenhuma saiu (mensagem de confirmação) e não revalida', async () => {
    vi.mocked(revalidatePath).mockClear();
    fonteComDescarte(vi.fn().mockRejectedValueOnce(new Error('falha X')));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b'] });
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/^Não foi possível confirmar quantas linhas foram descartadas/);
    expect(r.mensagem).not.toMatch(/Nenhuma linha foi descartada/);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('todas OK: mensagem com a contagem, no plural, e revalida', async () => {
    vi.mocked(revalidatePath).mockClear();
    fonteComDescarte(vi.fn().mockResolvedValue(OK));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r).toEqual({ ok: true, mensagem: '3 linhas novas descartadas.' });
    expect(revalidatePath).toHaveBeenCalledWith(PAGINAS.revisao);
  });

  it('uma linha só: mensagem no singular', async () => {
    fonteComDescarte(vi.fn().mockResolvedValue(OK));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a'] });
    expect(r).toEqual({ ok: true, mensagem: '1 linha nova descartada.' });
  });

  // Regressão r2-1 (baixa): a exceção genérica do servidor vira "houve uma falha de conexão",
  // o que pode ser falso (um erro de código não é conexão).
  it('regressão R2-1: exceção que não é de conexão não é descrita como "falha de conexão"', async () => {
    fonteComDescarte(
      vi.fn().mockResolvedValueOnce(OK).mockRejectedValueOnce(new TypeError('x is not a function')),
    );
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b'] });
    expect(r.mensagem).not.toMatch(/conexão/);
  });

  // Regressão r2-2 (cosmética, baixa): a mensagem do contrato já termina em ponto e a ação
  // acrescenta outro, gerando "mudou.. Tente de novo.".
  it('regressão R2-2: a mensagem não tem ponto duplo quando o contrato já põe ponto', async () => {
    fonteComDescarte(
      vi
        .fn()
        .mockResolvedValueOnce(OK)
        .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' }),
    );
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.mensagem).not.toMatch(/\.\./);
  });

  // Regressão r2-4 (gramatical, baixa): "1 de 3" pede o plural ("linhas descartadas"), mas o
  // código usa o singular porque a contagem de removidas é 1.
  it('regressão R2-4: "1 de 3" tem concordância no plural: "1 de 3 linhas descartadas"', async () => {
    fonteComDescarte(
      vi
        .fn()
        .mockResolvedValueOnce(OK)
        .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' }),
    );
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.mensagem).toMatch(/^1 de 3 linhas descartadas/);
  });
});

describe('B9 QA r2: erro de transporte no descarte (lado do cliente)', () => {
  // Regressão R2-3 (média, corrigido em a8c9e0d): a exceção do lado do cliente (a conexão cai com a ação em andamento) cai
  // no ERRO_ACAO, que diz "nada foi gravado". Quem perdeu a resposta não sabe se as linhas
  // saíram; no lote, algumas podem ter saído e a tela não é atualizada.
  it('regressão R2-3: erro de transporte não afirma que nada foi gravado', async () => {
    const r = await executarAcao(() => Promise.reject(new Error('rede caiu')));
    expect(r.ok).toBe(false);
    expect(r.mensagem).not.toMatch(/nada foi gravado/i);
  });
});

describe('B9 QA r2: textos do descarte', () => {
  it('nenhum arquivo de ação ou tela do descarte afirma "nada foi gravado" em código', () => {
    for (const arquivo of ARQUIVOS_ACAO_E_TELA) {
      expect(lerArquivo(arquivo), arquivo).not.toMatch(/nada foi gravado/);
    }
  });

  it('o botão de descarte se chama "Descartar linhas novas" e não "Descartar print"', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confere' }) }),
    );
    expect(botao(html, 'Descartar linhas novas')).toBeDefined();
    expect(html).not.toContain('Descartar print');
  });
});

describe('B9 QA r2: descartar linhas novas desabilitado sem linhas novas', () => {
  it('sem linhas novas: botão desabilitado, ligado a uma explicação', () => {
    const base = obterRevisarPrintPrevia('confere');
    const semNovas = { ...base, totalNovas: 0, linhas: base.linhas.filter((l) => l.duplicada) };
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={semNovas} acoes={acoesVazias()} />);
    const b = botao(html, 'Descartar linhas novas')!;
    expect(temAtributo(b.attrs, 'disabled')).toBe(true);
    const descrito = obterAtributo(b.attrs, 'aria-describedby');
    expect(descrito).not.toBeNull();
    expect(html).toContain(`id="${descrito}"`);
    expect(html).toContain('Não há linhas novas para descartar.');
  });

  it('com linhas novas: botão habilitado (sem ações injetadas, continua desabilitado)', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('confere')} acoes={acoesVazias()} />,
    );
    expect(temAtributo(botao(html, 'Descartar linhas novas')!.attrs, 'disabled')).toBe(false);
    expect(html).not.toContain('Não há linhas novas para descartar.');
  });

  it('idsParaDescartar: conta só as novas (a contagem da tela sai daqui)', () => {
    const linhas = [
      { id: 'a', duplicada: false },
      { id: 'b', duplicada: true },
      { id: 'c', duplicada: false },
    ];
    expect(idsParaDescartar(linhas)).toEqual(['a', 'c']);
  });
});

describe('B9 QA r2: estados e Confirmar (regressão após c2f36ea)', () => {
  it('aguardando e erro: Confirmar desabilitado; confere: habilitado; confirmado: sem Confirmar', async () => {
    for (const codigo of ['aguardando', 'erro']) {
      const html = renderToStaticMarkup(
        await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: codigo }) }),
      );
      expect(temAtributo(botao(html, 'Confirmar 5 lançamentos')!.attrs, 'disabled'), codigo).toBe(
        true,
      );
    }
    const confere = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confere' }) }),
    );
    expect(temAtributo(botao(confere, 'Confirmar 5 lançamentos')!.attrs, 'disabled')).toBe(false);
    const confirmado = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confirmado' }) }),
    );
    expect(botao(confirmado, 'Confirmar')).toBeUndefined();
  });

  it('os links de navegação continuam saindo de paginas.ts', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confirmado' }) }),
    );
    const hrefs = extrairLinks(html).map((l) => l.href);
    expect(hrefs).toContain(PAGINAS.importar);
    expect(hrefs).toContain(PAGINAS.painel);
  });

  it('nenhum arquivo do descarte e da tela escreve caminho interno à mão', () => {
    for (const arquivo of ARQUIVOS_ACAO_E_TELA) {
      const literais = lerArquivo(arquivo).match(/(['"`])\/[a-zA-Z][^'"`]*\1/g) ?? [];
      expect(literais, arquivo).toEqual([]);
    }
  });
});

describe('B9 QA r2: data com ano bissexto e fim de mês (propriedade)', () => {
  // Referência independente: regra gregoriana de bissexto, sem usar Date.
  const diasNoMes = (ano: number, mes: number): number => {
    if (mes === 2) {
      const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
      return bissexto ? 29 : 28;
    }
    return [4, 6, 9, 11].includes(mes) ? 30 : 31;
  };

  it('dataExiste bate com a referência para todo dia de 1900 a 2100', () => {
    for (let ano = 1900; ano <= 2100; ano++) {
      for (let mes = 1; mes <= 12; mes++) {
        for (let dia = 1; dia <= 31; dia++) {
          const texto = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
          expect(dataExiste(texto), texto).toBe(dia <= diasNoMes(ano, mes));
        }
      }
    }
  });

  it('casos de borda: bissexto válido e inválido, fim de mês, mês e dia zero', () => {
    expect(dataExiste('2000-02-29')).toBe(true);
    expect(dataExiste('2028-02-29')).toBe(true);
    expect(dataExiste('1900-02-29')).toBe(false);
    expect(dataExiste('2026-02-29')).toBe(false);
    expect(dataExiste('2026-04-31')).toBe(false);
    expect(dataExiste('2026-12-31')).toBe(true);
    expect(dataExiste('2026-00-10')).toBe(false);
    expect(dataExiste('2026-01-00')).toBe(false);
    expect(dataExiste('2026-1-01')).toBe(false);
    expect(dataExiste('')).toBe(false);
  });
});

describe('B9 QA r2: foco visível', () => {
  it('o CSS global dá contorno a :focus-visible (cobre links e botões sem classe própria)', () => {
    const css = lerArquivo('src/app/globals.css');
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:/);
  });
});

function acoesVazias() {
  const nada = () => Promise.resolve(OK);
  return {
    editarLinha: nada,
    adicionarLinha: nada,
    descartarLinha: nada,
    descartarLinhas: nada,
    confirmar: nada,
  };
}
