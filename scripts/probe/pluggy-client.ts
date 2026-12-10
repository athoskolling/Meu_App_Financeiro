// Script descartável de sondagem da API Pluggy (issue #148 / A15, spec 8.4 e 8.5).
// Documentação oficial verificada em docs.pluggy.ai (02/12/2026):
// - POST /auth -> { apiKey } (válida por 2h); demais chamadas usam header X-API-KEY.
// - GET /items/{id} e GET /items/{id}/resources (404 tolerado). NUNCA chamar PATCH /items/{id}.
// - GET /accounts?itemId={itemId}&page={page}&pageSize=500 (paginação por page/totalPages).
// - GET /v2/transactions?accountId={accountId} (paginação por cursor next; SEM page/pageSize).
// - GET /bills?accountId={accountId} ([VERIFICAR] paginação exata na sondagem real; 404 tolerado).
// - GET /investments?itemId={itemId} ([VERIFICAR] paginação exata e caixinhas Nubank; 404 tolerado).

export const DEFAULT_PLUGGY_BASE_URL = 'https://api.pluggy.ai';
export const DEFAULT_ACCOUNTS_PAGE_SIZE = 500;
export const DEFAULT_MAX_ACCOUNT_PAGES = 50;
export const DEFAULT_MAX_TRANSACTION_PAGES = 200;
export const DEFAULT_TIMEOUT_MS = 30_000;

export const ENDPOINT_TEMPLATES = {
  AUTH: 'POST /auth',
  ITEM: 'GET /items/{itemId}',
  ITEM_RESOURCES: 'GET /items/{itemId}/resources',
  ACCOUNTS: 'GET /accounts?itemId={itemId}&page={page}&pageSize=500',
  TRANSACTIONS_V2: 'GET /v2/transactions?accountId={accountId}',
  BILLS: 'GET /bills?accountId={accountId}',
  INVESTMENTS: 'GET /investments?itemId={itemId}',
} as const;

export type PluggyProbeErrorCode =
  | 'INVALID_CONFIG'
  | 'AUTH_FAILED'
  | 'HTTP_ERROR'
  | 'NETWORK_ERROR'
  | 'INVALID_JSON'
  | 'UNSAFE_NEXT_CURSOR'
  | 'CURSOR_LOOP_DETECTED'
  | 'MAX_PAGES_EXCEEDED';

export class PluggyProbeError extends Error {
  readonly code: PluggyProbeErrorCode;
  readonly httpStatus: number | undefined;
  readonly endpointTemplate: string | undefined;

  constructor(
    code: PluggyProbeErrorCode,
    message: string,
    httpStatus?: number,
    endpointTemplate?: string,
  ) {
    super(message);
    this.name = 'PluggyProbeError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.endpointTemplate = endpointTemplate;
  }
}

export interface EndpointCallRecord {
  readonly method: 'GET' | 'POST';
  readonly template: string;
  readonly httpStatus: number;
  readonly outcome: 'ok' | 'not_found';
}

export interface AccountProbeRawData {
  readonly account: Record<string, unknown>;
  readonly transactions: readonly Record<string, unknown>[];
  readonly transactionsPagesFetched: number;
  readonly bills: {
    readonly queried: boolean;
    readonly available: boolean;
    readonly httpStatus: number | null;
    readonly results: readonly Record<string, unknown>[];
  };
}

export interface ItemProbeRawData {
  readonly item: Record<string, unknown>;
  readonly resources: {
    readonly available: boolean;
    readonly httpStatus: number;
    readonly payload: unknown;
  };
  readonly accounts: readonly AccountProbeRawData[];
  readonly accountsPagesFetched: number;
  readonly investments: {
    readonly available: boolean;
    readonly httpStatus: number;
    readonly payload: unknown;
    readonly results: readonly Record<string, unknown>[];
  };
}

export interface ProbeRawData {
  readonly collectedAt: string;
  readonly endpoints: readonly EndpointCallRecord[];
  readonly items: readonly ItemProbeRawData[];
}

export interface PluggyProbeClientOptions {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly maxAccountPages?: number;
  readonly maxTransactionPages?: number;
  readonly timeoutMs?: number;
  readonly now?: () => string;
}

const UNSAFE_ITEM_ID_CHARS_RE = /[\\/?#%]/;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function validateItemId(rawItemId: string): string {
  if (hasControlChar(rawItemId)) {
    throw new PluggyProbeError(
      'INVALID_CONFIG',
      'Identificador de item inválido em PLUGGY_ITEM_IDS.',
    );
  }
  const trimmed = rawItemId.trim();
  if (
    trimmed === '' ||
    trimmed === '.' ||
    trimmed === '..' ||
    UNSAFE_ITEM_ID_CHARS_RE.test(trimmed)
  ) {
    throw new PluggyProbeError(
      'INVALID_CONFIG',
      'Identificador de item inválido em PLUGGY_ITEM_IDS.',
    );
  }
  return trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  const out: Record<string, unknown>[] = [];
  for (const entry of value) {
    if (isRecord(entry)) out.push(entry);
  }
  return out;
}

function extractResultsList(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return toRecordArray(payload);
  if (isRecord(payload) && Array.isArray(payload.results)) {
    return toRecordArray(payload.results);
  }
  return [];
}

function parseHttpsBaseUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new PluggyProbeError(
      'INVALID_CONFIG',
      'A URL base da API Pluggy é inválida; informe uma URL HTTPS válida.',
    );
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    throw new PluggyProbeError(
      'INVALID_CONFIG',
      'A URL base da API Pluggy deve usar HTTPS sem credenciais, query string ou fragmento.',
    );
  }
  return new URL(parsed.origin);
}

/**
 * Valida e resolve o cursor `next` retornado por `GET /v2/transactions`.
 * Aceita apenas query string (`?...`), caminho exato (`/v2/transactions?...`) ou
 * URL HTTPS com exatamente o mesmo `origin` e `pathname === '/v2/transactions'`,
 * impedindo SSRF ou exfiltração do header `X-API-KEY` para terceiros.
 */
export function resolveSafeTransactionsNextUrl(baseOrigin: URL, next: string): URL {
  if (hasControlChar(next)) {
    throw new PluggyProbeError(
      'UNSAFE_NEXT_CURSOR',
      'Cursor next inválido em /v2/transactions.',
      undefined,
      ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
    );
  }

  const trimmed = next.trim();
  let candidate: URL;
  try {
    if (trimmed.startsWith('?')) {
      candidate = new URL(`/v2/transactions${trimmed}`, baseOrigin);
    } else if (trimmed.startsWith('/v2/transactions?')) {
      candidate = new URL(trimmed, baseOrigin);
    } else if (trimmed.startsWith('https://')) {
      candidate = new URL(trimmed);
    } else {
      throw new PluggyProbeError(
        'UNSAFE_NEXT_CURSOR',
        'Cursor next fora do formato permitido para /v2/transactions.',
        undefined,
        ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
      );
    }
  } catch (err) {
    if (err instanceof PluggyProbeError) throw err;
    throw new PluggyProbeError(
      'UNSAFE_NEXT_CURSOR',
      'Cursor next malformado em /v2/transactions.',
      undefined,
      ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
    );
  }

  if (
    candidate.protocol !== 'https:' ||
    candidate.origin !== baseOrigin.origin ||
    candidate.pathname !== '/v2/transactions' ||
    candidate.username !== '' ||
    candidate.password !== '' ||
    candidate.search.length <= 1
  ) {
    throw new PluggyProbeError(
      'UNSAFE_NEXT_CURSOR',
      'Cursor next aponta para destino não autorizado em /v2/transactions.',
      undefined,
      ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
    );
  }

  if (candidate.searchParams.has('page') || candidate.searchParams.has('pageSize')) {
    throw new PluggyProbeError(
      'UNSAFE_NEXT_CURSOR',
      'Cursor next contém parâmetros page/pageSize incompatíveis com /v2/transactions.',
      undefined,
      ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
    );
  }

  return candidate;
}

export interface PluggyProbeClient {
  authenticate(): Promise<string>;
  collect(itemIds: readonly string[]): Promise<ProbeRawData>;
}

export function createPluggyProbeClient(options: PluggyProbeClientOptions): PluggyProbeClient {
  const clientId = options.clientId.trim();
  const clientSecret = options.clientSecret.trim();
  if (clientId === '' || clientSecret === '') {
    throw new PluggyProbeError(
      'INVALID_CONFIG',
      'Credenciais PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET são obrigatórias.',
    );
  }

  const baseOrigin = parseHttpsBaseUrl(options.baseUrl ?? DEFAULT_PLUGGY_BASE_URL);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new PluggyProbeError('INVALID_CONFIG', 'Implementação de fetch indisponível no runtime.');
  }

  const maxAccountPages = options.maxAccountPages ?? DEFAULT_MAX_ACCOUNT_PAGES;
  const maxTransactionPages = options.maxTransactionPages ?? DEFAULT_MAX_TRANSACTION_PAGES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = options.now ?? (() => new Date().toISOString());

  if (!Number.isInteger(maxAccountPages) || maxAccountPages < 1) {
    throw new PluggyProbeError('INVALID_CONFIG', 'maxAccountPages deve ser inteiro positivo.');
  }
  if (!Number.isInteger(maxTransactionPages) || maxTransactionPages < 1) {
    throw new PluggyProbeError('INVALID_CONFIG', 'maxTransactionPages deve ser inteiro positivo.');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) {
    throw new PluggyProbeError('INVALID_CONFIG', 'timeoutMs deve ser inteiro positivo.');
  }

  async function executeFetch(
    url: URL,
    init: RequestInit,
    endpointTemplate: string,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    const networkError = (): PluggyProbeError =>
      // Nunca repassar a mensagem original do erro de rede: pode conter URL com IDs.
      new PluggyProbeError(
        'NETWORK_ERROR',
        `Falha de rede ao consultar ${endpointTemplate}.`,
        undefined,
        endpointTemplate,
      );
    // O prazo vale até o fim da leitura do corpo: o timer só é limpo no final.
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(networkError()), { once: true });
    });
    aborted.catch(() => undefined);
    try {
      let response: Response;
      try {
        response = await Promise.race([
          fetchImpl(url.toString(), {
            ...init,
            redirect: 'error',
            signal: controller.signal,
          }),
          aborted,
        ]);
      } catch {
        throw networkError();
      }

      if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        const redirectStatus =
          response.status >= 300 && response.status < 400 ? response.status : undefined;
        throw new PluggyProbeError(
          'HTTP_ERROR',
          redirectStatus !== undefined
            ? `Redirecionamento HTTP ${redirectStatus} não permitido ao consultar ${endpointTemplate}.`
            : `Redirecionamento HTTP não permitido ao consultar ${endpointTemplate}.`,
          redirectStatus,
          endpointTemplate,
        );
      }

      let text: string;
      try {
        text = await Promise.race([response.text(), aborted]);
      } catch {
        throw networkError();
      }
      // Corpo já lido sob o prazo; devolve uma Response equivalente para os chamadores.
      return new Response(text === '' ? null : text, {
        status: response.status,
        statusText: response.statusText,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function parseJsonSafe(
    response: Response,
    endpointTemplate: string,
    errorCode: 'AUTH_FAILED' | 'INVALID_JSON' = 'INVALID_JSON',
  ): Promise<unknown> {
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new PluggyProbeError(
        errorCode,
        `Resposta JSON inválida em ${endpointTemplate} (HTTP ${response.status}).`,
        response.status,
        endpointTemplate,
      );
    }
  }

  async function authenticateInternal(endpoints?: EndpointCallRecord[]): Promise<string> {
    const authUrl = new URL('/auth', baseOrigin);
    const response = await executeFetch(
      authUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ clientId, clientSecret }),
      },
      ENDPOINT_TEMPLATES.AUTH,
    );

    if (!response.ok) {
      throw new PluggyProbeError(
        'AUTH_FAILED',
        `Falha na autenticação Pluggy (HTTP ${response.status}).`,
        response.status,
        ENDPOINT_TEMPLATES.AUTH,
      );
    }

    const payload = await parseJsonSafe(response, ENDPOINT_TEMPLATES.AUTH, 'AUTH_FAILED');
    if (!isRecord(payload) || typeof payload.apiKey !== 'string' || payload.apiKey.trim() === '') {
      throw new PluggyProbeError(
        'AUTH_FAILED',
        'Resposta de POST /auth sem apiKey válida.',
        response.status,
        ENDPOINT_TEMPLATES.AUTH,
      );
    }

    endpoints?.push({
      method: 'POST',
      template: ENDPOINT_TEMPLATES.AUTH,
      httpStatus: response.status,
      outcome: 'ok',
    });

    return payload.apiKey;
  }

  async function getJson(
    url: URL,
    apiKey: string,
    endpointTemplate: string,
    endpoints: EndpointCallRecord[],
    allow404: boolean,
  ): Promise<{ available: boolean; httpStatus: number; payload: unknown }> {
    const response = await executeFetch(
      url,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-API-KEY': apiKey,
        },
      },
      endpointTemplate,
    );

    if (allow404 && response.status === 404) {
      endpoints.push({
        method: 'GET',
        template: endpointTemplate,
        httpStatus: 404,
        outcome: 'not_found',
      });
      return { available: false, httpStatus: 404, payload: null };
    }

    if (!response.ok) {
      throw new PluggyProbeError(
        'HTTP_ERROR',
        `Erro HTTP ${response.status} ao consultar ${endpointTemplate}.`,
        response.status,
        endpointTemplate,
      );
    }

    const payload = await parseJsonSafe(response, endpointTemplate);
    endpoints.push({
      method: 'GET',
      template: endpointTemplate,
      httpStatus: response.status,
      outcome: 'ok',
    });
    return { available: true, httpStatus: response.status, payload };
  }

  async function fetchAllAccounts(
    itemId: string,
    apiKey: string,
    endpoints: EndpointCallRecord[],
  ): Promise<{ accounts: Record<string, unknown>[]; pagesFetched: number }> {
    const collected: Record<string, unknown>[] = [];
    let pagesFetched = 0;

    for (let page = 1; ; page++) {
      if (page > maxAccountPages) {
        throw new PluggyProbeError(
          'MAX_PAGES_EXCEEDED',
          `Limite máximo de páginas (${maxAccountPages}) excedido em ${ENDPOINT_TEMPLATES.ACCOUNTS}.`,
          undefined,
          ENDPOINT_TEMPLATES.ACCOUNTS,
        );
      }

      const url = new URL('/accounts', baseOrigin);
      url.searchParams.set('itemId', itemId);
      url.searchParams.set('page', String(page));
      url.searchParams.set('pageSize', String(DEFAULT_ACCOUNTS_PAGE_SIZE));

      const { payload } = await getJson(url, apiKey, ENDPOINT_TEMPLATES.ACCOUNTS, endpoints, false);
      pagesFetched++;

      const results = extractResultsList(payload);
      collected.push(...results);

      const totalPages =
        isRecord(payload) && typeof payload.totalPages === 'number' ? payload.totalPages : 1;
      if (!Number.isInteger(totalPages) || page >= totalPages || results.length === 0) {
        break;
      }
    }

    return { accounts: collected, pagesFetched };
  }

  async function fetchAllTransactionsV2(
    accountId: string,
    apiKey: string,
    endpoints: EndpointCallRecord[],
  ): Promise<{ transactions: Record<string, unknown>[]; pagesFetched: number }> {
    const collected: Record<string, unknown>[] = [];
    const seenSearches = new Set<string>();
    let pagesFetched = 0;

    // IMPORTANTE: /v2/transactions usa paginação por cursor (`next`) e NÃO aceita `page`/`pageSize`.
    let currentUrl = new URL('/v2/transactions', baseOrigin);
    currentUrl.searchParams.set('accountId', accountId);

    for (;;) {
      if (pagesFetched >= maxTransactionPages) {
        throw new PluggyProbeError(
          'MAX_PAGES_EXCEEDED',
          `Limite máximo de páginas (${maxTransactionPages}) excedido em ${ENDPOINT_TEMPLATES.TRANSACTIONS_V2}.`,
          undefined,
          ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
        );
      }

      seenSearches.add(currentUrl.search);
      const { payload } = await getJson(
        currentUrl,
        apiKey,
        ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
        endpoints,
        false,
      );
      pagesFetched++;

      const results = extractResultsList(payload);
      collected.push(...results);

      const rawNext = isRecord(payload) ? payload.next : null;
      if (rawNext === null || rawNext === undefined || rawNext === '') {
        break;
      }
      if (typeof rawNext !== 'string') {
        throw new PluggyProbeError(
          'UNSAFE_NEXT_CURSOR',
          'Campo next de /v2/transactions com tipo inesperado.',
          undefined,
          ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
        );
      }

      const nextUrl = resolveSafeTransactionsNextUrl(baseOrigin, rawNext);
      if (seenSearches.has(nextUrl.search)) {
        throw new PluggyProbeError(
          'CURSOR_LOOP_DETECTED',
          'Cursor next repetido detectado em /v2/transactions.',
          undefined,
          ENDPOINT_TEMPLATES.TRANSACTIONS_V2,
        );
      }

      currentUrl = nextUrl;
    }

    return { transactions: collected, pagesFetched };
  }

  async function collectItem(
    itemId: string,
    apiKey: string,
    endpoints: EndpointCallRecord[],
  ): Promise<ItemProbeRawData> {
    // 1. Item (somente leitura: NUNCA chamar PATCH /items/{id} em itens MeuPluggy).
    const itemUrl = new URL(`/items/${encodeURIComponent(itemId)}`, baseOrigin);
    const itemResult = await getJson(itemUrl, apiKey, ENDPOINT_TEMPLATES.ITEM, endpoints, false);
    const itemRecord = isRecord(itemResult.payload) ? itemResult.payload : {};

    // 2. Recursos do item (404 tolerado de forma graciosa).
    const resourcesUrl = new URL(`/items/${encodeURIComponent(itemId)}/resources`, baseOrigin);
    const resourcesResult = await getJson(
      resourcesUrl,
      apiKey,
      ENDPOINT_TEMPLATES.ITEM_RESOURCES,
      endpoints,
      true,
    );

    // 3. Contas paginadas por page/pageSize=500.
    const { accounts: rawAccounts, pagesFetched: accountsPagesFetched } = await fetchAllAccounts(
      itemId,
      apiKey,
      endpoints,
    );

    // 4. Transações v2 (por cursor) e faturas (/bills para contas CREDIT).
    const accountsData: AccountProbeRawData[] = [];
    for (const account of rawAccounts) {
      const accountId =
        typeof account.id === 'string' && account.id.trim() !== '' ? account.id.trim() : null;

      let transactions: Record<string, unknown>[] = [];
      let transactionsPagesFetched = 0;
      if (accountId !== null) {
        const txResult = await fetchAllTransactionsV2(accountId, apiKey, endpoints);
        transactions = txResult.transactions;
        transactionsPagesFetched = txResult.pagesFetched;
      }

      const isCreditAccount = account.type === 'CREDIT';
      let bills: AccountProbeRawData['bills'] = {
        queried: false,
        available: false,
        httpStatus: null,
        results: [],
      };

      if (isCreditAccount && accountId !== null) {
        // [VERIFICAR] Parâmetros exatos de paginação em GET /bills?accountId={accountId}.
        const billsUrl = new URL('/bills', baseOrigin);
        billsUrl.searchParams.set('accountId', accountId);
        const billsResult = await getJson(
          billsUrl,
          apiKey,
          ENDPOINT_TEMPLATES.BILLS,
          endpoints,
          true,
        );
        bills = {
          queried: true,
          available: billsResult.available,
          httpStatus: billsResult.httpStatus,
          results: billsResult.available ? extractResultsList(billsResult.payload) : [],
        };
      }

      accountsData.push({
        account,
        transactions,
        transactionsPagesFetched,
        bills,
      });
    }

    // 5. Investimentos ([VERIFICAR] paginação exata e se caixinhas do Nubank chegam aqui).
    const investmentsUrl = new URL('/investments', baseOrigin);
    investmentsUrl.searchParams.set('itemId', itemId);
    const investmentsResult = await getJson(
      investmentsUrl,
      apiKey,
      ENDPOINT_TEMPLATES.INVESTMENTS,
      endpoints,
      true,
    );

    return {
      item: itemRecord,
      resources: {
        available: resourcesResult.available,
        httpStatus: resourcesResult.httpStatus,
        payload: resourcesResult.payload,
      },
      accounts: accountsData,
      accountsPagesFetched,
      investments: {
        available: investmentsResult.available,
        httpStatus: investmentsResult.httpStatus,
        payload: investmentsResult.payload,
        results: investmentsResult.available ? extractResultsList(investmentsResult.payload) : [],
      },
    };
  }

  return {
    authenticate: () => authenticateInternal(),
    async collect(itemIds: readonly string[]): Promise<ProbeRawData> {
      if (itemIds.length === 0) {
        throw new PluggyProbeError(
          'INVALID_CONFIG',
          'Informe ao menos um identificador em PLUGGY_ITEM_IDS.',
        );
      }

      const normalizedIds = itemIds.map(validateItemId);

      const endpoints: EndpointCallRecord[] = [];
      const apiKey = await authenticateInternal(endpoints);
      const items: ItemProbeRawData[] = [];

      for (const itemId of normalizedIds) {
        items.push(await collectItem(itemId, apiKey, endpoints));
      }

      return {
        collectedAt: now(),
        endpoints,
        items,
      };
    },
  };
}
