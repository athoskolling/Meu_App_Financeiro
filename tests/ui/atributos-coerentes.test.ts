// Ponte entre atributo e estilo (B17). Este é o ÚNICO teste de tests/ui que cita classe Tailwind:
// ele não confere uma tela, confere a regra que liga o atributo `data-*` ao estilo que ele promete.
// Sem ele, tirar `min-h-[44px]` de um botão com `data-alvo="44"` não derrubaria teste nenhum.
//
// Como funciona: lê cada elemento JSX de src/components e src/app (AST do TypeScript, não regex)
// e junta as classes da própria tag: strings, templates, constantes (do mesmo arquivo, de dentro
// de função ou de import relativo) e props passadas na mesma tag. Depois confere a regra:
//   data-alvo="N"          -> min-h-[Npx] ou a altura fixa equivalente (h-[Npx], e h-11/h-12/h-13/h-14
//                             para 44/48/52/56, que é a mesma medida na escala do Tailwind).
//                             Botão só de ícone (tem aria-label, é button ou link): também largura
//                             (w-[Npx] / min-w-[Npx] / w-11 etc.).
//   data-rolagem="lateral" -> overflow-x-auto
//   data-rolagem="lateral-contida" -> overflow-x-auto e relative (o filho absoluto fica contido;
//                             é a regra do B10-1 da revisão)
//   data-tela="celular"    -> sm:hidden
//   data-tela="desktop"    -> hidden e algum sm:*
//   data-leitor="apenas"   -> sr-only
// As props `tela`, `rolagem` e `linkAlvo` (de Navegacao) valem como os atributos correspondentes.
// Valores de data-estado (painel, contas, transações, revisão) não entram aqui: são testados pelas telas.
// Limites: valor dinâmico (`data-alvo={alvo}`) não é seguido, só é contado; identificador com o
// mesmo nome em duas funções é somado (pode aceitar classe da outra). Não confere o que o
// navegador desenha: isso é o que o teste de coerência não cobre.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

type Regra = 'alvo' | 'rolagem' | 'tela-celular' | 'tela-desktop' | 'leitor';

interface Achado {
  arquivo: string;
  linha: number;
  atributo: string;
  valor: string;
  esperado: string;
}

interface Resumo {
  achados: Achado[];
  verificados: Record<Regra, number>;
  dinamicos: number;
}

interface Declaracao {
  arquivo: string;
  sf: ts.SourceFile;
  inicializador: ts.Node;
  /** Preenchido quando a declaração é um import nomeado: nome exportado no arquivo de origem. */
  importado?: string;
}

type Resolver = (nome: string, arquivo: string, sf: ts.SourceFile) => Declaracao[];

interface Contexto {
  arquivo: string;
  sf: ts.SourceFile;
  resolver: Resolver;
}

/** Escala do Tailwind para as medidas de toque usadas (11 = 2.75rem = 44px, 12 = 48px, ...). */
const ESCALA_TAILWIND: Record<string, string> = { '44': '11', '48': '12', '52': '13', '56': '14' };

/** Classes que dão ao elemento a medida `n` em px, nos prefixos dados (ex.: min-h, h). */
function classesDeMedida(n: string, prefixos: string[]): string[] {
  const escala = ESCALA_TAILWIND[n];
  return prefixos.flatMap((p) => [`${p}-[${n}px]`, ...(escala ? [`${p}-${escala}`] : [])]);
}

const VARREDURAS = ['src/components', 'src/app'];

/** Tags que são botão ou link: um botão só de ícone precisa de largura, além da altura. */
const TAGS_BOTAO = new Set(['button', 'a', 'Link']);

function arquivosFonte(): string[] {
  const achados: string[] = [];
  const percorrer = (pasta: string) => {
    for (const nome of readdirSync(pasta)) {
      const caminho = join(pasta, nome);
      if (statSync(caminho).isDirectory()) percorrer(caminho);
      else if (/\.tsx?$/.test(nome)) achados.push(caminho);
    }
  };
  VARREDURAS.forEach((pasta) => percorrer(resolve(process.cwd(), pasta)));
  return achados.sort();
}

function lerFonte(caminho: string): ts.SourceFile {
  return ts.createSourceFile(
    caminho,
    readFileSync(caminho, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

/** Resolve `./x`, `../x`, `./x/index` (.ts ou .tsx). Só import relativo: o projeto não usa alias aqui. */
function resolverImport(de: string, especificador: string): string | undefined {
  if (!especificador.startsWith('.')) return undefined;
  const base = resolve(dirname(de), especificador);
  const candidatos = [`${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')];
  return candidatos.find((c) => existsSync(c) && statSync(c).isFile());
}

/** Índice de declarações de variável em qualquer nível do arquivo, e de imports nomeados. */
function criarResolver(lerArquivo: (caminho: string) => ts.SourceFile): Resolver {
  const cache = new Map<string, Map<string, Declaracao[]>>();

  const indice = (arquivo: string, sf: ts.SourceFile): Map<string, Declaracao[]> => {
    const existente = cache.get(arquivo);
    if (existente) return existente;
    const mapa = new Map<string, Declaracao[]>();
    cache.set(arquivo, mapa);
    const adicionar = (nome: string, decl: Declaracao) => {
      mapa.set(nome, [...(mapa.get(nome) ?? []), decl]);
    };
    const visitar = (no: ts.Node) => {
      if (ts.isVariableDeclaration(no) && ts.isIdentifier(no.name) && no.initializer) {
        adicionar(no.name.text, { arquivo, sf, inicializador: no.initializer });
      }
      if (ts.isImportDeclaration(no) && ts.isStringLiteral(no.moduleSpecifier)) {
        const alvo = resolverImport(arquivo, no.moduleSpecifier.text);
        const nomeados = no.importClause?.namedBindings;
        if (alvo && nomeados && ts.isNamedImports(nomeados)) {
          for (const el of nomeados.elements) {
            adicionar(el.name.text, {
              arquivo: alvo,
              sf: lerArquivo(alvo),
              inicializador: el,
              importado: (el.propertyName ?? el.name).text,
            });
          }
        }
      }
      ts.forEachChild(no, visitar);
    };
    visitar(sf);
    return mapa;
  };

  return (nome, arquivo, sf) => {
    const achados: Declaracao[] = [];
    for (const decl of indice(arquivo, sf).get(nome) ?? []) {
      if (decl.importado === undefined) {
        achados.push(decl);
      } else {
        const origem = indice(decl.arquivo, decl.sf).get(decl.importado) ?? [];
        achados.push(...origem.filter((d) => d.importado === undefined));
      }
    }
    return achados;
  };
}

/** Junta as strings alcançáveis a partir de um nó, seguindo identificadores até a declaração. */
function coletarTextos(no: ts.Node, ctx: Contexto, visitados: Set<string>, saida: string[]): void {
  if (
    ts.isStringLiteral(no) ||
    ts.isNoSubstitutionTemplateLiteral(no) ||
    ts.isTemplateHead(no) ||
    ts.isTemplateMiddle(no) ||
    ts.isTemplateTail(no)
  ) {
    saida.push(no.text);
    return;
  }
  if (ts.isIdentifier(no)) {
    for (const decl of ctx.resolver(no.text, ctx.arquivo, ctx.sf)) {
      const chave = `${decl.arquivo}#${no.text}#${decl.inicializador.pos}`;
      if (visitados.has(chave)) continue;
      visitados.add(chave);
      coletarTextos(
        decl.inicializador,
        { ...ctx, arquivo: decl.arquivo, sf: decl.sf },
        visitados,
        saida,
      );
    }
    return;
  }
  ts.forEachChild(no, (filho) => coletarTextos(filho, ctx, visitados, saida));
}

function textoDoValor(valor: ts.Node | undefined): string | undefined {
  if (!valor) return undefined;
  if (ts.isStringLiteral(valor) || ts.isNoSubstitutionTemplateLiteral(valor)) return valor.text;
  if (ts.isJsxExpression(valor) && valor.expression) return textoDoValor(valor.expression);
  return undefined;
}

const ATRIBUTOS_SEGUIDOS = [
  'data-alvo',
  'linkAlvo',
  'data-rolagem',
  'data-tela',
  'data-leitor',
  'tela',
  'rolagem',
];

/** Confere um arquivo: devolve os achados e quantos atributos de cada regra foram verificados. */
export function verificarFonte(
  texto: string,
  arquivo: string,
  lerArquivo: (caminho: string) => ts.SourceFile,
): Resumo {
  const sf = ts.createSourceFile(arquivo, texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const resolver = criarResolver(lerArquivo);
  const resumo: Resumo = {
    achados: [],
    verificados: { alvo: 0, rolagem: 0, 'tela-celular': 0, 'tela-desktop': 0, leitor: 0 },
    dinamicos: 0,
  };

  const elementos: ts.JsxOpeningLikeElement[] = [];
  const percorrer = (no: ts.Node) => {
    if (ts.isJsxOpeningElement(no) || ts.isJsxSelfClosingElement(no)) elementos.push(no);
    ts.forEachChild(no, percorrer);
  };
  percorrer(sf);

  for (const el of elementos) {
    const attrs = el.attributes.properties.filter(ts.isJsxAttribute);
    const ctx: Contexto = { arquivo, sf, resolver };
    // Classes da própria tag: todas as strings alcançáveis pelos atributos dela.
    const textos: string[] = [];
    const visitados = new Set<string>();
    for (const attr of attrs) {
      if (attr.initializer) coletarTextos(attr.initializer, ctx, visitados, textos);
    }
    const tokens = new Set(textos.join(' ').split(/\s+/).filter(Boolean));
    const linha = sf.getLineAndCharacterOfPosition(el.getStart(sf)).line + 1;
    const nomesDeAtributo = attrs.map((a) =>
      ts.isIdentifier(a.name) ? a.name.text : a.name.getText(sf),
    );
    const soDeIcone =
      TAGS_BOTAO.has(ts.isIdentifier(el.tagName) ? el.tagName.text : '') &&
      nomesDeAtributo.includes('aria-label');

    for (const attr of attrs) {
      const nome = ts.isIdentifier(attr.name) ? attr.name.text : attr.name.getText(sf);
      const valor = textoDoValor(attr.initializer);
      const reporta = (esperado: string, regra: Regra) => {
        resumo.verificados[regra] += 1;
        resumo.achados.push({ arquivo, linha, atributo: nome, valor: valor ?? '', esperado });
      };

      if (valor === undefined) {
        if (ATRIBUTOS_SEGUIDOS.includes(nome)) resumo.dinamicos += 1;
        continue;
      }

      if ((nome === 'data-alvo' || nome === 'linkAlvo') && /^\d+$/.test(valor)) {
        const alturas = classesDeMedida(valor, ['min-h', 'h']);
        if (!alturas.some((c) => tokens.has(c))) {
          reporta(`${alturas[0]} (ou ${alturas[1]})`, 'alvo');
        } else if (
          soDeIcone &&
          !classesDeMedida(valor, ['min-w', 'w']).some((c) => tokens.has(c))
        ) {
          reporta(`${classesDeMedida(valor, ['min-w', 'w'])[0]} (botão só de ícone)`, 'alvo');
        } else {
          resumo.verificados.alvo += 1;
        }
      } else if (
        (nome === 'data-rolagem' || nome === 'rolagem') &&
        ['lateral', 'lateral-contida'].includes(valor)
      ) {
        const precisa =
          valor === 'lateral-contida' ? ['overflow-x-auto', 'relative'] : ['overflow-x-auto'];
        const falta = precisa.filter((c) => !tokens.has(c));
        if (falta.length > 0) reporta(falta.join(' e '), 'rolagem');
        else resumo.verificados.rolagem += 1;
      } else if ((nome === 'data-tela' || nome === 'tela') && valor === 'celular') {
        if (!tokens.has('sm:hidden')) reporta('sm:hidden', 'tela-celular');
        else resumo.verificados['tela-celular'] += 1;
      } else if ((nome === 'data-tela' || nome === 'tela') && valor === 'desktop') {
        const temSm = [...tokens].some((t) => t.startsWith('sm:'));
        if (!tokens.has('hidden') || !temSm) reporta('hidden e sm:*', 'tela-desktop');
        else resumo.verificados['tela-desktop'] += 1;
      } else if (nome === 'data-leitor' && valor === 'apenas') {
        if (!tokens.has('sr-only')) reporta('sr-only', 'leitor');
        else resumo.verificados.leitor += 1;
      }
    }
  }

  return resumo;
}

function formatar(a: Achado): string {
  return `${a.arquivo}:${a.linha} ${a.atributo}="${a.valor}" sem ${a.esperado} na mesma tag`;
}

describe('ponte atributo -> estilo (B17)', () => {
  // Cada caso sintético prova que a varredura pega a violação e aceita a regra cumprida.
  const sintetico = (codigo: string) =>
    verificarFonte(
      `const BASE = 'min-h-[44px] px-2';\nconst SEM = 'px-2';\nexport const x = (\n${codigo}\n);`,
      'sintetico.tsx',
      () => {
        throw new Error('sem import no caso sintético');
      },
    );

  it('a varredura pega a violação e aceita a regra cumprida', () => {
    expect(sintetico('<button data-alvo="44" className="px-2" />').achados).toHaveLength(1);
    expect(sintetico('<button data-alvo="44" className="min-h-[44px] px-2" />').achados).toEqual(
      [],
    );
    expect(sintetico('<button data-alvo="44" className="h-11 px-2" />').achados).toEqual([]);
    expect(sintetico('<button data-alvo="44" className={BASE} />').achados).toEqual([]);
    expect(sintetico('<button data-alvo="44" className={SEM} />').achados).toHaveLength(1);
    // Variante responsiva não conta como alvo base.
    expect(sintetico('<button data-alvo="44" className="sm:min-h-[44px]" />').achados).toHaveLength(
      1,
    );
    expect(
      sintetico('<div data-rolagem="lateral" className="sm:overflow-x-auto" />').achados,
    ).toHaveLength(1);
    expect(sintetico('<nav data-tela="celular" className="flex" />').achados).toHaveLength(1);
    expect(sintetico('<nav data-tela="celular" className="sm:hidden" />').achados).toEqual([]);
    expect(sintetico('<div data-tela="desktop" className="flex" />').achados).toHaveLength(1);
    expect(sintetico('<div data-tela="desktop" className="hidden sm:flex" />').achados).toEqual([]);
    expect(sintetico('<span data-leitor="apenas" className="px-2" />').achados).toHaveLength(1);
    expect(sintetico('<span data-leitor="apenas" className="sr-only" />').achados).toEqual([]);
  });

  it('lateral-contida exige relative; lateral não; linkAlvo vale como data-alvo; botão só de ícone pede largura', () => {
    // Revisão (B10-1): o wrapper que contém o filho absoluto precisa de posicionamento.
    expect(
      sintetico('<div data-rolagem="lateral-contida" className="overflow-x-auto" />').achados,
    ).toHaveLength(1);
    expect(
      sintetico('<div data-rolagem="lateral-contida" className="relative overflow-x-auto" />')
        .achados,
    ).toEqual([]);
    // Transações (lateral) não exige relative.
    expect(sintetico('<div data-rolagem="lateral" className="overflow-x-auto" />').achados).toEqual(
      [],
    );
    // Links de navegação: o alvo está em linkAlvo, e a altura tem de estar na mesma tag.
    expect(
      sintetico('<ListaNavegacao linkAlvo="44" linkBaseClassName="px-2" />').achados,
    ).toHaveLength(1);
    expect(
      sintetico('<ListaNavegacao linkAlvo="44" linkBaseClassName="min-h-[44px] px-2" />').achados,
    ).toEqual([]);
    // Seta de mês (só ícone, aria-label): altura e largura. Input de texto não precisa de largura.
    expect(
      sintetico('<button data-alvo="44" aria-label="Mês" className="h-[44px] px-2" />').achados,
    ).toHaveLength(1);
    expect(
      sintetico('<Link data-alvo="44" aria-label="Mês" className="h-[44px] w-[44px]" />').achados,
    ).toEqual([]);
    expect(
      sintetico('<input data-alvo="44" aria-label="Campo" className="h-11" />').achados,
    ).toEqual([]);
  });

  it('a classe vinda de constante declarada dentro de função também é seguida', () => {
    const fonte = (classe: string) =>
      verificarFonte(
        `const BASE = 'min-h-[44px] px-2';\nexport function F() {\n  const classes = \`${classe} x\`;\n  return <a data-alvo="44" className={classes} />;\n}\n`,
        'sintetico2.tsx',
        () => {
          throw new Error('sem import no caso sintético');
        },
      );
    expect(fonte('${BASE}').achados).toEqual([]);
    expect(fonte('px-2').achados).toHaveLength(1);
  });

  it('nos arquivos de src/components e src/app, cada atributo data-* tem o estilo que promete', () => {
    const arquivos = arquivosFonte();
    expect(arquivos.length).toBeGreaterThan(20);

    const cache = new Map<string, ts.SourceFile>();
    const lerCache = (caminho: string) => {
      const existente = cache.get(caminho);
      if (existente) return existente;
      const sf = lerFonte(caminho);
      cache.set(caminho, sf);
      return sf;
    };

    const total: Resumo = {
      achados: [],
      verificados: { alvo: 0, rolagem: 0, 'tela-celular': 0, 'tela-desktop': 0, leitor: 0 },
      dinamicos: 0,
    };
    for (const arquivo of arquivos) {
      const parcial = verificarFonte(readFileSync(arquivo, 'utf8'), arquivo, lerCache);
      total.achados.push(...parcial.achados);
      for (const k of Object.keys(total.verificados) as Regra[]) {
        total.verificados[k] += parcial.verificados[k];
      }
      total.dinamicos += parcial.dinamicos;
    }

    // Sanidade: a varredura viu os atributos de fato (senão o teste passaria vazio).
    expect(total.verificados.alvo).toBeGreaterThan(40);
    expect(total.verificados.rolagem).toBeGreaterThan(0);
    expect(total.verificados['tela-celular']).toBeGreaterThan(0);
    expect(total.verificados.leitor).toBeGreaterThan(0);
    expect(total.verificados['tela-desktop']).toBeGreaterThan(0);
    expect(total.achados.map(formatar)).toEqual([]);
  });

  it('valor dinâmico (`data-alvo={alvo}`) não é seguido, mas é contado', () => {
    const r = sintetico('<BotaoX data-alvo={alvo} />');
    expect(r.dinamicos).toBe(1);
    expect(r.achados).toEqual([]);
  });
});
