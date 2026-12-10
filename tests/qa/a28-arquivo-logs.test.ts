// QA da A28: nome do arquivo na virada do dia (America/Sao_Paulo, UTC-3 desde 2019),
// rota /api/exportar, e logs sem valores em caso de falha.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportarDados, type RepositorioExportacao } from '../../src/application/exportar';
import { criarFonteReal } from '../../src/infrastructure/fonte-real';
import { GET } from '../../src/app/api/exportar/route';

const repoVazio: RepositorioExportacao = { lerTudo: () => Promise.resolve([]) };

async function nomeEm(instante: string, formato: 'json' | 'csv' = 'json') {
  return (await exportarDados({ repositorio: repoVazio, agora: () => new Date(instante) }, formato))
    .nomeArquivo;
}

describe('nome do arquivo: data em America/Sao_Paulo', () => {
  it.each([
    ['2026-12-09T02:59:59.999Z', '2026-12-08'], // 23:59:59.999 em SP: ainda é o dia 08
    ['2026-12-09T03:00:00.000Z', '2026-12-09'], // 00:00 em SP
    ['2026-12-10T02:59:59Z', '2026-12-09'],
    ['2026-12-10T03:00:00Z', '2026-12-10'],
    ['2027-01-01T02:30:00Z', '2026-12-31'], // virada de ano em UTC, ainda 31/12 em SP
    ['2027-01-01T03:00:00Z', '2027-01-01'],
    ['2028-02-29T02:59:00Z', '2028-02-28'], // ano bissexto, 29/02 em UTC mas 28/02 em SP
    ['2028-02-29T03:30:00Z', '2028-02-29'],
    ['2026-06-15T00:00:00Z', '2026-06-14'],
    ['2026-12-08T12:00:00Z', '2026-12-08'],
  ])('instante %s vira o dia %s', async (instante, dia) => {
    expect(await nomeEm(instante, 'json')).toBe(`meu-financeiro-${dia}.json`);
    expect(await nomeEm(instante, 'csv')).toBe(`meu-financeiro-${dia}.csv`);
  });

  it('propriedade: para 600 instantes sintéticos, bate com UTC-3 aritmético', async () => {
    let a = 99;
    const rnd = () => {
      a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff;
      return a / 0x7fffffff;
    };
    const inicio = Date.parse('2024-01-01T00:00:00Z');
    const janela = Date.parse('2031-01-01T00:00:00Z') - inicio;
    for (let k = 0; k < 600; k++) {
      const t = inicio + Math.floor(rnd() * janela);
      const esperado = new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
      expect(await nomeEm(new Date(t).toISOString())).toBe(`meu-financeiro-${esperado}.json`);
    }
  });

  it('nome não contém caracteres que quebrariam o Content-Disposition', async () => {
    const n = await nomeEm('2026-12-08T12:00:00Z', 'csv');
    expect(n).toMatch(/^[a-z0-9-]+\.(json|csv)$/);
  });

  it('mesmas entradas geram o mesmo conteúdo (reexecução sem mudança)', async () => {
    const tabelas = [{ nome: 'x', colunas: ['a'], linhas: [{ a: 1n }] }];
    const repo: RepositorioExportacao = { lerTudo: () => Promise.resolve(tabelas) };
    const relogio = () => new Date('2026-12-08T12:00:00Z');
    const a = await exportarDados({ repositorio: repo, agora: relogio }, 'csv');
    const b = await exportarDados({ repositorio: repo, agora: relogio }, 'csv');
    expect(a).toEqual(b);
  });
});

describe('rota /api/exportar', () => {
  const req = (qs: string) => new Request(`http://localhost/api/exportar${qs}`);

  it.each(['', '?formato=', '?formato=xml', '?formato=JSON', '?formato=pdf'])(
    'formato inválido (%s) responde 400 sem gerar arquivo',
    async (qs) => {
      const r = await GET(req(qs));
      expect(r.status).toBe(400);
      expect(r.headers.get('content-disposition')).toBeNull();
    },
  );
});

describe('logs e erros da exportação', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('falha do banco: log sem o texto do erro, sem valores e sem SQL', async () => {
    const saida: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      saida.push(args.map(String).join(' '));
    });
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      saida.push(args.map(String).join(' '));
    });
    vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
      saida.push(args.map(String).join(' '));
    });

    const erro = new Error('select "transactions"."description" where email = dono@exemplo.test');
    Object.assign(erro, {
      code: '42P01',
      query: 'SELECT amount FROM transactions',
      params: ['QA-SEGREDO-ZZZ'],
    });
    const fonte = criarFonteReal({
      exportacao: () => ({ lerTudo: () => Promise.reject(erro) }),
    });

    const msg = await fonte.exportar('json').catch((e: unknown) => (e as Error).message);
    const tudo = saida.join('\n');

    expect(msg).toMatch(/Não foi possível gerar a exportação/);
    expect(msg).not.toMatch(/QA-SEGREDO|dono@exemplo|SELECT|transactions/);
    expect(tudo).toContain('exportar_falhou');
    // errorCode (SQLSTATE) pode sair: é metadado do erro, não valor do dono
    expect(tudo).not.toMatch(/QA-SEGREDO|dono@exemplo|SELECT|description/);
  });

  it('a mensagem ao usuário não expõe o detalhe técnico (sem stack, sem o texto original)', async () => {
    const fonte = criarFonteReal({
      exportacao: () => ({
        lerTudo: () => Promise.reject(new Error('ECONNREFUSED 10.0.0.5:5432')),
      }),
    });
    const msg = await fonte.exportar('csv').catch((e: unknown) => e as Error);
    expect((msg as Error).message).not.toMatch(/ECONNREFUSED|10\.0\.0\.5|5432/);
    expect((msg as Error).stack ?? '').not.toMatch(/10\.0\.0\.5/);
  });
});
