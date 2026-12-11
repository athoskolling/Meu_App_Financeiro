// QA da X3 (issue #202, ADR-0032, contrato v2). Dados sintéticos: só a prévia e strings geradas.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import { TabelaLinhasExtraidas } from '../../src/components/importar/TabelaLinhasExtraidas';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { formatarMoedaPrevia } from '../../src/components/previa/formatar';
import {
  OPCOES_CATEGORIA_PREVIA,
  OPCOES_CONTA_PREVIA,
} from '../../src/components/previa/transacoes';
import { obterSeletorRevisaoPrevia } from '../../src/composicao/demonstracao';
import {
  PAGINAS,
  PARAMETROS_URL,
  hrefContas,
  hrefEntrar,
  hrefImportar,
  hrefPainel,
  hrefRevisao,
  hrefTransacoes,
  type LinhaExtraidaVM,
} from '../../src/contrato';
import { criarFonteReal } from '../../src/infrastructure/fonte-real';
import { contarLinhasTbody, extrairTags, obterAtributo, temAtributo } from '../ui/html';

// Gerador determinístico (LCG): os casos aleatórios são reproduzíveis.
function gerador(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// Caracteres difíceis: &, #, +, %, =, ?, espaço, acento, emoji, aspas, tag, U+2212. Sem surrogates soltos.
const DIFICEIS = [
  'a',
  'Z',
  '0',
  ' ',
  '&',
  '#',
  '+',
  '%',
  '=',
  '?',
  '/',
  'é',
  'ã',
  'ç',
  '😀',
  '\t',
  '"',
  "'",
  '<',
  '>',
  '中',
  ' ',
  '−',
  '-',
  ';',
  '\\',
];

function textoAleatorio(r: () => number, min: number, max: number): string {
  const tamanho = min + Math.floor(r() * (max - min + 1));
  let saida = '';
  for (let i = 0; i < tamanho; i += 1) {
    saida += DIFICEIS[Math.floor(r() * DIFICEIS.length)];
  }
  return saida;
}

function paramsDe(href: string): URLSearchParams {
  return new URL(href, 'http://local.test').searchParams;
}

const ROTULO_CONTA = new Map(OPCOES_CONTA_PREVIA.map((o) => [o.valor, o.rotulo]));
// A prévia tem contas; o `?? vazio` só existe para o compilador com noUncheckedIndexedAccess.
const PRIMEIRA_CONTA = OPCOES_CONTA_PREVIA[0] ?? { valor: '', rotulo: '' };

describe('X3 QA: texto livre sobrevive ao link (propriedade)', () => {
  it('busca com &, #, +, %, =, espaço, acento e emoji volta igual ao ser lida pelo servidor', () => {
    const r = gerador(20261210);
    for (let i = 0; i < 400; i += 1) {
      const busca = textoAleatorio(r, 1, 24);
      const href = hrefTransacoes({ busca });
      expect(paramsDe(href).get(PARAMETROS_URL.busca), `busca=${JSON.stringify(busca)}`).toBe(
        busca,
      );
      // Nada de caractere cru que quebre o link: espaço e # nunca aparecem sem codificar.
      const query = href.slice(href.indexOf('?') + 1);
      expect(query).not.toMatch(/[ #]/);
    }
  });

  it('os quatro filtros juntos voltam intactos (mês, conta, categoria, busca)', () => {
    const r = gerador(7);
    for (let i = 0; i < 200; i += 1) {
      const entrada = {
        mes: '2026-09',
        conta: textoAleatorio(r, 1, 8),
        categoria: textoAleatorio(r, 1, 8),
        busca: textoAleatorio(r, 1, 16),
      };
      const p = paramsDe(hrefTransacoes(entrada));
      expect(p.get('mes')).toBe(entrada.mes);
      expect(p.get('conta')).toBe(entrada.conta);
      expect(p.get('categoria')).toBe(entrada.categoria);
      expect(p.get('busca')).toBe(entrada.busca);
    }
  });

  it('importId com caracteres estranhos volta intacto no link de revisão', () => {
    const r = gerador(99);
    for (let i = 0; i < 200; i += 1) {
      const importId = textoAleatorio(r, 1, 20);
      expect(paramsDe(hrefRevisao({ importId })).get('importId')).toBe(importId);
    }
  });
});

describe('X3 QA: parâmetros vazios e ausentes não geram lixo na URL', () => {
  it('campos vazios ou ausentes saem do link (nada de ?busca= nem ?conta=)', () => {
    expect(hrefTransacoes({ busca: '' })).toBe('/transacoes');
    expect(hrefTransacoes({ mes: '', conta: '', categoria: '', busca: '' })).toBe('/transacoes');
    expect(hrefTransacoes({ mes: undefined, conta: undefined })).toBe('/transacoes');
    expect(hrefPainel({ mes: '' })).toBe('/');
    expect(hrefRevisao({ importId: '' })).toBe('/importar/revisar');
    expect(hrefTransacoes()).not.toContain('?');
  });

  it('ordem dos parâmetros é fixa (mes, conta, categoria, busca)', () => {
    expect(hrefTransacoes({ busca: 'x', categoria: 'k', conta: 'c', mes: '2026-01' })).toBe(
      '/transacoes?mes=2026-01&conta=c&categoria=k&busca=x',
    );
  });

  it('PARAMETROS_URL tem os nomes que a página lê e o formulário escreve', () => {
    expect(PARAMETROS_URL).toEqual({
      mes: 'mes',
      conta: 'conta',
      categoria: 'categoria',
      busca: 'busca',
      importId: 'importId',
    });
  });

  it('as funções de href batem com PAGINAS (sem barra sobrando)', () => {
    expect(hrefPainel()).toBe(PAGINAS.painel);
    expect(hrefContas()).toBe(PAGINAS.contas);
    expect(hrefImportar()).toBe(PAGINAS.importar);
    expect(hrefEntrar()).toBe(PAGINAS.entrar);
    expect(hrefRevisao()).toBe(PAGINAS.revisao);
    expect(hrefTransacoes()).toBe(PAGINAS.transacoes);
  });
});

describe('X3 QA: /transacoes tolera URL antiga, ids errados e lixo', () => {
  it('links antigos ?q= e ?estado= são ignorados sem quebrar a página', async () => {
    const base = renderToStaticMarkup(await PaginaTransacoes({}));
    const antigo = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ q: 'uber', estado: 'x' }) }),
    );
    expect(contarLinhasTbody(antigo)).toBe(contarLinhasTbody(base));
    expect(antigo).toContain('Transações');
  });

  it('id de conta desconhecido vira "sem filtro" e nenhuma opção real fica selecionada', async () => {
    const base = renderToStaticMarkup(await PaginaTransacoes({}));
    const html = renderToStaticMarkup(
      await PaginaTransacoes({
        searchParams: Promise.resolve({ conta: 'id-que-nao-existe', categoria: 'Mercado' }),
      }),
    );
    expect(contarLinhasTbody(html)).toBe(contarLinhasTbody(base));
    const opcoes = extrairTags(html, 'option');
    const selecionadas = opcoes.filter((o) => temAtributo(o.attrs, 'selected'));
    for (const o of selecionadas) {
      expect(obterAtributo(o.attrs, 'value')).toBe('');
    }
  });

  it('rótulo antigo no lugar do id ("Santander") não filtra', async () => {
    const base = renderToStaticMarkup(await PaginaTransacoes({}));
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ conta: 'Santander' }) }),
    );
    expect(contarLinhasTbody(html)).toBe(contarLinhasTbody(base));
  });

  it('id válido filtra e fica selecionado no select', async () => {
    const id = PRIMEIRA_CONTA.valor;
    expect(id).not.toBe('');
    const base = renderToStaticMarkup(await PaginaTransacoes({}));
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ conta: id }) }),
    );
    expect(contarLinhasTbody(html)).toBeLessThan(contarLinhasTbody(base));
    const marcada = extrairTags(html, 'option').find((o) => temAtributo(o.attrs, 'selected'));
    expect(obterAtributo(marcada?.attrs ?? '', 'value')).toBe(id);
  });

  it('arrays, mês inválido e campos vazios não quebram nem filtram', async () => {
    const base = renderToStaticMarkup(await PaginaTransacoes({}));
    const casos: Record<string, string | string[]>[] = [
      { busca: ['uber', 'zaffari'] },
      { conta: ['nubank-conta'] },
      { mes: '2026-13' },
      { mes: '2026-9' },
      { conta: '', categoria: '', busca: '' },
    ];
    for (const params of casos) {
      const html = renderToStaticMarkup(
        await PaginaTransacoes({ searchParams: Promise.resolve(params) }),
      );
      expect(contarLinhasTbody(html), JSON.stringify(params)).toBe(contarLinhasTbody(base));
    }
  });

  it('busca com HTML é escapada, e & # % acentuados voltam no campo', async () => {
    const malicioso = await PaginaTransacoes({
      searchParams: Promise.resolve({ busca: '<img src=x onerror=1>' }),
    });
    const htmlMal = renderToStaticMarkup(malicioso);
    expect(htmlMal).not.toContain('<img src=x');
    expect(htmlMal).toContain('&lt;img');

    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ busca: 'pão & café # 100%' }) }),
    );
    expect(html).toContain('value="pão &amp; café # 100%"');
  });

  it('o formulário envia os nomes do contrato (busca, conta, categoria, mes) e não "q"', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({ mes: '2026-09' }) }),
    );
    expect(html).toContain('name="busca"');
    expect(html).toContain('name="conta"');
    expect(html).toContain('name="categoria"');
    expect(html).toContain('name="mes"');
    expect(html).not.toMatch(/name="q"/);
    expect(html).not.toMatch(/name="estado"/);
  });
});

describe('X3 QA: opções de filtro são ids, sem "Todas" no VM da prévia', () => {
  it('opcoesConta e opcoesCategoria não trazem "Todas" e têm valor/rotulo', async () => {
    const vm = await fontePrevia.transacoes({});
    for (const o of [...vm.opcoesConta, ...vm.opcoesCategoria]) {
      expect(o.rotulo).not.toMatch(/^todas?$/i);
      expect(o.valor).not.toMatch(/^todas?$/i);
      expect(typeof o.valor).toBe('string');
      expect(o.valor.length).toBeGreaterThan(0);
    }
  });

  it('filtro por cada id resulta só em linhas daquela conta, e filtroConta devolve o id', async () => {
    const base = await fontePrevia.transacoes({});
    for (const { valor } of OPCOES_CONTA_PREVIA) {
      const vm = await fontePrevia.transacoes({ conta: valor });
      expect(vm.filtroConta).toBe(valor);
      const rotulo = ROTULO_CONTA.get(valor);
      for (const linha of vm.linhas) expect(linha.conta).toBe(rotulo);
      expect(vm.linhas.map((l) => l.id)).toEqual(
        base.linhas.filter((l) => l.conta === rotulo).map((l) => l.id),
      );
    }
  });

  it('conta e categoria combinadas são a interseção das listas', async () => {
    const base = await fontePrevia.transacoes({});
    for (const conta of OPCOES_CONTA_PREVIA) {
      for (const cat of OPCOES_CATEGORIA_PREVIA) {
        const vm = await fontePrevia.transacoes({ conta: conta.valor, categoria: cat.valor });
        const esperado = base.linhas
          .filter((l) => l.conta === conta.rotulo && l.categoria === cat.rotulo)
          .map((l) => l.id);
        expect(vm.linhas.map((l) => l.id)).toEqual(esperado);
      }
    }
  });

  it('um rótulo no lugar do id, ou id vazio, não filtra', async () => {
    const base = await fontePrevia.transacoes({});
    const rotulo = PRIMEIRA_CONTA.rotulo;
    expect(rotulo).not.toBe('');
    for (const conta of [rotulo, '', 'Todas', 'todas']) {
      const vm = await fontePrevia.transacoes({ conta });
      expect(vm.filtroConta, conta).toBeUndefined();
      expect(vm.linhas.length, conta).toBe(base.linhas.length);
    }
  });

  it('busca ignora caixa e espaços das pontas (mesmo resultado)', async () => {
    const ids = (busca: string) =>
      fontePrevia.transacoes({ busca }).then((vm) => vm.linhas.map((l) => l.id));
    const a = await ids('padaria');
    expect(a.length).toBeGreaterThan(0);
    expect(await ids('PADARIA')).toEqual(a);
    expect(await ids('  padaria  ')).toEqual(a);
  });

  it('mês fora da prévia cai no mês atual; mês de setembro muda o título', async () => {
    const atual = await fontePrevia.transacoes({});
    expect((await fontePrevia.transacoes({ mes: '2026-02' })).mesTitulo).toBe(atual.mesTitulo);
    expect((await fontePrevia.transacoes({ mes: '2026-09' })).mesTitulo).not.toBe(atual.mesTitulo);
  });
});

describe('X3 QA: campos removidos saíram dos ViewModels da prévia', () => {
  it('TransacoesVM não tem rotuloMesAnterior nem podeVoltarMes/podeAvancarMes', async () => {
    const vm = await fontePrevia.transacoes({});
    const chaves = Object.keys(vm);
    for (const proibida of ['rotuloMesAnterior', 'podeVoltarMes', 'podeAvancarMes', 'emPrevia']) {
      expect(chaves).not.toContain(proibida);
    }
    expect(vm.hrefMesAnterior).toBeDefined();
  });

  it('ResumoPainelVM não tem podeVoltarMes/podeAvancarMes/emPrevia; o link diz se pode', async () => {
    const painel = await fontePrevia.painel();
    const chaves = Object.keys(painel);
    for (const proibida of ['podeVoltarMes', 'podeAvancarMes', 'emPrevia']) {
      expect(chaves).not.toContain(proibida);
    }
    expect(painel.hrefMesAnterior).toBeDefined();
  });

  it('ResumoSyncHeader só tem rotuloStatus (modo fica em fonte.modo)', async () => {
    expect(Object.keys(await fontePrevia.cabecalho())).toEqual(['rotuloStatus']);
    expect(fontePrevia.modo).toBe('previa');
  });

  it('RevisarPrintVM não carrega barrasPrevia, estadosPrevia nem demo', async () => {
    for (const importId of ['aguardando', 'erro', 'confere', 'confirmado']) {
      const vm = await fontePrevia.revisarPrint({ importId });
      const chaves = Object.keys(vm);
      for (const proibida of ['barrasPrevia', 'estadosPrevia', 'demo']) {
        expect(chaves).not.toContain(proibida);
      }
    }
  });

  it('LinhaExtraidaVM não tem dataEdicao nem valorEdicao; a edição vem em edicao', async () => {
    const vm = await fontePrevia.revisarPrint({ importId: 'aguardando' });
    for (const linha of vm.linhas) {
      const chaves = Object.keys(linha);
      expect(chaves).not.toContain('dataEdicao');
      expect(chaves).not.toContain('valorEdicao');
    }
    expect(vm.linhas.some((l) => l.edicao !== undefined)).toBe(true);
  });
});

describe('X3 QA: formato do dinheiro (ADR-0032, item a) com oráculo independente', () => {
  // Oráculo escrito de novo, sem reaproveitar o código da prévia.
  function oraculo(n: number): string {
    const abs = Math.abs(n);
    const reais = Math.trunc(abs / 100)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const centavos = String(abs % 100).padStart(2, '0');
    const sinal = n < 0 ? '−' : n > 0 ? '+' : '';
    return `${sinal}R$ ${reais},${centavos}`;
  }

  it('propriedade: com comSinal bate com o oráculo e usa U+2212 (nunca hífen)', () => {
    const r = gerador(12345);
    for (let i = 0; i < 1000; i += 1) {
      const n = Math.floor((r() * 2 - 1) * 1e12);
      const texto = formatarMoedaPrevia(n, { comSinal: true });
      expect(texto).toBe(oraculo(n));
      expect(texto).not.toContain('-');
      expect(texto.split('−').length - 1).toBe(n < 0 ? 1 : 0);
    }
  });

  it('bordas: zero, centavo, cem, mil, negativo e limite seguro', () => {
    const casos: [number, string][] = [
      [0, 'R$ 0,00'],
      [-0, 'R$ 0,00'],
      [1, '+R$ 0,01'],
      [-1, '−R$ 0,01'],
      [99, '+R$ 0,99'],
      [100, '+R$ 1,00'],
      [999, '+R$ 9,99'],
      [1000, '+R$ 10,00'],
      [100000, '+R$ 1.000,00'],
      [-123456789, '−R$ 1.234.567,89'],
      [Number.MAX_SAFE_INTEGER, oraculo(Number.MAX_SAFE_INTEGER)],
    ];
    for (const [n, esperado] of casos) {
      expect(formatarMoedaPrevia(n, { comSinal: true }), String(n)).toBe(esperado);
    }
  });

  it('sem comSinal, positivo não ganha "+" (o "+" é só para entrada na tela)', () => {
    expect(formatarMoedaPrevia(320000)).toBe('R$ 3.200,00');
    expect(formatarMoedaPrevia(0, { comSinal: true })).toBe('R$ 0,00');
  });

  it('valor não inteiro ou inseguro é recusado, não arredondado em silêncio', () => {
    expect(() => formatarMoedaPrevia(1.5)).toThrow();
    expect(() => formatarMoedaPrevia(Number.NaN)).toThrow();
    expect(() => formatarMoedaPrevia(Number.MAX_SAFE_INTEGER + 2)).toThrow();
  });

  it('todo EdicaoValorVM da prévia traz prefixo −R$ ou +R$ e valorInicial sem sinal', async () => {
    for (const importId of ['aguardando', 'erro', 'confere', 'confirmado']) {
      const vm = await fontePrevia.revisarPrint({ importId });
      for (const linha of vm.linhas) {
        if (!linha.edicao) continue;
        expect(['−R$', '+R$']).toContain(linha.edicao.prefixo);
        expect(linha.edicao.valorInicial).not.toMatch(/[+\-−]/);
      }
    }
  });

  it('a tabela escreve o prefixo que o VM manda (sem −R$ fixo)', () => {
    const base = {
      dataCurta: '12 out',
      descricao: 'Pix recebido sintético',
      duplicada: false,
      situacao: 'Revisar' as const,
      tomSituacao: 'aviso' as const,
    };
    const linhas: LinhaExtraidaVM[] = [
      {
        ...base,
        id: 'entrada',
        edicao: {
          chave: 'k1',
          prefixo: '+R$',
          valorInicial: '32,00',
          rotuloCampo: 'Valor entrada',
        },
      },
      {
        ...base,
        id: 'saida',
        edicao: { chave: 'k2', prefixo: '−R$', valorInicial: '31,50', rotuloCampo: 'Valor saída' },
      },
    ];
    const html = renderToStaticMarkup(<TabelaLinhasExtraidas linhas={linhas} />);
    expect(html).toContain('+R$');
    expect(html.split('−R$').length - 1).toBe(1);
    // A linha de entrada não pode levar o sinal de saída: confere o prefixo de cada campo.
    const campos = extrairTags(html, 'label');
    expect(campos).toHaveLength(2);
    const [entrada] = campos;
    expect(entrada?.conteudo).toContain('+R$');
    expect(entrada?.conteudo).not.toContain('−R$');
  });
});

describe('X3 QA: revisão de print (importId e seletor da prévia)', () => {
  it('importId desconhecido, vazio ou em array cai em aguardando (página idêntica à sem parâmetro)', async () => {
    const base = renderToStaticMarkup(await PaginaRevisarPrint({}));
    const casos: Record<string, string | string[]>[] = [
      { importId: 'nao-existe' },
      { importId: '' },
      { importId: ['erro'] },
      { importId: '__proto__' },
      { importId: 'constructor' },
    ];
    for (const params of casos) {
      const html = renderToStaticMarkup(
        await PaginaRevisarPrint({ searchParams: Promise.resolve(params) }),
      );
      expect(html, JSON.stringify(params)).toBe(base);
    }
    const vm = await fontePrevia.revisarPrint({ importId: 'nao-existe' });
    expect(vm.importId).toBe('aguardando');
    expect(vm.estado).toBe('aguardando');
  });

  it('importId=erro mostra o cenário de saldo que diverge', async () => {
    const vm = await fontePrevia.revisarPrint({ importId: 'erro' });
    expect(vm.importId).toBe('erro');
    expect(vm.estado).toBe('nao_confere');
  });

  it('o parâmetro antigo ?estado= é ignorado na revisão', async () => {
    const base = renderToStaticMarkup(await PaginaRevisarPrint({}));
    const html = renderToStaticMarkup(
      await PaginaRevisarPrint({ searchParams: Promise.resolve({ estado: 'confere' }) }),
    );
    expect(html).toBe(base);
  });

  it('seletor de cenários: só na prévia, com os links de hrefRevisao e um ativo', async () => {
    const seletor = await obterSeletorRevisaoPrevia(fontePrevia, 'erro');
    expect(seletor?.map((e) => e.href)).toEqual(
      ['aguardando', 'erro', 'confere', 'confirmado'].map((importId) => hrefRevisao({ importId })),
    );
    expect(seletor?.filter((e) => e.ativo).map((e) => e.href)).toEqual([
      hrefRevisao({ importId: 'erro' }),
    ]);
  });

  it('a fonte real nunca recebe o seletor (nem com importId de cenário)', async () => {
    expect(await obterSeletorRevisaoPrevia(criarFonteReal(), 'erro')).toBeUndefined();
    expect(await obterSeletorRevisaoPrevia({ modo: 'real' }, 'confere')).toBeUndefined();
  });

  it('importId com acento e espaço vira link codificado (sem quebrar o seletor)', async () => {
    const seletor = await obterSeletorRevisaoPrevia(fontePrevia, 'pão & café');
    // Cai em aguardando; o link do cenário continua bem formado.
    expect(seletor?.find((e) => e.ativo)?.href).toBe(hrefRevisao({ importId: 'aguardando' }));
    expect(seletor?.every((e) => !/[ &#]/.test(e.href.slice(e.href.indexOf('?') + 1)))).toBe(true);
  });
});

describe('X3 QA: caminhos do contrato são os do app', () => {
  it('PAGINAS tem exatamente os caminhos da ADR-0032', () => {
    expect(PAGINAS).toEqual({
      painel: '/',
      transacoes: '/transacoes',
      contas: '/contas',
      importar: '/importar',
      revisao: '/importar/revisar',
      entrar: '/entrar',
    });
  });
});
