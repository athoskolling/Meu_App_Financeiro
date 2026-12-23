import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// A página lê a fonte sintética (2 linhas), não a prévia.
vi.mock('../../src/composicao/fonte', async () => {
  const { fonteSintetica } = await import('./vm-sinteticos');
  return { obterFonte: () => Promise.resolve(fonteSintetica()) };
});

import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import { TelaTransacoes } from '../../src/components/transacoes/TelaTransacoes';
import {
  OPCOES_ALCANCE,
  mensagemDoResultado,
  validarRecategorizacao,
} from '../../src/components/transacoes/acoes-transacao';
import { extrairTags, obterAtributo, textoLimpo } from './html';
import { transacoesSinteticas } from './vm-sinteticos';

describe('B5: ações da tela Transações', () => {
  it('a página mostra, em cada linha, as ações de alterar categoria com os dois alcances', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );
    expect(extrairTags(html, 'details').length).toBeGreaterThanOrEqual(
      transacoesSinteticas().linhas.length,
    );
    expect(html).toContain('Só esta transação');
    expect(html).toContain('Sempre este estabelecimento');
    expect(html).toContain('as outras parecidas do mesmo estabelecimento');
    expect(html).toContain('Salvar categoria');
    expect(html).toContain('aria-live="polite"');
    // A exclusão só aparece no segundo passo, depois do clique: ainda não está na página.
    expect(html).not.toContain('Confirmar exclusão');
    expect(html).toContain('Excluir lançamento');
  });

  it('mantém as 5 colunas da tabela e os rótulos ligados aos campos', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );
    expect(extrairTags(html, 'th')).toHaveLength(5);
    const ids = extrairTags(html, 'select').map((s) => obterAtributo(s.attrs, 'id'));
    const fors = extrairTags(html, 'label').map((l) => obterAtributo(l.attrs, 'for'));
    for (const id of ids) expect(fors).toContain(id);
    const nomes = extrairTags(html, 'legend').map((l) => textoLimpo(l.conteudo));
    expect(nomes).toContain('Onde vale a mudança');
  });

  it('sem ações a tabela fica só de leitura', () => {
    const html = renderToStaticMarkup(<TelaTransacoes vm={transacoesSinteticas()} />);
    expect(html).not.toContain('Salvar categoria');
  });

  it('linha que não pode ser excluída explica por quê', () => {
    const vm = transacoesSinteticas();
    const linhas = vm.linhas.map((l, i) => (i === 0 ? { ...l, podeExcluir: false } : l));
    const acoes = { recategorizar: vi.fn(), excluir: vi.fn() };
    const html = renderToStaticMarkup(<TelaTransacoes vm={{ ...vm, linhas }} acoes={acoes} />);
    expect(html).toContain('não pode ser excluído por aqui');
  });

  it('valida a recategorização antes de chamar a fonte', () => {
    expect(
      validarRecategorizacao({ transacaoId: 't', categoriaId: '', alcance: 'so_esta' }),
    ).toEqual({
      ok: false,
      mensagem: 'Escolha a nova categoria.',
    });
    expect(
      validarRecategorizacao({ transacaoId: 't', categoriaId: 'c', alcance: 'qualquer' }).ok,
    ).toBe(false);
    expect(
      validarRecategorizacao({
        transacaoId: 't',
        categoriaId: 'c',
        categoriaAtualId: 'c',
        alcance: 'so_esta',
      }).ok,
    ).toBe(false);
    expect(
      validarRecategorizacao({
        transacaoId: 't',
        categoriaId: 'c',
        categoriaAtualId: 'c',
        alcance: 'sempre_estabelecimento',
      }),
    ).toEqual({
      ok: true,
      entrada: { transacaoId: 't', categoriaId: 'c', alcance: 'sempre_estabelecimento' },
    });
    expect(OPCOES_ALCANCE.map((o) => o.valor)).toEqual(['so_esta', 'sempre_estabelecimento']);
  });

  it('usa a mensagem da fonte e, sem ela, uma frase padrão', () => {
    expect(mensagemDoResultado({ ok: true }, 'Feito.')).toBe('Feito.');
    expect(mensagemDoResultado({ ok: true, mensagem: 'Pronto.' }, 'Feito.')).toBe('Pronto.');
    expect(mensagemDoResultado({ ok: false, mensagem: 'Tente de novo.' }, 'Feito.')).toBe(
      'Tente de novo.',
    );
  });
});
