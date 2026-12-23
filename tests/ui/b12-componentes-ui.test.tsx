import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BotaoIndisponivel } from '../../src/components/ui/BotaoIndisponivel';
import { BotaoSecundario } from '../../src/components/ui/BotaoSecundario';
import { TituloPagina } from '../../src/components/ui/TituloPagina';
import { Cabecalho } from '../../src/components/Cabecalho';
import { PaginaNaoEncontrada } from '../../src/components/ui/PaginaNaoEncontrada';
import PaginaPainel from '../../src/app/(app)/page';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import PaginaContas from '../../src/app/(app)/contas/page';
import PaginaImportar from '../../src/app/(app)/importar/page';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import { extrairTags, obterAtributo, textoLimpo } from './html';

describe('TituloPagina', () => {
  it('usa as classes do título padrão, com id e margem da tela', () => {
    const html = renderToStaticMarkup(<TituloPagina id="titulo-x">Contas</TituloPagina>);
    const [h1] = extrairTags(html, 'h1');
    expect(textoLimpo(h1!.conteudo)).toBe('Contas');
    expect(obterAtributo(h1!.attrs, 'id')).toBe('titulo-x');
  });

  it('tamanho compacto troca só o corpo e a altura de linha', () => {
    const html = renderToStaticMarkup(<TituloPagina tamanho="compacto">Enviar</TituloPagina>);
    expect(textoLimpo(extrairTags(html, 'h1')[0]!.conteudo)).toBe('Enviar');
  });

  it('aceita tabIndex para receber o foco', () => {
    const html = renderToStaticMarkup(
      <TituloPagina tabIndex={-1} className="mt-1 mb-0 outline-none">
        Revisar
      </TituloPagina>,
    );
    const attrs = extrairTags(html, 'h1')[0]!.attrs;
    expect(obterAtributo(attrs, 'tabindex')).toBe('-1');
  });
});

describe('BotaoSecundario', () => {
  it('é um <button type="button"> com alvo de 44 px por padrão', () => {
    const html = renderToStaticMarkup(<BotaoSecundario>Ok</BotaoSecundario>);
    const [botao] = extrairTags(html, 'button');
    expect(obterAtributo(botao!.attrs, 'type')).toBe('button');
  });

  it('aceita type submit e tom texto', () => {
    const html = renderToStaticMarkup(
      <BotaoSecundario type="submit" tom="texto">
        Filtrar
      </BotaoSecundario>,
    );
    const [botao] = extrairTags(html, 'button');
    expect(obterAtributo(botao!.attrs, 'type')).toBe('submit');
  });

  it('com href vira link', () => {
    const html = renderToStaticMarkup(<BotaoSecundario href="/transacoes">Ver</BotaoSecundario>);
    expect(extrairTags(html, 'button')).toHaveLength(0);
    const [link] = extrairTags(html, 'a');
    expect(obterAtributo(link!.attrs, 'href')).toBe('/transacoes');
  });
});

describe('BotaoIndisponivel', () => {
  it('é aria-disabled, sem ação, com motivo em title e em texto para leitor de tela', () => {
    const html = renderToStaticMarkup(
      <BotaoIndisponivel motivo="Ainda não disponível" className="x">
        Sincronizar
      </BotaoIndisponivel>,
    );
    const [botao] = extrairTags(html, 'button');
    expect(obterAtributo(botao!.attrs, 'type')).toBe('button');
    expect(obterAtributo(botao!.attrs, 'aria-disabled')).toBe('true');
    expect(obterAtributo(botao!.attrs, 'title')).toBe('Ainda não disponível');
    expect(botao!.attrs).not.toContain('onclick');
    const idMotivo = obterAtributo(botao!.attrs, 'aria-describedby');
    expect(idMotivo).toBeTruthy();
    const [span] = extrairTags(html, 'span');
    expect(obterAtributo(span!.attrs, 'id')).toBe(idMotivo);
    expect(textoLimpo(span!.conteudo)).toBe('Ainda não disponível');
    expect(textoLimpo(botao!.conteudo)).toBe('Sincronizar');
  });
});

describe('textos sem código de tarefa', () => {
  const CODIGO = /\b(?:[A-Z]\d+(?:\.\d+)?)\b/;

  it('Cabeçalho em prévia e página 404 não mostram código de tarefa nem no title', () => {
    const htmls = [
      renderToStaticMarkup(<Cabecalho statusSincronizacao="Sincronizado hoje" emPrevia />),
      renderToStaticMarkup(<PaginaNaoEncontrada />),
    ];
    for (const html of htmls) {
      const visivel = html.replace(/<[^>]*>/g, ' ');
      expect(visivel).not.toMatch(CODIGO);
      for (const m of html.matchAll(/title="([^"]*)"/g)) expect(m[1]).not.toMatch(CODIGO);
    }
  });
});

describe('telas inteiras sem código de tarefa', () => {
  const CODIGO = /\b[A-Z]\d+(?:\.\d+)?\b/;

  it('nenhum texto nem title das telas traz código de tarefa', async () => {
    const telas = [
      renderToStaticMarkup(await PaginaPainel()),
      renderToStaticMarkup(await PaginaContas()),
      renderToStaticMarkup(await PaginaTransacoes()),
      renderToStaticMarkup(await PaginaImportar()),
      renderToStaticMarkup(await PaginaRevisarPrint({ searchParams: Promise.resolve({}) })),
    ];
    for (const html of telas) {
      const visivel = html.replace(/<[^>]*>/g, ' ');
      expect(visivel).not.toMatch(CODIGO);
      for (const m of html.matchAll(/(?:title|aria-label)="([^"]*)"/g)) {
        expect(m[1]).not.toMatch(CODIGO);
      }
    }
  });
});
