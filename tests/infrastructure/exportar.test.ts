import { describe, expect, it } from 'vitest';
import {
  celulaCsv,
  ehCampoProibido,
  exportarDados,
  prepararTabelas,
  serializarCsv,
  type RepositorioExportacao,
  type TabelaBruta,
} from '../../src/application/exportar';
import { criarFonteReal } from '../../src/infrastructure/fonte-real';
import { ehRotaPublica } from '../../src/infrastructure/auth/acesso';

// Tudo sintético.
const TABELAS: TabelaBruta[] = [
  {
    nome: 'connections',
    colunas: ['id', 'status', 'external_item_id', 'access_token'],
    linhas: [{ id: 'c1', status: 'active', external_item_id: 'ITEM-SECRETO', access_token: 'tk' }],
  },
  {
    nome: 'transactions',
    colunas: ['id', 'date', 'description', 'amount', 'is_transfer', 'metadata', 'deleted_at'],
    linhas: [
      {
        id: 't1',
        date: '2026-01-15',
        description: 'Padaria, "Pão" & café\nsegunda linha',
        amount: -1050n,
        is_transfer: false,
        metadata: { origem: 'x', itemId: 'ITEM-SECRETO', aninhado: [{ token: 'tk', ok: 1 }] },
        deleted_at: null,
      },
      {
        id: 't2',
        date: '2026-01-16',
        description: '=HYPERLINK("http://x")',
        amount: 250000n,
        is_transfer: false,
        metadata: null,
        deleted_at: new Date('2026-02-01T12:00:00Z'),
      },
    ],
  },
];

const repo: RepositorioExportacao = { lerTudo: () => Promise.resolve(TABELAS) };
const agora = () => new Date('2026-12-08T01:30:00Z'); // 07/12 22:30 em São Paulo

describe('exportarDados', () => {
  it('JSON: centavos inteiros, datas civis, excluídas incluídas com a marca, sem segredos', async () => {
    const a = await exportarDados({ repositorio: repo, agora }, 'json');
    expect(a.nomeArquivo).toBe('meu-financeiro-2026-12-07.json');
    expect(a.tipoConteudo).toContain('application/json');
    const j = JSON.parse(a.conteudo) as {
      versao: number;
      tabelas: Record<string, Record<string, unknown>[]>;
    };
    expect(j.versao).toBe(1);
    const t = j.tabelas.transactions!;
    expect(t).toHaveLength(2);
    expect(t[0]!.amount).toBe(-1050);
    expect(Number.isInteger(t[1]!.amount)).toBe(true);
    expect(t[0]!.date).toBe('2026-01-15');
    expect(t[1]!.deleted_at).toBe('2026-02-01T12:00:00.000Z');
    expect(t[0]!.deleted_at).toBeNull();
    expect(t[0]!.metadata).toEqual({ origem: 'x', aninhado: [{ ok: 1 }] });
    expect(Object.keys(j.tabelas.connections![0]!)).toEqual(['id', 'status']);
    expect(a.conteudo).not.toMatch(/ITEM-SECRETO|external_item_id|access_token|"tk"/);
  });

  it('CSV: sem segredos, com seções, centavos crus e escape correto', async () => {
    const a = await exportarDados({ repositorio: repo, agora }, 'csv');
    expect(a.nomeArquivo).toBe('meu-financeiro-2026-12-07.csv');
    expect(a.tipoConteudo).toContain('text/csv');
    expect(a.conteudo.startsWith('﻿#tabela,connections\r\n')).toBe(true);
    expect(a.conteudo).not.toMatch(/ITEM-SECRETO|external_item_id|access_token|"tk"|tk/);
    expect(a.conteudo).toContain('#tabela,transactions');
    expect(a.conteudo).toContain(',-1050,'); // número negativo NÃO ganha apóstrofo
    expect(a.conteudo).toContain('"Padaria, ""Pão"" & café\nsegunda linha"');
    expect(a.conteudo).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(a.conteudo).toContain('2026-02-01T12:00:00.000Z');
  });
});

describe('celulaCsv', () => {
  it.each([
    ['simples', 'abc', 'abc'],
    ['vírgula', 'a,b', '"a,b"'],
    ['aspas', 'diz "oi"', '"diz ""oi"""'],
    ['quebra LF', 'a\nb', '"a\nb"'],
    ['quebra CR', 'a\rb', '"a\rb"'],
    ['acentos', 'ação São João', 'ação São João'],
    ['nulo', null, ''],
    ['número negativo', -5, '-5'],
    ['booleano', true, 'true'],
    ['=', '=1+1', "'=1+1"],
    ['+', '+55 11', "'+55 11"],
    ['-', '-cmd', "'-cmd"],
    ['@', '@SUM(A1)', "'@SUM(A1)"],
    ['tab', '\t=1', "'\t=1"],
    ['data', '2026-01-15', '2026-01-15'],
  ] as const)('%s', (_n, entrada, saida) => {
    expect(celulaCsv(entrada)).toBe(saida);
  });
});

describe('campos proibidos', () => {
  it.each([
    'external_item_id',
    'itemId',
    'item-id',
    'access_token',
    'refreshToken',
    'client_secret',
    'password',
    'api_key',
    'Authorization',
  ])('%s é proibido', (c) => expect(ehCampoProibido(c)).toBe(true));

  it.each(['amount', 'date', 'external_account_id', 'masked_number', 'description'])(
    '%s é permitido',
    (c) => expect(ehCampoProibido(c)).toBe(false),
  );

  it('prepararTabelas corta a coluna mesmo que a porta a entregue', () => {
    const [c] = prepararTabelas([TABELAS[0]!]);
    expect(c!.colunas).toEqual(['id', 'status']);
    expect(c!.linhas[0]).toEqual({ id: 'c1', status: 'active' });
  });

  it('bigint fora do intervalo seguro falha em vez de arredondar', () => {
    expect(() =>
      prepararTabelas([{ nome: 't', colunas: ['v'], linhas: [{ v: 2n ** 60n }] }]),
    ).toThrow();
  });

  it('serializarCsv usa CRLF e termina com quebra', () => {
    const csv = serializarCsv([{ nome: 'x', colunas: ['a'], linhas: [{ a: 1 }] }]);
    expect(csv).toBe('﻿#tabela,x\r\na\r\n1\r\n');
  });
});

describe('fonte real e acesso', () => {
  it('exportar da fonte real usa o repositório e entrega o arquivo', async () => {
    const fonte = criarFonteReal({ exportacao: () => repo, agora });
    const a = await fonte.exportar('json');
    expect(a.nomeArquivo).toBe('meu-financeiro-2026-12-07.json');
  });

  it('falha do repositório vira mensagem amigável, sem vazar detalhe', async () => {
    const fonte = criarFonteReal({
      exportacao: () => ({ lerTudo: () => Promise.reject(new Error('senha=abc host=x')) }),
    });
    await expect(fonte.exportar('csv')).rejects.toThrow(/Não foi possível gerar a exportação/);
    await expect(fonte.exportar('csv')).rejects.not.toThrow(/senha/);
  });

  it('/api/exportar não é rota pública: o proxy exige o dono', () => {
    expect(ehRotaPublica('/api/exportar')).toBe(false);
  });
});
