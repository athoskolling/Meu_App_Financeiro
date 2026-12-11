import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PAGINAS,
  hrefContas,
  hrefEntrar,
  hrefImportar,
  hrefPainel,
  hrefRevisao,
  hrefTransacoes,
} from '../../src/contrato';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { obterSeletorRevisaoPrevia } from '../../src/composicao/demonstracao';

// ADR-0032, item c: endereços das páginas e links montados só pelo contrato.

describe('PAGINAS e funções de link', () => {
  it('as páginas são as do app', () => {
    expect(PAGINAS).toEqual({
      painel: '/',
      transacoes: '/transacoes',
      contas: '/contas',
      importar: '/importar',
      revisao: '/importar/revisar',
      entrar: '/entrar',
    });
  });

  it('sem parâmetros, o link é só o caminho', () => {
    expect(hrefPainel()).toBe('/');
    expect(hrefTransacoes()).toBe('/transacoes');
    expect(hrefContas()).toBe('/contas');
    expect(hrefImportar()).toBe('/importar');
    expect(hrefRevisao()).toBe('/importar/revisar');
    expect(hrefEntrar()).toBe('/entrar');
  });

  it('parâmetros ausentes ou vazios não entram no link', () => {
    expect(hrefTransacoes({ mes: undefined, conta: '', categoria: undefined })).toBe('/transacoes');
  });

  it('monta o link com mês, conta, categoria e busca (um nome só para a busca)', () => {
    expect(hrefPainel({ mes: '2026-09' })).toBe('/?mes=2026-09');
    expect(
      hrefTransacoes({ mes: '2026-09', conta: 'c-1', categoria: 'k-2', busca: 'padaria' }),
    ).toBe('/transacoes?mes=2026-09&conta=c-1&categoria=k-2&busca=padaria');
    expect(hrefRevisao({ importId: 'imp-1' })).toBe('/importar/revisar?importId=imp-1');
  });

  it('codifica texto livre', () => {
    expect(hrefTransacoes({ busca: 'pão & café' })).toBe(
      '/transacoes?busca=p%C3%A3o+%26+caf%C3%A9',
    );
  });
});

describe('ninguém escreve caminho nem ?parametro= à mão', () => {
  const CAMINHO = /['"`]\/(transacoes|contas|importar|entrar)\b/;
  const PARAMETRO = /[?&](mes|conta|categoria|busca|importId|estado|q)=/;
  const HREF_RAIZ = /href\s*[=:]\s*\{?\s*['"]\/['"]/;

  function arquivos(pasta: string): string[] {
    return readdirSync(pasta).flatMap((nome) => {
      const caminho = path.join(pasta, nome);
      if (statSync(caminho).isDirectory()) return arquivos(caminho);
      return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
    });
  }

  it('páginas, componentes, prévia e fonte real só usam o contrato', () => {
    const raiz = path.resolve(process.cwd(), 'src');
    const violacoes: string[] = [];
    for (const arquivo of arquivos(raiz)) {
      const relativo = path.relative(process.cwd(), arquivo).replaceAll(path.sep, '/');
      if (relativo.startsWith('src/contrato/') || relativo.startsWith('src/domain/')) continue;
      const conteudo = readFileSync(arquivo, 'utf8');
      if (CAMINHO.test(conteudo) || PARAMETRO.test(conteudo) || HREF_RAIZ.test(conteudo)) {
        violacoes.push(relativo);
      }
    }
    expect(violacoes).toEqual([]);
  });
});

describe('seletor de cenários da prévia (fora do contrato)', () => {
  it('só existe com a fonte de prévia e marca o cenário ativo pelo importId', async () => {
    const seletor = await obterSeletorRevisaoPrevia(fontePrevia, 'confere');
    expect(seletor?.map((e) => e.href)).toEqual([
      hrefRevisao({ importId: 'aguardando' }),
      hrefRevisao({ importId: 'erro' }),
      hrefRevisao({ importId: 'confere' }),
      hrefRevisao({ importId: 'confirmado' }),
    ]);
    expect(seletor?.map((e) => e.ativo)).toEqual([false, false, true, false]);
    expect(await obterSeletorRevisaoPrevia({ modo: 'real' }, 'confere')).toBeUndefined();
  });

  it('o ViewModel da revisão não carrega campos de demonstração', async () => {
    const vm = await fontePrevia.revisarPrint({ importId: 'erro' });
    expect(vm.importId).toBe('erro');
    expect(Object.keys(vm)).not.toContain('estadosPrevia');
    expect(Object.keys(vm)).not.toContain('barrasPrevia');
  });
});

describe('formato do dinheiro na edição (ADR-0032, item a)', () => {
  it('a linha editável traz o prefixo com o sinal de menos U+2212', async () => {
    const vm = await fontePrevia.revisarPrint({ importId: 'aguardando' });
    const editavel = vm.linhas.find((l) => l.edicao !== undefined);
    expect(editavel?.edicao?.prefixo).toBe('−R$');
    expect(editavel?.edicao?.prefixo.charCodeAt(0)).toBe(0x2212);
  });
});
