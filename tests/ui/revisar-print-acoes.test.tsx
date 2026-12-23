import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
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
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import type { RevisarPrintVM } from '../../src/contrato';
import { botaoComInicio, extrairTags, temAtributo } from './html';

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
    expect(temAtributo(botaoComInicio(html, 'Confirmar 5 lançamentos')!.attrs, 'disabled')).toBe(
      false,
    );
  });

  it('2. saldo divergente (vindo do VM) bloqueia a confirmação e mostra o motivo; destaque de baixa confiança aparece', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'erro' }) }),
    );
    expect(temAtributo(botaoComInicio(html, 'Confirmar 5 lançamentos')!.attrs, 'disabled')).toBe(
      true,
    );
    expect(html).toContain('Corrija a linha em destaque até o saldo conferir.');
    expect(html).toContain('data-destaque="baixa-confianca"');
    expect(html).toContain('O app não teve certeza deste valor. Confira com o print.');
  });

  it('3. depois de confirmar mostra o resumo final, sem botões de ação nem edição', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'confirmado' }) }),
    );
    expect(html).toContain('data-resumo-final');
    expect(html).toContain('lidas · 5 novas · 2 já existentes · 1 corrigida');
    expect(botaoComInicio(html, 'Salvar')).toBeUndefined();
    expect(botaoComInicio(html, 'Descartar')).toBeUndefined();
    expect(html).not.toContain('Adicionar linha que o app não leu');
  });

  it('4. mostra as imagens do VM ao lado das linhas e o aviso de lacuna', () => {
    const vm: RevisarPrintVM = {
      ...obterRevisarPrintPrevia('confere'),
      imagens: [{ href: '/print-1.jpg', alt: 'Print 1 do extrato' }],
      avisoLacuna: 'Faltam lançamentos entre 13 e 15 out.',
    };
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={acoes} />);
    expect(html).toContain('src="/print-1.jpg"');
    expect(html).toContain('alt="Print 1 do extrato"');
    expect(html).toContain('Faltam lançamentos entre 13 e 15 out.');
    expect(html).toContain('data-destaque="lacuna"');
  });

  it('4b. descartar linhas novas: o botão diz o que faz e fica desabilitado, com explicação, sem linhas novas', () => {
    const base = obterRevisarPrintPrevia('confere');
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={base} acoes={acoes} />);
    expect(botaoComInicio(html, 'Descartar linhas novas')).toBeDefined();
    expect(html).not.toContain('Descartar print');

    const semNovas: RevisarPrintVM = {
      ...base,
      totalNovas: 0,
      linhas: base.linhas.filter((l) => l.duplicada),
    };
    const vazio = renderToStaticMarkup(<TelaRevisarPrint vm={semNovas} acoes={acoes} />);
    expect(temAtributo(botaoComInicio(vazio, 'Descartar linhas novas')!.attrs, 'disabled')).toBe(
      true,
    );
    expect(vazio).toContain('Não há linhas novas para descartar.');
  });

  it('4c. tabela: 5 colunas com ações e 4 colunas sem ações; sem resumoFinal não monta texto de totais', () => {
    const vm = obterRevisarPrintPrevia('confere');
    const com = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={acoes} />);
    const sem = renderToStaticMarkup(<TelaRevisarPrint vm={vm} />);
    expect(extrairTags(com, 'th')).toHaveLength(5);
    expect(extrairTags(sem, 'th')).toHaveLength(4);

    const confirmado = renderToStaticMarkup(
      <TelaRevisarPrint
        vm={{ ...obterRevisarPrintPrevia('confirmado'), resumoFinal: undefined }}
      />,
    );
    expect(confirmado).not.toContain('data-resumo-final');
    expect(confirmado).toContain('5 lançamentos confirmados e gravados.');
  });

  it('5. sem ações injetadas a tela é só leitura (nada de botões de edição)', () => {
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={obterRevisarPrintPrevia('erro')} />);
    expect(botaoComInicio(html, 'Salvar')).toBeUndefined();
    expect(temAtributo(botaoComInicio(html, 'Confirmar 5 lançamentos')!.attrs, 'disabled')).toBe(
      true,
    );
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
