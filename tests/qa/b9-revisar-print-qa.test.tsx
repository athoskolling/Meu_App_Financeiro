import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { revalidatePath } from 'next/cache';
import PaginaRevisarPrint from '../../src/app/(app)/importar/revisar/page';
import {
  adicionarLinhaAcao,
  confirmarImportacaoAcao,
  descartarLinhaAcao,
  descartarLinhasAcao,
  editarLinhaAcao,
} from '../../src/app/(app)/importar/revisar/acoes';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import {
  executarAcao,
  idsParaDescartar,
  validarNovaLinha,
  validarValorEditado,
} from '../../src/components/importar/revisao-acoes';
import { obterFonte } from '../../src/composicao/fonte';
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import {
  PAGINAS,
  hrefImportar,
  hrefPainel,
  hrefRevisao,
  type FonteDeDados,
  type ResultadoAcao,
  type RevisarPrintVM,
} from '../../src/contrato';
import { extrairLinks, extrairTags, obterAtributo, temAtributo, textoLimpo } from '../ui/html';

// Fonte e cache falsos só para as Server Actions. O resto (página, componentes) roda de verdade.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../src/composicao/fonte', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/composicao/fonte')>();
  return { ...real, obterFonte: vi.fn(real.obterFonte) };
});

const RAIZ = process.cwd();
const ARQUIVOS_B9 = [
  'src/components/importar/TelaRevisarPrint.tsx',
  'src/components/importar/TabelaLinhasExtraidas.tsx',
  'src/components/importar/FormularioNovaLinha.tsx',
  'src/components/importar/revisao-acoes.ts',
  'src/app/(app)/importar/revisar/acoes.ts',
  'src/app/(app)/importar/revisar/page.tsx',
];

function lerFonte(arquivo: string): string {
  return readFileSync(path.join(RAIZ, arquivo), 'utf8');
}

function botao(html: string, inicio: string) {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo).startsWith(inicio));
}

function renderPagina(importId: string) {
  return PaginaRevisarPrint({ searchParams: Promise.resolve({ importId }) }).then((el) =>
    renderToStaticMarkup(el),
  );
}

/** Fonte falsa: cada chamada de ação responde de acordo com `resposta(linhaId)`. */
function fonteFalsa(overrides: Partial<Record<keyof FonteDeDados, unknown>>): FonteDeDados {
  return { modo: 'previa', ...overrides } as unknown as FonteDeDados;
}

const OK: ResultadoAcao = { ok: true };

describe('B9 QA: estados da prévia (4 cenários demonstráveis)', () => {
  it('o seletor "Estados da prévia" tem os 4 cenários com href de paginas.ts e um marcado como atual', async () => {
    const esperados = [
      { codigo: 'aguardando', rotulo: 'Aguardando' },
      { codigo: 'erro', rotulo: 'Saldo diverge' },
      { codigo: 'confere', rotulo: 'Saldo confere' },
      { codigo: 'confirmado', rotulo: 'Confirmado' },
    ];
    for (const { codigo, rotulo } of esperados) {
      const html = await renderPagina(codigo);
      const nav = html.match(/<nav[^>]*aria-label="Estados da prévia"[\s\S]*?<\/nav>/)?.[0] ?? '';
      expect(nav, `nav ausente em ${codigo}`).not.toBe('');
      const links = extrairLinks(nav);
      expect(links.map((l) => l.texto)).toEqual([
        'Aguardando',
        'Saldo diverge',
        'Saldo confere',
        'Confirmado',
      ]);
      expect(links.map((l) => l.href)).toEqual(
        esperados.map((e) => hrefRevisao({ importId: e.codigo })),
      );
      const atual = extrairTags(nav, 'a').filter(
        (a) => obterAtributo(a.attrs, 'aria-current') === 'page',
      );
      expect(atual).toHaveLength(1);
      expect(textoLimpo(atual[0]!.conteudo)).toBe(rotulo);
    }
  });

  it('aguardando e erro: Confirmar desabilitado e motivo de bloqueio visível', async () => {
    for (const codigo of ['aguardando', 'erro']) {
      const html = await renderPagina(codigo);
      const confirmar = botao(html, 'Confirmar 5 lançamentos');
      expect(temAtributo(confirmar!.attrs, 'disabled')).toBe(true);
      expect(html).toContain('Corrija a linha em destaque até o saldo conferir.');
    }
  });

  it('confere: Confirmar habilitado; confirmado: sem Confirmar e com resumo final', async () => {
    const confere = await renderPagina('confere');
    expect(temAtributo(botao(confere, 'Confirmar 5 lançamentos')!.attrs, 'disabled')).toBe(false);

    const confirmado = await renderPagina('confirmado');
    expect(botao(confirmado, 'Confirmar')).toBeUndefined();
    expect(confirmado).toContain('data-resumo-final');
    expect(confirmado).toContain('5 lançamentos confirmados e gravados.');
  });
});

describe('B9 QA: o estado de confirmação vem do VM, não é recalculado na tela', () => {
  it('podeConfirmar=false vence mesmo com estadoSelo "confere" e todas as linhas OK', () => {
    const base = obterRevisarPrintPrevia('confere');
    const vm: RevisarPrintVM = {
      ...base,
      estadoSelo: 'confere',
      confirmacao: {
        status: 'pendente',
        podeConfirmar: false,
        rotuloBotao: 'Confirmar 5 lançamentos',
        mensagemBloqueio: 'Bloqueio vindo do VM.',
      },
    };
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={acoesVazias()} />);
    expect(temAtributo(botao(html, 'Confirmar')!.attrs, 'disabled')).toBe(true);
    expect(html).toContain('Bloqueio vindo do VM.');
  });

  it('podeConfirmar=true vence mesmo com estadoSelo "nao_confere" (a tela não deduz o bloqueio)', () => {
    const base = obterRevisarPrintPrevia('erro');
    const vm: RevisarPrintVM = {
      ...base,
      estadoSelo: 'nao_confere',
      confirmacao: {
        status: 'pendente',
        podeConfirmar: true,
        rotuloBotao: 'Confirmar 5 lançamentos',
      },
    };
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={acoesVazias()} />);
    expect(temAtributo(botao(html, 'Confirmar')!.attrs, 'disabled')).toBe(false);
  });
});

describe('B9 QA: resumo final (regra do CTO sobre B9-QA-3)', () => {
  it('usa o resumoFinal do VM quando ele vem', async () => {
    const html = await renderPagina('confirmado');
    expect(html).toContain('lidas · 5 novas · 2 já existentes · 1 corrigida');
  });

  // Regra do CTO: a tela não monta texto de totais. O resumo vem pronto do VM, com J (corrigidas).
  it('(a) com o VM da prévia confirmado, o resumo exibido traz "corrig" (J)', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('confirmado')} />,
    );
    const resumo = html.match(/data-resumo-final[^>]*>([^<]*)</)?.[1] ?? '';
    expect(resumo).toMatch(/corrig/);
  });

  it('(b) sem resumoFinal: não há data-resumo-final nem texto de totais montado pela tela', () => {
    const base = obterRevisarPrintPrevia('confirmado');
    const vm: RevisarPrintVM = { ...base, resumoFinal: undefined };
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} />);
    expect(html).not.toContain('data-resumo-final');
    // Totais montados pela tela teriam esta forma: "N lidas · M novas · K ...".
    expect(html).not.toMatch(/\d+ lidas · /);
    // O que sobra no lugar: a mensagem de confirmação e o link para o painel.
    expect(html).toContain('5 lançamentos confirmados e gravados.');
    expect(extrairLinks(html).map((l) => l.texto)).toContain('Ver no painel');
  });
});

describe('B9 QA: Server Actions (fonte falsa)', () => {
  beforeEach(() => {
    vi.mocked(revalidatePath).mockClear();
    vi.mocked(obterFonte).mockClear();
  });

  it('editarLinhaAcao e adicionarLinhaAcao repassam o resultado e revalidam só em sucesso', async () => {
    const editar = vi
      .fn()
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce({ ok: false, mensagem: 'Valor inválido.' });
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ editarLinhaImportada: editar }));
    expect(await editarLinhaAcao({ importId: 'i1', linhaId: 'l1', valor: '31,50' })).toEqual(OK);
    expect(revalidatePath).toHaveBeenCalledWith(PAGINAS.revisao);

    vi.mocked(revalidatePath).mockClear();
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ editarLinhaImportada: editar }));
    expect(await editarLinhaAcao({ importId: 'i1', linhaId: 'l1', valor: 'x' })).toEqual({
      ok: false,
      mensagem: 'Valor inválido.',
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('descartarLinhasAcao: todas OK, descarta na ordem e revalida', async () => {
    const chamadas: string[] = [];
    const descartar = vi.fn((entrada: { linhaId: string }) => {
      chamadas.push(entrada.linhaId);
      return Promise.resolve(OK);
    });
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ descartarLinhaImportada: descartar }));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.ok).toBe(true);
    expect(chamadas).toEqual(['a', 'b', 'c']);
    expect(revalidatePath).toHaveBeenCalledWith(PAGINAS.revisao);
  });

  it('descartarLinhasAcao: para no primeiro erro (a 3ª linha não é chamada)', async () => {
    const descartar = vi
      .fn()
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' })
      .mockResolvedValue(OK);
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ descartarLinhaImportada: descartar }));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.ok).toBe(false);
    expect(descartar).toHaveBeenCalledTimes(2);
  });

  // Regressão B9-QA-1 (corrigido em c2f36ea) (alto): falha no meio do "Descartar print". A linha "a" já foi descartada no
  // banco, mas a ação não revalida a tela (atualizarTela só revalida em ok) e a mensagem é só a
  // do contrato, sem dizer que parte foi descartada.
  it('regressão B9-QA-1: falha no meio: a tela é revalidada, porque a linha "a" já saiu', async () => {
    const descartar = vi
      .fn()
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' });
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ descartarLinhaImportada: descartar }));
    await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(revalidatePath).toHaveBeenCalledWith(PAGINAS.revisao);
  });

  it('regressão B9-QA-1: falha no meio: a mensagem diz que parte foi descartada (1 de 3)', async () => {
    const descartar = vi
      .fn()
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' });
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ descartarLinhaImportada: descartar }));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/1 (de 3 )?linha|parte|já foi descartad/i);
  });

  // Regressão B9-QA-2 (corrigido em c2f36ea) (alto): exceção no meio (rede, por exemplo). O cliente cai no ERRO_ACAO, que diz
  // "nada foi gravado", mas a linha "a" já foi descartada. A mensagem mente.
  it('regressão B9-QA-2: exceção no meio: o usuário não ouve "nada foi gravado" se uma linha já saiu', async () => {
    const descartar = vi
      .fn()
      .mockResolvedValueOnce(OK)
      .mockRejectedValueOnce(new Error('rede caiu'));
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ descartarLinhaImportada: descartar }));
    const r = await executarAcao(() =>
      descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] }),
    );
    expect(r.ok).toBe(false);
    expect(r.mensagem).not.toMatch(/nada foi gravado/i);
  });

  it('confirmarImportacaoAcao repassa redirecionarPara do contrato sem montar caminho', async () => {
    const confirmar = vi
      .fn()
      .mockResolvedValue({ ok: true, redirecionarPara: '/importar/revisar?importId=confirmado' });
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ confirmarImportacao: confirmar }));
    const r = await confirmarImportacaoAcao({ importId: 'i1' });
    expect(r).toEqual({ ok: true, redirecionarPara: '/importar/revisar?importId=confirmado' });
  });

  it('descartarLinhaAcao e adicionarLinhaAcao existem e passam pelo contrato', async () => {
    const adicionar = vi.fn().mockResolvedValue(OK);
    const descartar = vi.fn().mockResolvedValue(OK);
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ adicionarLinhaImportada: adicionar }));
    vi.mocked(obterFonte).mockResolvedValueOnce(fonteFalsa({ descartarLinhaImportada: descartar }));
    await adicionarLinhaAcao({
      importId: 'i1',
      data: '2026-10-10',
      descricao: 'Pão',
      valor: '12,50',
    });
    await descartarLinhaAcao({ importId: 'i1', linhaId: 'l1' });
    expect(adicionar).toHaveBeenCalledWith({
      importId: 'i1',
      data: '2026-10-10',
      descricao: 'Pão',
      valor: '12,50',
    });
    expect(descartar).toHaveBeenCalledWith({ importId: 'i1', linhaId: 'l1' });
  });
});

describe('B9 QA: caminhos saem de paginas.ts', () => {
  it('nenhum arquivo da B9 escreve caminho interno à mão (ex.: "/importar" como literal)', () => {
    for (const arquivo of ARQUIVOS_B9) {
      const codigo = lerFonte(arquivo);
      const literais = codigo.match(/(['"`])\/[a-zA-Z][^'"`]*\1/g) ?? [];
      expect(literais, `${arquivo} tem caminho literal`).toEqual([]);
    }
  });

  it('os links da tela usam hrefImportar, hrefPainel e hrefRevisao', async () => {
    const html = await renderPagina('confirmado');
    const links = extrairLinks(html).map((l) => l.href);
    expect(links).toContain(hrefImportar());
    expect(links).toContain(hrefPainel());
    expect(hrefImportar()).toBe(PAGINAS.importar);
    expect(hrefPainel()).toBe(PAGINAS.painel);
  });
});

describe('B9 QA: a tela não calcula regra financeira (leitura do código)', () => {
  it('nenhum arquivo da B9 faz conversão, soma ou montagem de R$', () => {
    const proibidos = [
      /parseFloat|parseInt/,
      /\bNumber\(/,
      /toFixed|toLocaleString|Intl\./,
      /\bMath\./,
      /\*\s*100\b|\/\s*100\b/,
      /\.reduce\(/,
      /\+=|-=/,
      /R\$/,
      /\.replace\(\s*['"]\.['"]|\.replace\(\s*['"],['"]/,
    ];
    for (const arquivo of ARQUIVOS_B9) {
      const codigo = lerFonte(arquivo)
        .split('\n')
        .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
        .join('\n');
      for (const padrao of proibidos) {
        expect(padrao.test(codigo), `${arquivo} casa ${padrao}`).toBe(false);
      }
    }
  });
});

describe('B9 QA: validação pura da tela (propriedades)', () => {
  // Semente fixa: os casos aleatórios são reproduzíveis.
  let semente = 20261211;
  const aleatorio = (n: number) => {
    semente = (Math.imul(semente, 1103515245) + 12345) & 0x7fffffff;
    return semente % n;
  };

  it('propriedade: valor editado com só espaços nunca é enviado; com conteúdo, sai só aparado', () => {
    for (const vazio of ['', ' ', '\t', '\n', '   \t  ']) {
      expect(validarValorEditado(vazio).ok).toBe(false);
    }
    for (let i = 0; i < 300; i++) {
      const miolo = `${aleatorio(10)}${aleatorio(10)},${aleatorio(10)}${aleatorio(10)}`;
      const bruto = `${' '.repeat(aleatorio(4))}${miolo}${' '.repeat(aleatorio(4))}`;
      const r = validarValorEditado(bruto);
      expect(r).toEqual({ ok: true, valor: miolo });
    }
  });

  it('propriedade: nova linha válida passa o valor exatamente como digitado (sem virar centavos)', () => {
    for (let i = 0; i < 300; i++) {
      const mes = String(1 + aleatorio(12)).padStart(2, '0');
      const dia = String(1 + aleatorio(28)).padStart(2, '0');
      const valor = `${aleatorio(9999)},${String(aleatorio(100)).padStart(2, '0')}`;
      const r = validarNovaLinha({
        data: `2026-${mes}-${dia}`,
        descricao: '  Padaria do bairro  ',
        valor: `  ${valor}  `,
      });
      expect(r).toEqual({
        ok: true,
        entrada: { data: `2026-${mes}-${dia}`, descricao: 'Padaria do bairro', valor },
      });
    }
  });

  it('propriedade: idsParaDescartar nunca inclui linha duplicada, mantém a ordem', () => {
    for (let i = 0; i < 200; i++) {
      const linhas = Array.from({ length: aleatorio(12) }, (_, k) => ({
        id: `l${k}`,
        duplicada: aleatorio(2) === 1,
      }));
      const ids = idsParaDescartar(linhas);
      expect(ids).toEqual(linhas.filter((l) => !l.duplicada).map((l) => l.id));
    }
  });

  // Regressão B9-QA-6 (corrigido em c2f36ea) (baixa): o regex só checa o formato AAAA-MM-DD. O input type=date do navegador
  // costuma impedir isso, mas a validação da tela aceita datas inexistentes.
  it('regressão B9-QA-6: data inventada (31 de fevereiro) é barrada pela validação da nova linha', () => {
    const r = validarNovaLinha({ data: '2026-02-31', descricao: 'Pão', valor: '1,00' });
    expect(r.ok).toBe(false);
  });

  it('regressão B9-QA-6: linha com mês 13 é barrada pela validação', () => {
    expect(validarNovaLinha({ data: '2026-13-01', descricao: 'Pão', valor: '1,00' }).ok).toBe(
      false,
    );
  });
});

describe('B9 QA: acessibilidade estática (HTML renderizado)', () => {
  it('todo botão, link e campo da tela tem alvo de pelo menos 44 px', async () => {
    for (const codigo of ['aguardando', 'erro', 'confere']) {
      const html = await renderPagina(codigo);
      const alvos = [
        ...extrairTags(html, 'button'),
        ...extrairTags(html, 'a'),
        ...extrairTags(html, 'input'),
      ];
      expect(alvos.length).toBeGreaterThan(0);
      for (const alvo of alvos) {
        const classe = obterAtributo(alvo.attrs, 'class') ?? '';
        expect(
          /min-h-\[(44|48)px\]/.test(classe),
          `alvo sem min-h 44px em ${codigo}: ${textoLimpo(alvo.conteudo) || alvo.raw.slice(0, 80)}`,
        ).toBe(true);
      }
    }
  });

  it('todo campo (input) tem nome acessível: aria-label, label com for ou input dentro de label', async () => {
    const html = await renderPagina('confere');
    const idsComLabel = new Set(
      extrairTags(html, 'label').flatMap((l) => {
        const m = /for="([^"]+)"/.exec(l.attrs);
        return m ? [m[1]!] : [];
      }),
    );
    // Campos dentro de um <label>: o conteúdo do label rotula o campo.
    const labelsCompletos = [...html.matchAll(/<label[^>]*>([\s\S]*?)<\/label>/g)].map(
      (m) => m[1]!,
    );
    for (const campo of extrairTags(html, 'input')) {
      const porAria = obterAtributo(campo.attrs, 'aria-label') !== null;
      const idCampo = obterAtributo(campo.attrs, 'id');
      const porFor = idCampo !== null && idsComLabel.has(idCampo);
      const dentroDeLabel = labelsCompletos.some((conteudo) => conteudo.includes(campo.raw));
      expect(porAria || porFor || dentroDeLabel, `campo sem nome: ${campo.raw.slice(0, 100)}`).toBe(
        true,
      );
    }
  });

  it('a tabela tem cabeçalhos com scope="col", incluindo "Ações" quando há ações', async () => {
    const html = await renderPagina('confere');
    const ths = extrairTags(html, 'th');
    expect(ths.map((t) => textoLimpo(t.conteudo))).toEqual([
      'Data',
      'Descrição',
      'Valor',
      'Situação',
      'Ações',
    ]);
    expect(ths.every((t) => obterAtributo(t.attrs, 'scope') === 'col')).toBe(true);
  });

  it('o botão "Salvar" e "Descartar" da linha tem nome que cita a linha (sr-only)', async () => {
    const html = await renderPagina('erro');
    expect(html).toContain('Salvar<span class="sr-only"> valor de Restaurante');
    expect(html).toContain('Descartar<span class="sr-only"> linha ');
  });
});

function acoesVazias() {
  const nada = () => Promise.resolve(OK);
  return {
    editarLinha: nada,
    adicionarLinha: nada,
    descartarLinha: nada,
    descartarLinhas: nada,
    confirmar: nada,
  };
}
