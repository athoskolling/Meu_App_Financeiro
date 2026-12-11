import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { revalidatePath } from 'next/cache';
import { descartarLinhasAcao } from '../../src/app/(app)/importar/revisar/acoes';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import {
  ERRO_ACAO,
  alvoDoFocoDescarte,
  executarAcaoRevisao,
} from '../../src/components/importar/revisao-acoes';
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import { obterFonte } from '../../src/composicao/fonte';
import type { FonteDeDados, RevisarPrintVM } from '../../src/contrato';
import { extrairTags, obterAtributo, temAtributo, textoLimpo } from './html';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../src/composicao/fonte', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/composicao/fonte')>();
  return { ...real, obterFonte: vi.fn(real.obterFonte) };
});

const acoes = {
  editarLinha: vi.fn(),
  adicionarLinha: vi.fn(),
  descartarLinha: vi.fn(),
  descartarLinhas: vi.fn(),
  confirmar: vi.fn(),
};

function botao(html: string, inicio: string) {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo).startsWith(inicio));
}

describe('B16: achados baixos da B9', () => {
  it('1. exceção em descartarLinhasAcao e erro de transporte marcam precisaAtualizar (sem comparar texto)', async () => {
    vi.mocked(revalidatePath).mockClear();
    const descartar = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(new Error('x'));
    vi.mocked(obterFonte).mockResolvedValueOnce({
      modo: 'previa',
      descartarLinhaImportada: descartar,
    } as unknown as FonteDeDados);
    const r = await descartarLinhasAcao({ importId: 'i', linhaIds: ['a', 'b'] });
    expect(r).toMatchObject({ ok: false, precisaAtualizar: true });

    const transporte = await executarAcaoRevisao(() => Promise.reject(new Error('rede')));
    expect(transporte).toEqual({ ok: false, mensagem: ERRO_ACAO, precisaAtualizar: true });

    const comum = await executarAcaoRevisao(() =>
      Promise.resolve({ ok: false as const, mensagem: 'Valor inválido.' }),
    );
    expect(comum).not.toHaveProperty('precisaAtualizar');
  });

  it('2. foco: abrir leva a "Cancelar", fechar volta ao botão de origem, sem mudança não mexe', () => {
    expect(alvoDoFocoDescarte(false, true)).toBe('cancelar');
    expect(alvoDoFocoDescarte(true, false)).toBe('origem');
    expect(alvoDoFocoDescarte(false, false)).toBeNull();
    expect(alvoDoFocoDescarte(true, true)).toBeNull();
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('confere')} acoes={acoes} />,
    );
    expect(html).not.toMatch(/autofocus/i);
    expect(botao(html, 'Descartar linhas novas')).toBeDefined();
  });

  it('3. a quantidade de linhas novas vem de vm.totalNovas, não da contagem das linhas', () => {
    const base = obterRevisarPrintPrevia('confere');
    const comZero: RevisarPrintVM = { ...base, totalNovas: 0 };
    const html0 = renderToStaticMarkup(<TelaRevisarPrint vm={comZero} acoes={acoes} />);
    expect(temAtributo(botao(html0, 'Descartar linhas novas')!.attrs, 'disabled')).toBe(true);
    expect(html0).toContain('Não há linhas novas para descartar.');

    const comSete: RevisarPrintVM = { ...base, totalNovas: 7 };
    const html7 = renderToStaticMarkup(<TelaRevisarPrint vm={comSete} acoes={acoes} />);
    expect(temAtributo(botao(html7, 'Descartar linhas novas')!.attrs, 'disabled')).toBe(false);
    expect(html7).not.toContain('Não há linhas novas para descartar.');
  });

  it('4. a mensagem de bloqueio liga ao Confirmar desabilitado por aria-describedby', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('erro')} acoes={acoes} />,
    );
    const confirmar = botao(html, 'Confirmar 5 lançamentos')!;
    const id = obterAtributo(confirmar.attrs, 'aria-describedby');
    expect(id).toBe('ajuda-confirmar');
    const alvo = new RegExp(`id="${id}"[^>]*>\\s*Corrija a linha em destaque`).test(html);
    expect(alvo).toBe(true);

    const liberado = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('confere')} acoes={acoes} />,
    );
    expect(
      obterAtributo(botao(liberado, 'Confirmar 5 lançamentos')!.attrs, 'aria-describedby'),
    ).toBeNull();
  });
});
