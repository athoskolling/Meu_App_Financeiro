import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

export interface TagHtml {
  attrs: string;
  conteudo: string;
  raw: string;
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function textoLimpo(html: string): string {
  return html.replace(/<[^>]*>/g, '').trim();
}

export function extrairTags(html: string, tag: string): TagHtml[] {
  const nome = tag.toLowerCase();
  const nomeEscapado = escaparRegex(nome);
  const resultados: TagHtml[] = [];
  const aberturaRegex = new RegExp(
    `<${nomeEscapado}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)(/?)>`,
    'gi',
  );

  let match: RegExpExecArray | null;
  while ((match = aberturaRegex.exec(html)) !== null) {
    const attrs = match[1] ?? '';
    const autoFechada = match[2] === '/' || VOID_TAGS.has(nome);
    const inicioTag = match.index;
    const fimAbertura = aberturaRegex.lastIndex;

    if (autoFechada) {
      resultados.push({
        attrs,
        conteudo: '',
        raw: match[0],
      });
      continue;
    }

    const marcadorRegex = new RegExp(
      `<(${nomeEscapado})(?=[\\s/>])(?:[^>"']|"[^"]*"|'[^']*')*(/?)>|<\\/${nomeEscapado}\\s*>`,
      'gi',
    );
    marcadorRegex.lastIndex = fimAbertura;

    let profundidade = 1;
    let fimFechamento = -1;
    let inicioFechamento = -1;
    let marcador: RegExpExecArray | null;

    while ((marcador = marcadorRegex.exec(html)) !== null) {
      if (marcador[1]) {
        if (marcador[2] !== '/') {
          profundidade += 1;
        }
      } else {
        profundidade -= 1;
        if (profundidade === 0) {
          inicioFechamento = marcador.index;
          fimFechamento = marcadorRegex.lastIndex;
          break;
        }
      }
    }

    if (fimFechamento !== -1) {
      resultados.push({
        attrs,
        conteudo: html.slice(fimAbertura, inicioFechamento),
        raw: html.slice(inicioTag, fimFechamento),
      });
    }
  }

  return resultados;
}

export function obterAtributo(attrs: string, nome: string): string | null {
  const regex = new RegExp(`(?:^|\\s)${escaparRegex(nome)}="([^"]*)"`, 'i');
  const match = regex.exec(attrs);
  return match ? (match[1] ?? '') : null;
}

export function temAtributo(attrs: string, nome: string): boolean {
  const regex = new RegExp(
    `(?:^|\\s)${escaparRegex(nome)}(?:=(?:"[^"]*"|'[^']*'|[^\\s>]+))?(?=$|\\s)`,
    'i',
  );
  return regex.test(attrs);
}

export function extrairClasses(attrs: string): string[] {
  return (obterAtributo(attrs, 'class') ?? '').split(/\s+/).filter(Boolean);
}

export function extrairLinks(html: string) {
  return extrairTags(html, 'a').map(({ attrs, conteudo }) => ({
    href: obterAtributo(attrs, 'href'),
    ariaCurrent: obterAtributo(attrs, 'aria-current'),
    className: obterAtributo(attrs, 'class') ?? '',
    texto: textoLimpo(conteudo),
  }));
}

export function extrairTbody(html: string): string {
  return extrairTags(html, 'tbody')[0]?.raw ?? '';
}

export function contarLinhasTbody(html: string): number {
  const tbody = extrairTags(html, 'tbody')[0];
  return tbody ? extrairTags(tbody.conteudo, 'tr').length : 0;
}

/** Botão cujo texto visível é exatamente `texto`. */
export function botaoPorTexto(html: string, texto: string): TagHtml | undefined {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo) === texto);
}

/** Botão cujo texto visível começa com `inicio` (ex.: "Confirmar 5 lançamentos" sem contar o número). */
export function botaoComInicio(html: string, inicio: string): TagHtml | undefined {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo).startsWith(inicio));
}

/** Link cujo texto visível é exatamente `texto`. */
export function linkPorTexto(html: string, texto: string): TagHtml | undefined {
  return extrairTags(html, 'a').find((a) => textoLimpo(a.conteudo) === texto);
}

/** Botão pelo `aria-label`, para os que não têm texto visível. */
export function botaoPorAriaLabel(html: string, rotulo: string): TagHtml | undefined {
  return extrairTags(html, 'button').find((b) => obterAtributo(b.attrs, 'aria-label') === rotulo);
}

/** Elemento com o `role` dado, de qualquer tag: devolve o nome da tag e os atributos. */
export function elementosPorPapel(html: string, papel: string): { tag: string; attrs: string }[] {
  const abertura = /<([a-z][a-z0-9]*)(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  const achados: { tag: string; attrs: string }[] = [];
  let match: RegExpExecArray | null;
  while ((match = abertura.exec(html)) !== null) {
    const attrs = match[2] ?? '';
    if (obterAtributo(attrs, 'role') === papel) {
      achados.push({ tag: (match[1] ?? '').toLowerCase(), attrs });
    }
  }
  return achados;
}

/**
 * Renderiza uma página assíncrona (`await PaginaX({...})`) ou um elemento já pronto.
 * Use com `await renderPagina(PaginaX({ searchParams: Promise.resolve({...}) }))`.
 */
export async function renderPagina(elemento: ReactNode | Promise<ReactNode>): Promise<string> {
  return renderToStaticMarkup((await elemento) as ReactElement);
}
