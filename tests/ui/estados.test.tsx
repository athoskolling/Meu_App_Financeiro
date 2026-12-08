import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CarregandoApp from '../../src/app/(app)/loading';
import ErroDaApp from '../../src/app/(app)/error';
import NaoEncontradoApp from '../../src/app/(app)/not-found';
import Carregando from '../../src/app/loading';
import Erro from '../../src/app/error';
import NaoEncontrado from '../../src/app/not-found';
import { EstadoCarregando } from '../../src/components/ui/EstadoCarregando';
import { EstadoErro } from '../../src/components/ui/EstadoErro';
import { EstadoVazio } from '../../src/components/ui/EstadoVazio';
import { TabelaTransacoes } from '../../src/components/transacoes/TabelaTransacoes';
import { ListaContas } from '../../src/components/contas/ListaContas';
import { ListaCaixinhas } from '../../src/components/contas/ListaCaixinhas';
import { ListaCategorias } from '../../src/components/painel/ListaCategorias';
import { UltimasMovimentacoes } from '../../src/components/painel/UltimasMovimentacoes';
import { TabelaLinhasExtraidas } from '../../src/components/importar/TabelaLinhasExtraidas';
import { extrairLinks, extrairTags, obterAtributo, textoLimpo } from './html';

function botaoPorTexto(html: string, texto: string) {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo) === texto);
}

describe('B2: estado de carregando', () => {
  it('EstadoCarregando anuncia role="status" com texto útil e esqueleto escondido de leitores', () => {
    const html = renderToStaticMarkup(<EstadoCarregando rotulo="Carregando a tela…" />);
    const status = extrairTags(html, 'p').find((p) => obterAtributo(p.attrs, 'role') === 'status');
    const esqueleto = extrairTags(html, 'div').find(
      (d) => obterAtributo(d.attrs, 'aria-hidden') === 'true',
    );

    expect(status).toBeDefined();
    expect(textoLimpo(status?.conteudo ?? '')).toBe('Carregando a tela…');
    expect(esqueleto).toBeDefined();
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('src/app/(app)/loading.tsx renderiza o estado de carregando', () => {
    const html = renderToStaticMarkup(<CarregandoApp />);
    expect(html).toContain('Carregando a tela…');
    expect(extratoStatus(html)).toBeDefined();
  });

  it('src/app/loading.tsx renderiza o estado de carregando padrão', () => {
    const html = renderToStaticMarkup(<Carregando />);
    expect(html).toContain('Carregando…');
    expect(extratoStatus(html)).toBeDefined();
  });
});

function extratoStatus(html: string) {
  return extrairTags(html, 'p').find((p) => obterAtributo(p.attrs, 'role') === 'status');
}

describe('B2: erro da fonte com mensagem útil', () => {
  it('EstadoErro mostra mensagem em português e botão "Tentar de novo", sem código HTTP nem stack', () => {
    const html = renderToStaticMarkup(<EstadoErro aoTentarDeNovo={() => {}} />);

    expect(html).toContain('Não foi possível carregar esta tela');
    expect(html).toContain('A fonte de dados não respondeu agora.');
    expect(html).toContain('Tente de novo em alguns instantes.');
    expect(botaoPorTexto(html, 'Tentar de novo')).toBeDefined();
    expect(html).not.toContain('Error 500');
    expect(html).not.toContain('500');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('o boundary de (app) não vaza a mensagem técnica do erro', () => {
    const erroTecnico = new Error('SQLSTATE 42P01: relation "transactions" does not exist');
    const props = { reset: vi.fn(), error: erroTecnico };
    const html = renderToStaticMarkup(<ErroDaApp {...props} />);

    expect(html).toContain('Não foi possível carregar esta tela');
    expect(html).toContain('Tentar de novo');
    expect(html).not.toContain('SQLSTATE');
    expect(html).not.toContain('42P01');
    expect(html).not.toContain('transactions');
    expect(html).not.toContain('stack');
  });

  it('o boundary usa retry quando o Next.js 16.3+ entrega essa função', () => {
    const reset = vi.fn();
    const retry = vi.fn();
    const elemento = ErroDaApp({ reset, retry });
    const props = elemento.props as { aoTentarDeNovo: () => void };

    expect(props.aoTentarDeNovo).toBe(retry);
  });

  it('o boundary usa reset quando retry não é entregue', () => {
    const reset = vi.fn();
    const elemento = ErroDaApp({ reset });
    const props = elemento.props as { aoTentarDeNovo: () => void };

    expect(props.aoTentarDeNovo).toBe(reset);
  });

  it('src/app/error.tsx (raiz) usa o mesmo estado de erro', () => {
    const html = renderToStaticMarkup(<Erro reset={() => {}} />);
    expect(html).toContain('Não foi possível carregar esta tela');
    expect(botaoPorTexto(html, 'Tentar de novo')).toBeDefined();
  });
});

describe('B2: página 404', () => {
  it.each([
    { nome: 'raiz', componente: NaoEncontrado },
    { nome: '(app)', componente: NaoEncontradoApp },
  ])('$nome mostra mensagem útil e link para o painel', ({ componente }) => {
    const html = renderToStaticMarkup(componente());
    const linkPainel = extrairLinks(html).find((l) => l.href === '/');

    expect(html).toContain('Não encontramos esta página');
    expect(html).toContain('O endereço pode estar errado');
    expect(linkPainel?.texto).toBe('Ir para o painel');
    expect(html).not.toContain('Error 404');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe('B2: estado vazio de cada lista', () => {
  it('transações vazias mostram mensagem útil e ação "Limpar filtros"', () => {
    const html = renderToStaticMarkup(<TabelaTransacoes linhas={[]} mes="2026-09" />);
    const link = extrairLinks(html).find((l) => l.texto === 'Limpar filtros');

    expect(html).toContain('Nenhum lançamento com esses filtros.');
    expect(html).toContain('Apague a busca ou escolha outra conta ou categoria.');
    expect(link?.href).toBe('/transacoes?mes=2026-09');
    expect(extrairTags(html, 'table')).toHaveLength(0);
  });

  it('contas vazias mostram mensagem útil', () => {
    const html = renderToStaticMarkup(<ListaContas contas={[]} />);
    expect(html).toContain('Nenhuma conta cadastrada.');
    expect(html).toContain('Quando uma conexão bancária for adicionada');
    expect(extrairTags(html, 'ul')).toHaveLength(0);
  });

  it('caixinhas vazias mostram mensagem útil', () => {
    const html = renderToStaticMarkup(<ListaCaixinhas caixinhas={[]} />);
    expect(html).toContain('Nenhuma caixinha cadastrada.');
    expect(html).toContain('quando o banco enviar os investimentos');
    expect(extrairTags(html, 'ul')).toHaveLength(0);
  });

  it('categorias vazias mostram mensagem útil', () => {
    const html = renderToStaticMarkup(<ListaCategorias categorias={[]} />);
    expect(html).toContain('Nenhum gasto registrado neste mês.');
    expect(extrairTags(html, 'ul')).toHaveLength(0);
  });

  it('últimas movimentações vazias mostram mensagem útil e ação para /transacoes', () => {
    const html = renderToStaticMarkup(<UltimasMovimentacoes ultimasMovimentacoes={[]} />);
    const link = extrairLinks(html).find((l) => l.href === '/transacoes');

    expect(html).toContain('Nenhuma movimentação registrada neste mês.');
    expect(link).toBeDefined();
    expect(extrairTags(html, 'ul')).toHaveLength(0);
  });

  it('linhas extraídas do print vazias mostram mensagem útil, ação e nenhuma tabela', () => {
    const html = renderToStaticMarkup(<TabelaLinhasExtraidas linhas={[]} />);
    const link = extrairLinks(html).find((l) => l.texto === 'Enviar outro print');

    expect(html).toContain('Nenhuma linha foi lida no print.');
    expect(html).toContain('Tente outro print');
    expect(link?.href).toBe('/importar');
    expect(extrairTags(html, 'table')).toHaveLength(0);
  });

  it('EstadoVazio sem ação não renderiza link', () => {
    const html = renderToStaticMarkup(<EstadoVazio titulo="Vazio por aqui." />);
    expect(html).toContain('Vazio por aqui.');
    expect(extrairLinks(html)).toHaveLength(0);
  });
});
