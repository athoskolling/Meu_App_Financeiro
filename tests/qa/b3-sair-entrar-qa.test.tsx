// QA independente da B3 (#175): Sair (POST), tela Entrar (recusado/falha) e caminhos de rota.
// Dados sintéticos. Gerador determinístico (semente fixa): a mesma entrada em toda execução.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ROTAS } from '../../src/contrato';
import PaginaEntrar from '../../src/app/entrar/page';
import { BotaoSair } from '../../src/components/BotaoSair';
import { Cabecalho } from '../../src/components/Cabecalho';
import { NavegacaoMobile } from '../../src/components/Navegacao';
import { extrairClasses, extrairTags, obterAtributo, textoLimpo } from '../ui/html';

const MENSAGEM_RECUSADO = 'Essa conta Google não tem acesso a este app.';
const MENSAGEM_FALHA = 'Não foi possível entrar. Tente de novo.';
const VAZAMENTO_TECNICO =
  /error|stack|supabase|database|undefined|null|object|\.tsx?|\.js|\bat\b|[{}<>]|postgres|env/i;

async function renderizarEntrar(erro: unknown): Promise<string> {
  const elemento = await PaginaEntrar({
    searchParams: Promise.resolve(erro === undefined ? {} : { erro: erro as string }),
  });
  return renderToStaticMarkup(elemento);
}

function alertasDe(html: string): string[] {
  return extrairTags(html, 'p')
    .filter((p) => obterAtributo(p.attrs, 'role') === 'alert')
    .map((p) => textoLimpo(p.conteudo));
}

/** Gerador determinístico (mulberry32): mesma sequência em toda execução. */
function geradorDeterministico(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALFABETO = 'abcXYZ019 <>"\'&/\\=;%#ãéç€漢\t`${}()+.:';

function valorAleatorio(gerador: () => number, indice: number): string {
  // Marca única por entrada: se a marca aparecer no HTML, o valor foi refletido.
  let texto = `QAMARCA${indice}_`;
  const tamanho = Math.floor(gerador() * 40);
  for (let i = 0; i < tamanho; i++) {
    texto += ALFABETO[Math.floor(gerador() * ALFABETO.length)];
  }
  return texto;
}

function listarArquivos(dir: string): string[] {
  const achados: string[] = [];
  for (const nome of readdirSync(dir)) {
    const caminho = path.join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      // src/app/api/ é o servidor (Parte A): fora do escopo da Parte B.
      if (caminho.endsWith(`${path.sep}api`)) continue;
      achados.push(...listarArquivos(caminho));
    } else if (/\.tsx?$/.test(nome)) {
      achados.push(caminho);
    }
  }
  return achados;
}

describe('QA B3: tela Entrar, recusado e falha', () => {
  it('erro=recusado e erro=falha exibem exatamente uma mensagem, a esperada', async () => {
    expect(alertasDe(await renderizarEntrar('recusado'))).toEqual([MENSAGEM_RECUSADO]);
    expect(alertasDe(await renderizarEntrar('falha'))).toEqual([MENSAGEM_FALHA]);
  });

  it('as mensagens não têm detalhe técnico nem marcação', () => {
    for (const mensagem of [MENSAGEM_RECUSADO, MENSAGEM_FALHA]) {
      expect(mensagem).not.toMatch(VAZAMENTO_TECNICO);
      expect(mensagem.length).toBeGreaterThan(10);
    }
  });

  it('fuzz: 300 valores aleatórios de erro nunca viram alerta nem aparecem no HTML', async () => {
    const gerador = geradorDeterministico(20261210);
    for (let i = 0; i < 300; i++) {
      const valor = valorAleatorio(gerador, i);
      const html = await renderizarEntrar(valor);
      expect(html, `valor ${i}`).not.toContain('role="alert"');
      expect(html, `valor ${i}`).not.toContain(`QAMARCA${i}_`);
    }
  });

  it('fuzz: códigos quase iguais aos válidos (caixa, espaço, sufixo) não geram alerta', async () => {
    const quaseIguais = [
      'RECUSADO',
      'Falha',
      ' falha',
      'falha ',
      'recusado;',
      'recusado\n',
      'falha<',
      '',
      'null',
      'undefined',
    ];
    for (const valor of quaseIguais) {
      expect(alertasDe(await renderizarEntrar(valor)), JSON.stringify(valor)).toEqual([]);
    }
  });

  // Veio de t2.5-shell-entrar-qa e de tests/ui/entrar (B13): um só lugar para ?erro= hostil.
  it.each([
    { rotulo: 'toString (prototype)', erro: 'toString' },
    { rotulo: 'constructor (prototype)', erro: 'constructor' },
    { rotulo: '__proto__ (prototype)', erro: '__proto__' },
    { rotulo: 'recusado com espaço', erro: 'recusado ' },
    { rotulo: 'array ["recusado"]', erro: ['recusado'] },
    { rotulo: 'XSS payload', erro: '"><img src=x onerror=alert(1)>' },
    { rotulo: '<script>', erro: '<script>alert(1)</script>' },
  ])('erro=$rotulo não vira alerta nem aparece no HTML', async ({ erro }) => {
    const html = await renderizarEntrar(erro);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('alert(1)');
    expect(html).not.toMatch(/<img|<script/);
    expect(html).not.toContain('toString');
    expect(html).not.toContain('__proto__');
  });

  it('erro repetido (array) não quebra a página e não gera alerta', async () => {
    const html = await renderizarEntrar(['falha', 'recusado']);
    expect(alertasDe(html)).toEqual([]);
    expect(html).toContain('Entrar com Google');
  });

  it('sem erro: a página não tem alerta e mantém o formulário POST para ROTAS.entrar', async () => {
    const html = await renderizarEntrar(undefined);
    const form = extrairTags(html, 'form')[0];
    expect(alertasDe(html)).toEqual([]);
    expect(obterAtributo(form!.attrs, 'method')?.toLowerCase()).toBe('post');
    expect(obterAtributo(form!.attrs, 'action')).toBe(ROTAS.entrar);
  });
});

describe('QA B3: botão Sair é sempre POST para ROTAS.sair', () => {
  it('BotaoSair, Cabecalho e NavegacaoMobile: um form POST para ROTAS.sair, sem onclick e sem link', () => {
    const htmls = [
      renderToStaticMarkup(<BotaoSair />),
      renderToStaticMarkup(<Cabecalho />),
      renderToStaticMarkup(<Cabecalho statusSincronizacao="Sincronizado" />),
      renderToStaticMarkup(<NavegacaoMobile atual="/" />),
    ];
    for (const html of htmls) {
      // O cabeçalho com status também tem o formulário de sincronizar (B7).
      const forms = extrairTags(html, 'form').filter(
        (f) => obterAtributo(f.attrs, 'action') === ROTAS.sair,
      );
      expect(forms).toHaveLength(1);
      expect(obterAtributo(forms[0]!.attrs, 'method')?.toLowerCase()).toBe('post');
      expect(html).not.toMatch(/onclick/i);
      const linksDeSaida = extrairTags(html, 'a').filter((a) =>
        (obterAtributo(a.attrs, 'href') ?? '').includes(ROTAS.sair),
      );
      expect(linksDeSaida).toHaveLength(0);
    }
  });

  it('o botão Sair é type="submit" e tem o texto "Sair" (nome acessível)', () => {
    const html = renderToStaticMarkup(<BotaoSair />);
    const botao = extrairTags(html, 'button')[0];
    expect(botao).toBeDefined();
    expect(obterAtributo(botao!.attrs, 'type')).toBe('submit');
    expect(textoLimpo(botao!.conteudo)).toBe('Sair');
  });

  it('no cabeçalho o Sair fica escondido abaixo de sm e visível a partir de sm', () => {
    const html = renderToStaticMarkup(<Cabecalho />);
    // Ordem dos atributos do form não é contrato: o teste aceita qualquer ordem.
    expect(html).toMatch(
      /<div class="ml-auto hidden sm:flex"><form (?=[^>]*method="post")(?=[^>]*action="\/api\/auth\/logout")[^>]*>/,
    );
  });

  it('a navegação do celular fica só abaixo de sm, e Sair é o 5º item', () => {
    const html = renderToStaticMarkup(<NavegacaoMobile atual="/" />);
    const posicoes = ['Painel', 'Transações', 'Contas', 'Importar', 'Sair'].map((rotulo) =>
      html.indexOf(`>${rotulo}<`),
    );
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
    // Classe mantida (B13): é o único sinal de que a barra some a partir de sm (#293 troca por data-*).
    const nav = extrairTags(html, 'nav').find(
      (n) => obterAtributo(n.attrs, 'aria-label') === 'Navegação principal mobile',
    );
    expect(extrairClasses(nav!.attrs)).toContain('sm:hidden');
  });

  // Classe mantida (B13): o tamanho do alvo só aparece na classe (#293 troca por data-*).
  it('alvo de toque: Sair do cabeçalho com min-h 44px e da barra do celular com min-h 56px', () => {
    const botaoCabecalho = extrairTags(renderToStaticMarkup(<Cabecalho />), 'button')[0]!;
    const botaoMobile = extrairTags(
      renderToStaticMarkup(<NavegacaoMobile atual="/" />),
      'button',
    )[0]!;
    expect(extrairClasses(botaoCabecalho.attrs)).toContain('min-h-[44px]');
    expect(extrairClasses(botaoMobile.attrs)).toContain('min-h-[56px]');
  });

  it('com o layout (cabeçalho + barra do celular): dois botões Sair no HTML, um em cada barra', () => {
    const html = renderToStaticMarkup(
      <>
        <Cabecalho />
        <NavegacaoMobile atual="/" />
      </>,
    );
    const botoesSair = extrairTags(html, 'button').filter((b) => textoLimpo(b.conteudo) === 'Sair');
    expect(botoesSair).toHaveLength(2);
  });

  it('foco visível: o CSS global define :focus-visible com contorno', () => {
    const css = readFileSync(path.resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  });
});

describe('QA B3: nenhum caminho de API escrito à mão na Parte B', () => {
  it('src/app (fora de api/) e src/components não têm literal /api/ nem /auth', () => {
    const arquivos = [
      ...listarArquivos(path.resolve(process.cwd(), 'src/app')),
      ...listarArquivos(path.resolve(process.cwd(), 'src/components')),
    ];
    expect(arquivos.length).toBeGreaterThan(8);

    const violacoes: string[] = [];
    for (const arquivo of arquivos) {
      const conteudo = readFileSync(arquivo, 'utf8');
      if (/['"`]\/(api|auth)(\/|['"`])/.test(conteudo) || /['"`]\/api\//.test(conteudo)) {
        violacoes.push(path.relative(process.cwd(), arquivo));
      }
    }
    expect(violacoes).toEqual([]);
  });
});
