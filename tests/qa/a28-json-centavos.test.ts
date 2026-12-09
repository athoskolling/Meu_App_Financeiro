// QA da A28: JSON sem perder centavos, bigint nas bordas, datas civis e instantes.
// Dados sintéticos; gerador semeado (determinístico).
import { describe, expect, it } from 'vitest';
import {
  exportarDados,
  prepararTabelas,
  serializarJson,
  type RepositorioExportacao,
  type TabelaBruta,
} from '../../src/application/exportar';

const MAX = 2n ** 53n - 1n; // maior inteiro seguro em Number
const agora = () => new Date('2026-12-08T12:00:00Z');

function prng(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tabelaValor = (v: bigint): TabelaBruta[] => [
  { nome: 'transactions', colunas: ['id', 'amount'], linhas: [{ id: 't1', amount: v }] },
];

async function jsonDe(tabelas: TabelaBruta[]) {
  const repo: RepositorioExportacao = { lerTudo: () => Promise.resolve(tabelas) };
  return (await exportarDados({ repositorio: repo, agora }, 'json')).conteudo;
}

type Saida = { versao: number; tabelas: Record<string, Record<string, unknown>[]> };
const lerJson = (texto: string): Saida => JSON.parse(texto) as Saida;
async function linhasDe(tabelas: TabelaBruta[], nome: string): Promise<Record<string, unknown>[]> {
  return lerJson(await jsonDe(tabelas)).tabelas[nome]!;
}

describe('centavos no JSON', () => {
  it('propriedade: todo bigint seguro sai como inteiro exato (texto sem ponto nem exponencial)', async () => {
    const rnd = prng(7);
    const valores: bigint[] = [0n, 1n, -1n, 99n, -100n, MAX, -MAX, 123456789012345n];
    for (let k = 0; k < 800; k++) {
      const sinal = rnd() < 0.5 ? -1n : 1n;
      const mag = BigInt(Math.floor(rnd() * 2 ** 52)) * 2n + BigInt(Math.floor(rnd() * 2));
      valores.push(sinal * (mag > MAX ? MAX : mag));
    }
    for (const v of valores) {
      const texto = await jsonDe(tabelaValor(v));
      const m = /"amount": ([^\n,]+)/.exec(texto);
      expect(m, `valor ${v}`).not.toBeNull();
      expect(m![1], `valor ${v}`).toBe(v.toString());
      expect(Number.isInteger(lerJson(texto).tabelas.transactions![0]!.amount)).toBe(true);
    }
  });

  it('borda: 2^53-1 passa exato; 2^53 e 2^53+1 falham (não arredondam em silêncio)', async () => {
    expect(await jsonDe(tabelaValor(MAX))).toContain('"amount": 9007199254740991');
    expect(await jsonDe(tabelaValor(-MAX))).toContain('"amount": -9007199254740991');
    await expect(jsonDe(tabelaValor(2n ** 53n))).rejects.toThrow(/intervalo seguro/);
    await expect(jsonDe(tabelaValor(2n ** 53n + 1n))).rejects.toThrow(/intervalo seguro/);
    await expect(jsonDe(tabelaValor(-(2n ** 53n)))).rejects.toThrow(/intervalo seguro/);
  });

  it('erro de intervalo não vaza o valor do centavo na mensagem', async () => {
    const grande = 9007199254740993n;
    const erro = await jsonDe(tabelaValor(grande)).catch((e: unknown) => e as Error);
    expect(String((erro as Error).message)).not.toContain(grande.toString());
  });

  it('valores de centavos típicos ficam inteiros, nunca "10.5"', () => {
    const [t] = prepararTabelas(tabelaValor(1050n));
    expect(t!.linhas[0]!.amount).toBe(1050);
    const json = serializarJson([t!], agora());
    expect(json).not.toMatch(/"amount": -?\d+\.\d+/);
  });

  it('jsonb (metadata) com valores aninhados passa sem alterar números', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'transactions',
        colunas: ['id', 'metadata'],
        linhas: [{ id: 't', metadata: { valor: 12, lista: [0, -3, 1000000] } }],
      },
    ];
    const j = JSON.parse(await jsonDe(tabelas)) as {
      tabelas: { transactions: { metadata: unknown }[] };
    };
    expect(j.tabelas.transactions[0]!.metadata).toEqual({ valor: 12, lista: [0, -3, 1000000] });
  });
});

describe('datas e instantes no JSON', () => {
  it('data civil (string) permanece YYYY-MM-DD, inclusive 29/02 e 31/12', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'transactions',
        colunas: ['id', 'date', 'posted_at'],
        linhas: [
          { id: 'a', date: '2028-02-29', posted_at: null },
          { id: 'b', date: '2026-12-31', posted_at: '2027-01-01' },
        ],
      },
    ];
    const t = await linhasDe(tabelas, 'transactions');
    expect(t[0]!.date).toBe('2028-02-29');
    expect(t[1]!.date).toBe('2026-12-31');
    expect(t[1]!.posted_at).toBe('2027-01-01');
    expect(t[0]!.posted_at).toBeNull();
  });

  it('timestamptz (Date) sai em ISO UTC com milissegundos, sem deslocar o fuso', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'x',
        colunas: ['id', 'created_at'],
        linhas: [{ id: 'a', created_at: new Date('2026-06-15T23:59:59.123Z') }],
      },
    ];
    const t = await linhasDe(tabelas, 'x');
    expect(t[0]!.created_at).toBe('2026-06-15T23:59:59.123Z');
  });

  it('número não finito vira null (não NaN no JSON, que seria inválido)', async () => {
    const tabelas: TabelaBruta[] = [
      { nome: 'x', colunas: ['id', 'confidence'], linhas: [{ id: 'a', confidence: Number.NaN }] },
    ];
    const texto = await jsonDe(tabelas);
    expect(texto).not.toContain('NaN');
    expect(lerJson(texto).tabelas.x![0]!.confidence).toBeNull();
  });
});

describe('estabilidade', () => {
  it('mesma entrada, mesmo arquivo (reexecução idêntica com relógio fixo)', async () => {
    const tabelas = tabelaValor(-1050n);
    const a = await jsonDe(tabelas);
    const b = await jsonDe(tabelas);
    expect(a).toBe(b);
  });

  it('lista vazia de tabelas: JSON válido com objeto de tabelas vazio', async () => {
    const j = JSON.parse(await jsonDe([])) as { versao: number; tabelas: object };
    expect(j.versao).toBe(1);
    expect(j.tabelas).toEqual({});
  });

  it('texto vazio e espaços são preservados, não viram null', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'x',
        colunas: ['id', 'd'],
        linhas: [
          { id: 'a', d: '' },
          { id: 'b', d: '   ' },
        ],
      },
    ];
    const t = await linhasDe(tabelas, 'x');
    expect(t[0]!.d).toBe('');
    expect(t[1]!.d).toBe('   ');
  });
});

describe('JSON: texto que parece JSON (lacuna conhecida)', () => {
  // `paraJsonFinal` faz JSON.parse em todo texto que começa com { ou [. Um texto de usuário
  // como "[10]" sai como array, e não como o texto que foi gravado.
  it.fails('BUG (média): descrição "[10]" não pode virar array no JSON', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'transactions',
        colunas: ['id', 'description'],
        linhas: [{ id: 'a', description: '[10]' }],
      },
    ];
    const t = await linhasDe(tabelas, 'transactions');
    expect(t[0]!.description).toBe('[10]');
  });

  it.fails('BUG (média): descrição "{}" não pode virar objeto no JSON', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'transactions',
        colunas: ['id', 'description'],
        linhas: [{ id: 'a', description: '{}' }],
      },
    ];
    const t = await linhasDe(tabelas, 'transactions');
    expect(t[0]!.description).toBe('{}');
  });

  it('texto que começa com [ mas não é JSON continua texto', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'transactions',
        colunas: ['id', 'description'],
        linhas: [{ id: 'a', description: '[PIX] mercado' }],
      },
    ];
    const t = await linhasDe(tabelas, 'transactions');
    expect(t[0]!.description).toBe('[PIX] mercado');
  });
});
