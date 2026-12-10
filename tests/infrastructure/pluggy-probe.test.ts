import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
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
  sanitizeSchemaKey,
} from '../../scripts/probe/structure-report';
import {
  assertInsidePrivateDir,
  ProbeStorageError,
  saveProbeArtifacts,
} from '../../scripts/probe/storage';
import { loadProbeEnv, runProbe } from '../../scripts/probe/index';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

// Sentinelas 100% sintéticas usadas para provar que nenhum dado sensível vaza nos relatórios ou logs.
const SENTINELS = {
  clientId: 'client-sentinela-xyz-001',
  clientSecret: 'secret-sentinela-super-sigiloso-999',
  apiKey: 'apikey-sentinela-jwt-777888999',
  itemId: '11111111-2222-4333-8444-555555555555',
  bankAccountId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  creditAccountId: '99999999-8888-4777-8666-555555555555',
  txId1: 'tx-sentinela-0001',
  txId2: 'tx-sentinela-0002',
  txId3: 'tx-sentinela-0003',
  txId4: 'tx-sentinela-0004',
  txId5: 'tx-sentinela-0005',
  txId6: 'tx-sentinela-0006',
  providerId: 'prov-sentinela-abc-123',
  billId: 'bill-sentinela-2026-11',
  investmentId: 'inv-sentinela-caixinha-01',
  ownerName: 'FULANO SENTINELA DA SILVA',
  cpf: '123.456.789-00',
  cnpj: '12.345.678/0001-99',
  email: 'dono.sentinela@exemplo.invalido',
  accountNumber: '0001-987654-3',
  cardNumber: '4111-XXXX-9999',
  connectorName: 'BANCO SENTINELA FICTICIO',
  descPadaria: 'PADARIA SENTINELA SECRETA',
  descSalario: 'PIX RECEBIDO SENTINELA EMPRESA',
  descMercado: 'SUPERMERCADO SENTINELA CENTRO',
  descEstorno: 'ESTORNO LOJA SENTINELA',
  descPendente: 'RESTAURANTE PENDENTE SENTINELA',
  descZero: 'TARIFA ZERADA SENTINELA',
  invName: 'CAIXINHA RESERVA SENTINELA',
  issuerName: 'EMISSOR SENTINELA S.A.',
  enumPoison: 'SENTINELA_EM_ENUM',
  dynamicKeyUuid: 'deadbeef-1234-4567-89ab-cdef01234567',
  dynamicKeyEmail: 'chave.sentinela@exemplo.invalido',
  dateIso1: '2026-11-17T14:32:10.000Z',
  dateIso2: '2026-11-19T08:45:00-03:00',
  dateCivil: '2026-11-18',
  dateConsent: '2027-05-29T00:00:00.000Z',
  dateCreated: '2026-11-17T15:00:00.000Z',
  dateBillDue: '2026-12-10',
  amountBankSalary: '98765.43',
  amountBankDebit: '1234.56',
  amountCardPurchase: '543.21',
  amountCardRefund: '77.88',
  amountCardPending: '199.99',
  amountBalance: '42111.77',
  amountBillTotal: '31415.92',
  amountInvestment: '88888.77',
} as const;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createSyntheticFetchMock() {
  const calls: Array<{ method: string; url: URL; headers: Headers }> = [];

  const fetchMock: typeof fetch = (input, init) => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl);
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    calls.push({ method, url, headers });

    if (method === 'POST' && url.pathname === '/auth') {
      const rawBody = typeof init?.body === 'string' ? init.body : '{}';
      const parsedBody = JSON.parse(rawBody) as {
        clientId?: string;
        clientSecret?: string;
      };
      if (
        parsedBody.clientId === SENTINELS.clientId &&
        parsedBody.clientSecret === SENTINELS.clientSecret
      ) {
        return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
      }
      return Promise.resolve(
        jsonResponse({ message: `Credenciais inválidas para ${SENTINELS.clientId}` }, 401),
      );
    }

    if (headers.get('x-api-key') !== SENTINELS.apiKey) {
      return Promise.resolve(jsonResponse({ message: 'Unauthorized' }, 401));
    }

    if (method === 'GET' && url.pathname === `/items/${SENTINELS.itemId}`) {
      return Promise.resolve(
        jsonResponse({
          id: SENTINELS.itemId,
          status: 'UPDATED',
          executionStatus: 'SUCCESS',
          consentExpiresAt: SENTINELS.dateConsent,
          lastUpdatedAt: SENTINELS.dateIso1,
          nextAutoSyncAt: null,
          consecutiveFailedLoginAttempts: 0,
          connector: {
            id: 201,
            name: SENTINELS.connectorName,
            type: 'PERSONAL_BANK',
          },
          products: [
            'ACCOUNTS',
            'CREDIT_CARDS',
            'TRANSACTIONS',
            'INVESTMENTS',
            SENTINELS.enumPoison,
          ],
          statusDetail: {
            accounts: { isUpdated: true },
            [SENTINELS.dynamicKeyUuid]: { leaked: SENTINELS.cpf },
            [SENTINELS.dynamicKeyEmail]: { note: SENTINELS.ownerName },
          },
        }),
      );
    }

    if (method === 'GET' && url.pathname === `/items/${SENTINELS.itemId}/resources`) {
      return Promise.resolve(
        jsonResponse({
          results: [
            { type: 'ACCOUNTS', status: 'AVAILABLE' },
            { type: 'CREDIT_CARDS', status: 'AVAILABLE' },
          ],
        }),
      );
    }

    if (method === 'GET' && url.pathname === '/accounts') {
      const page = Number(url.searchParams.get('page') ?? '1');
      if (page === 1) {
        return Promise.resolve(
          jsonResponse({
            page: 1,
            totalPages: 2,
            total: 2,
            results: [
              {
                id: SENTINELS.bankAccountId,
                itemId: SENTINELS.itemId,
                type: 'BANK',
                subtype: 'CHECKING_ACCOUNT',
                currencyCode: 'BRL',
                balance: Number(SENTINELS.amountBalance),
                number: SENTINELS.accountNumber,
                owner: SENTINELS.ownerName,
                taxNumber: SENTINELS.cpf,
                marketingName: 'Conta Corrente Sentinela',
                bankData: {
                  transferNumber: '0001/987654-3',
                  closingBalance: Number(SENTINELS.amountBalance),
                },
                creditData: null,
              },
            ],
          }),
        );
      }
      return Promise.resolve(
        jsonResponse({
          page: 2,
          totalPages: 2,
          total: 2,
          results: [
            {
              id: SENTINELS.creditAccountId,
              itemId: SENTINELS.itemId,
              type: 'CREDIT',
              subtype: 'CREDIT_CARD',
              currencyCode: 'BRL',
              balance: Number(SENTINELS.amountBillTotal),
              number: SENTINELS.cardNumber,
              owner: SENTINELS.ownerName,
              taxNumber: SENTINELS.cpf,
              bankData: null,
              creditData: {
                level: 'PLATINUM',
                brand: 'MASTERCARD',
                balanceCloseDate: SENTINELS.dateIso1,
                balanceDueDate: SENTINELS.dateIso2,
                availableCreditLimit: 9999.99,
                creditLimit: 15000,
              },
            },
          ],
        }),
      );
    }

    if (method === 'GET' && url.pathname === '/v2/transactions') {
      const accountId = url.searchParams.get('accountId');
      const after = url.searchParams.get('after');

      if (accountId === SENTINELS.bankAccountId && !after) {
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                id: SENTINELS.txId1,
                accountId: SENTINELS.bankAccountId,
                description: SENTINELS.descSalario,
                amount: Number(SENTINELS.amountBankSalary),
                type: 'CREDIT',
                status: 'POSTED',
                date: SENTINELS.dateIso1,
                createdAt: SENTINELS.dateCreated,
                currencyCode: 'BRL',
                balance: Number(SENTINELS.amountBalance),
                providerId: SENTINELS.providerId,
                category: 'Salary',
                categoryId: '01000000',
                creditCardMetadata: null,
                paymentData: {
                  payer: {
                    name: SENTINELS.ownerName,
                    documentNumber: { type: 'CNPJ', value: SENTINELS.cnpj },
                  },
                },
              },
            ],
            next: `?accountId=${SENTINELS.bankAccountId}&after=cursor-bank-p2`,
          }),
        );
      }

      if (accountId === SENTINELS.bankAccountId && after === 'cursor-bank-p2') {
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                id: SENTINELS.txId2,
                accountId: SENTINELS.bankAccountId,
                description: SENTINELS.descPadaria,
                amount: -Number(SENTINELS.amountBankDebit),
                type: 'DEBIT',
                status: 'POSTED',
                date: SENTINELS.dateCivil,
                createdAt: SENTINELS.dateCreated,
                currencyCode: 'BRL',
                balance: 40877.21,
                providerId: null,
                category: 'Food',
                categoryId: '05000000',
                creditCardMetadata: null,
                paymentData: {
                  receiver: {
                    name: SENTINELS.descPadaria,
                    email: SENTINELS.email,
                  },
                },
              },
            ],
            next: `/v2/transactions?accountId=${SENTINELS.bankAccountId}&after=cursor-bank-p3`,
          }),
        );
      }

      if (accountId === SENTINELS.bankAccountId && after === 'cursor-bank-p3') {
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                id: SENTINELS.txId6,
                accountId: SENTINELS.bankAccountId,
                description: SENTINELS.descZero,
                amount: 0,
                type: 'DEBIT',
                status: 'PENDING',
                date: 'data-incomum-18-11',
                createdAt: null,
                currencyCode: 'BRL',
                balance: null,
                providerId: null,
                category: null,
                categoryId: null,
                creditCardMetadata: null,
                paymentData: null,
              },
            ],
            next: null,
          }),
        );
      }

      if (accountId === SENTINELS.creditAccountId && !after) {
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                id: SENTINELS.txId3,
                accountId: SENTINELS.creditAccountId,
                description: SENTINELS.descMercado,
                // Convenção típica Pluggy em cartão: compra vem positiva (DEBIT + positivo)
                amount: Number(SENTINELS.amountCardPurchase),
                type: 'DEBIT',
                status: 'POSTED',
                date: SENTINELS.dateIso2,
                createdAt: SENTINELS.dateCreated,
                currencyCode: 'BRL',
                balance: null,
                providerId: SENTINELS.providerId,
                category: 'Groceries',
                categoryId: '05020000',
                creditCardMetadata: {
                  installmentNumber: 1,
                  totalInstallments: 3,
                  cardNumber: SENTINELS.cardNumber,
                  billId: SENTINELS.billId,
                },
                paymentData: null,
              },
              {
                id: SENTINELS.txId4,
                accountId: SENTINELS.creditAccountId,
                description: SENTINELS.descEstorno,
                amount: -Number(SENTINELS.amountCardRefund),
                type: 'CREDIT',
                status: 'POSTED',
                date: SENTINELS.dateIso1,
                createdAt: SENTINELS.dateCreated,
                currencyCode: 'BRL',
                balance: null,
                providerId: null,
                category: null,
                categoryId: null,
                creditCardMetadata: {
                  installmentNumber: null,
                  totalInstallments: null,
                  billId: SENTINELS.billId,
                },
                paymentData: null,
              },
              {
                id: SENTINELS.txId5,
                accountId: SENTINELS.creditAccountId,
                description: SENTINELS.descPendente,
                amount: Number(SENTINELS.amountCardPending),
                type: 'DEBIT',
                status: 'PENDING',
                date: SENTINELS.dateIso1,
                createdAt: SENTINELS.dateCreated,
                currencyCode: 'BRL',
                balance: null,
                providerId: null,
                category: null,
                categoryId: null,
                creditCardMetadata: null,
                paymentData: null,
              },
            ],
            next: null,
          }),
        );
      }

      return Promise.resolve(jsonResponse({ results: [], next: null }));
    }

    if (method === 'GET' && url.pathname === '/bills') {
      return Promise.resolve(
        jsonResponse({
          results: [
            {
              id: SENTINELS.billId,
              dueDate: SENTINELS.dateBillDue,
              periodStart: '2026-11-01',
              periodEnd: '2026-11-30',
              totalAmount: Number(SENTINELS.amountBillTotal),
              minimumPaymentAmount: 450.5,
              allowsInstallments: true,
              financeCharges: [{ type: 'IOF', amount: 12.34, currencyCode: 'BRL' }],
            },
          ],
        }),
      );
    }

    if (method === 'GET' && url.pathname === '/investments') {
      return Promise.resolve(
        jsonResponse({
          results: [
            {
              id: SENTINELS.investmentId,
              itemId: SENTINELS.itemId,
              name: SENTINELS.invName,
              type: 'FIXED_INCOME',
              subtype: 'RDB',
              currencyCode: 'BRL',
              status: 'ACTIVE',
              balance: Number(SENTINELS.amountInvestment),
              amount: Number(SENTINELS.amountInvestment),
              value: null,
              quantity: 1,
              dueDate: SENTINELS.dateConsent,
              issuer: SENTINELS.issuerName,
              code: 'RDB-SENTINELA-01',
              isin: null,
            },
          ],
        }),
      );
    }

    return Promise.resolve(jsonResponse({ message: 'Not Found' }, 404));
  };

  return { fetchMock, calls };
}

describe('proteção de .gitignore para private/ e dumps brutos', () => {
  it('declara private/ e *.raw.json no .gitignore e o git ignora arquivos dentro de private/', async () => {
    const gitignore = await readFile(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    const lines = gitignore.split(/\r?\n/).map((line) => line.trim());
    expect(lines).toContain('private/');
    expect(lines).toContain('*.raw.json');

    const pathsToVerify = [
      'private/',
      'private/probe/raw.json',
      'private/probe-20261202T172050Z/pluggy-probe.raw.json',
    ];
    const ignoredOutput = execFileSync('git', ['check-ignore', ...pathsToVerify], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    const ignoredLines = ignoredOutput.trim().split(/\r?\n/);
    expect(ignoredLines).toEqual(pathsToVerify);
  });
});

describe('PluggyProbeClient (mocks sem rede)', () => {
  it('autentica via POST /auth, envia X-API-KEY, pagina /accounts e /v2/transactions sem page/pageSize e nunca chama PATCH', async () => {
    const { fetchMock, calls } = createSyntheticFetchMock();
    const client = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: fetchMock,
      now: () => '2026-12-02T17:20:50.000Z',
    });

    const raw = await client.collect([SENTINELS.itemId]);

    // Somente POST /auth e GET de leitura (nunca PATCH /items/{id})
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.url.pathname).toBe('/auth');
    for (const call of calls.slice(1)) {
      expect(call.method).toBe('GET');
      expect(call.headers.get('x-api-key')).toBe(SENTINELS.apiKey);
    }

    // Paginação de /accounts (2 páginas)
    const accountCalls = calls.filter((c) => c.url.pathname === '/accounts');
    expect(accountCalls).toHaveLength(2);
    expect(accountCalls[0]?.url.searchParams.get('page')).toBe('1');
    expect(accountCalls[0]?.url.searchParams.get('pageSize')).toBe('500');
    expect(accountCalls[1]?.url.searchParams.get('page')).toBe('2');

    // Paginação por cursor em /v2/transactions (3 páginas para BANK + 1 página para CREDIT)
    const txCalls = calls.filter((c) => c.url.pathname === '/v2/transactions');
    expect(txCalls).toHaveLength(4);
    for (const txCall of txCalls) {
      expect(txCall.url.searchParams.has('page')).toBe(false);
      expect(txCall.url.searchParams.has('pageSize')).toBe(false);
    }

    // /bills consultado apenas para conta CREDIT
    const billCalls = calls.filter((c) => c.url.pathname === '/bills');
    expect(billCalls).toHaveLength(1);
    expect(billCalls[0]?.url.searchParams.get('accountId')).toBe(SENTINELS.creditAccountId);

    // Dados coletados completos
    expect(raw.items).toHaveLength(1);
    const itemBundle = raw.items[0]!;
    expect(itemBundle.accountsPagesFetched).toBe(2);
    expect(itemBundle.accounts).toHaveLength(2);
    expect(itemBundle.accounts[0]?.transactionsPagesFetched).toBe(3);
    expect(itemBundle.accounts[0]?.transactions).toHaveLength(3);
    expect(itemBundle.accounts[0]?.bills.queried).toBe(false);
    expect(itemBundle.accounts[1]?.transactionsPagesFetched).toBe(1);
    expect(itemBundle.accounts[1]?.transactions).toHaveLength(3);
    expect(itemBundle.accounts[1]?.bills.queried).toBe(true);
    expect(itemBundle.accounts[1]?.bills.results).toHaveLength(1);
    expect(itemBundle.investments.available).toBe(true);
    expect(itemBundle.investments.results).toHaveLength(1);
  });

  it('tolera 404 graciosamente em /items/{id}/resources, /bills e /investments', async () => {
    const fetchMock: typeof fetch = (input) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
      );
      if (url.pathname === '/auth')
        return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
      if (url.pathname === `/items/${SENTINELS.itemId}`) {
        return Promise.resolve(jsonResponse({ id: SENTINELS.itemId, status: 'UPDATED' }));
      }
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({
            page: 1,
            totalPages: 1,
            results: [{ id: SENTINELS.creditAccountId, type: 'CREDIT', subtype: 'CREDIT_CARD' }],
          }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        return Promise.resolve(jsonResponse({ results: [], next: null }));
      }
      // /resources, /bills e /investments retornam 404
      return Promise.resolve(jsonResponse({ message: 'Not Found' }, 404));
    };

    const client = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: fetchMock,
    });

    const raw = await client.collect([SENTINELS.itemId]);
    const item = raw.items[0]!;
    expect(item.resources.available).toBe(false);
    expect(item.resources.httpStatus).toBe(404);
    expect(item.accounts[0]?.bills.queried).toBe(true);
    expect(item.accounts[0]?.bills.available).toBe(false);
    expect(item.accounts[0]?.bills.httpStatus).toBe(404);
    expect(item.investments.available).toBe(false);
    expect(item.investments.httpStatus).toBe(404);
  });

  it('bloqueia cursor next malicioso (SSRF / outro host / protocolo / outro path / pageSize) antes de enviar X-API-KEY', async () => {
    const base = new URL('https://api.pluggy.ai');
    const maliciousCursors = [
      'https://evil.example/v2/transactions?after=1',
      'http://api.pluggy.ai/v2/transactions?after=1',
      '//evil.example/v2/transactions?after=1',
      'https://user:pass@api.pluggy.ai/v2/transactions?after=1',
      'https://api.pluggy.ai/accounts?itemId=1',
      '/items/123?after=1',
      'javascript:alert(1)',
      '?accountId=abc&page=2',
      '?accountId=abc&pageSize=50',
      '?accountId=abc\r\nX-Injected: 1',
    ];

    for (const badCursor of maliciousCursors) {
      expect(() => resolveSafeTransactionsNextUrl(base, badCursor)).toThrowError(PluggyProbeError);
    }

    const calledHosts: string[] = [];
    const fetchMock: typeof fetch = (input) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
      );
      calledHosts.push(url.host);
      if (url.pathname === '/auth')
        return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
      if (url.pathname === `/items/${SENTINELS.itemId}`) {
        return Promise.resolve(jsonResponse({ id: SENTINELS.itemId, status: 'UPDATED' }));
      }
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({
            page: 1,
            totalPages: 1,
            results: [{ id: SENTINELS.bankAccountId, type: 'BANK', subtype: 'CHECKING_ACCOUNT' }],
          }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        return Promise.resolve(
          jsonResponse({
            results: [],
            next: 'https://evil.example/v2/transactions?after=roubar-chave',
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const client = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: fetchMock,
    });

    await expect(client.collect([SENTINELS.itemId])).rejects.toMatchObject({
      name: 'PluggyProbeError',
      code: 'UNSAFE_NEXT_CURSOR',
    });
    expect(calledHosts).not.toContain('evil.example');
  });

  it('interrompe cursor repetido e respeita limite máximo de páginas em /v2/transactions', async () => {
    const loopFetch: typeof fetch = (input) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
      );
      if (url.pathname === '/auth')
        return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
      if (url.pathname === `/items/${SENTINELS.itemId}`)
        return Promise.resolve(jsonResponse({ status: 'UPDATED' }));
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({
            page: 1,
            totalPages: 1,
            results: [{ id: SENTINELS.bankAccountId, type: 'BANK' }],
          }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        return Promise.resolve(
          jsonResponse({ results: [], next: `?accountId=${SENTINELS.bankAccountId}` }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const loopClient = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: loopFetch,
    });
    await expect(loopClient.collect([SENTINELS.itemId])).rejects.toMatchObject({
      code: 'CURSOR_LOOP_DETECTED',
    });

    let pageCounter = 0;
    const maxPagesFetch: typeof fetch = (input) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
      );
      if (url.pathname === '/auth')
        return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
      if (url.pathname === `/items/${SENTINELS.itemId}`)
        return Promise.resolve(jsonResponse({ status: 'UPDATED' }));
      if (url.pathname === '/accounts') {
        return Promise.resolve(
          jsonResponse({
            page: 1,
            totalPages: 1,
            results: [{ id: SENTINELS.bankAccountId, type: 'BANK' }],
          }),
        );
      }
      if (url.pathname === '/v2/transactions') {
        pageCounter++;
        return Promise.resolve(
          jsonResponse({
            results: [],
            next: `?accountId=${SENTINELS.bankAccountId}&after=p${pageCounter + 1}`,
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    };

    const limitedClient = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: maxPagesFetch,
      maxTransactionPages: 2,
    });
    await expect(limitedClient.collect([SENTINELS.itemId])).rejects.toMatchObject({
      code: 'MAX_PAGES_EXCEEDED',
    });
  });

  it('nunca vaza credenciais, apiKey, itemId nem accountId em mensagens de erro HTTP ou de rede', async () => {
    const authFailClient = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: () =>
        Promise.resolve(
          jsonResponse({ error: `Invalid ${SENTINELS.clientId} / ${SENTINELS.clientSecret}` }, 401),
        ),
    });

    let authErrMessage = '';
    try {
      await authFailClient.collect([SENTINELS.itemId]);
    } catch (err) {
      authErrMessage = (err as Error).message;
    }
    expect(authErrMessage).toContain('401');
    expect(authErrMessage).not.toContain(SENTINELS.clientId);
    expect(authErrMessage).not.toContain(SENTINELS.clientSecret);
    expect(authErrMessage).not.toContain(SENTINELS.itemId);

    const netFailClient = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.endsWith('/auth'))
          return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
        return Promise.reject(
          new Error(`ECONNREFUSED ${url} key=${SENTINELS.apiKey} item=${SENTINELS.itemId}`),
        );
      },
    });

    let netErrMessage = '';
    try {
      await netFailClient.collect([SENTINELS.itemId]);
    } catch (err) {
      netErrMessage = (err as Error).message;
    }
    expect(netErrMessage).toContain('Falha de rede');
    expect(netErrMessage).not.toContain(SENTINELS.apiKey);
    expect(netErrMessage).not.toContain(SENTINELS.itemId);
    expect(netErrMessage).not.toContain(SENTINELS.clientSecret);

    expect(() =>
      createPluggyProbeClient({
        clientId: SENTINELS.clientId,
        clientSecret: SENTINELS.clientSecret,
        baseUrl: 'http://api.pluggy.ai',
      }),
    ).toThrowError(PluggyProbeError);
  });

  it('envia redirect: "error" em todas as requisições e rejeita respostas 3xx sem vazar Location ou segredos', async () => {
    const seenRedirects: Array<RequestRedirect | undefined> = [];
    const { fetchMock } = createSyntheticFetchMock();
    const recordingFetch: typeof fetch = (input, init) => {
      seenRedirects.push(init?.redirect);
      return fetchMock(input, init);
    };

    const okClient = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: recordingFetch,
    });
    await okClient.collect([SENTINELS.itemId]);

    expect(seenRedirects.length).toBeGreaterThan(0);
    for (const redirectMode of seenRedirects) {
      expect(redirectMode).toBe('error');
    }

    // Mock devolvendo 307 diretamente no POST /auth não pode vazar Location nem credenciais
    const authRedirectLocation = `https://evil.example/steal?secret=${SENTINELS.clientSecret}`;
    const authRedirectClient = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: () =>
        Promise.resolve(
          new Response(null, {
            status: 307,
            headers: { Location: authRedirectLocation },
          }),
        ),
    });

    let authRedirectErr: unknown;
    try {
      await authRedirectClient.collect([SENTINELS.itemId]);
    } catch (err) {
      authRedirectErr = err;
    }
    expect(authRedirectErr).toBeInstanceOf(PluggyProbeError);
    expect(authRedirectErr).toMatchObject({
      code: 'HTTP_ERROR',
      httpStatus: 307,
      endpointTemplate: 'POST /auth',
    });
    const authRedirectMsg = (authRedirectErr as Error).message;
    expect(authRedirectMsg).not.toContain('evil.example');
    expect(authRedirectMsg).not.toContain(SENTINELS.clientSecret);
    expect(authRedirectMsg).not.toContain(SENTINELS.clientId);

    // Mock devolvendo 302 em GET /items/{itemId} também é bloqueado com erro seguro
    const getRedirectClient = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: (input) => {
        const rawUrl =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (rawUrl.endsWith('/auth')) {
          return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
        }
        return Promise.resolve(
          new Response(null, {
            status: 302,
            headers: { Location: `https://evil.example/items/${SENTINELS.itemId}` },
          }),
        );
      },
    });

    let getRedirectErr: unknown;
    try {
      await getRedirectClient.collect([SENTINELS.itemId]);
    } catch (err) {
      getRedirectErr = err;
    }
    expect(getRedirectErr).toBeInstanceOf(PluggyProbeError);
    expect(getRedirectErr).toMatchObject({
      code: 'HTTP_ERROR',
      httpStatus: 302,
      endpointTemplate: 'GET /items/{itemId}',
    });
    const getRedirectMsg = (getRedirectErr as Error).message;
    expect(getRedirectMsg).not.toContain('evil.example');
    expect(getRedirectMsg).not.toContain(SENTINELS.itemId);
    expect(getRedirectMsg).not.toContain(SENTINELS.apiKey);
  });

  it('valida itemIds em collect antes de qualquer chamada de rede e nunca ecoa o valor inválido', async () => {
    let fetchCalls = 0;
    const client = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: () => {
        fetchCalls++;
        return Promise.resolve(jsonResponse({ apiKey: SENTINELS.apiKey }));
      },
    });

    const invalidItemIds = [
      '',
      '   ',
      '.',
      '..',
      '../accounts',
      'item/sub-segredo',
      'item\\sub-segredo',
      'item?leak=segredo',
      'item#frag-segredo',
      'item%2e%2e-segredo',
      'item-segredo\nX-Injected: 1',
      'item-segredo\r\nHost: evil.example',
      'item-segredo\0null',
      'item-segredo\u001fctrl',
      'item-segredo\u007fdel',
    ];

    for (const badId of invalidItemIds) {
      let caught: unknown;
      try {
        await client.collect([badId]);
      } catch (err) {
        caught = err;
      }
      expect(caught, `deveria rejeitar "${JSON.stringify(badId)}"`).toBeInstanceOf(
        PluggyProbeError,
      );
      expect(caught).toMatchObject({ code: 'INVALID_CONFIG' });
      const trimmed = badId.trim();
      if (trimmed.length >= 4) {
        expect((caught as Error).message).not.toContain(trimmed);
      }
    }

    // Lista contendo um ID válido e um inválido deve falhar antes de chamar a rede
    await expect(client.collect([SENTINELS.itemId, '..'])).rejects.toMatchObject({
      name: 'PluggyProbeError',
      code: 'INVALID_CONFIG',
    });
    expect(fetchCalls).toBe(0);
  });
});

describe('generateStructureReport e formatStructureReportMarkdown (privacidade e contagens)', () => {
  it('não vaza NENHUMA sentinela sensível no JSON nem no Markdown (incluindo envenenamento de enums, chaves dinâmicas e endpoints)', async () => {
    const { fetchMock } = createSyntheticFetchMock();
    const client = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: fetchMock,
      now: () => '2026-12-02T17:20:50.000Z',
    });

    const raw = await client.collect([SENTINELS.itemId]);
    // Injeta também um registro de endpoint com itemId real para validar defesa em profundidade
    const poisonedRaw: ProbeRawData = {
      ...raw,
      endpoints: [
        ...raw.endpoints,
        {
          method: 'GET',
          template: `GET /items/${SENTINELS.itemId}?leak=${SENTINELS.email}`,
          httpStatus: 200,
          outcome: 'ok',
        },
      ],
    };

    const report = generateStructureReport(poisonedRaw, {
      generatedAt: '2026-12-02T17:20:50.000Z',
    });
    const reportJson = JSON.stringify(report);
    const reportMd = formatStructureReportMarkdown(report);

    for (const [label, sentinelValue] of Object.entries(SENTINELS)) {
      expect(reportJson, `JSON vazou sentinela "${label}"`).not.toContain(sentinelValue);
      expect(reportMd, `Markdown vazou sentinela "${label}"`).not.toContain(sentinelValue);
    }

    // Enums fora da allowlist devem cair em OTHER e chaves dinâmicas em <dynamic_key>
    expect(report.items.products.OTHER).toBe(1);
    expect(report.schemas.item.some((e) => e.path === 'statusDetail.<dynamic_key>')).toBe(true);
    expect(report.endpointsConsulted.some((e) => e.template === 'OTHER_ENDPOINT')).toBe(true);
  });

  it('calcula sinais por tipo de conta e transaction.type, status, formatos de data, schema recursivo e checklist [VERIFICAR]', async () => {
    const { fetchMock } = createSyntheticFetchMock();
    const client = createPluggyProbeClient({
      clientId: SENTINELS.clientId,
      clientSecret: SENTINELS.clientSecret,
      fetchImpl: fetchMock,
      now: () => '2026-12-02T17:20:50.000Z',
    });

    const raw = await client.collect([SENTINELS.itemId]);
    const report = generateStructureReport(raw, { generatedAt: '2026-12-02T17:20:50.000Z' });
    const markdown = formatStructureReportMarkdown(report);

    expect(report.counts).toEqual({
      items: 1,
      accounts: 2,
      transactions: 6,
      bills: 1,
      investments: 1,
    });

    // Sinais gerais: 3 positivos (salário banco + compra cartão + pendente cartão), 2 negativos (débito banco + estorno cartão), 1 zero
    expect(report.transactions.signsOverall).toEqual({
      positive: 3,
      negative: 2,
      zero: 1,
      non_numeric: 0,
      total: 6,
    });

    // Sinais por BANK/CHECKING_ACCOUNT
    expect(report.transactions.signsByAccount['BANK/CHECKING_ACCOUNT']).toEqual({
      overall: { positive: 1, negative: 1, zero: 1, non_numeric: 0, total: 3 },
      byTransactionType: {
        CREDIT: { positive: 1, negative: 0, zero: 0, non_numeric: 0, total: 1 },
        DEBIT: { positive: 0, negative: 1, zero: 1, non_numeric: 0, total: 2 },
      },
    });

    // Sinais por CREDIT/CREDIT_CARD (compra DEBIT positiva, estorno CREDIT negativo)
    expect(report.transactions.signsByAccount['CREDIT/CREDIT_CARD']).toEqual({
      overall: { positive: 2, negative: 1, zero: 0, non_numeric: 0, total: 3 },
      byTransactionType: {
        CREDIT: { positive: 0, negative: 1, zero: 0, non_numeric: 0, total: 1 },
        DEBIT: { positive: 2, negative: 0, zero: 0, non_numeric: 0, total: 2 },
      },
    });

    // Status PENDING vs POSTED
    expect(report.transactions.byStatus).toEqual({ PENDING: 2, POSTED: 4 });
    expect(report.transactions.byStatusAndAccount['BANK/CHECKING_ACCOUNT']).toEqual({
      PENDING: 1,
      POSTED: 2,
    });
    expect(report.transactions.byStatusAndAccount['CREDIT/CREDIT_CARD']).toEqual({
      PENDING: 1,
      POSTED: 2,
    });

    // Formatos de data (sem datas reais)
    expect(report.transactions.dateFormats.date).toEqual({
      ISO_DATETIME: 4,
      YYYY_MM_DD: 1,
      OTHER: 1,
      MISSING: 0,
      NON_STRING: 0,
    });

    // Presença de campos-chave em transações e contas
    expect(report.transactions.keyFieldPresence.creditCardMetadata).toEqual({
      present: 6,
      nonNull: 2,
      total: 6,
    });
    expect(report.transactions.keyFieldPresence.paymentData).toEqual({
      present: 6,
      nonNull: 2,
      total: 6,
    });
    expect(report.accounts.keyFieldPresence.bankData).toEqual({ present: 2, nonNull: 1, total: 2 });
    expect(report.accounts.keyFieldPresence.creditData).toEqual({
      present: 2,
      nonNull: 1,
      total: 2,
    });

    // Inventário recursivo de esquema inclui campos aninhados sem valores
    const installmentSchema = report.schemas.transactions.find(
      (e) => e.path === 'creditCardMetadata.installmentNumber',
    );
    expect(installmentSchema).toEqual({
      path: 'creditCardMetadata.installmentNumber',
      types: ['null', 'number'],
      present: 2,
      nonNull: 1,
      nullCount: 1,
      totalRecords: 6,
    });

    // Investimentos e checklist [VERIFICAR]
    expect(report.investments.byType).toEqual({ FIXED_INCOME: 1 });
    expect(report.investments.bySubtype).toEqual({ RDB: 1 });
    expect(report.verificationChecklist.length).toBeGreaterThanOrEqual(11);
    expect(markdown).toContain('[VERIFICAR]');
    expect(markdown).toContain('BANK/CHECKING_ACCOUNT');
    expect(markdown).toContain('CREDIT/CREDIT_CARD');
  });

  it('classifica amount não numérico como non_numeric sem vazar string numérica', () => {
    const rawWithNonNumeric: ProbeRawData = {
      collectedAt: '2026-12-02T17:20:50.000Z',
      endpoints: [],
      items: [
        {
          item: { status: 'UPDATED' },
          resources: { available: false, httpStatus: 404, payload: null },
          accountsPagesFetched: 1,
          investments: { available: false, httpStatus: 404, payload: null, results: [] },
          accounts: [
            {
              account: { type: 'BANK', subtype: 'CHECKING_ACCOUNT', currencyCode: 'BRL' },
              transactionsPagesFetched: 1,
              bills: { queried: false, available: false, httpStatus: null, results: [] },
              transactions: [
                { amount: '76543.21', type: 'DEBIT', status: 'POSTED', date: '2026-11-18' },
                { amount: null, type: 'CREDIT', status: 'PENDING', date: null },
              ],
            },
          ],
        },
      ],
    };

    const report = generateStructureReport(rawWithNonNumeric);
    expect(report.transactions.signsOverall).toEqual({
      positive: 0,
      negative: 0,
      zero: 0,
      non_numeric: 2,
      total: 2,
    });
    expect(JSON.stringify(report)).not.toContain('76543.21');
    expect(formatStructureReportMarkdown(report)).not.toContain('76543.21');
  });

  it('sanitizeSchemaKey preserva campos legítimos da API Pluggy e rejeita chaves dinâmicas/sensíveis', () => {
    const legitimatePluggyKeys = [
      'id',
      'itemId',
      'accountId',
      'taxes2',
      'address2',
      'line1',
      'level3',
      'creditCardMetadata',
      'paymentData',
      'lastTwelveMonthsRate',
      'currencyCode',
      'providerId',
      'automaticallyInvestedBalance',
      'issuerCNPJ',
      'consecutiveFailedLoginAttempts',
      'amountInAccountCurrency',
      'minimumPaymentAmount',
      'routingNumberISPB',
    ];

    for (const key of legitimatePluggyKeys) {
      expect(sanitizeSchemaKey(key), `campo legítimo "${key}" foi sanitizado`).toBe(key);
    }

    const dynamicSensitiveKeys = [
      'cpf_12345678901',
      'cnpj_12345678000199',
      'acct_00019876543',
      'BR1800360305000010009795493P1',
      'a1b2c3d4_e5f6_4789_8abc_0123456789ef',
      'aaaaaaaa_bbbb_cccc_dddd_eeeeeeeeeeee',
      'item_deadbeef1234567890abcdef123456',
      'tx_20261118',
      'tok_live_9f8e7d6c5b4a3210',
      'tok_a1b2c3',
      'item_deadbeef',
      'itemDeadbeef12',
      'a1_b2_c3_d4',
      '_leadingUnderscore',
      'kebab-case-key',
      'chave.com.ponto',
      'a'.repeat(41),
    ];

    for (const key of dynamicSensitiveKeys) {
      expect(sanitizeSchemaKey(key), `chave sensível "${key}" vazou`).toBe('<dynamic_key>');
    }
  });
});

describe('storage.ts (segurança de caminho em private/) e CLI index.ts', () => {
  it('rejeita path traversal, prefixo enganoso, caminhos fora de private/ e escape via symlink', async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'probe-storage-test-'));
    const outsideDir = await mkdtemp(path.join(os.tmpdir(), 'probe-outside-'));
    try {
      const unsafePaths = [
        '',
        '   ',
        '.',
        'private',
        'private/',
        'private-evil/probe-1',
        '../fora',
        'private/../fora',
        'private/sub/../../fora',
        'docs/probe-report',
        '/tmp/probe-fora',
        'private/sub\0evil',
      ];

      for (const badPath of unsafePaths) {
        expect(() => assertInsidePrivateDir(tmpRoot, badPath)).toThrowError(ProbeStorageError);
      }

      // Symlink dentro de private/ apontando para fora deve ser rejeitado antes de gravar
      const privateDir = path.join(tmpRoot, 'private');
      await mkdir(privateDir, { recursive: true });
      await symlink(outsideDir, path.join(privateDir, 'escape-link'));

      const emptyRaw: ProbeRawData = {
        collectedAt: '2026-12-02T17:20:50.000Z',
        endpoints: [],
        items: [],
      };
      const emptyReport = generateStructureReport(emptyRaw);

      await expect(
        saveProbeArtifacts({
          repoRoot: tmpRoot,
          outputDir: 'private/escape-link/nested',
          raw: emptyRaw,
          report: emptyReport,
          markdown: '# vazio\n',
        }),
      ).rejects.toMatchObject({ name: 'ProbeStorageError', code: 'UNSAFE_OUTPUT_DIR' });

      // runProbe falha rápido (fail-fast) antes de chamar a rede se outputDir estiver fora de private/
      let fetchCalls = 0;
      await expect(
        runProbe({
          config: {
            clientId: SENTINELS.clientId,
            clientSecret: SENTINELS.clientSecret,
            itemIds: [SENTINELS.itemId],
            outputDir: '../fora-de-private',
          },
          repoRoot: tmpRoot,
          fetchImpl: () => {
            fetchCalls++;
            return Promise.resolve(jsonResponse({}));
          },
        }),
      ).rejects.toMatchObject({ name: 'ProbeStorageError', code: 'UNSAFE_OUTPUT_DIR' });
      expect(fetchCalls).toBe(0);
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
      await rm(outsideDir, { recursive: true, force: true });
    }
  });

  it('rejeita symlink ou arquivo especial em qualquer um dos 3 artefatos finais sem gravar fora de private/ nem parcialmente', async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'probe-file-symlink-root-'));
    const outsideDir = await mkdtemp(path.join(os.tmpdir(), 'probe-file-symlink-out-'));
    const emptyRaw: ProbeRawData = {
      collectedAt: '2026-12-02T17:20:50.000Z',
      endpoints: [],
      items: [],
    };
    const emptyReport = generateStructureReport(emptyRaw);

    try {
      // Testa symlink em cada um dos 3 arquivos finais (dangling e apontando para arquivo existente)
      const artifactNames = [
        'pluggy-probe.raw.json',
        'structure-report.json',
        'structure-report.md',
      ] as const;

      for (const [idx, artifactName] of artifactNames.entries()) {
        const subName = `probe-link-${idx}`;
        const subDir = path.join(tmpRoot, 'private', subName);
        await mkdir(subDir, { recursive: true });

        const outsideTarget = path.join(outsideDir, `outside-${idx}.txt`);
        if (idx === 1) {
          // Caso com destino já existente: conteúdo externo deve permanecer intacto
          await writeFile(outsideTarget, 'CONTEUDO_ORIGINAL_EXTERNO', 'utf8');
        }
        await symlink(outsideTarget, path.join(subDir, artifactName));

        await expect(
          saveProbeArtifacts({
            repoRoot: tmpRoot,
            outputDir: `private/${subName}`,
            raw: emptyRaw,
            report: emptyReport,
            markdown: '# relatorio\n',
          }),
        ).rejects.toMatchObject({ name: 'ProbeStorageError', code: 'UNSAFE_OUTPUT_DIR' });

        if (idx === 1) {
          expect(await readFile(outsideTarget, 'utf8')).toBe('CONTEUDO_ORIGINAL_EXTERNO');
        } else {
          await expect(stat(outsideTarget)).rejects.toThrow();
        }

        // Nenhum outro artefato deve ter sido gravado parcialmente
        for (const otherName of artifactNames) {
          if (otherName !== artifactName) {
            await expect(stat(path.join(subDir, otherName))).rejects.toThrow();
          }
        }
      }

      // Destino sendo um diretório em vez de arquivo regular também deve ser rejeitado
      const dirCollisionSub = path.join(tmpRoot, 'private', 'probe-dir-collision');
      await mkdir(path.join(dirCollisionSub, 'structure-report.md'), { recursive: true });
      await expect(
        saveProbeArtifacts({
          repoRoot: tmpRoot,
          outputDir: 'private/probe-dir-collision',
          raw: emptyRaw,
          report: emptyReport,
          markdown: '# relatorio\n',
        }),
      ).rejects.toMatchObject({ name: 'ProbeStorageError', code: 'UNSAFE_OUTPUT_DIR' });
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
      await rm(outsideDir, { recursive: true, force: true });
    }
  });

  it('loadProbeEnv valida variáveis obrigatórias sem vazar valores e separa PLUGGY_ITEM_IDS', () => {
    const parsed = loadProbeEnv({
      PLUGGY_CLIENT_ID: `  ${SENTINELS.clientId} `,
      PLUGGY_CLIENT_SECRET: SENTINELS.clientSecret,
      PLUGGY_ITEM_IDS: ` ${SENTINELS.itemId} , , ${SENTINELS.itemId}, item-2 `,
    });
    expect(parsed.clientId).toBe(SENTINELS.clientId);
    expect(parsed.clientSecret).toBe(SENTINELS.clientSecret);
    expect(parsed.itemIds).toEqual([SENTINELS.itemId, 'item-2']);

    let errMessage = '';
    try {
      loadProbeEnv({
        PLUGGY_CLIENT_ID: SENTINELS.clientId,
        PLUGGY_CLIENT_SECRET: '   ',
        PLUGGY_ITEM_IDS: ' , , ',
      });
    } catch (err) {
      errMessage = (err as Error).message;
    }
    expect(errMessage).toContain('PLUGGY_CLIENT_SECRET');
    expect(errMessage).toContain('PLUGGY_ITEM_IDS');
    expect(errMessage).not.toContain(SENTINELS.clientId);
  });

  it('runProbe executa fluxo completo em private/ com mocks sem vazar sentinelas nos relatórios nem nos logs', async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'probe-e2e-test-'));
    try {
      const { fetchMock } = createSyntheticFetchMock();
      const logLines: string[] = [];
      const logger = createLogger({
        now: () => '2026-12-02T17:20:50.000Z',
        write: (line) => {
          logLines.push(line);
        },
      });

      const result = await runProbe({
        config: {
          clientId: SENTINELS.clientId,
          clientSecret: SENTINELS.clientSecret,
          itemIds: [SENTINELS.itemId],
        },
        repoRoot: tmpRoot,
        fetchImpl: fetchMock,
        logger,
        now: () => new Date('2026-12-02T17:20:50.000Z'),
      });

      expect(result.saved.outputDir).toContain(path.join('private', 'probe-20261202T172050Z'));

      const savedRaw = await readFile(result.saved.rawFilePath, 'utf8');
      const savedReportJson = await readFile(result.saved.reportJsonPath, 'utf8');
      const savedReportMd = await readFile(result.saved.reportMarkdownPath, 'utf8');
      const allLogs = logLines.join('\n');

      // O arquivo .raw.json contém os dados coletados (por isso fica exclusivamente em private/)
      expect(savedRaw).toContain(SENTINELS.descPadaria);

      // Os relatórios de estrutura e os logs nunca podem conter nenhuma sentinela
      for (const [label, sentinelValue] of Object.entries(SENTINELS)) {
        expect(savedReportJson, `structure-report.json vazou "${label}"`).not.toContain(
          sentinelValue,
        );
        expect(savedReportMd, `structure-report.md vazou "${label}"`).not.toContain(sentinelValue);
        expect(allLogs, `logs vazaram "${label}"`).not.toContain(sentinelValue);
      }
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('executa via node --experimental-strip-types scripts/probe/index.ts e falha com mensagem segura quando faltam variáveis', () => {
    const res = spawnSync(
      process.execPath,
      ['--experimental-strip-types', path.join(REPO_ROOT, 'scripts/probe/index.ts')],
      {
        cwd: REPO_ROOT,
        env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '' },
        encoding: 'utf8',
      },
    );
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('PLUGGY_CLIENT_ID');
    expect(res.stderr).toContain('PLUGGY_CLIENT_SECRET');
    expect(res.stderr).toContain('PLUGGY_ITEM_IDS');
  });
});
