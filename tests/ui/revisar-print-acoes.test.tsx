import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FonteDeDados } from '../../src/contrato';
import type { CenarioRevisao } from './vm-sinteticos';

// A página lê a fonte sintética: o importId escolhe o cenário, sem passar pela prévia.
vi.mock('../../src/composicao/fonte', async () => {
  const { fonteSintetica, revisaoSintetica } = await import('./vm-sinteticos');
  const fonte: FonteDeDados = fonteSintetica({
    revisarPrint: ({ importId }) =>
      Promise.resolve(revisaoSintetica((importId ?? 'aguardando') as CenarioRevisao)),
  });
  return { obterFonte: () => Promise.resolve(fonte) };
});

import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import type { AcoesRevisao } from '../../src/components/importar/TelaRevisarPrint';
import {
  ERRO_ACAO,
  executarAcao,
  idsParaDescartar,
  validarNovaLinha,
  validarValorEditado,
} from '../../src/components/importar/revisao-acoes';
import type { RevisarPrintVM } from '../../src/contrato';
import { botaoComInicio, extrairTags, temAtributo } from './html';
import { REVISAO_SINTETICA, revisaoSintetica } from './vm-sinteticos';

const acoes: AcoesRevisao = {
  editarLinha: vi.fn(),
  adicionarLinha: vi.fn(),
  descartarLinha: vi.fn(),
  descartarLinhas: vi.fn(),
  confirmar: vi.fn(),
};

describe('B9: ações e destaques da tela Revisar', () => {
  it('1. a página liga as ações: salvar, descartar linha, adicionar linha e confirmar aparecem', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confere' }) }),
    );
    expect(botaoComInicio(html, 'Salvar')).toBeDefined();
    expect(botaoComInicio(html, 'Descartar linha')).toBeDefined();
    expect(html).toContain('Adicionar linha que o app não leu');
    expect(
      temAtributo(botaoComInicio(html, REVISAO_SINTETICA.rotuloConfirmar)!.attrs, 'disabled'),
    ).toBe(false);
  });

  it('2. saldo divergente (vindo do VM) bloqueia a confirmação e mostra o motivo; destaque de baixa confiança aparece', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'erro' }) }),
    );
    expect(
      temAtributo(botaoComInicio(html, REVISAO_SINTETICA.rotuloConfirmar)!.attrs, 'disabled'),
    ).toBe(true);
    expect(html).toContain(REVISAO_SINTETICA.mensagemBloqueio);
    expect(html).toContain('data-destaque="baixa-confianca"');
    expect(html).toContain(REVISAO_SINTETICA.motivoDestaque);
  });

  it('3. depois de confirmar mostra o resumo final, sem botões de ação nem edição', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confirmado' }) }),
    );
    expect(html).toContain('data-resumo-final');
    expect(html).toContain(REVISAO_SINTETICA.resumoFinal);
    expect(botaoComInicio(html, 'Salvar')).toBeUndefined();
    expect(botaoComInicio(html, 'Descartar')).toBeUndefined();
    expect(html).not.toContain('Adicionar linha que o app não leu');
  });

  it('4. mostra as imagens do VM ao lado das linhas e o aviso de lacuna', () => {
    const vm: RevisarPrintVM = {
      ...revisaoSintetica('confere'),
      imagens: [{ href: '/print-1.jpg', alt: 'Print 1 do extrato' }],
      avisoLacuna: 'Faltam lançamentos entre 13 e 15 out.',
    };
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={acoes} />);
    expect(html).toContain('src="/print-1.jpg"');
    expect(html).toContain('alt="Print 1 do extrato"');
    expect(html).toContain('Faltam lançamentos entre 13 e 15 out.');
    expect(html).toContain('data-destaque="lacuna"');
  });

  it('4c. tabela: 5 colunas com ações e 4 colunas sem ações; sem resumoFinal não monta texto de totais', () => {
    const vm = revisaoSintetica('confere');
    const com = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={acoes} />);
    const sem = renderToStaticMarkup(<TelaRevisarPrint vm={vm} />);
    expect(extrairTags(com, 'th')).toHaveLength(5);
    expect(extrairTags(sem, 'th')).toHaveLength(4);

    const confirmado = renderToStaticMarkup(
      <TelaRevisarPrint vm={{ ...revisaoSintetica('confirmado'), resumoFinal: undefined }} />,
    );
    expect(confirmado).not.toContain('data-resumo-final');
    expect(confirmado).toContain(REVISAO_SINTETICA.mensagemConfirmado);
  });

  it('5. sem ações injetadas a tela é só leitura (nada de botões de edição)', () => {
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={revisaoSintetica('erro')} />);
    expect(botaoComInicio(html, 'Salvar')).toBeUndefined();
    expect(
      temAtributo(botaoComInicio(html, REVISAO_SINTETICA.rotuloConfirmar)!.attrs, 'disabled'),
    ).toBe(true);
  });

  it('6. lógica pura: validações, descarte só das linhas novas e falha de rede sem lançar', async () => {
    expect(validarNovaLinha({ data: '', descricao: 'x', valor: '1' })).toMatchObject({
      ok: false,
      campo: 'data',
    });
    expect(validarNovaLinha({ data: '2026-10-10', descricao: ' ', valor: '1' })).toMatchObject({
      ok: false,
      campo: 'descricao',
    });
    expect(validarNovaLinha({ data: '2026-10-10', descricao: 'Pão', valor: '' })).toMatchObject({
      ok: false,
      campo: 'valor',
    });
    expect(validarNovaLinha({ data: '2026-10-10', descricao: ' Pão ', valor: ' 12,50 ' })).toEqual({
      ok: true,
      entrada: { data: '2026-10-10', descricao: 'Pão', valor: '12,50' },
    });
    expect(validarNovaLinha({ data: '2026-02-31', descricao: 'P', valor: '1' }).ok).toBe(false);
    expect(validarNovaLinha({ data: '2026-13-01', descricao: 'P', valor: '1' }).ok).toBe(false);
    expect(validarNovaLinha({ data: '2025-02-29', descricao: 'P', valor: '1' }).ok).toBe(false);
    expect(validarNovaLinha({ data: '2024-02-29', descricao: 'P', valor: '1' }).ok).toBe(true);
    expect(validarValorEditado('  ').ok).toBe(false);
    expect(validarValorEditado(' 31,50 ')).toEqual({ ok: true, valor: '31,50' });
    expect(
      idsParaDescartar([
        { id: 'a', duplicada: false },
        { id: 'b', duplicada: true },
      ]),
    ).toEqual(['a']);
    expect(await executarAcao(() => Promise.reject(new Error('x')))).toEqual({
      ok: false,
      mensagem: ERRO_ACAO,
    });
    expect(await executarAcao(() => Promise.resolve({ ok: true }))).toEqual({ ok: true });
  });
});
