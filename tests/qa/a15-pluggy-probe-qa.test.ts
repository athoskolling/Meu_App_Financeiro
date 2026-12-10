import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/infrastructure/log';
import {
  createPluggyProbeClient,
  PluggyProbeError,
  resolveSafeTransactionsNextUrl,
  type ProbeRawData,
} from '../../scripts/probe/pluggy-client';
import {
  formatStructureReportMarkdown,
  generateStructureReport,
} from '../../scripts/probe/structure-report';
import {
  assertInsidePrivateDir,
  ProbeStorageError,
  saveProbeArtifacts,
} from '../../scripts/probe/storage';
import { runProbe } from '../../scripts/probe/index';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function urlOf(input: string | URL | Request): URL {
  if (typeof input === 'string') return new URL(input);
  if (input instanceof URL) return input;
  return new URL(input.url);
}

describe('QA A15 — smoke test de private/ no .gitignore', () => {
  it('ignora private/ e arquivos aninhados reais como private/probe-2026/pluggy-probe.raw.json', async () => {
    const gitignore = await readFile(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    const entries = gitignore.split(/\r?\n/).map((l) => l.trim());
    expect(entries).toContain('private/');
    expect(entries).toContain('*.raw.json');

    const targets = [
      'private/',
      'private/probe-2026/pluggy-probe.raw.json',
      'private/probe-2026/structure-report.json',
      'private/probe-2026/structure-report.md',
      'private/sub/profundo/qualquer-dump.json',
      'outro/arquivo.raw.json',
    ];

    const out = execFileSync('git', ['check-ignore', ...targets], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(out.trim().split(/\r?\n/)).toEqual(targets);
  });
});

describe('QA A15 — ataque de vazamento por envenenamento profundo e chaves dinâmicas', () => {
  const POISON = {
    clientId: 'qa-client-id-secret-001',
    clientSecret: 'qa-client-secret-top-999',
    apiKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJxYS1hcGlrZXkifQ.assinaturaQaFake123',
    itemId: 'a1b2c3d4-e5f6-4789-8abc-0123456789ef',
    bankAccountId: 'f1e2d3c4-b5a6-4789-8abc-fedcba987654',
    creditAccountId: '12345678-9abc-4def-8012-3456789abcde',
    providerId: 'prov-qa-segredo-777888',
    ownerName: 'MARIA QA SENTINELA OLIVEIRA',
    cpfFormatted: '987.654.321-00',
    cpfDigits: '98765432100',
    cnpj: '98.765.432/0001-11',
    email: 'vitima.qa@exemplo.invalido',
    accountNumber: '0042-765432-1',
    cardLast4: '4532-XXXX-8877',
    merchantName: 'JOALHERIA SECRETA QA LTDA',
    merchantCnpj: '11.222.333/0001-44',
    payerName: 'EMPRESA PAGADORA SECRETA QA',
    errorSecret: 'Falha de login para CPF 987.654.321-00 conta 0042-765432-1',
    deepArraySecret: 'ITEM_ARRAY_PROFUNDO_SECRETO_QA',
    nestedNote: 'NOTA_ANINHADA_5_NIVEIS_QA',
    realDate1: '2026-08-14',
    realDate2: '2026-08-15T21:13:47.000Z',
    realAmount1: '65432.19',
    realAmount2: '1987.65',
    // Chaves dinâmicas em formatos brutos
    keyEmail: 'chave.email.qa@exemplo.invalido',
    keyCpfFormatted: '321.654.987-11',
    keyCpfDigits: '32165498711',
    keyUuidDashed: '550e8400-e29b-41d4-a716-446655440000',
    keyUuidHex: 'abcdef0123456789abcdef0123456789',
    keyAccountDashed: '0099-112233-4',
    keyJwt: 'eyJhbGciOiJSUzI1NiJ9.eyJlbWFpbCI6InFhQGV4ZW1wbG8uaW52YWxpZG8ifQ.sigQaToken',
    keyLongString: 'chave_muito_longa_com_dados_sensiveis_'.repeat(3),
  } as const;

  it('nunca vaza valores sensíveis aninhados em creditCardMetadata, paymentData, merchant, bankData, error.message, arrays profundos nem chaves brutas (e-mail/CPF/UUID/conta/JWT/longa)', async () => {
    const raw: ProbeRawData = {
      collectedAt: '2026-12-02T17:40:00.000Z',
      endpoints: [
        {
          method: 'POST',
          template: 'POST /auth',
          httpStatus: 200,
          outcome: 'ok',
        },
        {
          method: 'GET',
          template: `GET /items/${POISON.itemId}?secret=${POISON.clientSecret}`,
          httpStatus: 200,
          outcome: 'ok',
        },
      ],
      items: [
        {
          item: {
            id: POISON.itemId,
            status: 'LOGIN_ERROR',
            executionStatus: 'INVALID_CREDENTIALS',
            consentExpiresAt: POISON.realDate2,
            error: {
              code: 'LOGIN_ERR',
              message: POISON.errorSecret,
              details: {
                nested: {
                  level3: {
                    level4: {
                      note: POISON.nestedNote,
                      apiKeyEcho: POISON.apiKey,
                    },
                  },
                },
              },
            },
            connector: { id: 999, name: POISON.merchantName, type: 'PERSONAL_BANK' },
            products: ['ACCOUNTS', 'CREDIT_CARDS', POISON.email, POISON.cpfFormatted],
            statusDetail: {
              [POISON.keyEmail]: { owner: POISON.ownerName },
              [POISON.keyCpfFormatted]: { doc: POISON.cpfDigits },
              [POISON.keyCpfDigits]: { doc: POISON.cnpj },
              [POISON.keyUuidDashed]: { id: POISON.itemId },
              [POISON.keyUuidHex]: { secret: POISON.clientSecret },
              [POISON.keyAccountDashed]: { num: POISON.accountNumber },
              [POISON.keyJwt]: { token: POISON.apiKey },
              [POISON.keyLongString]: { text: POISON.deepArraySecret },
              warnings: [
                {
                  message: POISON.errorSecret,
                  tags: [{ label: POISON.deepArraySecret, secret: POISON.clientId }],
                },
              ],
            },
          },
          resources: {
            available: true,
            httpStatus: 200,
            payload: {
              results: [
                {
                  type: 'ACCOUNTS',
                  error: { message: POISON.errorSecret },
                },
              ],
            },
          },
          accountsPagesFetched: 1,
          investments: {
            available: true,
            httpStatus: 200,
            payload: {},
            results: [
              {
                id: 'inv-qa-1',
                name: POISON.merchantName,
                type: POISON.email,
                subtype: POISON.cpfFormatted,
                currencyCode: POISON.accountNumber,
                status: POISON.ownerName,
                balance: Number(POISON.realAmount1),
                owner: POISON.ownerName,
                dueDate: POISON.realDate1,
              },
            ],
          },
          accounts: [
            {
              account: {
                id: POISON.bankAccountId,
                itemId: POISON.itemId,
                type: 'BANK',
                subtype: 'CHECKING_ACCOUNT',
                currencyCode: 'BRL',
                owner: POISON.ownerName,
                taxNumber: POISON.cpfFormatted,
                number: POISON.accountNumber,
                balance: Number(POISON.realAmount1),
                bankData: {
                  transferNumber: POISON.accountNumber,
                  closingBalance: Number(POISON.realAmount1),
                  extra: {
                    nested: [
                      {
                        holderEmail: POISON.email,
                        holderCpf: POISON.cpfDigits,
                        rawError: { message: POISON.errorSecret },
                      },
                    ],
                  },
                },
              },
              transactionsPagesFetched: 1,
              bills: { queried: false, available: false, httpStatus: null, results: [] },
              transactions: [
                {
                  id: 'tx-qa-deep-1',
                  accountId: POISON.bankAccountId,
                  providerId: POISON.providerId,
                  description: POISON.merchantName,
                  amount: -Number(POISON.realAmount2),
                  type: 'DEBIT',
                  status: 'POSTED',
                  date: POISON.realDate2,
                  createdAt: POISON.realDate1,
                  merchant: {
                    name: POISON.merchantName,
                    businessName: POISON.payerName,
                    cnpj: POISON.merchantCnpj,
                    nestedLocations: [{ address: POISON.nestedNote, email: POISON.email }],
                  },
                  paymentData: {
                    payer: {
                      name: POISON.payerName,
                      documentNumber: { type: 'CNPJ', value: POISON.cnpj },
                      accountNumber: POISON.accountNumber,
                    },
                    receiver: {
                      name: POISON.ownerName,
                      documentNumber: { type: 'CPF', value: POISON.cpfFormatted },
                      email: POISON.email,
                    },
                    splits: [
                      {
                        beneficiary: POISON.ownerName,
                        amount: Number(POISON.realAmount2),
                        metadata: { note: POISON.deepArraySecret },
                      },
                    ],
                  },
                  creditCardMetadata: {
                    cardNumber: POISON.cardLast4,
                    billId: POISON.creditAccountId,
                    installmentNumber: 2,
                    totalInstallments: 10,
                    nestedDetails: {
                      merchantEmail: POISON.email,
                      error: { message: POISON.errorSecret },
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    const report = generateStructureReport(raw, { generatedAt: '2026-12-02T17:40:00.000Z' });
    const reportJson = JSON.stringify(report);
    const reportMd = formatStructureReportMarkdown(report);

    for (const [label, secret] of Object.entries(POISON)) {
      expect(reportJson, `JSON vazou "${label}"`).not.toContain(secret);
      expect(reportMd, `Markdown vazou "${label}"`).not.toContain(secret);
    }

    // Também verifica em runProbe com logger capturado
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'qa-a15-poison-'));
    const logLines: string[] = [];
    const logger = createLogger({
      now: () => '2026-12-02T17:40:00.000Z',
      write: (line) => {
        logLines.push(line);
      },
    });
    try {
      const fetchMock: typeof fetch = (input) => {
        const url = urlOf(input);
        if (url.pathname === '/auth')
          return Promise.resolve(jsonResponse({ apiKey: POISON.apiKey }));
        if (url.pathname === `/items/${POISON.itemId}`) {
          return Promise.resolve(jsonResponse(raw.items[0]!.item));
        }
        if (url.pathname === '/accounts') {
          return Promise.resolve(
            jsonResponse({ page: 1, totalPages: 1, results: [raw.items[0]!.accounts[0]!.account] }),
          );
        }
        if (url.pathname === '/v2/transactions') {
          return Promise.resolve(
            jsonResponse({ results: raw.items[0]!.accounts[0]!.transactions, next: null }),
          );
        }
        return Promise.resolve(jsonResponse({}, 404));
      };

      const res = await runProbe({
        config: {
          clientId: POISON.clientId,
          clientSecret: POISON.clientSecret,
          itemIds: [POISON.itemId],
        },
        repoRoot: tmpRoot,
        fetchImpl: fetchMock,
        logger,
        now: () => new Date('2026-12-02T17:40:00.000Z'),
      });

      const savedJson = await readFile(res.saved.reportJsonPath, 'utf8');
      const savedMd = await readFile(res.saved.reportMarkdownPath, 'utf8');
      const logs = logLines.join('\n');

      for (const [label, secret] of Object.entries(POISON)) {
        expect(savedJson, `arquivo JSON vazou "${label}"`).not.toContain(secret);
        expect(savedMd, `arquivo Markdown vazou "${label}"`).not.toContain(secret);
        expect(logs, `log vazou "${label}"`).not.toContain(secret);
      }
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('sanitiza chaves dinâmicas prefixadas contendo CPF, número de conta/IBAN, UUID com underscore/hex, data real ou token opaco', () => {
    const prefixedSensitiveKeys = {
      cpfPrefixed: 'cpf_12345678901',
      cnpjPrefixed: 'cnpj_12345678000199',
      accountPrefixed: 'acct_00019876543',
      ibanKey: 'BR1800360305000010009795493P1',
      uuidUnderscored: 'a1b2c3d4_e5f6_4789_8abc_0123456789ef',
      itemHexPrefixed: 'item_deadbeef1234567890abcdef123456',
      datePrefixed: 'tx_20261118',
      opaqueTokenKey: 'tok_live_9f8e7d6c5b4a3210',
    } as const;

    const raw: ProbeRawData = {
      collectedAt: '2026-12-02T17:40:00.000Z',
      endpoints: [],
      items: [
        {
          item: {
            status: 'UPDATED',
            statusDetail: Object.fromEntries(
              Object.values(prefixedSensitiveKeys).map((k) => [k, { ok: true }]),
            ),
          },
          resources: { available: false, httpStatus: 404, payload: null },
          accountsPagesFetched: 1,
          investments: { available: false, httpStatus: 404, payload: null, results: [] },
          accounts: [],
        },
      ],
    };

    const report = generateStructureReport(raw, { generatedAt: '2026-12-02T17:40:00.000Z' });
    const reportJson = JSON.stringify(report);
    const reportMd = formatStructureReportMarkdown(report);

    for (const [label, key] of Object.entries(prefixedSensitiveKeys)) {
      expect(reportJson, `JSON vazou chave dinâmica "${label}" (${key})`).not.toContain(key);
      expect(reportMd, `Markdown vazou chave dinâmica "${label}" (${key})`).not.toContain(key);
    }
  });
});

describe('QA A15 — ataque SSRF via cursor next, redirect HTTP e loop de paginação em /v2/transactions', () => {
  it('bloqueia todos os vetores de SSRF, troca de path, CRLF injection, page/pageSize e tipo inválido em next', async () => {
    const base = new URL('https://api.pluggy.ai');
    const badCursors = [
      'https://evil.example/v2/transactions?after=1',
      'https://api.pluggy.ai.evil.example/v2/transactions?after=1',
      'https://api.pluggy.ai:8443/v2/transactions?after=1',
      'https://api.pluggy.ai@evil.example/v2/transactions?after=1',
      'https://evil.example\\@api.pluggy.ai/v2/transactions?after=1',
      'http://api.pluggy.ai/v2/transactions?after=1',
      '//evil.example/?after=1',
      '//evil.example/v2/transactions?after=1',
      '/?after=1',
      'https://api.pluggy.ai/?after=1',
      'https://api.pluggy.ai/v2/transactions/../accounts?itemId=1',
      'https://api.pluggy.ai/v2/transactions/%2e%2e/accounts?itemId=1',
      '/v2/transactions/../items?after=1',
      '?after=1\r\nHost: evil.example',
      '?after=1\nX-Injected: 1',
      '?after=1\0null',
      '?after=1\tX-Tab: 1',
      '?',
      '/v2/transactions?',
      'https://api.pluggy.ai/v2/transactions?',
      '?accountId=acc-1&page=2',
      '?accountId=acc-1&pageSize=100',
      '   ',
    ];

    for (const bad of badCursors) {
      expect(() => resolveSafeTransactionsNextUrl(base, bad), `deveria rejeitar "${bad}"`).toThrow(
        PluggyProbeError,
      );
    }

    // Cursor com tipo não-string (ex.: objeto ou número) deve falhar com UNSAFE_NEXT_CURSOR
    const nonStringNextFetch: typeof fetch = (input) => {
      const url = urlOf(input);
      if (url.pathname === '/auth') return Promise.resolve(jsonResponse({ apiKey: 'qa-key' }));
      if (url.pathname.startsWith('/items/'))
        return Promise.resolve(jsonResponse({ status: 'UPDATED' }));
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({ page: 1, totalPages: 1, results: [{ id: 'acc-1', type: 'BANK' }] }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        return Promise.resolve(
          jsonResponse({ results: [], next: { url: 'https://evil.example' } }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const client = createPluggyProbeClient({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: nonStringNextFetch,
    });
    await expect(client.collect(['item-1'])).rejects.toMatchObject({
      name: 'PluggyProbeError',
      code: 'UNSAFE_NEXT_CURSOR',
    });
  });

  it('detecta ciclo indireto de cursores (A -> B -> C -> B) e impõe teto maxTransactionPages', async () => {
    // Ciclo indireto: inicial -> c1 -> c2 -> c1
    const cycleFetch: typeof fetch = (input) => {
      const url = urlOf(input);
      if (url.pathname === '/auth') return Promise.resolve(jsonResponse({ apiKey: 'qa-key' }));
      if (url.pathname.startsWith('/items/'))
        return Promise.resolve(jsonResponse({ status: 'UPDATED' }));
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({ page: 1, totalPages: 1, results: [{ id: 'acc-1', type: 'BANK' }] }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        const after = url.searchParams.get('after');
        if (!after)
          return Promise.resolve(jsonResponse({ results: [], next: '?accountId=acc-1&after=c1' }));
        if (after === 'c1')
          return Promise.resolve(jsonResponse({ results: [], next: '?accountId=acc-1&after=c2' }));
        return Promise.resolve(jsonResponse({ results: [], next: '?accountId=acc-1&after=c1' }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const cycleClient = createPluggyProbeClient({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: cycleFetch,
      maxTransactionPages: 10,
    });
    await expect(cycleClient.collect(['item-1'])).rejects.toMatchObject({
      code: 'CURSOR_LOOP_DETECTED',
    });

    // Teto exato: 3 páginas com maxTransactionPages=3 deve concluir; 4ª página estoura MAX_PAGES_EXCEEDED
    let seenPages = 0;
    const exactPagesFetch: typeof fetch = (input) => {
      const url = urlOf(input);
      if (url.pathname === '/auth') return Promise.resolve(jsonResponse({ apiKey: 'qa-key' }));
      if (url.pathname.startsWith('/items/'))
        return Promise.resolve(jsonResponse({ status: 'UPDATED' }));
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({ page: 1, totalPages: 1, results: [{ id: 'acc-1', type: 'BANK' }] }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        seenPages++;
        const next = seenPages < 3 ? `?accountId=acc-1&after=p${seenPages + 1}` : null;
        return Promise.resolve(
          jsonResponse({ results: [{ id: `tx-${seenPages}`, amount: 10 }], next }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const okClient = createPluggyProbeClient({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: exactPagesFetch,
      maxTransactionPages: 3,
    });
    const raw = await okClient.collect(['item-1']);
    expect(raw.items[0]!.accounts[0]!.transactionsPagesFetched).toBe(3);
    expect(raw.items[0]!.accounts[0]!.transactions).toHaveLength(3);

    // Loop infinito com cursores sempre novos deve parar em maxTransactionPages=3
    let infiniteCounter = 0;
    const infiniteFetch: typeof fetch = (input) => {
      const url = urlOf(input);
      if (url.pathname === '/auth') return Promise.resolve(jsonResponse({ apiKey: 'qa-key' }));
      if (url.pathname.startsWith('/items/'))
        return Promise.resolve(jsonResponse({ status: 'UPDATED' }));
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({ page: 1, totalPages: 1, results: [{ id: 'acc-1', type: 'BANK' }] }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        infiniteCounter++;
        return Promise.resolve(
          jsonResponse({ results: [], next: `?accountId=acc-1&after=unique-${infiniteCounter}` }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const cappedClient = createPluggyProbeClient({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: infiniteFetch,
      maxTransactionPages: 3,
    });
    await expect(cappedClient.collect(['item-1'])).rejects.toMatchObject({
      code: 'MAX_PAGES_EXCEEDED',
    });
    expect(infiniteCounter).toBe(3);
  });

  it('desabilita seguimento automático de redirecionamentos HTTP (redirect: error ou manual) para não exfiltrar X-API-KEY/credenciais', async () => {
    const redirectModes: Array<RequestRedirect | undefined> = [];
    const fetchMock: typeof fetch = (input, init) => {
      redirectModes.push(init?.redirect);
      const url = urlOf(input);
      if (url.pathname === '/auth') return Promise.resolve(jsonResponse({ apiKey: 'qa-key' }));
      if (url.pathname.startsWith('/items/'))
        return Promise.resolve(jsonResponse({ status: 'UPDATED' }));
      if (url.pathname === '/accounts') {
        return Promise.resolve(jsonResponse({ page: 1, totalPages: 1, results: [] }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const client = createPluggyProbeClient({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: fetchMock,
    });
    await client.collect(['item-1']);

    expect(redirectModes.length).toBeGreaterThan(0);
    for (const mode of redirectModes) {
      expect(['error', 'manual']).toContain(mode);
    }
  });
});

describe('QA A15 — ataque de path traversal e symlink no outputDir', () => {
  it('rejeita ../src, private/../../etc, private-outro e caminhos absolutos fora de private/', () => {
    const fakeRoot = '/tmp/qa-repo-root-ficticio';
    const unsafeDirs = [
      '../src',
      'private/../../etc',
      'private-outro',
      'private-outro/probe-1',
      '/etc/passwd',
      '/tmp/fora-de-private',
      `${fakeRoot}/src`,
      `${fakeRoot}/private-outro/sub`,
      'private',
      'private/',
      'private/.',
      'private/ok/../../src',
      'private/sub\0x',
    ];

    for (const dir of unsafeDirs) {
      expect(() => assertInsidePrivateDir(fakeRoot, dir), `deveria rejeitar "${dir}"`).toThrow(
        ProbeStorageError,
      );
    }
  });

  it('rejeita symlink em private/ e symlink em arquivo de destino dentro de private/ sem gravar fora de private/', async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'qa-a15-storage-root-'));
    const outsideDir = await mkdtemp(path.join(os.tmpdir(), 'qa-a15-storage-out-'));
    const emptyRaw: ProbeRawData = {
      collectedAt: '2026-12-02T17:40:00.000Z',
      endpoints: [],
      items: [],
    };
    const emptyReport = generateStructureReport(emptyRaw);

    try {
      // Caso 1: private/ inteiro é symlink para fora
      await symlink(outsideDir, path.join(tmpRoot, 'private'));
      await expect(
        saveProbeArtifacts({
          repoRoot: tmpRoot,
          outputDir: 'private/probe-1',
          raw: emptyRaw,
          report: emptyReport,
          markdown: '# ok\n',
        }),
      ).rejects.toMatchObject({ name: 'ProbeStorageError', code: 'UNSAFE_OUTPUT_DIR' });

      // Remove o symlink private e cria um diretório real private/probe-file-link/
      await rm(path.join(tmpRoot, 'private'));
      const targetSubDir = path.join(tmpRoot, 'private', 'probe-file-link');
      await mkdir(targetSubDir, { recursive: true });

      // Caso 2: arquivo final pluggy-probe.raw.json é symlink apontando para fora de private/
      const outsideLeakPath = path.join(outsideDir, 'leaked-raw.json');
      await symlink(outsideLeakPath, path.join(targetSubDir, 'pluggy-probe.raw.json'));

      await expect(
        saveProbeArtifacts({
          repoRoot: tmpRoot,
          outputDir: 'private/probe-file-link',
          raw: emptyRaw,
          report: emptyReport,
          markdown: '# ok\n',
        }),
      ).rejects.toThrow(ProbeStorageError);

      // Prova que nada foi gravado fora de private/
      await expect(stat(outsideLeakPath)).rejects.toThrow();
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
      await rm(outsideDir, { recursive: true, force: true });
    }
  });
});

describe('QA A15 — bordas numéricas de sinais e conta CREDIT vs BANK', () => {
  it('classifica corretamente -0, 0, 0.01, -0.01, NaN, Infinity, null, undefined e string numérica em contas CREDIT e BANK', () => {
    const raw: ProbeRawData = {
      collectedAt: '2026-12-02T17:40:00.000Z',
      endpoints: [],
      items: [
        {
          item: { status: 'UPDATED', executionStatus: 'SUCCESS' },
          resources: { available: false, httpStatus: 404, payload: null },
          accountsPagesFetched: 1,
          investments: { available: false, httpStatus: 404, payload: null, results: [] },
          accounts: [
            {
              account: { type: 'BANK', subtype: 'CHECKING_ACCOUNT', currencyCode: 'BRL' },
              transactionsPagesFetched: 1,
              bills: { queried: false, available: false, httpStatus: null, results: [] },
              transactions: [
                { amount: -0, type: 'DEBIT', status: 'POSTED', date: '2026-11-01' },
                { amount: 0, type: 'CREDIT', status: 'POSTED', date: '2026-11-01' },
                { amount: 0.01, type: 'CREDIT', status: 'POSTED', date: '2026-11-02' },
                { amount: -0.01, type: 'DEBIT', status: 'POSTED', date: '2026-11-02' },
                { amount: Number.NaN, type: 'DEBIT', status: 'PENDING', date: '2026-11-03' },
                {
                  amount: Number.POSITIVE_INFINITY,
                  type: 'CREDIT',
                  status: 'PENDING',
                  date: '2026-11-03',
                },
                { amount: null, type: 'DEBIT', status: 'PENDING', date: null },
                { amount: '123.45', type: 'CREDIT', status: 'POSTED', date: '2026-11-04' },
              ],
            },
            {
              account: { type: 'CREDIT', subtype: 'CREDIT_CARD', currencyCode: 'BRL' },
              transactionsPagesFetched: 1,
              bills: { queried: true, available: true, httpStatus: 200, results: [] },
              transactions: [
                { amount: 0.01, type: 'DEBIT', status: 'POSTED', date: '2026-11-05' },
                { amount: -0.01, type: 'CREDIT', status: 'POSTED', date: '2026-11-05' },
                { amount: -0, type: 'DEBIT', status: 'PENDING', date: '2026-11-06' },
                { amount: '-987.65', type: 'DEBIT', status: 'POSTED', date: '2026-11-06' },
                { type: 'CREDIT', status: 'POSTED', date: '2026-11-07' },
              ],
            },
          ],
        },
      ],
    };

    const report = generateStructureReport(raw);

    expect(report.transactions.signsByAccount['BANK/CHECKING_ACCOUNT']?.overall).toEqual({
      positive: 1,
      negative: 1,
      zero: 2, // -0 e 0
      non_numeric: 4, // NaN, Infinity, null, "123.45"
      total: 8,
    });

    expect(report.transactions.signsByAccount['CREDIT/CREDIT_CARD']?.overall).toEqual({
      positive: 1,
      negative: 1,
      zero: 1, // -0
      non_numeric: 2, // "-987.65", undefined
      total: 5,
    });

    expect(report.transactions.signsOverall).toEqual({
      positive: 2,
      negative: 2,
      zero: 3,
      non_numeric: 6,
      total: 13,
    });

    const serialized = `${JSON.stringify(report)}\n${formatStructureReportMarkdown(report)}`;
    expect(serialized).not.toContain('123.45');
    expect(serialized).not.toContain('-987.65');
    expect(serialized).not.toContain('2026-11-01');
    expect(serialized).not.toContain('2026-11-07');
  });
});

describe('QA A15 — erros HTTP 401/403/429/500 nunca vazam credenciais, apiKey nem itemId', () => {
  const SECRETS = {
    clientId: 'qa-err-client-id-111',
    clientSecret: 'qa-err-client-secret-222',
    apiKey: 'qa-err-apikey-jwt-333',
    itemId: 'qa-err-item-uuid-444',
    accountId: 'qa-err-account-uuid-555',
  } as const;

  for (const status of [401, 403, 429, 500] as const) {
    it(`HTTP ${status} em POST /auth com corpo envenenado não vaza segredos na exceção nem no log`, async () => {
      const logLines: string[] = [];
      const logger = createLogger({
        now: () => '2026-12-02T17:40:00.000Z',
        write: (line) => {
          logLines.push(line);
        },
      });
      const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'qa-a15-err-auth-'));
      try {
        let caught: unknown;
        try {
          await runProbe({
            config: {
              clientId: SECRETS.clientId,
              clientSecret: SECRETS.clientSecret,
              itemIds: [SECRETS.itemId],
            },
            repoRoot: tmpRoot,
            logger,
            fetchImpl: () =>
              Promise.resolve(
                jsonResponse(
                  {
                    error: `Auth denied for ${SECRETS.clientId} / ${SECRETS.clientSecret} / ${SECRETS.apiKey} / ${SECRETS.itemId}`,
                  },
                  status,
                ),
              ),
          });
        } catch (err) {
          caught = err;
        }

        expect(caught).toBeInstanceOf(PluggyProbeError);
        const errObj = caught as PluggyProbeError;
        expect(errObj.code).toBe('AUTH_FAILED');
        expect(errObj.httpStatus).toBe(status);

        const dump = `${errObj.message}\n${errObj.endpointTemplate ?? ''}\n${logLines.join('\n')}`;
        for (const [label, secret] of Object.entries(SECRETS)) {
          expect(dump, `HTTP ${status} auth vazou "${label}"`).not.toContain(secret);
        }
      } finally {
        await rm(tmpRoot, { recursive: true, force: true });
      }
    });

    it(`HTTP ${status} em GET /v2/transactions com corpo envenenado não vaza segredos na exceção nem no log`, async () => {
      const logLines: string[] = [];
      const logger = createLogger({
        now: () => '2026-12-02T17:40:00.000Z',
        write: (line) => {
          logLines.push(line);
        },
      });
      const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'qa-a15-err-tx-'));
      try {
        let caught: unknown;
        try {
          await runProbe({
            config: {
              clientId: SECRETS.clientId,
              clientSecret: SECRETS.clientSecret,
              itemIds: [SECRETS.itemId],
            },
            repoRoot: tmpRoot,
            logger,
            fetchImpl: (input) => {
              const url = urlOf(input);
              if (url.pathname === '/auth') {
                return Promise.resolve(jsonResponse({ apiKey: SECRETS.apiKey }));
              }
              if (url.pathname === `/items/${SECRETS.itemId}`) {
                return Promise.resolve(jsonResponse({ id: SECRETS.itemId, status: 'UPDATED' }));
              }
              if (url.pathname === '/accounts') {
                return Promise.resolve(
                  jsonResponse({
                    page: 1,
                    totalPages: 1,
                    results: [{ id: SECRETS.accountId, type: 'BANK' }],
                  }),
                );
              }
              if (url.pathname === '/v2/transactions') {
                return Promise.resolve(
                  jsonResponse(
                    {
                      message: `Failure key=${SECRETS.apiKey} secret=${SECRETS.clientSecret} item=${SECRETS.itemId} acc=${SECRETS.accountId}`,
                    },
                    status,
                  ),
                );
              }
              return Promise.resolve(jsonResponse({}, 404));
            },
          });
        } catch (err) {
          caught = err;
        }

        expect(caught).toBeInstanceOf(PluggyProbeError);
        const errObj = caught as PluggyProbeError;
        expect(errObj.code).toBe('HTTP_ERROR');
        expect(errObj.httpStatus).toBe(status);

        const dump = `${errObj.message}\n${errObj.endpointTemplate ?? ''}\n${logLines.join('\n')}`;
        for (const [label, secret] of Object.entries(SECRETS)) {
          expect(dump, `HTTP ${status} /v2/transactions vazou "${label}"`).not.toContain(secret);
        }
      } finally {
        await rm(tmpRoot, { recursive: true, force: true });
      }
    });
  }

  it('resposta 200 com JSON corrompido contendo segredos não vaza trecho do corpo em INVALID_JSON', async () => {
    const client = createPluggyProbeClient({
      clientId: SECRETS.clientId,
      clientSecret: SECRETS.clientSecret,
      fetchImpl: (input) => {
        const url = urlOf(input);
        if (url.pathname === '/auth') {
          return Promise.resolve(jsonResponse({ apiKey: SECRETS.apiKey }));
        }
        return Promise.resolve(
          new Response(
            `<<<corrupt ${SECRETS.clientSecret} ${SECRETS.apiKey} ${SECRETS.itemId}>>>`,
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      },
    });

    let caught: unknown;
    try {
      await client.collect([SECRETS.itemId]);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(PluggyProbeError);
    const errObj = caught as PluggyProbeError;
    expect(errObj.code).toBe('INVALID_JSON');
    for (const [label, secret] of Object.entries(SECRETS)) {
      expect(errObj.message, `INVALID_JSON vazou "${label}"`).not.toContain(secret);
    }
  });
});

describe('QA A15 — endpoints oficiais da Pluggy e checklist [VERIFICAR] da spec 8.5', () => {
  it('usa apenas endpoints oficiais somente leitura, nunca chama PATCH/PUT/DELETE, nunca envia page/pageSize em /v2/transactions e marca itens não verificados como [VERIFICAR]', async () => {
    const requests: Array<{ method: string; url: URL }> = [];
    const fetchMock: typeof fetch = (input, init) => {
      const url = urlOf(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      requests.push({ method, url });

      if (method === 'POST' && url.pathname === '/auth') {
        return Promise.resolve(jsonResponse({ apiKey: 'qa-official-key' }));
      }
      if (url.pathname === '/items/item-qa-1') {
        return Promise.resolve(jsonResponse({ id: 'item-qa-1', status: 'UPDATED' }));
      }
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({
            page: 1,
            totalPages: 1,
            results: [
              { id: 'acc-bank', type: 'BANK', subtype: 'CHECKING_ACCOUNT', currencyCode: 'BRL' },
              { id: 'acc-credit', type: 'CREDIT', subtype: 'CREDIT_CARD', currencyCode: 'BRL' },
            ],
          }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        const after = url.searchParams.get('after');
        if (url.searchParams.get('accountId') === 'acc-credit' && !after) {
          return Promise.resolve(
            jsonResponse({
              results: [{ id: 'tx-1', amount: 50, type: 'DEBIT', status: 'POSTED' }],
              next: 'https://api.pluggy.ai/v2/transactions?accountId=acc-credit&after=cur-2',
            }),
          );
        }
        return Promise.resolve(jsonResponse({ results: [], next: null }));
      }
      if (url.pathname === '/bills') {
        return Promise.resolve(jsonResponse({ results: [] }));
      }
      if (url.pathname === '/investments') {
        return Promise.resolve(jsonResponse({ results: [] }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const client = createPluggyProbeClient({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: fetchMock,
    });

    const raw = await client.collect(['item-qa-1']);
    const report = generateStructureReport(raw);
    const md = formatStructureReportMarkdown(report);

    // Nenhum método mutante (nunca PATCH /items/{id})
    for (const req of requests) {
      expect(['GET', 'POST']).toContain(req.method);
      if (req.method === 'POST') expect(req.url.pathname).toBe('/auth');
    }

    // /v2/transactions jamais recebe page/pageSize
    const txRequests = requests.filter((r) => r.url.pathname === '/v2/transactions');
    expect(txRequests).toHaveLength(3);
    for (const req of txRequests) {
      expect(req.url.searchParams.has('page')).toBe(false);
      expect(req.url.searchParams.has('pageSize')).toBe(false);
    }

    // /bills só chamado para conta CREDIT, nunca para BANK
    const billRequests = requests.filter((r) => r.url.pathname === '/bills');
    expect(billRequests).toHaveLength(1);
    expect(billRequests[0]?.url.searchParams.get('accountId')).toBe('acc-credit');

    // /investments chamado com itemId
    const invRequests = requests.filter((r) => r.url.pathname === '/investments');
    expect(invRequests).toHaveLength(1);
    expect(invRequests[0]?.url.searchParams.get('itemId')).toBe('item-qa-1');

    // Checklist [VERIFICAR] presente no JSON e no Markdown cobrindo spec 8.5, /bills e /investments
    expect(report.verificationChecklist.length).toBeGreaterThanOrEqual(11);
    expect(report.verificationChecklist.every((item) => item.status === 'VERIFICAR')).toBe(true);
    expect(md).toContain('## 6. Faturas de cartão (`GET /bills`) — [VERIFICAR]');
    expect(md).toContain('## 7. Investimentos (`GET /investments`) — [VERIFICAR]');
    expect(md).toContain('`[VERIFICAR]`');
  });
});
