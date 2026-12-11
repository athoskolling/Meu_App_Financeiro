import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { revalidatePath } from 'next/cache';
import {
  atualizarRevisaoAcao,
  descartarLinhasAcao,
} from '../../src/app/(app)/importar/revisar/acoes';
import { ERRO_ACAO, executarAcao } from '../../src/components/importar/revisao-acoes';
import { obterFonte } from '../../src/composicao/fonte';
import { PAGINAS, type FonteDeDados, type ResultadoAcao } from '../../src/contrato';

// Só as Server Actions usam fonte e cache falsos.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../src/composicao/fonte', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/composicao/fonte')>();
  return { ...real, obterFonte: vi.fn(real.obterFonte) };
});

const RAIZ = process.cwd();
const ARQUIVO_ACOES = 'src/app/(app)/importar/revisar/acoes.ts';
const ARQUIVO_TELA = 'src/components/importar/TelaRevisarPrint.tsx';
const PASTAS_PARTE_B_IMPORTAR = ['src/app/(app)/importar', 'src/components/importar'];

function lerArquivo(relativo: string): string {
  return readFileSync(path.join(RAIZ, relativo), 'utf8');
}

function fonteComDescarte(descartar: unknown): void {
  const fonte = { modo: 'previa', descartarLinhaImportada: descartar } as unknown as FonteDeDados;
  vi.mocked(obterFonte).mockResolvedValueOnce(fonte);
}

const OK: ResultadoAcao = { ok: true };

describe('B9 QA r3: arquivo "use server" só exporta funções async', () => {
  // Regressão R3-1 (corrigido em 46c7350) (alta, bloqueia o build): `next build` falha com "Server Actions must be async
  // functions" por causa de `export function atualizarRevisaoAcao`. Os gates de lint, tipos e
  // testes não pegam isso; a checagem abaixo replica a regra do Next na leitura do arquivo.
  it('regressão R3-1: todo export de acoes.ts é async (ou tipo/interface)', () => {
    const exportacoes = lerArquivo(ARQUIVO_ACOES)
      .split('\n')
      .filter((linha) => /^export\s/.test(linha));
    expect(exportacoes.length).toBeGreaterThan(0);
    for (const linha of exportacoes) {
      const permitido = /^export\s+(async\s+function|type|interface)\b/.test(linha);
      expect(permitido, linha).toBe(true);
    }
  });
});

describe('B9 QA r3: falha com exceção do servidor não afirma o que não sabe', () => {
  // Regressão R3-2 (corrigido em 46c7350) (média): a exceção do servidor pode vir depois de a fonte já ter gravado a linha.
  // "Nenhuma linha foi descartada." e "A linha seguinte não pôde ser descartada." afirmam fatos
  // que o servidor não conhece. O texto honesto é "não foi possível confirmar".
  it('regressão R3-2: exceção na 1ª linha: não afirma que nenhuma linha saiu', async () => {
    vi.mocked(revalidatePath).mockClear();
    fonteComDescarte(vi.fn().mockRejectedValueOnce(new Error('falha X')));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b'] });
    expect(r.ok).toBe(false);
    expect(r.mensagem).not.toMatch(/Nenhuma linha foi descartada/);
    expect(r.mensagem).toMatch(/não foi possível confirmar/i);
  });

  it('regressão R3-2: exceção na 2ª linha: não afirma que a seguinte não saiu', async () => {
    fonteComDescarte(vi.fn().mockResolvedValueOnce(OK).mockRejectedValueOnce(new Error('falha X')));
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.ok).toBe(false);
    expect(r.mensagem).not.toMatch(/não pôde ser descartada/);
    expect(r.mensagem).toMatch(/não foi possível confirmar/i);
  });

  it('falha devolvida pela fonte (não exceção) continua contando as linhas que saíram', async () => {
    fonteComDescarte(
      vi
        .fn()
        .mockResolvedValueOnce(OK)
        .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' }),
    );
    const r = await descartarLinhasAcao({ importId: 'i1', linhaIds: ['a', 'b', 'c'] });
    expect(r.mensagem).toMatch(
      /^1 de 3 linhas descartadas\. A linha seguinte não pôde ser descartada: Linha b já mudou\. Tente de novo\.$/,
    );
  });
});

describe('B9 QA r3: atualizarRevisaoAcao só revalida', () => {
  it('revalida o caminho de paginas.ts, não chama a fonte e devolve ok', async () => {
    vi.mocked(revalidatePath).mockClear();
    vi.mocked(obterFonte).mockClear();
    const r = await atualizarRevisaoAcao();
    expect(r).toEqual({ ok: true });
    expect(revalidatePath).toHaveBeenCalledWith(PAGINAS.revisao);
    expect(obterFonte).not.toHaveBeenCalled();
  });

  it('o caminho usado está em paginas.ts (sem literal no arquivo de ações)', () => {
    expect(PAGINAS.revisao).toBe('/importar/revisar');
    const literais = lerArquivo(ARQUIVO_ACOES).match(/(['"`])\/[a-zA-Z][^'"`]*\1/g) ?? [];
    expect(literais).toEqual([]);
  });
});

describe('B9 QA r3: texto de erro de transporte e botão Atualizar', () => {
  it('ERRO_ACAO diz "não foi possível confirmar" e manda atualizar, sem "nada foi gravado"', async () => {
    const r = await executarAcao(() => Promise.reject(new Error('rede caiu')));
    expect(r.mensagem).toBe(ERRO_ACAO);
    expect(ERRO_ACAO).toMatch(/não foi possível confirmar/i);
    expect(ERRO_ACAO).toMatch(/Atualize a página/);
    expect(ERRO_ACAO).not.toMatch(/nada foi gravado/i);
  });

  it('o botão "Atualizar" tem alvo de 44 px e foco visível', () => {
    const codigo = lerArquivo(ARQUIVO_TELA);
    const m = /className="([^"]*)"[^>]*>\s*Atualizar\s*<\/button>/.exec(codigo);
    expect(m, 'botão Atualizar não encontrado').not.toBeNull();
    expect(m![1]).toMatch(/min-h-\[44px\]/);
    expect(m![1]).toMatch(/focus-visible:outline-2/);
  });

  it('o botão Atualizar recarrega a página, sem caminho escrito à mão', () => {
    const codigo = lerArquivo(ARQUIVO_TELA);
    expect(codigo).toMatch(/window\.location\.reload\(\)/);
    const literais = codigo.match(/(['"`])\/[a-zA-Z][^'"`]*\1/g) ?? [];
    expect(literais).toEqual([]);
  });
});

describe('B9 QA r3: nenhum texto da Parte B diz "nada foi gravado"', () => {
  it('nenhum arquivo de importar (app e componentes) tem "nada foi gravado"', () => {
    const arquivos = PASTAS_PARTE_B_IMPORTAR.flatMap((pasta) => listarTs(path.join(RAIZ, pasta)));
    expect(arquivos.length).toBeGreaterThan(0);
    for (const arquivo of arquivos) {
      expect(readFileSync(arquivo, 'utf8'), arquivo).not.toMatch(/nada foi gravado/i);
    }
  });
});

function listarTs(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = path.join(pasta, nome);
    if (statSync(caminho).isDirectory()) return listarTs(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}
