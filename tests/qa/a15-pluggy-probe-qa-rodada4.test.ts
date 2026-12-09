// QA independente, rodada 4 — A15 (#148): sondagem Pluggy (scripts/probe/).
// Todos os dados são SINTÉTICOS. Nenhuma execução toca a Pluggy real: o CLI roda com um fetch
// FALSO injetado por --import (data: URL), que recusa qualquer host diferente do fake.
// Nunca lê .env nem private/ do dono; os artefatos gerados aqui vão para private/ de um
// diretório único do próprio worktree e são apagados ao fim do teste.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createPluggyProbeClient } from '../../scripts/probe/pluggy-client';
import { saveProbeArtifacts } from '../../scripts/probe/storage';
import {
  KNOWN_PLUGGY_KEYS,
  formatStructureReportMarkdown,
  generateStructureReport,
  sanitizeSchemaKey,
} from '../../scripts/probe/structure-report';
import type { ProbeRawData } from '../../scripts/probe/pluggy-client';

const ROOT = path.resolve(__dirname, '../..');
const SENTINEL_KEY = 'SENTINEL_APIKEY_0123456789abcdef';
const SENT_ITEM = 'itemSentinel0001';

// Sinais que NUNCA podem aparecer em relatório, stdout ou stderr.
const FORBIDDEN_IN_OUTPUT = [
  'Sentinel',
  'SENTINEL',
  'SENT_',
  'SENTCONTA',
  'MariaSilva',
  'cpf_1',
  'tok_live',
  '12345678901',
  '98765',
  '123.45',
  '1234.56',
  '4111',
  'BancoSentinela',
  'fake-secret',
  'fake-client-id',
  'txSentinel',
  'accSentinel',
  'billSentinel',
];

// Fake do Pluggy, executado dentro do processo do CLI via --import. Recusa hosts diferentes.
function installFakePluggy(): void {
  const KEY = 'SENTINEL_APIKEY_0123456789abcdef';
  const ITEM = 'itemSentinel0001';
  const json = (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  const txs = [
    {
      id: 'txSentinel0001',
      description: 'SentinelEstabelecimentoXYZ',
      amount: -123.45,
      date: '2026-11-03',
      status: 'POSTED',
      type: 'DEBIT',
      metadata: { cpf_12345678901: 'x', MariaSilvaSentinel: 'y', tok_live_9f8e7d6c5b4a3210: 'z' },
    },
    {
      id: 'txSentinel0002',
      description: 'SentinelPix',
      amount: 0.01,
      date: '2026-11-04T10:00:00.000Z',
      status: 'PENDING',
      type: 'CREDIT',
    },
    {
      id: 'txSentinel0003',
      description: 'SentinelZero',
      amount: 0,
      date: '2026-11-30',
      status: 'POSTED',
      type: 'DEBIT',
    },
  ];
  // Fake global: qualquer chamada a outro host é recusada sem rede.
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    await Promise.resolve();
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.origin !== 'https://api.pluggy.ai') {
      throw new Error('BLOQUEADO PELO TESTE: host fora do fake');
    }
    const p = url.pathname;
    if (method === 'POST' && p === '/auth') {
      const rawBody = typeof init?.body === 'string' ? init.body : '';
      const body = JSON.parse(rawBody) as { clientId?: string };
      if (body.clientId !== 'fake-client-id')
        return json(401, { message: 'SENTINEL_BAD_CREDENTIALS' });
      return json(200, { apiKey: KEY });
    }
    if (method !== 'GET') return json(405, { message: 'metodo nao permitido' });
    if (new Headers(init?.headers).get('X-API-KEY') !== KEY)
      return json(401, { message: 'sem apiKey' });
    if (p === `/items/${ITEM}`) {
      return json(200, {
        id: ITEM,
        status: 'UPDATED',
        executionStatus: 'SUCCESS',
        connector: { id: 1, name: 'BancoSentinelaSA', type: 'PERSONAL_BANK' },
        products: ['ACCOUNTS', 'TRANSACTIONS'],
        clientUserId: 'SENTINEL_CLIENT',
        parameter: { name: 'cpf', data: 'SENT_CPF_12345678901' },
      });
    }
    if (p === `/items/${ITEM}/resources`) return json(404, { message: 'nao existe' });
    if (p === '/accounts') {
      return json(200, {
        total: 2,
        totalPages: 1,
        page: 1,
        results: [
          {
            id: 'accSentinel0001',
            type: 'BANK',
            subtype: 'CHECKING_ACCOUNT',
            number: 'SENTCONTA98765',
            balance: 98765.43,
            currencyCode: 'BRL',
            name: 'SentinelPessoaNome',
          },
          {
            id: 'accSentinel0002',
            type: 'CREDIT',
            subtype: 'CREDIT_CARD',
            number: '4111SENT',
            balance: -1234.56,
            currencyCode: 'BRL',
          },
        ],
      });
    }
    if (p === '/v2/transactions') {
      const acc = url.searchParams.get('accountId');
      return json(200, { results: acc === 'accSentinel0001' ? txs : [], next: null });
    }
    if (p === '/bills') {
      return json(200, {
        results: [
          {
            id: 'billSentinel1',
            dueDate: '2026-12-10',
            totalAmount: 1234.56,
            minimumPaymentAmount: 99.1,
          },
        ],
      });
    }
    if (p === '/investments') return json(404, { message: 'nao existe' });
    return json(404, { message: 'rota desconhecida no fake' });
  };
}

const FAKE_PRELOAD = `data:text/javascript,${encodeURIComponent(`(${installFakePluggy.toString()})();`)}`;
const createdDirs: string[] = [];

afterAll(() => {
  for (const dir of createdDirs) rmSync(dir, { recursive: true, force: true });
});

interface CliResult {
  readonly code: number | null;
  readonly out: string;
  readonly err: string;
}

function runCli(env: Record<string, string>): CliResult {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--import', FAKE_PRELOAD, 'scripts/probe/index.ts'],
    {
      cwd: ROOT,
      // Ambiente mínimo: nenhuma variável do shell (possíveis credenciais reais) é herdada.
      env: { PATH: process.env.PATH ?? '', ...env } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
      timeout: 60_000,
    },
  );
  return { code: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
}

const GOOD_ENV = {
  PLUGGY_CLIENT_ID: 'fake-client-id',
  PLUGGY_CLIENT_SECRET: 'fake-secret',
  PLUGGY_ITEM_IDS: SENT_ITEM,
};

describe('QA rodada 4 — A15: CLI com Node nativo, ponta a ponta contra FAKE local', () => {
  it('roda até o fim com --experimental-strip-types e grava só dentro de private/', () => {
    const dirName = `private/qa-rodada4-${process.pid}-${Date.now()}`;
    createdDirs.push(path.join(ROOT, dirName));
    const r = runCli({ ...GOOD_ENV, PLUGGY_PROBE_OUTPUT_DIR: dirName });
    expect(r.err).not.toMatch(/ERR_MODULE_NOT_FOUND|ERR_UNKNOWN_FILE_EXTENSION|SyntaxError/);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Sondagem concluída');
    expect(existsSync(path.join(ROOT, dirName, 'structure-report.md'))).toBe(true);
    expect(existsSync(path.join(ROOT, dirName, 'structure-report.json'))).toBe(true);
    expect(existsSync(path.join(ROOT, dirName, 'pluggy-probe.raw.json'))).toBe(true);
  });

  it('relatórios, stdout e stderr não contêm valores, descrições, ids, credenciais nem nomes sintéticos', () => {
    const dirName = `private/qa-rodada4-leak-${process.pid}-${Date.now()}`;
    createdDirs.push(path.join(ROOT, dirName));
    const r = runCli({ ...GOOD_ENV, PLUGGY_PROBE_OUTPUT_DIR: dirName });
    expect(r.code).toBe(0);
    const md = readFileSync(path.join(ROOT, dirName, 'structure-report.md'), 'utf8');
    const json = readFileSync(path.join(ROOT, dirName, 'structure-report.json'), 'utf8');
    for (const blob of [md, json, r.out, r.err]) {
      for (const forbidden of FORBIDDEN_IN_OUTPUT) {
        expect(blob.includes(forbidden), `vazou "${forbidden}"`).toBe(false);
      }
    }
    // Chaves dinâmicas com CPF/token/nome viram <dynamic_key>.
    expect(json).toContain('<dynamic_key>');
    // Checklist [VERIFICAR] presente no relatório publicável.
    expect(md).toContain('[VERIFICAR]');
  });

  it('raw de sanidade contém os dados sintéticos (prova que a sondagem rodou) mas nunca o apiKey', () => {
    const dirName = `private/qa-rodada4-raw-${process.pid}-${Date.now()}`;
    createdDirs.push(path.join(ROOT, dirName));
    const r = runCli({ ...GOOD_ENV, PLUGGY_PROBE_OUTPUT_DIR: dirName });
    expect(r.code).toBe(0);
    const raw = readFileSync(path.join(ROOT, dirName, 'pluggy-probe.raw.json'), 'utf8');
    expect(raw).toContain('txSentinel0001');
    expect(raw).toContain('accSentinel0001');
    expect(raw).not.toContain(SENTINEL_KEY);
  });

  it('credencial inválida falha com código, sem ecoar segredo nem corpo da resposta', () => {
    const r = runCli({ ...GOOD_ENV, PLUGGY_CLIENT_ID: 'wrong-id' });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/\[AUTH_FAILED\]/);
    for (const forbidden of ['wrong-id', 'fake-secret', 'SENTINEL_BAD_CREDENTIALS', 'SENTINEL']) {
      expect(`${r.out}${r.err}`.includes(forbidden), `vazou "${forbidden}"`).toBe(false);
    }
  });

  it('PLUGGY_PROBE_OUTPUT_DIR fora de private/ é recusado antes de qualquer requisição', () => {
    const r = runCli({ ...GOOD_ENV, PLUGGY_PROBE_OUTPUT_DIR: '../qa-rodada4-escape' });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/\[UNSAFE_OUTPUT_DIR\]/);
    expect(existsSync(path.join(ROOT, '..', 'qa-rodada4-escape'))).toBe(false);
  });

  it('variável ausente falha rápido citando só o NOME da variável', () => {
    const { PLUGGY_CLIENT_SECRET: _omit, ...rest } = GOOD_ENV;
    void _omit;
    const r = runCli(rest);
    expect(r.code).toBe(1);
    expect(r.err).toContain('PLUGGY_CLIENT_SECRET');
    expect(r.err.includes('fake-client-id')).toBe(false);
  });
});

// --- Propriedades determinísticas (mulberry32, semente fixa) ---
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEY_ALPHABET = [
  ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-. ',
  'é',
  'ç',
  'ı',
  'і',
  '​',
  '\u0000',
  '＿',
];

function randomKey(next: () => number): string {
  const len = 1 + Math.floor(next() * 30);
  let s = '';
  for (let i = 0; i < len; i++) {
    s += KEY_ALPHABET[Math.floor(next() * KEY_ALPHABET.length)];
  }
  return s;
}

describe('QA rodada 4 — A15: propriedades de sanitizeSchemaKey (fail-closed)', () => {
  it('para 3000 chaves aleatórias, o resultado é <dynamic_key> ou a própria chave, e literal só se estiver na allowlist', () => {
    const next = rng(20261209);
    for (let i = 0; i < 3000; i++) {
      const key = randomKey(next);
      const out = sanitizeSchemaKey(key);
      expect(out === '<dynamic_key>' || out === key).toBe(true);
      if (out !== '<dynamic_key>') {
        expect(KNOWN_PLUGGY_KEYS.has(key)).toBe(true);
      }
    }
  });

  it('chaves só com letras que são nome de pessoa, estabelecimento ou apelido nunca saem literais', () => {
    const names = [
      'MariaSilva',
      'joaodasilva',
      'PedroAlvares',
      'LojaDoBairro',
      'ClinicaSaoJorge',
      'apelidoFamilia',
      'Fulano',
      'Beltrano',
      'ana',
      'carlos',
      'Ana',
      'description',
    ];
    const prefixes = ['', 'x', 'meta', 'data'];
    for (const base of names) {
      for (const pre of prefixes) {
        const key = pre === '' ? base : pre + base;
        const out = sanitizeSchemaKey(key);
        if (!KNOWN_PLUGGY_KEYS.has(key)) {
          expect(out, `chave ${key}`).toBe('<dynamic_key>');
        }
      }
    }
    // Controle: campos reais continuam literais.
    expect(sanitizeSchemaKey('description')).toBe('description');
    expect(sanitizeSchemaKey('statusDetail')).toBe('statusDetail');
  });
});

function syntheticRaw(amounts: number[], extraTx: Record<string, unknown>[] = []): ProbeRawData {
  const txs = amounts.map((amount, i) => ({
    id: `tx-${i}`,
    amount,
    date: '2026-11-03',
    status: 'POSTED',
    type: amount < 0 ? 'DEBIT' : 'CREDIT',
  }));
  return {
    collectedAt: '2026-12-09T00:00:00.000Z',
    endpoints: [
      { method: 'POST', template: 'POST /auth', httpStatus: 200, outcome: 'ok' },
      {
        method: 'GET',
        template: 'GET /v2/transactions?accountId={accountId}',
        httpStatus: 200,
        outcome: 'ok',
      },
    ],
    items: [
      {
        item: { id: 'item-sintetico', status: 'UPDATED' },
        resources: { available: false, httpStatus: 404, payload: null },
        accounts: [
          {
            account: {
              id: 'acc-sintetico',
              type: 'BANK',
              subtype: 'CHECKING_ACCOUNT',
              currencyCode: 'BRL',
            },
            transactions: [...txs, ...extraTx],
            transactionsPagesFetched: 1,
            bills: { queried: false, available: false, httpStatus: null, results: [] },
          },
        ],
        accountsPagesFetched: 1,
        investments: { available: false, httpStatus: 404, payload: null, results: [] },
      },
    ],
  };
}

describe('QA rodada 4 — A15: valores e sinais em relatórios', () => {
  it('centavos aleatórios de 5+ dígitos inteiros nunca aparecem no JSON nem no Markdown', () => {
    const next = rng(7);
    const amounts: number[] = [];
    for (let i = 0; i < 300; i++) {
      const int = 10000 + Math.floor(next() * 9_000_000);
      const cents = 10 + Math.floor(next() * 89);
      const sign = next() < 0.5 ? -1 : 1;
      amounts.push(sign * Number(`${int}.${cents}`));
    }
    const report = generateStructureReport(syntheticRaw(amounts), { generatedAt: 'FIXO' });
    const md = formatStructureReportMarkdown(report);
    const json = JSON.stringify(report);
    for (const a of amounts) {
      const shown = String(Math.abs(a));
      expect(md.includes(shown), `md vazou ${shown}`).toBe(false);
      expect(json.includes(shown), `json vazou ${shown}`).toBe(false);
    }
  });

  it('contagem de sinais fecha: positivo + negativo + zero + não numérico = total, inclusive com valores inválidos', () => {
    const next = rng(99);
    const bag: unknown[] = [];
    const specials = [
      0,
      -0,
      NaN,
      Infinity,
      -Infinity,
      null,
      undefined,
      '123.45',
      '-98765',
      0.01,
      -0.01,
      5e-324,
    ];
    for (let i = 0; i < 400; i++) {
      bag.push(
        next() < 0.3 ? specials[Math.floor(next() * specials.length)] : (next() - 0.5) * 1000,
      );
    }
    const txs = bag.map((amount, i) => ({
      id: `t${i}`,
      amount,
      date: '2026-02-28',
      status: 'POSTED',
      type: 'DEBIT',
    }));
    const raw: ProbeRawData = syntheticRaw([], txs);
    const report = generateStructureReport(raw, { generatedAt: 'FIXO' });
    const s = report.transactions.signsOverall;
    expect(s.positive + s.negative + s.zero + s.non_numeric).toBe(s.total);
    expect(s.total).toBe(txs.length);
  });

  it('ordem dos registros não altera contagens nem o inventário de esquema', () => {
    const next = rng(4242);
    const amounts = Array.from({ length: 120 }, () => (next() - 0.5) * 20000);
    const base = syntheticRaw(amounts);
    const shuffled = syntheticRaw([...amounts].reverse());
    const a = generateStructureReport(base, { generatedAt: 'FIXO' });
    const b = generateStructureReport(shuffled, { generatedAt: 'FIXO' });
    expect(b.counts).toEqual(a.counts);
    expect(b.transactions.signsOverall).toEqual(a.transactions.signsOverall);
    expect(b.schemas).toEqual(a.schemas);
  });
});

describe('QA rodada 4 — A15: timeout e execuções simultâneas', () => {
  it('timeoutMs também cobre a leitura do corpo: corpo que nunca termina não trava a sondagem', async () => {
    const neverEnding = new ReadableStream<Uint8Array>({ start() {} });
    const fetchImpl = async (input: string | URL | Request): Promise<Response> => {
      await Promise.resolve();
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      );
      if (url.pathname === '/auth') {
        return new Response(JSON.stringify({ apiKey: 'k-sintetica' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(neverEnding, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const client = createPluggyProbeClient({
      clientId: 'c',
      clientSecret: 's',
      fetchImpl,
      timeoutMs: 200,
    });
    const outcome = await Promise.race([
      client.collect([SENT_ITEM]).then(
        () => 'OK',
        (e: unknown) => `ERR:${(e as { code?: string }).code ?? 'desconhecido'}`,
      ),
      new Promise<string>((resolve) => setTimeout(() => resolve('TRAVOU'), 3000)),
    ]);
    expect(outcome).not.toBe('TRAVOU');
    expect(outcome.startsWith('ERR:')).toBe(true);
  });

  it('duas execuções no mesmo segundo não compartilham a pasta de saída (sem sobrescrita silenciosa)', async () => {
    const repoRoot = mkdtempSync(path.join(tmpdir(), 'qa-a15-r4-'));
    createdDirs.push(repoRoot);
    const now = (): Date => new Date('2026-12-09T12:00:00.000Z');
    const rawA = { ...syntheticRaw([-1.11]), collectedAt: 'RUN-A' };
    const rawB = { ...syntheticRaw([-2.22]), collectedAt: 'RUN-B' };
    const repA = generateStructureReport(rawA, { generatedAt: 'RUN-A' });
    const repB = generateStructureReport(rawB, { generatedAt: 'RUN-B' });
    const saved = await Promise.all([
      saveProbeArtifacts({
        repoRoot,
        raw: rawA,
        report: repA,
        markdown: formatStructureReportMarkdown(repA),
        now,
      }),
      saveProbeArtifacts({
        repoRoot,
        raw: rawB,
        report: repB,
        markdown: formatStructureReportMarkdown(repB),
        now,
      }),
    ]);
    // Execuções diferentes não podem compartilhar a pasta (o carimbo tem resolução de segundo):
    // senão a segunda sobrescreve o dump bruto da primeira sem aviso.
    expect(saved[0].outputDir).not.toBe(saved[1].outputDir);
  });

  it('gravação em processo único: os três arquivos de uma mesma chamada vêm da mesma execução', async () => {
    const repoRoot = mkdtempSync(path.join(tmpdir(), 'qa-a15-r4-single-'));
    createdDirs.push(repoRoot);
    const raw = { ...syntheticRaw([-1.11]), collectedAt: 'RUN-A' };
    const report = generateStructureReport(raw, { generatedAt: 'RUN-A' });
    const saved = await saveProbeArtifacts({
      repoRoot,
      raw,
      report,
      markdown: formatStructureReportMarkdown(report),
      now: () => new Date('2026-12-09T12:00:00.000Z'),
    });
    const tags = [saved.rawFilePath, saved.reportJsonPath, saved.reportMarkdownPath].map((p) => {
      const t = readFileSync(p, 'utf8');
      return t.includes('RUN-A') ? 'A' : '?';
    });
    expect(tags).toEqual(['A', 'A', 'A']);
  });
});
