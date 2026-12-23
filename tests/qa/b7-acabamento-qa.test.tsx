// QA independente da B7 (issue #180): acabamento das telas.
// Testes de lógica, de markup estático e de propriedades (gerador determinístico, sem dependência
// nova). A interação de DOM (foco, folha de ações, filtros na URL) foi verificada no navegador.

import { readFileSync, readdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ResultadoAcao } from '../../src/contrato';
import Erro from '../../src/app/error';
import Carregando from '../../src/app/loading';
import * as acoesTransacoes from '../../src/app/(app)/transacoes/acoes';
import { sincronizarAgoraAcao } from '../../src/app/(app)/contas/acoes';
import { tirarCamposVazios } from '../../src/components/transacoes/BarraFiltros';
import { obterTransacoesPrevia } from '../../src/components/previa/transacoes';

const fonteFalsa = vi.hoisted(() => ({
  criarLancamento: vi.fn(),
  sincronizarAgora: vi.fn(),
}));
const navegacao = vi.hoisted(() => ({
  redirect: vi.fn((destino: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT ${destino}`), {
      digest: `NEXT_REDIRECT;replace;${destino};307;`,
    });
  }),
}));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));

vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: () => Promise.resolve(fonteFalsa),
}));
vi.mock('next/navigation', () => ({ redirect: navegacao.redirect }));
vi.mock('next/cache', () => ({ revalidatePath: cache.revalidatePath }));

/** Gerador determinístico (mesmo padrão da B4): a mesma semente gera os mesmos casos. */
function gerador(semente: number) {
  let estado = semente >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}

function escolher<T>(rnd: () => number, lista: readonly T[]): T {
  return lista[Math.floor(rnd() * lista.length)]!;
}

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) dados.set(nome, valor);
  return dados;
}

const CAMPOS_VALIDOS = {
  sentido: 'saida',
  contaId: 'conta-sintetica',
  data: '2026-12-22',
  descricao: 'Mercado sintetico',
  valor: '10,00',
  categoriaId: '',
};

beforeEach(() => {
  fonteFalsa.criarLancamento.mockReset();
  fonteFalsa.sincronizarAgora.mockReset();
  cache.revalidatePath.mockClear();
  navegacao.redirect.mockClear();
});

describe('B7 QA: sincronizar agora no cabeçalho (ação de Contas)', () => {
  it('sucesso revalida o layout inteiro (saldos e status do cabeçalho mudam em todas as telas)', async () => {
    const resultado: ResultadoAcao = { ok: true, mensagem: 'Sincronização pedida.' };
    fonteFalsa.sincronizarAgora.mockResolvedValue(resultado);
    expect(await sincronizarAgoraAcao()).toEqual(resultado);
    expect(cache.revalidatePath).toHaveBeenCalledTimes(1);
    expect(cache.revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  it('falha de negócio devolve a mensagem da fonte e não revalida', async () => {
    const resultado: ResultadoAcao = { ok: false, mensagem: 'Limite temporário atingido.' };
    fonteFalsa.sincronizarAgora.mockResolvedValue(resultado);
    expect(await sincronizarAgoraAcao()).toEqual(resultado);
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it('exceção da fonte vira mensagem genérica, sem detalhe técnico e sem revalidar', async () => {
    fonteFalsa.sincronizarAgora.mockRejectedValue(new Error('segredo-sintetico-123'));
    const r = await sincronizarAgoraAcao();
    expect(r.ok).toBe(false);
    expect(r.mensagem).toBeTruthy();
    expect(r.mensagem).not.toContain('segredo-sintetico-123');
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('B7 QA: lançamento manual e a própria tela Transações', () => {
  it('destino exato /transacoes não redireciona e devolve a confirmação', async () => {
    const salvo: ResultadoAcao = { ok: true, mensagem: 'Salvo.', redirecionarPara: '/transacoes' };
    fonteFalsa.criarLancamento.mockResolvedValue(salvo);
    expect(await acoesTransacoes.criarLancamentoAcao(null, formulario(CAMPOS_VALIDOS))).toEqual(
      salvo,
    );
    expect(navegacao.redirect).not.toHaveBeenCalled();
    expect(cache.revalidatePath).toHaveBeenCalledWith('/transacoes');
    expect(cache.revalidatePath).toHaveBeenCalledWith('/');
  });

  it('destino para outra tela (/contas) ainda redireciona', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, redirecionarPara: '/contas' });
    await expect(
      acoesTransacoes.criarLancamentoAcao(null, formulario(CAMPOS_VALIDOS)),
    ).rejects.toThrow('NEXT_REDIRECT /contas');
  });

  it('destino com outro mês redireciona: a lista precisa mudar', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({
      ok: true,
      redirecionarPara: '/transacoes?mes=2026-11',
    });
    await expect(
      acoesTransacoes.criarLancamentoAcao(null, formulario(CAMPOS_VALIDOS)),
    ).rejects.toThrow('NEXT_REDIRECT /transacoes?mes=2026-11');
  });
});

describe('B7 QA: campos vazios fora da URL (BarraFiltros)', () => {
  it('propriedade: nenhum valor vazio sobra e todo valor preenchido é preservado (400 casos)', () => {
    const rnd = gerador(180);
    const nomes = ['conta', 'categoria', 'busca', 'mes'] as const;
    const valores = ['', '', 'uber', ' ', 'Mercado', '2026-12', 'é'] as const;
    for (let i = 0; i < 400; i++) {
      const dados = new FormData();
      const esperado: [string, string][] = [];
      for (const nome of nomes) {
        if (rnd() < 0.3) continue;
        const valor = escolher(rnd, valores);
        dados.set(nome, valor);
        if (valor !== '') esperado.push([nome, valor]);
      }
      tirarCamposVazios(dados);
      expect([...dados].filter(([, v]) => v === '')).toEqual([]);
      expect([...dados].sort()).toEqual(esperado.sort());
    }
  });

  it('é idempotente: aplicar duas vezes dá o mesmo resultado', () => {
    const dados = formulario({ conta: '', categoria: '', busca: 'uber', mes: '' });
    tirarCamposVazios(dados);
    const primeira = [...dados];
    tirarCamposVazios(dados);
    expect([...dados]).toEqual(primeira);
    expect(primeira).toEqual([['busca', 'uber']]);
  });
});

describe('B7 QA: busca da prévia sem acento e sem maiúscula', () => {
  it('propriedade: cada descrição acha o próprio lançamento em qualquer caixa e sem acento', () => {
    const rnd = gerador(7);
    const linhas = obterTransacoesPrevia().linhas;
    expect(linhas.length).toBeGreaterThan(0);
    for (const linha of linhas) {
      const semAcento = linha.descricao.normalize('NFD').replace(/\p{M}/gu, '');
      const misturada = [...semAcento]
        .map((c) => (rnd() < 0.5 ? c.toUpperCase() : c.toLowerCase()))
        .join('');
      const recorte = misturada.slice(0, Math.max(1, Math.floor(misturada.length / 2)));
      const ids = obterTransacoesPrevia({ busca: `  ${recorte}  ` }).linhas.map((l) => l.id);
      expect(ids).toContain(linha.id);
    }
  });

  it('busca só de espaços não filtra nada', () => {
    const todas = obterTransacoesPrevia().linhas.length;
    expect(obterTransacoesPrevia({ busca: '   ' }).linhas.length).toBe(todas);
  });

  it('busca que não existe devolve lista vazia', () => {
    expect(obterTransacoesPrevia({ busca: 'zz-nao-existe-zz' }).linhas).toEqual([]);
  });
});

describe('B7 QA: estados de erro e de carregamento da raiz (app/error.tsx, app/loading.tsx)', () => {
  it('a tela de erro tem um único main, um h1 e o botão de tentar de novo', () => {
    const html = renderToStaticMarkup(<Erro reset={() => undefined} />);
    expect(html.match(/<main[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[\s>]/);
    expect(html).toContain('Tentar de novo');
  });

  it('a tela de carregamento tem um único main', () => {
    const html = renderToStaticMarkup(<Carregando />);
    expect(html.match(/<main[\s>]/g)).toHaveLength(1);
  });
});

describe('B7 QA: foco visível e teclado (leitura do CSS e dos componentes)', () => {
  const css = readFileSync('src/app/globals.css', 'utf8');

  it('há contorno global de foco por teclado (:focus-visible com 2px)', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  });

  it('nenhum componente tira o contorno, exceto o título de foco programático da revisão', () => {
    const arquivos = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((nome) => /\.tsx?$/.test(nome))
      .map((nome) => `src/${nome}`)
      .filter((arquivo) => /outline-none|outline-0\b/.test(readFileSync(arquivo, 'utf8')));
    expect(arquivos).toEqual(['src/components/importar/TelaRevisarPrint.tsx']);
  });
});
