// QA da B12 (issue #205): mesma aparência de antes, componentes novos em src/components/ui/
// e nenhum código de tarefa no texto visível. As classes esperadas estão fixadas aqui (vieram do
// HTML renderizado de origin/main antes da B12), sem depender de outro worktree.
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AppLayout from '../../src/app/(app)/layout';
import PaginaContas from '../../src/app/(app)/contas/page';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import PaginaImportar from '../../src/app/(app)/importar/page';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import NaoEncontrado from '../../src/app/not-found';
import { Cabecalho } from '../../src/components/Cabecalho';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { BotaoIndisponivel } from '../../src/components/ui/BotaoIndisponivel';
import { BotaoSecundario } from '../../src/components/ui/BotaoSecundario';
import { PaginaNaoEncontrada } from '../../src/components/ui/PaginaNaoEncontrada';
import { TituloPagina } from '../../src/components/ui/TituloPagina';
import {
  botaoPorTexto,
  extrairClasses,
  extrairTags,
  linkPorTexto,
  obterAtributo,
  textoLimpo,
} from '../ui/html';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const MOTIVO_NOVO = 'Disponível quando a conexão com o banco estiver pronta';

// B13: as listas de classes saíram (a aparência não é testada por classe). Fica só o alvo de
// toque de 44 px dos botões e links, porque a classe é o único sinal do tamanho (pedido de
// data-* para a Parte B).
const ALVO_44 = 'min-h-[44px]';

const searchVazio = Promise.resolve({});

describe('B12 QA: semântica e alvo de toque (sem listas de classes, B13)', () => {
  it('Cabecalho fora da prévia (B7): o botão envia o formulário de sincronizar e não parece indisponível', () => {
    const html = renderToStaticMarkup(<Cabecalho statusSincronizacao="Sincronizado hoje" />);
    const botao = botaoPorTexto(html, 'Sincronizar agora')!;
    // Classes do formulário de Contas, o mesmo botão.
    expect(extrairClasses(botao.attrs)).toContain(ALVO_44);
    expect(obterAtributo(botao.attrs, 'type')).toBe('submit');
    expect(extrairTags(html, 'form').some((f) => f.conteudo.includes('Sincronizar agora'))).toBe(
      true,
    );
    expect(obterAtributo(botao.attrs, 'aria-disabled')).toBeNull();
    expect(obterAtributo(botao.attrs, 'title')).toBeNull();
    expect(obterAtributo(botao.attrs, 'aria-describedby')).toBeNull();
  });

  it('Cabecalho em prévia: botão indisponível (aria-disabled e title), com alvo de 44 px', () => {
    const html = renderToStaticMarkup(
      <Cabecalho statusSincronizacao="Sincronizado hoje" emPrevia={true} />,
    );
    const botao = botaoPorTexto(html, 'Sincronizar agora')!;
    expect(extrairClasses(botao.attrs)).toContain(ALVO_44);
    expect(obterAtributo(botao.attrs, 'type')).toBe('button');
    expect(obterAtributo(botao.attrs, 'aria-disabled')).toBe('true');
    expect(obterAtributo(botao.attrs, 'title')).toBe(MOTIVO_NOVO);
    expect(html).not.toMatch(/\(E3\)/);
  });

  it('Cabecalho real (AppLayout em prévia): botão Sincronizar agora indisponível, com alvo de 44 px', async () => {
    const html = renderToStaticMarkup(await AppLayout({ children: <span>filho</span> }));
    const botao = botaoPorTexto(html, 'Sincronizar agora')!;
    expect(extrairClasses(botao.attrs)).toContain(ALVO_44);
    expect(obterAtributo(botao.attrs, 'aria-disabled')).toBe('true');
  });

  it('Contas: <h1> com o título da página', async () => {
    const html = renderToStaticMarkup(await PaginaContas());
    const h1 = extrairTags(html, 'h1')[0]!;
    expect(textoLimpo(h1.conteudo)).toBe('Contas e patrimônio');
  });

  it('Transações: <h1 id="titulo-transacoes"> e o link do mês anterior com alvo de 44 px', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-10' }) }),
    );
    const h1 = extrairTags(html, 'h1')[0]!;
    expect(obterAtributo(h1.attrs, 'id')).toBe('titulo-transacoes');
    expect(textoLimpo(h1.conteudo)).toBe('Transações');

    const anterior = linkPorTexto(html, 'Ver mês anterior')!;
    expect(obterAtributo(anterior.attrs, 'href')).toBe('/transacoes?mes=2026-09');
    expect(extrairClasses(anterior.attrs)).toContain(ALVO_44);
  });

  it('Transações: "Próximo mês" leva ao mês seguinte, com alvo de 44 px', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-09' }) }),
    );
    const proximo = linkPorTexto(html, 'Próximo mês')!;
    expect(obterAtributo(proximo.attrs, 'href')).toBe('/transacoes?mes=2026-10');
    expect(extrairClasses(proximo.attrs)).toContain(ALVO_44);
  });

  it('BarraFiltros: botão "Filtrar" é submit, com alvo de 44 px', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-10' }) }),
    );
    const filtrar = botaoPorTexto(html, 'Filtrar')!;
    expect(obterAtributo(filtrar.attrs, 'type')).toBe('submit');
    expect(extrairClasses(filtrar.attrs)).toContain(ALVO_44);
  });

  it('Revisar: <h1 id="titulo-revisar"> com tabindex -1 (alvo de foco programático)', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'erro' }) }),
    );
    const h1 = extrairTags(html, 'h1')[0]!;
    expect(obterAtributo(h1.attrs, 'id')).toBe('titulo-revisar');
    expect(obterAtributo(h1.attrs, 'tabindex')).toBe('-1');
    expect(textoLimpo(h1.conteudo)).toBe('Revisar print do Caju');
  });

  it('Enviar print: <h1> com o título da página', async () => {
    const html = renderToStaticMarkup(await PaginaImportar());
    const h1 = extrairTags(html, 'h1')[0]!;
    expect(textoLimpo(h1.conteudo)).toBe('Enviar print do Caju');
  });

  it('Página não encontrada (raiz e (app)): <h1> com o título', () => {
    for (const html of [
      renderToStaticMarkup(<NaoEncontrado />),
      renderToStaticMarkup(<PaginaNaoEncontrada />),
    ]) {
      const h1 = extrairTags(html, 'h1')[0]!;
      expect(textoLimpo(h1.conteudo)).toBe('Não encontramos esta página');
    }
  });

  it('TituloPagina: padrão e compacto renderizam um único <h1> com o texto recebido', () => {
    const padrao = renderToStaticMarkup(<TituloPagina>Título</TituloPagina>);
    const compacto = renderToStaticMarkup(<TituloPagina tamanho="compacto">Título</TituloPagina>);
    for (const html of [padrao, compacto]) {
      expect(extrairTags(html, 'h1')).toHaveLength(1);
      expect(textoLimpo(extrairTags(html, 'h1')[0]!.conteudo)).toBe('Título');
    }
  });

  it('BotaoSecundario: com href vira <a>; sem href é <button type="button"> por padrão', () => {
    const link = renderToStaticMarkup(
      <BotaoSecundario href="/transacoes?mes=2026-09" tom="texto">
        Ver
      </BotaoSecundario>,
    );
    expect(extrairTags(link, 'a')[0]!.attrs).toMatch(/href="\/transacoes\?mes=2026-09"/);

    const botao = renderToStaticMarkup(<BotaoSecundario>Ok</BotaoSecundario>);
    expect(obterAtributo(extrairTags(botao, 'button')[0]!.attrs, 'type')).toBe('button');
  });
});

describe('B12 QA: BotaoIndisponivel (acessibilidade)', () => {
  it('nome acessível é o texto do botão; aria-disabled="true"; sem disabled; type="button"; sem onClick', () => {
    const html = renderToStaticMarkup(
      <BotaoIndisponivel motivo={MOTIVO_NOVO} className="x">
        Sincronizar agora
      </BotaoIndisponivel>,
    );
    const botao = extrairTags(html, 'button')[0]!;
    expect(textoLimpo(botao.conteudo)).toBe('Sincronizar agora');
    expect(obterAtributo(botao.attrs, 'aria-disabled')).toBe('true');
    expect(obterAtributo(botao.attrs, 'type')).toBe('button');
    expect(obterAtributo(botao.attrs, 'aria-label')).toBeNull();
    expect(/\sdisabled(\s|=|>)/.test(botao.attrs)).toBe(false);
    expect(html).not.toMatch(/onclick/i);
    expect(html).not.toMatch(/type="submit"/);
  });

  it('aria-describedby aponta para exatamente um elemento com o id, com o motivo como texto', () => {
    const html = renderToStaticMarkup(
      <BotaoIndisponivel motivo={MOTIVO_NOVO}>Sincronizar agora</BotaoIndisponivel>,
    );
    const botao = extrairTags(html, 'button')[0]!;
    const idDescricao = obterAtributo(botao.attrs, 'aria-describedby');
    expect(idDescricao).toBeTruthy();
    expect(html.split(`id="${idDescricao}"`).length - 1).toBe(1);
    const span = extrairTags(html, 'span').find(
      (s) => obterAtributo(s.attrs, 'id') === idDescricao,
    );
    expect(span).toBeDefined();
    expect(textoLimpo(span!.conteudo)).toBe(MOTIVO_NOVO);
    expect(obterAtributo(botao.attrs, 'title')).toBe(MOTIVO_NOVO);
  });

  it('dois botões indisponíveis na mesma página têm ids distintos e cada um descreve o seu', () => {
    const html = renderToStaticMarkup(
      <div>
        <BotaoIndisponivel motivo="Motivo A">Um</BotaoIndisponivel>
        <BotaoIndisponivel motivo="Motivo B">Dois</BotaoIndisponivel>
      </div>,
    );
    const [b1, b2] = extrairTags(html, 'button');
    const id1 = obterAtributo(b1!.attrs, 'aria-describedby');
    const id2 = obterAtributo(b2!.attrs, 'aria-describedby');
    expect(id1).toBeTruthy();
    expect(id2).toBeTruthy();
    expect(id1).not.toBe(id2);
    const textoDe = (id: string | null) =>
      textoLimpo(
        extrairTags(html, 'span').find((s) => obterAtributo(s.attrs, 'id') === id)!.conteudo,
      );
    expect(textoDe(id1)).toBe('Motivo A');
    expect(textoDe(id2)).toBe('Motivo B');
  });

  it('o Cabecalho em prévia gera um id de descrição único na página inteira', async () => {
    const html = renderToStaticMarkup(await AppLayout({ children: <span>filho</span> }));
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const duplicados = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(duplicados).toEqual([]);
    const botao = botaoPorTexto(html, 'Sincronizar agora')!;
    const idDescricao = obterAtributo(botao.attrs, 'aria-describedby');
    expect(idDescricao).toBeTruthy();
    expect(ids.filter((id) => id === idDescricao)).toHaveLength(1);
  });
});

describe('B12 QA: nenhum código de tarefa no texto visível', () => {
  it.each([
    [
      'Cabecalho em prévia',
      () => renderToStaticMarkup(<Cabecalho statusSincronizacao="x" emPrevia />),
    ],
    ['Contas', async () => renderToStaticMarkup(await PaginaContas())],
    [
      'Transações',
      async () => renderToStaticMarkup(await PaginaTransacoes({ searchParams: searchVazio })),
    ],
    ['Enviar print', async () => renderToStaticMarkup(await PaginaImportar())],
    [
      'Revisar print (erro)',
      async () =>
        renderToStaticMarkup(
          await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'erro' }) }),
        ),
    ],
    ['Não encontrada', () => renderToStaticMarkup(<NaoEncontrado />)],
    ['Prévia (fonte)', async () => renderToStaticMarkup(await AppLayout({ children: <span /> }))],
  ])('%s não exibe código tipo (E3), (T6.1) etc.', async (_nome, render) => {
    const html = await render();
    expect(html).not.toMatch(/\((?:[A-Z]\d+(?:\.\d+)?)\)/);
    expect(html).not.toMatch(/\b(?:E3|E4|T6\.1)\b/);
  });

  it('a fonte de prévia não traz código de tarefa no cabeçalho', async () => {
    const cab = await fontePrevia.cabecalho();
    expect(cab.rotuloStatus ?? '').not.toMatch(/\((?:[A-Z]\d+(?:\.\d+)?)\)/);
  });
});
