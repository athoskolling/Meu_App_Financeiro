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
import { extrairClasses, extrairTags, obterAtributo, textoLimpo } from '../ui/html';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const MOTIVO_NOVO = 'Disponível quando a conexão com o banco estiver pronta';

// Classes do main antes da B12, como conjunto (a ordem não importa para o CSS).
const CLASSES_SINCRONIZAR =
  'inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border-[1.5px] border-primaria bg-transparent px-[18px] text-[14px] font-semibold text-primaria';
const CLASSES_FORM_SINCRONIZAR =
  'inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent px-4 text-[14px] font-semibold text-primaria transition-colors hover:bg-superficie-sutil';
const CLASSES_TITULO_PADRAO =
  'm-0 font-titulo text-[34px] font-semibold leading-[1.1] tracking-[-0.02em] text-texto sm:text-[44px]';
const CLASSES_TITULO_ENVIAR =
  'm-0 font-titulo text-[34px] font-semibold leading-[1.08] tracking-[-0.02em] text-texto sm:text-[40px]';
const CLASSES_TITULO_REVISAR =
  'mt-1 mb-0 font-titulo text-[34px] font-semibold leading-[1.1] outline-none tracking-[-0.02em] text-texto sm:text-[44px]';
const CLASSES_TITULO_NAO_ENCONTRADA =
  'mt-2 mb-0 font-titulo text-[34px] font-semibold leading-[1.1] tracking-[-0.02em] text-texto sm:text-[44px]';
const CLASSES_LINK_ANTERIOR =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-texto bg-transparent px-6 text-[14px] font-semibold text-texto no-underline transition-colors hover:bg-superficie-sutil';
const CLASSES_LINK_PROXIMO =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent px-6 text-[14px] font-semibold text-primaria no-underline transition-colors hover:bg-primaria-fundo/40';
const CLASSES_FILTRAR =
  'inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-lg border-[1.5px] border-primaria bg-transparent px-[18px] text-[14px] font-semibold text-primaria transition-colors hover:bg-primaria-fundo/40 sm:w-auto';

function conjunto(classes: string): string[] {
  return classes.split(/\s+/).filter(Boolean).sort();
}

function classesDe(attrs: string): string[] {
  return [...new Set(extrairClasses(attrs))].sort();
}

function primeiraTag(html: string, tag: string) {
  const el = extrairTags(html, tag)[0];
  if (!el) throw new Error(`sem <${tag}> no HTML`);
  return el;
}

function linkComTexto(html: string, texto: string) {
  const el = extrairTags(html, 'a').find((a) => textoLimpo(a.conteudo) === texto);
  if (!el) throw new Error(`sem link "${texto}"`);
  return el;
}

function botaoComTexto(html: string, texto: string) {
  const el = extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo) === texto);
  if (!el) throw new Error(`sem botão "${texto}"`);
  return el;
}

const searchVazio = Promise.resolve({});

describe('B12 QA: mesma aparência (classes do main antes da B12)', () => {
  it('Cabecalho fora da prévia (B7): o botão envia o formulário de sincronizar e não parece indisponível', () => {
    const html = renderToStaticMarkup(<Cabecalho statusSincronizacao="Sincronizado hoje" />);
    const botao = botaoComTexto(html, 'Sincronizar agora');
    // Classes do formulário de Contas, o mesmo botão.
    expect(classesDe(botao.attrs)).toEqual(conjunto(CLASSES_FORM_SINCRONIZAR));
    expect(obterAtributo(botao.attrs, 'type')).toBe('submit');
    expect(extrairTags(html, 'form').some((f) => f.conteudo.includes('Sincronizar agora'))).toBe(
      true,
    );
    expect(obterAtributo(botao.attrs, 'aria-disabled')).toBeNull();
    expect(obterAtributo(botao.attrs, 'title')).toBeNull();
    expect(obterAtributo(botao.attrs, 'aria-describedby')).toBeNull();
  });

  it('Cabecalho em prévia: mesmas classes de antes; só o title (intencional) e a descrição mudam', () => {
    const html = renderToStaticMarkup(
      <Cabecalho statusSincronizacao="Sincronizado hoje" emPrevia={true} />,
    );
    const botao = botaoComTexto(html, 'Sincronizar agora');
    expect(classesDe(botao.attrs)).toEqual(conjunto(CLASSES_SINCRONIZAR));
    expect(obterAtributo(botao.attrs, 'type')).toBe('button');
    expect(obterAtributo(botao.attrs, 'aria-disabled')).toBe('true');
    expect(obterAtributo(botao.attrs, 'title')).toBe(MOTIVO_NOVO);
    expect(html).not.toMatch(/\(E3\)/);
  });

  it('Cabecalho real (AppLayout em prévia): mesma aparência do botão Sincronizar agora', async () => {
    const html = renderToStaticMarkup(await AppLayout({ children: <span>filho</span> }));
    const botao = botaoComTexto(html, 'Sincronizar agora');
    expect(classesDe(botao.attrs)).toEqual(conjunto(CLASSES_SINCRONIZAR));
    expect(obterAtributo(botao.attrs, 'aria-disabled')).toBe('true');
  });

  it('Contas: <h1> com as classes de antes', async () => {
    const html = renderToStaticMarkup(await PaginaContas());
    const h1 = primeiraTag(html, 'h1');
    expect(textoLimpo(h1.conteudo)).toBe('Contas e patrimônio');
    expect(classesDe(h1.attrs)).toEqual(conjunto(CLASSES_TITULO_PADRAO));
  });

  it('Transações: <h1 id="titulo-transacoes"> com as classes de antes e os dois links de mês', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-10' }) }),
    );
    const h1 = primeiraTag(html, 'h1');
    expect(obterAtributo(h1.attrs, 'id')).toBe('titulo-transacoes');
    expect(textoLimpo(h1.conteudo)).toBe('Transações');
    expect(classesDe(h1.attrs)).toEqual(conjunto(CLASSES_TITULO_PADRAO));

    const anterior = linkComTexto(html, 'Ver mês anterior');
    expect(obterAtributo(anterior.attrs, 'href')).toBe('/transacoes?mes=2026-09');
    expect(classesDe(anterior.attrs)).toEqual(conjunto(CLASSES_LINK_ANTERIOR));
  });

  it('Transações: "Próximo mês" (link de contorno primária) com as classes de antes', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-09' }) }),
    );
    const proximo = linkComTexto(html, 'Próximo mês');
    expect(obterAtributo(proximo.attrs, 'href')).toBe('/transacoes?mes=2026-10');
    expect(classesDe(proximo.attrs)).toEqual(conjunto(CLASSES_LINK_PROXIMO));
  });

  it('BarraFiltros: botão "Filtrar" é submit e tem as classes de antes', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-10' }) }),
    );
    const filtrar = botaoComTexto(html, 'Filtrar');
    expect(obterAtributo(filtrar.attrs, 'type')).toBe('submit');
    expect(classesDe(filtrar.attrs)).toEqual(conjunto(CLASSES_FILTRAR));
  });

  it('Revisar: <h1 id="titulo-revisar"> com tabindex -1, outline-none e as classes de antes', async () => {
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ importId: 'erro' }) }),
    );
    const h1 = primeiraTag(html, 'h1');
    expect(obterAtributo(h1.attrs, 'id')).toBe('titulo-revisar');
    expect(obterAtributo(h1.attrs, 'tabindex')).toBe('-1');
    expect(textoLimpo(h1.conteudo)).toBe('Revisar print do Caju');
    expect(classesDe(h1.attrs)).toEqual(conjunto(CLASSES_TITULO_REVISAR));
  });

  it('Enviar print: <h1> compacto (40 px no desktop) com as classes de antes', async () => {
    const html = renderToStaticMarkup(await PaginaImportar());
    const h1 = primeiraTag(html, 'h1');
    expect(textoLimpo(h1.conteudo)).toBe('Enviar print do Caju');
    expect(classesDe(h1.attrs)).toEqual(conjunto(CLASSES_TITULO_ENVIAR));
  });

  it('Página não encontrada (raiz e (app)): <h1> com as classes de antes', () => {
    for (const html of [
      renderToStaticMarkup(<NaoEncontrado />),
      renderToStaticMarkup(<PaginaNaoEncontrada />),
    ]) {
      const h1 = primeiraTag(html, 'h1');
      expect(textoLimpo(h1.conteudo)).toBe('Não encontramos esta página');
      expect(classesDe(h1.attrs)).toEqual(conjunto(CLASSES_TITULO_NAO_ENCONTRADA));
    }
  });

  it('TituloPagina: sem className usa m-0 (como as telas de antes), e o tamanho compacto troca só o tamanho', () => {
    const padrao = renderToStaticMarkup(<TituloPagina>Título</TituloPagina>);
    expect(classesDe(primeiraTag(padrao, 'h1').attrs)).toEqual(conjunto(CLASSES_TITULO_PADRAO));
    const compacto = renderToStaticMarkup(<TituloPagina tamanho="compacto">Título</TituloPagina>);
    expect(classesDe(primeiraTag(compacto, 'h1').attrs)).toEqual(conjunto(CLASSES_TITULO_ENVIAR));
  });

  it('BotaoSecundario: com href vira <a> (sem sublinhado); sem href é <button type="button"> por padrão', () => {
    const link = renderToStaticMarkup(
      <BotaoSecundario href="/transacoes?mes=2026-09" tom="texto">
        Ver
      </BotaoSecundario>,
    );
    expect(primeiraTag(link, 'a').attrs).toMatch(/href="\/transacoes\?mes=2026-09"/);
    expect(classesDe(primeiraTag(link, 'a').attrs)).toContain('no-underline');

    const botao = renderToStaticMarkup(<BotaoSecundario>Ok</BotaoSecundario>);
    expect(obterAtributo(primeiraTag(botao, 'button').attrs, 'type')).toBe('button');
  });
});

describe('B12 QA: BotaoIndisponivel (acessibilidade)', () => {
  it('nome acessível é o texto do botão; aria-disabled="true"; sem disabled; type="button"; sem onClick', () => {
    const html = renderToStaticMarkup(
      <BotaoIndisponivel motivo={MOTIVO_NOVO} className="x">
        Sincronizar agora
      </BotaoIndisponivel>,
    );
    const botao = primeiraTag(html, 'button');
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
    const botao = primeiraTag(html, 'button');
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
    const botao = botaoComTexto(html, 'Sincronizar agora');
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
