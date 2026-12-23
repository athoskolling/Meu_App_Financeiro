import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ErroDaApp from '../../src/app/(app)/error';
import Erro from '../../src/app/error';
import { EstadoErro } from '../../src/components/ui/EstadoErro';
import { textoLimpo } from '../ui/html';

// Dados sintéticos: nada aqui é dado real.
const RAIZ = join(__dirname, '..', '..');
const SRC = join(RAIZ, 'src');

function listarArquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    return statSync(caminho).isDirectory() ? listarArquivos(caminho) : [caminho];
  });
}

function lerFonte(caminho: string): string {
  return readFileSync(caminho, 'utf8');
}

/** Acha o primeiro elemento React de um tipo (string) percorrendo a árvore de props.children. */
function acharElemento(no: ReactNode, tipo: string): ReactElement | undefined {
  if (no === null || no === undefined || typeof no === 'boolean' || typeof no === 'string') {
    return undefined;
  }
  if (Array.isArray(no)) {
    for (const filho of no as ReactNode[]) {
      const achado = acharElemento(filho, tipo);
      if (achado) return achado;
    }
    return undefined;
  }
  const el = no as ReactElement<{ children?: ReactNode }>;
  if (el.type === tipo) return el;
  return acharElemento(el.props?.children, tipo);
}

describe('QA B2: erro da fonte com mensagem útil e sem detalhe técnico', () => {
  it('EstadoErro mostra mensagem em português e botão "Tentar de novo", sem código HTTP', () => {
    const html = renderToStaticMarkup(<EstadoErro aoTentarDeNovo={() => {}} />);

    expect(html).toContain('Não foi possível carregar esta tela');
    expect(html).toContain('A fonte de dados não respondeu agora.');
    expect(html).toContain('Tente de novo em alguns instantes.');
    expect(html).not.toContain('Error 500');
    expect(html).not.toContain('500');
  });

  it('o boundary usa retry quando o Next.js 16.3+ entrega essa função', () => {
    const retry = vi.fn();
    const elemento = ErroDaApp({ reset: vi.fn(), retry });
    expect((elemento.props as { aoTentarDeNovo: () => void }).aoTentarDeNovo).toBe(retry);
  });

  const erroTecnico = Object.assign(
    new Error('connect ECONNREFUSED 10.0.0.7:5432 user=financeiro_app password=segredo-falso'),
    { digest: '3141592653' },
  );
  erroTecnico.stack =
    'Error: connect ECONNREFUSED\n    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1603:16)';

  it.each([
    { nome: 'raiz', componente: Erro },
    { nome: '(app)', componente: ErroDaApp },
  ])('boundary $nome não renderiza error.message, digest nem stack', ({ componente }) => {
    const html = renderToStaticMarkup(
      componente({ reset: vi.fn(), error: erroTecnico } as Parameters<typeof componente>[0]),
    );

    expect(html).toContain('Não foi possível carregar esta tela');
    expect(html).not.toContain('ECONNREFUSED');
    expect(html).not.toContain('password');
    expect(html).not.toContain('5432');
    expect(html).not.toContain('3141592653');
    expect(html).not.toContain('afterConnect');
    expect(html).not.toContain('node:net');
    expect(html).not.toMatch(/\bat [\w.]+ \(/);
  });

  it('o erro de cliente declara "use client" e não lê message, stack ou digest', () => {
    for (const arquivo of [
      join(SRC, 'app', 'error.tsx'),
      join(SRC, 'app', '(app)', 'error.tsx'),
      join(SRC, 'components', 'ui', 'EstadoErro.tsx'),
    ]) {
      const fonte = lerFonte(arquivo);
      expect(fonte.trimStart().startsWith("'use client'"), relative(RAIZ, arquivo)).toBe(true);
      expect(fonte, relative(RAIZ, arquivo)).not.toMatch(/\.(message|stack|digest)\b/);
    }
  });

  it('o botão "Tentar de novo" dispara a função de nova tentativa', () => {
    const tentar = vi.fn();
    const arvore = EstadoErro({ aoTentarDeNovo: tentar });
    const botao = acharElemento(arvore, 'button') as ReactElement<{
      type?: string;
      onClick: () => void;
    }>;

    expect(botao).toBeDefined();
    expect(botao.props.type).toBe('button');
    expect(textoLimpo(renderToStaticMarkup(arvore))).toContain('Tentar de novo');

    botao.props.onClick();
    expect(tentar).toHaveBeenCalledTimes(1);
  });

  it('o boundary de (app) passa reset ao botão quando retry não existe', () => {
    const reset = vi.fn();
    const arvore = ErroDaApp({ reset });
    const interno = arvore.props as { aoTentarDeNovo: () => void };
    expect(interno.aoTentarDeNovo).toBe(reset);
  });
});

describe('QA B2: arquivos de estado existem nas rotas do app', () => {
  it.each(['loading.tsx', 'error.tsx', 'not-found.tsx'])('raiz e (app) têm %s', (arquivo) => {
    expect(existsSync(join(SRC, 'app', arquivo))).toBe(true);
    expect(existsSync(join(SRC, 'app', '(app)', arquivo))).toBe(true);
  });
});

describe('QA B2: fronteira de camadas da interface', () => {
  const arquivosUi = [
    ...listarArquivos(join(SRC, 'app')),
    ...listarArquivos(join(SRC, 'components')),
  ]
    .filter((a) => /\.(ts|tsx)$/.test(a))
    .filter((a) => !relative(SRC, a).startsWith(join('components', 'previa')));

  it('componentes e páginas não importam domínio, banco, Supabase nem módulos do Node', () => {
    const proibido =
      /from\s+['"](?:[^'"]*\/domain\/|[^'"]*lib\/database|@supabase\/|drizzle-orm|node:|fs['"]|fs\/)/;
    const infratores = arquivosUi
      .filter((a) => proibido.test(lerFonte(a)))
      .map((a) => relative(RAIZ, a));
    expect(infratores).toEqual([]);
  });
});
