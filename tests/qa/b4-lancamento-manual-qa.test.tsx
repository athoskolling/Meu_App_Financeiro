// QA da B4 (issue #177): lançamento manual na página Transações.
// Testes de lógica pura, da server action (com a fonte mockada) e do caso de uso real
// (com repositório em memória). A parte de DOM e navegador foi verificada à parte, com Playwright.
// Testes que falham aqui são bugs reproduzidos; não foram ajustados para passar.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ResultadoAcao } from '../../src/contrato';
import * as acoes from '../../src/app/(app)/transacoes/acoes';
import {
  alvoDoFocoErro,
  destinoSeguro,
  lerValoresLancamento,
  montarEntradaLancamento,
} from '../../src/components/lancamento/lancamento-form';
import {
  criarLancamentoManual,
  type NovoLancamento,
  type RepositorioLancamentos,
} from '../../src/application/lancamento-manual';
import type { NormalizedTransaction } from '../../src/domain/transactions';

const fonteFalsa = vi.hoisted(() => ({ criarLancamento: vi.fn() }));
const navegacao = vi.hoisted(() => ({
  redirect: vi.fn((destino: string) => {
    // Imita o erro do redirect() do Next: mesmo digest (NEXT_REDIRECT;tipo;url;307;).
    throw Object.assign(new Error(`NEXT_REDIRECT ${destino}`), {
      digest: `NEXT_REDIRECT;replace;${destino};307;`,
    });
  }),
}));

vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: () => Promise.resolve(fonteFalsa),
}));
vi.mock('next/navigation', () => ({ redirect: navegacao.redirect }));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: cache.revalidatePath }));

const BASE = 'https://app.qa.invalido';

/** Gerador determinístico (sem dependência nova) para testes de propriedade. */
function gerador(semente: number) {
  let estado = semente >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) dados.set(nome, valor);
  return dados;
}

function formatarBRL(centavos: number): string {
  const inteiro = String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${inteiro},${String(centavos % 100).padStart(2, '0')}`;
}

const CONTA = '11111111-1111-4111-8111-111111111111';
const CATEGORIA = '22222222-2222-4222-8222-222222222222';
const OUTRA_CONTA = '33333333-3333-4333-8333-333333333333';

function repositorioFalso(separarPorConta = true) {
  const contas = [{ id: CONTA, nome: 'Conta QA' }];
  const categorias = [{ id: CATEGORIA, nome: 'Categoria QA' }];
  const linhas: Array<{ id: string; contaId: string; baseKey: string; identityKey: string }> = [];
  const repositorio: RepositorioLancamentos = {
    listarContas: () => Promise.resolve(contas),
    listarCategorias: () => Promise.resolve(categorias),
    ultimosLancamentos: () => Promise.resolve([]),
    contarPorBaseKey: (contaId, baseKeys) => {
      const mapa = new Map<string, number>();
      for (const b of baseKeys) {
        mapa.set(
          b,
          linhas.filter((l) => (!separarPorConta || l.contaId === contaId) && l.baseKey === b)
            .length,
        );
      }
      return Promise.resolve(mapa);
    },
    inserir: async (l) => {
      await Promise.resolve();
      // Chave única (conta, identidade): a garantia final contra duplicata.
      if (linhas.some((x) => x.contaId === l.contaId && x.identityKey === l.identityKey)) {
        return 'ja_existia';
      }
      const id = `lin-${linhas.length + 1}`;
      linhas.push({ id, contaId: l.contaId, baseKey: l.baseKey, identityKey: l.identityKey });
      return { id };
    },
  };
  return { repositorio, linhas };
}

const hash = (texto: string) => createHash('sha256').update(texto).digest('hex');

const ENTRADA_VALIDA: NovoLancamento = {
  contaId: CONTA,
  data: '2026-10-05',
  descricao: 'Padaria QA',
  valor: '12,50',
  sentido: 'saida',
};

beforeEach(() => {
  fonteFalsa.criarLancamento.mockReset();
  navegacao.redirect.mockClear();
  cache.revalidatePath.mockClear();
});

describe('B4 QA: redirecionamento só para caminho interno (critério 2 e item 4)', () => {
  it('aceita caminhos internos simples', () => {
    expect(destinoSeguro('/transacoes')).toBe('/transacoes');
    expect(destinoSeguro('/transacoes?mes=2026-10')).toBe('/transacoes?mes=2026-10');
    // Veio de tests/ui/lancamento-manual (B13): o destino sai normalizado.
    expect(destinoSeguro('/a/../transacoes?mes=2026-10')).toBe('/transacoes?mes=2026-10');
  });

  it('rejeita protocolo-relativo, URL absoluta, http, javascript, texto vazio e ausente', () => {
    for (const ruim of [
      '//evil.com',
      '//evil.com/caminho',
      'https://evil.com',
      'http://evil.com',
      'javascript:alert(1)',
      'evil.com',
      '',
    ]) {
      expect(destinoSeguro(ruim), `aceitou ${JSON.stringify(ruim)}`).toBeUndefined();
    }
    expect(destinoSeguro(undefined)).toBeUndefined();
  });

  it('regressão BUG-1 (corrigido na r2): rejeita "/\\evil.com"', () => {
    // WHATWG: new URL('/\\evil.com', base).origin === 'https://evil.com'
    expect(new URL('/\\evil.com', BASE).origin).not.toBe(BASE);
    expect(destinoSeguro('/\\evil.com')).toBeUndefined();
  });

  it('regressão BUG-1 (corrigido na r2): rejeita "/\\t/evil.com"', () => {
    expect(new URL('/\t/evil.com', BASE).origin).not.toBe(BASE);
    expect(destinoSeguro('/\t/evil.com')).toBeUndefined();
  });

  it('propriedade: todo destino aceito continua na mesma origem ao ser resolvido', () => {
    const sortear = gerador(20261211);
    const alfabeto = ['/', '/', '\\', '\t', '\n', '\r', 'a', 'b', '.', ':', '%', '?', '#', '@'];
    const contraexemplos: string[] = [];
    for (let i = 0; i < 5000; i++) {
      const tamanho = 1 + Math.floor(sortear() * 6);
      let candidato = '/';
      for (let j = 0; j < tamanho; j++) {
        candidato += alfabeto[Math.floor(sortear() * alfabeto.length)];
      }
      const aceito = destinoSeguro(candidato);
      if (aceito === undefined) continue;
      if (new URL(aceito, BASE).origin !== BASE) contraexemplos.push(JSON.stringify(aceito));
    }
    expect(
      contraexemplos.slice(0, 5),
      `destinos aceitos que saem da origem (total ${contraexemplos.length})`,
    ).toEqual([]);
  });
});

describe('B4 QA: o valor digitado vai como texto, sem conversão (item 5)', () => {
  it.each([
    '1.234,56',
    '  12,50 ',
    '12.50',
    '1,234.56',
    '-5',
    '+5',
    '1,2,3',
    'abc',
    '',
    '0',
    '0,00',
    ' 12,50',
    '١٢,٥٠',
    '9999999999999999999,99',
  ])('monta a entrada com o valor exatamente como digitado: %j', (valor) => {
    const dados = formulario({
      contaId: CONTA,
      data: '2026-10-05',
      descricao: 'x',
      valor,
      sentido: 'saida',
      categoriaId: '',
    });
    expect(montarEntradaLancamento(dados).valor).toBe(valor);
    expect(lerValoresLancamento(dados).valor).toBe(valor);
  });

  it('categoria vazia não entra na entrada; categoria preenchida entra', () => {
    const base = { contaId: CONTA, data: '2026-10-05', descricao: 'x', valor: '1,00' };
    const semCategoria = montarEntradaLancamento(
      formulario({ ...base, sentido: 'entrada', categoriaId: '' }),
    );
    expect('categoriaId' in semCategoria).toBe(false);
    const comCategoria = montarEntradaLancamento(
      formulario({ ...base, sentido: 'entrada', categoriaId: CATEGORIA }),
    );
    expect(comCategoria.categoriaId).toBe(CATEGORIA);
  });

  it('a entrada sai inteira com os campos do formulário; sentido desconhecido vira saída', () => {
    // Veio de tests/ui/lancamento-manual (B13).
    const dados = formulario({
      contaId: CONTA,
      data: '2026-10-05',
      descricao: 'Padaria',
      valor: '1.234,56',
      sentido: 'entrada',
      categoriaId: '',
    });
    expect(montarEntradaLancamento(dados)).toEqual({
      contaId: CONTA,
      data: '2026-10-05',
      descricao: 'Padaria',
      valor: '1.234,56',
      sentido: 'entrada',
    });
    dados.set('sentido', 'x');
    expect(montarEntradaLancamento(dados).sentido).toBe('saida');
  });
});

describe('B4 QA: server action criarLancamentoAcao (critérios 2 e 3, item 6)', () => {
  it('só exporta funções async (exigência do "use server")', () => {
    const exportacoes = Object.entries(acoes);
    expect(exportacoes.length).toBeGreaterThan(0);
    for (const [nome, valor] of exportacoes) {
      expect(typeof valor, nome).toBe('function');
      expect((valor as { constructor: { name: string } }).constructor.name, nome).toBe(
        'AsyncFunction',
      );
    }
  });

  it('envia o valor da tela à fonte sem alterar nem somar', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, mensagem: 'ok' });
    await acoes.criarLancamentoAcao(
      null,
      formulario({
        contaId: CONTA,
        data: '2026-10-05',
        descricao: 'Padaria',
        valor: '1.234,56',
        sentido: 'entrada',
        categoriaId: '',
      }),
    );
    expect(fonteFalsa.criarLancamento).toHaveBeenCalledWith({
      contaId: CONTA,
      data: '2026-10-05',
      descricao: 'Padaria',
      valor: '1.234,56',
      sentido: 'entrada',
    });
  });

  it('erro da fonte com campos volta igual, sem redirecionar', async () => {
    const erro: ResultadoAcao = {
      ok: false,
      mensagem: 'Confira os campos destacados e tente de novo.',
      campos: {
        contaId: 'Escolha a conta.',
        data: 'Data inválida.',
        descricao: 'Descreva o lançamento.',
        valor: 'Valor inválido.',
        categoriaId: 'Categoria não encontrada.',
      },
    };
    fonteFalsa.criarLancamento.mockResolvedValue(erro);
    const resultado = await acoes.criarLancamentoAcao(null, formulario({ valor: 'abc' }));
    expect(resultado).toEqual(erro);
    expect(navegacao.redirect).not.toHaveBeenCalled();
  });

  it('sucesso sem redirecionarPara: devolve a mensagem e não redireciona', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, mensagem: 'Lançamento salvo.' });
    const resultado = await acoes.criarLancamentoAcao(null, formulario({ valor: '1,00' }));
    expect(resultado).toEqual({ ok: true, mensagem: 'Lançamento salvo.' });
    expect(navegacao.redirect).not.toHaveBeenCalled();
  });

  it('sucesso com redirecionarPara interno: redireciona para ele', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, redirecionarPara: '/contas' });
    await expect(acoes.criarLancamentoAcao(null, formulario({ valor: '1,00' }))).rejects.toThrow(
      'NEXT_REDIRECT /contas',
    );
  });

  it('sucesso com destino na própria tela: devolve a confirmação em vez de redirecionar', async () => {
    const salvo = { ok: true, mensagem: 'Lançamento salvo.', redirecionarPara: '/transacoes' };
    fonteFalsa.criarLancamento.mockResolvedValue(salvo);
    expect(await acoes.criarLancamentoAcao(null, formulario({ valor: '1,00' }))).toEqual(salvo);
    expect(navegacao.redirect).not.toHaveBeenCalled();
    expect(cache.revalidatePath).toHaveBeenCalledWith('/transacoes');
    expect(cache.revalidatePath).toHaveBeenCalledWith('/');
  });

  it.each(['//evil.com', 'https://evil.com', 'http://evil.com'])(
    'destino externo %j não redireciona',
    async (destino) => {
      fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, redirecionarPara: destino });
      const resultado = await acoes.criarLancamentoAcao(null, formulario({ valor: '1,00' }));
      expect(resultado).toEqual({ ok: true, redirecionarPara: destino });
      expect(navegacao.redirect).not.toHaveBeenCalled();
    },
  );

  it('regressão BUG-1 (corrigido na r2): destino "/\\evil.com" não redireciona', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, redirecionarPara: '/\\evil.com' });
    await acoes.criarLancamentoAcao(null, formulario({ valor: '1,00' })).catch(() => undefined);
    expect(navegacao.redirect).not.toHaveBeenCalled();
  });

  it('exceção da fonte vira mensagem genérica, sem vazar o texto do erro', async () => {
    fonteFalsa.criarLancamento.mockRejectedValue(
      new Error('conexão recusada em postgres://usuario:segredo@host valor 99,99'),
    );
    const resultado = await acoes.criarLancamentoAcao(null, formulario({ valor: '99,99' }));
    expect(resultado.ok).toBe(false);
    const texto = JSON.stringify(resultado);
    expect(texto).not.toContain('segredo');
    expect(texto).not.toContain('postgres');
    expect(texto).not.toContain('99,99');
    expect(navegacao.redirect).not.toHaveBeenCalled();
  });
});

describe('B4 QA: erros por campo com as chaves da fonte real (critério 1 e item 2)', () => {
  it('campos vazios geram erro nas chaves que o formulário usa como name', async () => {
    const { repositorio } = repositorioFalso();
    const r = await criarLancamentoManual(
      { repositorio, hash },
      { contaId: '', data: '', descricao: '', valor: '', sentido: 'saida' },
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const chaves = Object.keys(r.campos).sort();
    expect(chaves).toEqual(['contaId', 'data', 'descricao', 'valor'].sort());
    for (const chave of chaves) {
      expect(['contaId', 'data', 'descricao', 'valor', 'categoriaId']).toContain(chave);
    }
  });

  it.each([
    ['abc', 'valor'],
    ['1,2,3', 'valor'],
    ['0,00', 'valor'],
    ['-5', 'valor'],
    ['', 'valor'],
  ])('valor %j gera erro em campos.%s', async (valor, campo) => {
    const { repositorio } = repositorioFalso();
    const r = await criarLancamentoManual({ repositorio, hash }, { ...ENTRADA_VALIDA, valor });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.campos[campo as 'valor']).toBeTruthy();
  });

  it('data inexistente gera erro em campos.data; 29/02 de ano bissexto passa', async () => {
    const { repositorio } = repositorioFalso();
    const ruim = await criarLancamentoManual(
      { repositorio, hash },
      { ...ENTRADA_VALIDA, data: '2026-02-30' },
    );
    expect(ruim.ok).toBe(false);
    if (!ruim.ok) expect(ruim.campos.data).toBeTruthy();
    const bissexto = await criarLancamentoManual(
      { repositorio, hash },
      { ...ENTRADA_VALIDA, data: '2024-02-29' },
    );
    expect(bissexto.ok).toBe(true);
  });

  it('conta de outra fonte ou inexistente gera erro em campos.contaId', async () => {
    const { repositorio } = repositorioFalso();
    const r = await criarLancamentoManual(
      { repositorio, hash },
      { ...ENTRADA_VALIDA, contaId: OUTRA_CONTA },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campos.contaId).toBe('Conta não encontrada.');
  });

  it('categoria inexistente gera erro em campos.categoriaId', async () => {
    const { repositorio } = repositorioFalso();
    const r = await criarLancamentoManual(
      { repositorio, hash },
      { ...ENTRADA_VALIDA, categoriaId: OUTRA_CONTA },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campos.categoriaId).toBe('Categoria não encontrada.');
  });
});

describe('B4 QA: reenvio e concorrência do lançamento manual (item 1 do roteiro)', () => {
  it('um lançamento válido é gravado e a resposta diz criado', async () => {
    const { repositorio, linhas } = repositorioFalso();
    const r = await criarLancamentoManual({ repositorio, hash }, ENTRADA_VALIDA);
    expect(r).toEqual({ ok: true, criado: true, mensagem: 'Lançamento salvo.' });
    expect(linhas).toHaveLength(1);
  });

  // #278 opção (a): o dono decidiu que envio idêntico é compra nova (ocorrência 2), com aviso.
  // Antes, este teste esperava que não criasse segunda linha; a expectativa antiga foi revogada.
  it('reenvio idêntico grava segunda linha como ocorrência 2, com aviso (#278 opção (a))', async () => {
    const { repositorio, linhas } = repositorioFalso();
    const primeira = await criarLancamentoManual({ repositorio, hash }, ENTRADA_VALIDA);
    const segunda = await criarLancamentoManual({ repositorio, hash }, ENTRADA_VALIDA);
    expect(primeira).toEqual({ ok: true, criado: true, mensagem: 'Lançamento salvo.' });
    expect(segunda).toEqual({
      ok: true,
      criado: true,
      haviaIgual: true,
      mensagem: 'Já havia um lançamento igual neste dia; este foi gravado como outro.',
    });
    expect(linhas).toHaveLength(2);
    expect(linhas[0]?.baseKey).toBe(linhas[1]?.baseKey);
    expect(linhas[0]?.identityKey).not.toBe(linhas[1]?.identityKey);
  });

  // #278 opção (a): antes era it.fails (bug esperado). Agora é o comportamento decidido pelo dono.
  it('#278 (A43, BUG-2): duas compras idênticas de verdade (mesmo dia, valor e descrição) são gravadas as duas', async () => {
    // Pela identidade de transação (baseKey + ocorrência, CLAUDE.md), a segunda é outra ocorrência.
    const { repositorio, linhas } = repositorioFalso();
    const primeira = await criarLancamentoManual({ repositorio, hash }, ENTRADA_VALIDA);
    const segunda = await criarLancamentoManual({ repositorio, hash }, ENTRADA_VALIDA);
    expect(primeira.ok && primeira.criado).toBe(true);
    expect(segunda.ok && segunda.criado, segunda.ok ? segunda.mensagem : segunda.mensagem).toBe(
      true,
    );
    expect(linhas).toHaveLength(2);
  });

  it('duas submissões simultâneas idênticas gravam só uma linha', async () => {
    const { repositorio, linhas } = repositorioFalso();
    const [a, b] = await Promise.all([
      criarLancamentoManual({ repositorio, hash }, ENTRADA_VALIDA),
      criarLancamentoManual({ repositorio, hash }, ENTRADA_VALIDA),
    ]);
    expect(linhas).toHaveLength(1);
    const criados = [a, b].filter((r) => r.ok && r.criado).length;
    expect(criados).toBe(1);
  });

  it('propriedade: o valor enviado ao repositório tem o sinal e o módulo corretos', async () => {
    const sortear = gerador(11);
    for (let i = 0; i < 200; i++) {
      const centavos = 1 + Math.floor(sortear() * 99_999_999);
      const texto = formatarBRL(centavos);
      const sentido = sortear() < 0.5 ? 'saida' : 'entrada';
      const inseridos: NormalizedTransaction[] = [];
      const base = repositorioFalso().repositorio;
      const repositorio: RepositorioLancamentos = {
        ...base,
        inserir: async (l) => {
          await Promise.resolve();
          inseridos.push(l.tx);
          return { id: `x${i}` };
        },
      };
      const r = await criarLancamentoManual(
        { repositorio, hash },
        { ...ENTRADA_VALIDA, valor: texto, sentido, descricao: `Item ${i}` },
      );
      expect(r.ok, texto).toBe(true);
      const esperado = sentido === 'saida' ? -centavos : centavos;
      expect(inseridos[0]?.amount, `${texto} ${sentido}`).toBe(esperado);
    }
  });
});

describe('B4 QA r2: destino seguro mais agressivo (BUG-1, correção do dev)', () => {
  it('propriedade r2: 20000 candidatos com barras, controles e percentuais', () => {
    const sortear = gerador(278_2026);
    const alfabeto = [
      '/',
      '/',
      '/',
      '\\',
      '\\',
      '\t',
      '\n',
      '\r',
      '\u0000',
      '\u007f',
      ' ',
      ' ',
      '%',
      '2',
      'F',
      '5',
      'C',
      '.',
      '.',
      'a',
      ':',
      '@',
      '?',
      '#',
      '[',
      ']',
    ];
    const aceitos: string[] = [];
    const ruins: string[] = [];
    for (let i = 0; i < 20000; i++) {
      const tamanho = 1 + Math.floor(sortear() * 8);
      let candidato = '/';
      for (let j = 0; j < tamanho; j++) {
        candidato += alfabeto[Math.floor(sortear() * alfabeto.length)];
      }
      const aceito = destinoSeguro(candidato);
      if (aceito === undefined) continue;
      aceitos.push(aceito);
      const mesmaOrigem = new URL(aceito, BASE).origin === BASE;
      const limpo =
        ![...aceito].some(
          (c) => c === '\\' || c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f,
        ) && !aceito.startsWith('//');
      if (!mesmaOrigem || !limpo) ruins.push(JSON.stringify(aceito));
    }
    expect(ruins.slice(0, 5), `destinos aceitos fora do contrato (total ${ruins.length})`).toEqual(
      [],
    );
    // Garante que a propriedade não passou só porque recusou tudo.
    expect(aceitos.length).toBeGreaterThan(0);
  });

  it('caminho interno com espaço e query continua aceito', () => {
    expect(destinoSeguro('/transacoes?mes=2026-10&busca=cafe')).toBe(
      '/transacoes?mes=2026-10&busca=cafe',
    );
  });
});

describe('B4 QA r3: alvo do foco no erro (alvoDoFocoErro)', () => {
  it('sem erros, ou com erros vazios, não há alvo', () => {
    expect(alvoDoFocoErro(undefined)).toBeUndefined();
    expect(alvoDoFocoErro({})).toBeUndefined();
    expect(alvoDoFocoErro({ valor: '' })).toBeUndefined();
    expect(alvoDoFocoErro({ campo_que_nao_existe: 'x' })).toBeUndefined();
  });

  it('o primeiro inválido segue a ordem da tela, qualquer que seja o subconjunto', () => {
    const ordemTela = ['sentido', 'contaId', 'data', 'descricao', 'valor', 'categoriaId'];
    const sortear = gerador(3_278_2026);
    for (let i = 0; i < 2000; i++) {
      const marcados = ordemTela.filter(() => sortear() < 0.4);
      if (marcados.length === 0) continue;
      const campos = Object.fromEntries(marcados.map((n) => [n, 'Erro.']));
      expect(alvoDoFocoErro(campos), marcados.join(',')).toBe(marcados[0]);
    }
  });

  it('a ordem usada pelo foco bate com a ordem real dos campos no HTML do formulário', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { FormularioLancamento } =
      await import('../../src/components/lancamento/FormularioLancamento');
    const { formularioSintetico } = await import('../ui/vm-sinteticos');
    const vm = formularioSintetico();
    const html = renderToStaticMarkup(<FormularioLancamento vm={vm} />);
    const nomes: string[] = [
      ...new Set([...html.matchAll(/ name="([A-Za-z]+)"/g)].map((m): string => m[1] ?? '')),
    ];
    expect(nomes).toEqual(['sentido', 'contaId', 'data', 'descricao', 'valor', 'categoriaId']);
    for (let i = 0; i < nomes.length; i++) {
      const restantes: Record<string, string> = Object.fromEntries(
        nomes.slice(i).map((n): [string, string] => [n, 'Erro.']),
      );
      expect(alvoDoFocoErro(restantes)).toBe(nomes[i]);
    }
  });
});

describe('B4 QA r4: revalidação e tratamento de erro da ação (968eef9)', () => {
  it('sucesso com redirecionamento revalida /transacoes e / (painel) antes de redirecionar', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, redirecionarPara: '/contas' });
    await expect(acoes.criarLancamentoAcao(null, formulario({ valor: '1,00' }))).rejects.toThrow(
      'NEXT_REDIRECT /contas',
    );
    expect(cache.revalidatePath).toHaveBeenCalledWith('/transacoes');
    expect(cache.revalidatePath).toHaveBeenCalledWith('/');
  });

  it('sucesso sem redirecionamento também revalida as duas páginas', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, mensagem: 'Lançamento salvo.' });
    await acoes.criarLancamentoAcao(null, formulario({ valor: '1,00' }));
    const chamados: string[] = cache.revalidatePath.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(chamados.sort()).toEqual(['/', '/transacoes']);
  });

  it('erro de validação não revalida nada', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({
      ok: false,
      mensagem: 'x',
      campos: { valor: 'y' },
    });
    await acoes.criarLancamentoAcao(null, formulario({ valor: 'abc' }));
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it('o redirect da ação sai com o digest de redirecionamento (contrato do mock, que imita o Next)', async () => {
    fonteFalsa.criarLancamento.mockResolvedValue({ ok: true, redirecionarPara: '/contas' });
    const erro = await acoes
      .criarLancamentoAcao(null, formulario({ valor: '1,00' }))
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(Error);
    expect(erro).toHaveProperty('digest', 'NEXT_REDIRECT;replace;/contas;307;');
  });

  it('unstable_rethrow do Next relança o redirect (digest NEXT_REDIRECT) e deixa passar TypeError', async () => {
    const real = await vi.importActual<typeof import('next/navigation')>('next/navigation');
    const redirecionamento = Object.assign(new Error('NEXT_REDIRECT'), {
      digest: 'NEXT_REDIRECT;replace;/transacoes;307;',
    });
    expect(() => real.unstable_rethrow(redirecionamento)).toThrow();
    let lancado: unknown;
    try {
      real.unstable_rethrow(redirecionamento);
    } catch (e) {
      lancado = e;
    }
    expect(lancado).toBe(redirecionamento);
    // Erro comum de transporte: não é relançado, então o componente mostra a mensagem.
    expect(() => real.unstable_rethrow(new TypeError('Failed to fetch'))).not.toThrow();
  });

  it('envio do formulário: o catch chama unstable_rethrow antes de mostrar a falha (leitura do código)', () => {
    // Sem jsdom não dá para montar o componente; conferimos a ordem no código-fonte.
    const fonte = readFileSync(
      new URL('../../src/components/lancamento/enviar-lancamento.ts', import.meta.url),
      'utf8',
    );
    expect(fonte).toMatch(/import \{[^}]*unstable_rethrow[^}]*\} from 'next\/navigation'/);
    const catchBloco = fonte.slice(fonte.indexOf('} catch (erro) {'));
    const posRethrow = catchBloco.indexOf('unstable_rethrow(erro);');
    const posMensagem = catchBloco.indexOf('Não foi possível confirmar');
    expect(posRethrow).toBeGreaterThan(-1);
    expect(posMensagem).toBeGreaterThan(posRethrow);
  });

  it('componente: chama a ação só por enviarLancamento, sem catch próprio (leitura do código)', () => {
    const fonte = readFileSync(
      new URL('../../src/components/lancamento/FormularioLancamento.tsx', import.meta.url),
      'utf8',
    );
    expect(fonte).toContain('await enviarLancamento(() => acao(null, formData))');
    expect(fonte.match(/\bacao\(/g)).toHaveLength(1);
    expect(fonte).not.toMatch(/\bcatch\b/);
  });
});
