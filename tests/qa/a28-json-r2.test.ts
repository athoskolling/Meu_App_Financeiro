// QA r2 da A28: regressão da exportação JSON (texto não vira estrutura, jsonb continua estrutura,
// centavos exatos, datas civis e instantes, fim de mês e ano bissexto, sem mutar a entrada).
// Dados sintéticos.
import { describe, expect, it } from 'vitest';
import {
  exportarDados,
  prepararTabelas,
  serializarJson,
  type RepositorioExportacao,
  type TabelaBruta,
} from '../../src/application/exportar';

type Json = { tabelas: Record<string, Record<string, unknown>[]> };

const comoJson = (tabelas: TabelaBruta[]): Json =>
  JSON.parse(serializarJson(prepararTabelas(tabelas), new Date(0))) as Json;

const repo = (tabelas: TabelaBruta[]): RepositorioExportacao => ({
  lerTudo: () => Promise.resolve(tabelas),
});

describe('texto nunca vira estrutura (correção do bug médio)', () => {
  it.each([['[10]'], ['{}'], ['[1,2]'], ['{"a":1}'], ['null'], ['123'], ['true'], [' [10] ']])(
    'texto %j sai como string, igual ao gravado',
    (texto) => {
      const lido = comoJson([
        {
          nome: 'transactions',
          colunas: ['id', 'description'],
          linhas: [{ id: 'a', description: texto }],
        },
      ]);
      expect(lido.tabelas.transactions![0]!.description).toBe(texto);
    },
  );

  it('jsonb continua estrutura (objeto e array viram JSON de verdade)', () => {
    const lido = comoJson([
      {
        nome: 'transactions',
        colunas: ['id', 'metadata', 'image_hashes'],
        linhas: [{ id: 'a', metadata: { k: 'v', n: 2 }, image_hashes: ['h1', 'h2'] }],
      },
    ]);
    expect(lido.tabelas.transactions![0]!.metadata).toEqual({ k: 'v', n: 2 });
    expect(lido.tabelas.transactions![0]!.image_hashes).toEqual(['h1', 'h2']);
  });
});

describe('centavos inteiros (regressão)', () => {
  it('bigint negativo e zero saem como inteiro exato', () => {
    const lido = comoJson([
      {
        nome: 'transactions',
        colunas: ['id', 'amount_cents'],
        linhas: [
          { id: 'a', amount_cents: -1050n },
          { id: 'b', amount_cents: 0n },
          { id: 'c', amount_cents: -Number.MAX_SAFE_INTEGER },
        ],
      },
    ]);
    expect(lido.tabelas.transactions!.map((l) => l.amount_cents)).toEqual([
      -1050,
      0,
      -Number.MAX_SAFE_INTEGER,
    ]);
  });

  it('valor acima do limite seguro falha em vez de arredondar', () => {
    expect(() =>
      prepararTabelas([
        {
          nome: 'transactions',
          colunas: ['amount_cents'],
          linhas: [{ amount_cents: BigInt(Number.MAX_SAFE_INTEGER) + 1n }],
        },
      ]),
    ).toThrow(/intervalo seguro/);
  });
});

describe('datas civis e instantes (regressão)', () => {
  const comAgora = (iso: string) =>
    exportarDados({ repositorio: repo([]), agora: () => new Date(iso) }, 'json');

  it('nome do arquivo usa o dia de São Paulo, não o UTC (virada de mês e de ano)', async () => {
    // 2028-03-01 02:30Z = 2028-02-29 23:30 em São Paulo (ano bissexto)
    expect((await comAgora('2028-03-01T02:30:00Z')).nomeArquivo).toBe(
      'meu-financeiro-2028-02-29.json',
    );
    // 2027-03-01 01:00Z = 2027-02-28 22:00 em São Paulo (não bissexto)
    expect((await comAgora('2027-03-01T01:00:00Z')).nomeArquivo).toBe(
      'meu-financeiro-2027-02-28.json',
    );
    // 2027-01-01 02:30Z = 2026-12-31 23:30 em São Paulo
    expect((await comAgora('2027-01-01T02:30:00Z')).nomeArquivo).toBe(
      'meu-financeiro-2026-12-31.json',
    );
  });

  it('data civil (string YYYY-MM-DD) sai igual; instante (Date) sai em ISO UTC', () => {
    const lido = comoJson([
      {
        nome: 'transactions',
        colunas: ['id', 'date', 'created_at'],
        linhas: [{ id: 'a', date: '2028-02-29', created_at: new Date('2026-06-15T12:00:00Z') }],
      },
    ]);
    expect(lido.tabelas.transactions![0]!.date).toBe('2028-02-29');
    expect(lido.tabelas.transactions![0]!.created_at).toBe('2026-06-15T12:00:00.000Z');
  });
});

describe('estabilidade e entrada intacta', () => {
  it('a limpeza não muta as linhas que vieram do banco', () => {
    const meta = { item: { id: 'ITEM-SINTETICO-1' }, bruto: '{"itemId":"ITEM-SINTETICO-1"}' };
    const linha = { id: 'a', metadata: meta, error_message: '{"itemId":"ITEM-SINTETICO-1"}' };
    const antes = JSON.stringify(linha);
    prepararTabelas([{ nome: 't', colunas: ['id', 'metadata', 'error_message'], linhas: [linha] }]);
    expect(JSON.stringify(linha)).toBe(antes);
  });

  it('mesma entrada, mesma saída (exportar duas vezes dá o mesmo conteúdo)', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'transactions',
        colunas: ['id', 'amount_cents'],
        linhas: [{ id: 'a', amount_cents: -7n }],
      },
    ];
    const agora = () => new Date('2026-12-09T12:00:00Z');
    const a = await exportarDados({ repositorio: repo(tabelas), agora }, 'json');
    const b = await exportarDados({ repositorio: repo(tabelas), agora }, 'json');
    expect(a.conteudo).toBe(b.conteudo);
  });
});
