// Gerador de relatório SOMENTE DE ESTRUTURA para a sondagem Pluggy (issue #148 / A15, spec 8.5 e 14).
// Garantia rígida de privacidade por allowlist:
// - Nenhum valor bruto de campo é copiado para o relatório JSON ou Markdown.
// - Enums estruturais só aceitam valores explícitos de allowlists; qualquer outro valor vira "OTHER".
// - Datas são reduzidas ao padrão sintático ("ISO_DATETIME", "YYYY_MM_DD", "OTHER"), nunca à data real.
// - Chaves dinâmicas em objetos (ex.: UUIDs, CPFs, e-mails) são substituídas por "<dynamic_key>".

import type { EndpointCallRecord, ProbeRawData } from './pluggy-client';

export type JsValueType = 'string' | 'number' | 'boolean' | 'null' | 'array' | 'object';

export type DateFormatBucket = 'ISO_DATETIME' | 'YYYY_MM_DD' | 'OTHER' | 'MISSING' | 'NON_STRING';

export interface FieldSchemaEntry {
  readonly path: string;
  readonly types: readonly JsValueType[];
  readonly present: number;
  readonly nonNull: number;
  readonly nullCount: number;
  readonly totalRecords: number;
}

export interface SignCounts {
  readonly positive: number;
  readonly negative: number;
  readonly zero: number;
  readonly non_numeric: number;
  readonly total: number;
}

export interface FieldPresenceStat {
  readonly present: number;
  readonly nonNull: number;
  readonly total: number;
}

export interface EndpointSummary {
  readonly method: 'GET' | 'POST';
  readonly template: string;
  readonly totalCalls: number;
  readonly okCalls: number;
  readonly notFoundCalls: number;
}

export interface VerificationItem {
  readonly id: string;
  readonly status: 'VERIFICAR';
  readonly specRef: string;
  readonly question: string;
}

export interface StructureReport {
  readonly schemaVersion: '1.0';
  readonly generatedAt: string;
  readonly counts: {
    readonly items: number;
    readonly accounts: number;
    readonly transactions: number;
    readonly bills: number;
    readonly investments: number;
  };
  readonly endpointsConsulted: readonly EndpointSummary[];
  readonly schemas: {
    readonly item: readonly FieldSchemaEntry[];
    readonly itemResources: readonly FieldSchemaEntry[];
    readonly accounts: readonly FieldSchemaEntry[];
    readonly transactions: readonly FieldSchemaEntry[];
    readonly bills: readonly FieldSchemaEntry[];
    readonly investments: readonly FieldSchemaEntry[];
  };
  readonly items: {
    readonly total: number;
    readonly byStatus: Readonly<Record<string, number>>;
    readonly byExecutionStatus: Readonly<Record<string, number>>;
    readonly byConnectorType: Readonly<Record<string, number>>;
    readonly products: Readonly<Record<string, number>>;
    readonly consentExpiresAtFormats: Readonly<Record<DateFormatBucket, number>>;
    readonly keyFieldPresence: Readonly<Record<string, FieldPresenceStat>>;
    readonly resourcesEndpointAvailableCount: number;
  };
  readonly accounts: {
    readonly total: number;
    readonly byType: Readonly<Record<string, number>>;
    readonly bySubtype: Readonly<Record<string, number>>;
    readonly byCurrencyCode: Readonly<Record<string, number>>;
    readonly keyFieldPresence: Readonly<Record<string, FieldPresenceStat>>;
  };
  readonly transactions: {
    readonly total: number;
    readonly signsOverall: SignCounts;
    readonly signsByTransactionType: Readonly<Record<string, SignCounts>>;
    readonly signsByAccount: Readonly<
      Record<
        string,
        {
          readonly overall: SignCounts;
          readonly byTransactionType: Readonly<Record<string, SignCounts>>;
        }
      >
    >;
    readonly byStatus: Readonly<Record<string, number>>;
    readonly byStatusAndAccount: Readonly<Record<string, Readonly<Record<string, number>>>>;
    readonly dateFormats: {
      readonly date: Readonly<Record<DateFormatBucket, number>>;
      readonly createdAt: Readonly<Record<DateFormatBucket, number>>;
    };
    readonly keyFieldPresence: Readonly<Record<string, FieldPresenceStat>>;
  };
  readonly bills: {
    readonly total: number;
    readonly creditAccountsQueried: number;
    readonly creditAccountsWithBillsEndpoint: number;
    readonly dateFormats: {
      readonly dueDate: Readonly<Record<DateFormatBucket, number>>;
      readonly periodStart: Readonly<Record<DateFormatBucket, number>>;
      readonly periodEnd: Readonly<Record<DateFormatBucket, number>>;
    };
    readonly keyFieldPresence: Readonly<Record<string, FieldPresenceStat>>;
  };
  readonly investments: {
    readonly total: number;
    readonly itemsWithInvestmentsEndpoint: number;
    readonly byType: Readonly<Record<string, number>>;
    readonly bySubtype: Readonly<Record<string, number>>;
    readonly byCurrencyCode: Readonly<Record<string, number>>;
    readonly byStatus: Readonly<Record<string, number>>;
    readonly keyFieldPresence: Readonly<Record<string, FieldPresenceStat>>;
  };
  readonly verificationChecklist: readonly VerificationItem[];
}

export interface GenerateStructureReportOptions {
  readonly generatedAt?: string;
}

const MAX_SCHEMA_DEPTH = 12;
const MAX_SCHEMA_KEY_DIGITS = 3;
const SAFE_SCHEMA_KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const LONG_DIGIT_RUN_RE = /\d{4,}/;
const DIGIT_RE = /\d/;
const UUID_UNDERSCORE_RE = /^[0-9a-f]{8}_[0-9a-f]{4}_[0-9a-f]{4}_[0-9a-f]{4}_[0-9a-f]{12}$/i;
const HEX_SEGMENT_RE = /^[0-9a-f]{6,}$/i;
const INLINE_HEX_RUN_RE = /[0-9a-f]{8,}/gi;

const YYYY_MM_DD_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const ALLOWED_ENDPOINT_TEMPLATES: ReadonlySet<string> = new Set([
  'POST /auth',
  'GET /items/{itemId}',
  'GET /items/{itemId}/resources',
  'GET /accounts?itemId={itemId}&page={page}&pageSize=500',
  'GET /v2/transactions?accountId={accountId}',
  'GET /bills?accountId={accountId}',
  'GET /investments?itemId={itemId}',
]);

const ITEM_STATUS_ALLOWLIST: ReadonlySet<string> = new Set([
  'UPDATED',
  'UPDATING',
  'WAITING_USER_INPUT',
  'LOGIN_ERROR',
  'OUTDATED',
  'ERROR',
  'CREATED',
  'DELETED',
]);

const ITEM_EXECUTION_STATUS_ALLOWLIST: ReadonlySet<string> = new Set([
  'SUCCESS',
  'CREATED',
  'LOGIN_IN_PROGRESS',
  'ACCOUNTS_IN_PROGRESS',
  'TRANSACTIONS_IN_PROGRESS',
  'PAYMENT_DATA_IN_PROGRESS',
  'CREDITCARDS_IN_PROGRESS',
  'INVESTMENTS_IN_PROGRESS',
  'INVESTMENTS_TRANSACTIONS_IN_PROGRESS',
  'IDENTITY_IN_PROGRESS',
  'OPPORTUNITIES_IN_PROGRESS',
  'LOANS_IN_PROGRESS',
  'PARTIAL_SUCCESS',
  'MERGE_ERROR',
  'INVALID_CREDENTIALS',
  'INVALID_CREDENTIALS_MFA',
  'ALREADY_LOGGED_IN',
  'UNEXPECTED_ERROR',
  'SITE_NOT_AVAILABLE',
  'ACCOUNT_LOCKED',
  'ACCOUNT_CREDENTIALS_RESET',
  'ACCOUNT_NEEDS_ACTION',
  'CONNECTION_ERROR',
  'USER_AUTHORIZATION_PENDING',
  'USER_AUTHORIZATION_NOT_GRANTED',
  'USER_INPUT_TIMEOUT',
  'USER_NOT_SUPPORTED',
  'ERROR',
  'OUTDATED',
  'WAITING_USER_INPUT',
  'WAITING_USER_ACTION',
  'CONSENT_REVOKED',
  'CONSENT_EXPIRED',
]);

const CONNECTOR_TYPE_ALLOWLIST: ReadonlySet<string> = new Set([
  'PERSONAL_BANK',
  'BUSINESS_BANK',
  'INVESTMENT',
  'INVOICE',
  'TELECOMMUNICATION',
  'OTHER',
]);

const PRODUCT_ALLOWLIST: ReadonlySet<string> = new Set([
  'ACCOUNTS',
  'CREDIT_CARDS',
  'TRANSACTIONS',
  'PAYMENT_DATA',
  'INVESTMENTS',
  'INVESTMENTS_TRANSACTIONS',
  'IDENTITY',
  'BROKERAGE_NOTE',
  'MOVE_SECURITY',
  'LOANS',
  'PORTFOLIO',
  'INCOME_REPORTS',
  'EXCHANGE_OPERATIONS',
  'BENEFITS',
  'INSURANCE',
]);

const ACCOUNT_TYPE_ALLOWLIST: ReadonlySet<string> = new Set(['BANK', 'CREDIT']);

const ACCOUNT_SUBTYPE_ALLOWLIST: ReadonlySet<string> = new Set([
  'CHECKING_ACCOUNT',
  'SAVINGS_ACCOUNT',
  'CREDIT_CARD',
]);

const CURRENCY_CODE_ALLOWLIST: ReadonlySet<string> = new Set([
  'BRL',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'CHF',
  'JPY',
  'ARS',
  'CLP',
  'COP',
  'MXN',
  'PEN',
  'UYU',
  'BTC',
  'ETH',
  'USDT',
]);

const TRANSACTION_TYPE_ALLOWLIST: ReadonlySet<string> = new Set(['DEBIT', 'CREDIT']);

const TRANSACTION_STATUS_ALLOWLIST: ReadonlySet<string> = new Set(['POSTED', 'PENDING']);

const INVESTMENT_TYPE_ALLOWLIST: ReadonlySet<string> = new Set([
  'FIXED_INCOME',
  'SECURITY',
  'MUTUAL_FUND',
  'EQUITY',
  'ETF',
  'COE',
  'TREASURY',
  'PENSION',
  'OTHER',
]);

const INVESTMENT_SUBTYPE_ALLOWLIST: ReadonlySet<string> = new Set([
  'SAVINGS_ACCOUNT',
  'CDB',
  'RDB',
  'LCI',
  'LCA',
  'CRI',
  'CRA',
  'LC',
  'DEBENTURES',
  'LIG',
  'LF',
  'TREASURY',
  'SELIC',
  'IPCA',
  'PREFIXADO',
  'STOCK',
  'BDR',
  'REAL_STATE_FUND',
  'FII',
  'ETF',
  'MULTIMARKET_FUND',
  'FIXED_INCOME_FUND',
  'STOCK_FUND',
  'EXCHANGE_FUND',
  'PGBL',
  'VGBL',
  'RETIREMENT',
  'COE',
  'STRUCTURED_NOTE',
  'OTHER',
]);

const INVESTMENT_STATUS_ALLOWLIST: ReadonlySet<string> = new Set([
  'ACTIVE',
  'PENDING',
  'TOTAL_WITHDRAWAL',
  'INACTIVE',
  'CLOSED',
]);

const SPEC_VERIFICATION_CHECKLIST: readonly VerificationItem[] = [
  {
    id: 'V01',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question:
      'Santander e Nubank (pessoa física) estão disponíveis via MeuPluggy e quais produtos cobrem (conta, cartão, investimentos)?',
  },
  {
    id: 'V02',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question:
      'Validade real da API key (POST /auth, documentada em 2h) e comportamento de renovação.',
  },
  {
    id: 'V03',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question:
      'Ordenação e comportamento de createdAtFrom e dateFrom em GET /v2/transactions para a janela deslizante.',
  },
  {
    id: 'V04',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question:
      'Campos reais de transação (id, date, amount, sinal, type, category/categoryId, status pendente/efetivado, creditCardMetadata e parcelas).',
  },
  {
    id: 'V05',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question:
      'Status do Item (status, executionStatus, consentExpiresAt, statusDetail) e como detectar conexão expirada ou que exige reautorização.',
  },
  {
    id: 'V06',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question: 'Limites de requisições (rate limit) da API Pluggy no fluxo MeuPluggy.',
  },
  {
    id: 'V07',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question: 'Se há webhooks no fluxo MeuPluggy ou apenas consulta por polling.',
  },
  {
    id: 'V08',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question:
      'Comportamento de transações PENDING (se mudam de id, data ou valor ao efetivar para POSTED, afetando a deduplicação).',
  },
  {
    id: 'V09',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question:
      'Sinal das linhas da conta corrente (BANK) vs cartão de crédito (CREDIT) — conferir tabela de sinais por tipo de conta.',
  },
  {
    id: 'V10',
    status: 'VERIFICAR',
    specRef: 'spec 8.5',
    question: 'Significado de date nas linhas de cartão de crédito (data da compra ou da parcela).',
  },
  {
    id: 'V11',
    status: 'VERIFICAR',
    specRef: 'spec 8.5 / 5.9',
    question:
      'Se as caixinhas do Nubank chegam em GET /investments?itemId={itemId} e quais parâmetros de paginação /investments aceita.',
  },
  {
    id: 'V12',
    status: 'VERIFICAR',
    specRef: 'spec 8.4 / 8.5',
    question:
      'Parâmetros exatos de paginação e disponibilidade de GET /bills?accountId={accountId} para faturas de cartão.',
  },
  {
    id: 'V13',
    status: 'VERIFICAR',
    specRef: 'spec 8.2',
    question:
      'Se a lista de conectores no Dashboard Pluggy só pode ser editada enquanto o trial estiver ativo.',
  },
  {
    id: 'V14',
    status: 'VERIFICAR',
    specRef: 'spec 8.4',
    question:
      'A allowlist KNOWN_PLUGGY_KEYS foi montada sem conferir a documentação oficial da Pluggy; chave fora da allowlist aparece como <dynamic_key> no relatório.',
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getJsType(value: unknown): JsValueType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  switch (typeof value) {
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    default:
      return 'object';
  }
}

// --- Allowlist de chaves (inline: o Node nativo não resolve import sem extensão e o tsconfig não aceita '.ts') ---
// Allowlist de nomes de campos conhecidos da API Pluggy (fail-closed).
// O relatório de estrutura é público (docs/probe-report.md): só estas chaves podem
// aparecer literalmente; qualquer outra vira `<dynamic_key>`.
// Fonte: objetos documentados em docs.pluggy.ai (Item, Connector, Account, Transaction,
// Bill, Investment, Identity, paginação). A lista foi montada a partir da documentação
// conhecida, sem consulta a dados reais. [VERIFICAR] contra a documentação oficial
// vigente na sondagem real (#149): campo ausente aqui aparece como `<dynamic_key>`
// (seguro; basta acrescentar). Não inclua chaves que possam ser nome de pessoa,
// estabelecimento ou apelido.

const KEYS = [
  // Envelope de paginação e erros
  'results',
  'total',
  'totalPages',
  'page',
  'message',
  'code',
  'codeDescription',
  'data',
  // Item
  'id',
  'itemId',
  'connector',
  'createdAt',
  'updatedAt',
  'status',
  'executionStatus',
  'lastUpdatedAt',
  'webhookUrl',
  'error',
  'clientUserId',
  'consecutiveFailedLoginAttempts',
  'statusDetail',
  'parameter',
  'userAction',
  'nextAutoSyncAt',
  'oauthRedirectUri',
  'products',
  'isUpdated',
  'warnings',
  'accounts',
  'creditCards',
  'transactions',
  'investments',
  'investmentsTransactions',
  'loans',
  'identity',
  'acquirerData',
  'benefits',
  'portfolio',
  'incomeTaxes',
  'payrollData',
  'bills',
  // Connector
  'name',
  'institutionUrl',
  'imageUrl',
  'primaryColor',
  'type',
  'country',
  'hasMFA',
  'oauth',
  'credentials',
  'health',
  'stage',
  'isOpenFinance',
  'isSandbox',
  'resourcesType',
  'label',
  'placeholder',
  'validation',
  'validationMessage',
  'optional',
  'mfa',
  'instructions',
  'expiresAt',
  'options',
  'value',
  // Account
  'subtype',
  'balance',
  'currencyCode',
  'number',
  'marketingName',
  'taxNumber',
  'owner',
  'creditData',
  'bankData',
  'level',
  'brand',
  'balanceCloseDate',
  'balanceDueDate',
  'availableCreditLimit',
  'balanceForeignCurrency',
  'minimumPayment',
  'creditLimit',
  'isLimitFlexible',
  'holderType',
  'transferNumber',
  'closingBalance',
  'automaticallyInvestedBalance',
  'overdraftContractedLimit',
  'overdraftUsedLimit',
  'unarrangedOverdraftAmount',
  'disaggregatedCreditLimits',
  'usedAmount',
  'limitAmount',
  'availableAmount',
  'creditLineLimitType',
  'consolidationType',
  // Transaction
  'description',
  'descriptionRaw',
  'amount',
  'amountInAccountCurrency',
  'date',
  'category',
  'categoryId',
  'accountId',
  'providerCode',
  'providerId',
  'operationType',
  'operationCategory',
  'paymentData',
  'payer',
  'receiver',
  'paymentMethod',
  'referenceNumber',
  'reason',
  'receiverReferenceId',
  'boletoMetadata',
  'branchNumber',
  'accountNumber',
  'routingNumber',
  'routingNumberISPB',
  'documentNumber',
  'creditCardMetadata',
  'installmentNumber',
  'totalInstallments',
  'totalAmount',
  'payeeMCC',
  'cardNumber',
  'billId',
  'merchant',
  'businessName',
  'cnpj',
  'cnae',
  // Bill
  'dueDate',
  'totalAmountCurrencyCode',
  'minimumPaymentAmount',
  'allowsInstallments',
  'financeCharges',
  'additionalInfo',
  // Investment
  'code',
  'isin',
  'quantity',
  'amountProfit',
  'amountWithdrawal',
  'amountOriginal',
  'issuer',
  'issuerCNPJ',
  'issueDate',
  'rate',
  'rateType',
  'fixedAnnualRate',
  'lastMonthRate',
  'lastTwelveMonthsRate',
  'annualRate',
  'institution',
  'metadata',
  'taxes',
  'taxes2',
  'transactionsCount',
  'tradeDate',
  'netAmount',
  'grossAmount',
  // Identity
  'fullName',
  'birthDate',
  'jobTitle',
  'addresses',
  'emails',
  'phoneNumbers',
  'documents',
  'relations',
  'fullAddress',
  'primaryAddress',
  'city',
  'postalCode',
  'state',
  'line1',
  'address2',
  'level3',
] as const;

export const KNOWN_PLUGGY_KEYS: ReadonlySet<string> = new Set<string>(KEYS);

/**
 * Sanitiza nomes de chaves de objetos coletados no inventário de esquema (fail-closed).
 * Primeiro filtro: allowlist `KNOWN_PLUGGY_KEYS`; depois, as defesas estruturais da rodada 1.
 * Preserva identificadores limpos camelCase/snake_case da API (ex.: `itemId`, `taxes2`,
 * `automaticallyInvestedBalance`, `issuerCNPJ`) e substitui chaves dinâmicas/sensíveis
 * (CPF, CNPJ, conta/IBAN, datas, UUIDs, tokens/hashes hexadecimais) por `<dynamic_key>`.
 */
export function sanitizeSchemaKey(rawKey: string): string {
  // Allowlist (fail-closed): só campos documentados da API Pluggy saem literalmente.
  // Nome de pessoa, estabelecimento ou apelido em chave só com letras cai aqui.
  if (!KNOWN_PLUGGY_KEYS.has(rawKey)) {
    return '<dynamic_key>';
  }
  if (!SAFE_SCHEMA_KEY_RE.test(rawKey) || LONG_DIGIT_RUN_RE.test(rawKey)) {
    return '<dynamic_key>';
  }

  let digitCount = 0;
  for (let i = 0; i < rawKey.length; i++) {
    const code = rawKey.charCodeAt(i);
    if (code >= 0x30 && code <= 0x39) {
      digitCount++;
      if (digitCount > MAX_SCHEMA_KEY_DIGITS) {
        return '<dynamic_key>';
      }
    }
  }

  if (UUID_UNDERSCORE_RE.test(rawKey)) {
    return '<dynamic_key>';
  }

  for (const segment of rawKey.split('_')) {
    if (HEX_SEGMENT_RE.test(segment) && (segment.length >= 8 || DIGIT_RE.test(segment))) {
      return '<dynamic_key>';
    }
  }

  const inlineHexRuns = rawKey.match(INLINE_HEX_RUN_RE);
  if (inlineHexRuns !== null && inlineHexRuns.some((run) => DIGIT_RE.test(run))) {
    return '<dynamic_key>';
  }

  return rawKey;
}

interface MutableSchemaNode {
  types: Set<JsValueType>;
  present: number;
  nonNull: number;
  nullCount: number;
}

function getOrCreateSchemaNode(
  map: Map<string, MutableSchemaNode>,
  path: string,
): MutableSchemaNode {
  let node = map.get(path);
  if (!node) {
    node = { types: new Set<JsValueType>(), present: 0, nonNull: 0, nullCount: 0 };
    map.set(path, node);
  }
  return node;
}

function collectSchemaFromRecords(records: readonly Record<string, unknown>[]): FieldSchemaEntry[] {
  const nodes = new Map<string, MutableSchemaNode>();
  const totalRecords = records.length;

  function visitValue(
    path: string,
    value: unknown,
    depth: number,
    seenPresent: Set<string>,
    seenNonNull: Set<string>,
    seenNull: Set<string>,
  ): void {
    if (value === undefined) return;
    const node = getOrCreateSchemaNode(nodes, path);
    const valueType = getJsType(value);
    node.types.add(valueType);

    if (!seenPresent.has(path)) {
      seenPresent.add(path);
      node.present++;
    }
    if (value === null) {
      if (!seenNull.has(path)) {
        seenNull.add(path);
        node.nullCount++;
      }
      return;
    }
    if (!seenNonNull.has(path)) {
      seenNonNull.add(path);
      node.nonNull++;
    }

    if (depth >= MAX_SCHEMA_DEPTH) return;

    if (Array.isArray(value)) {
      const elementPath = `${path}[]`;
      for (const element of value) {
        visitValue(elementPath, element, depth + 1, seenPresent, seenNonNull, seenNull);
      }
      return;
    }

    if (isRecord(value)) {
      for (const [rawKey, childValue] of Object.entries(value)) {
        if (childValue === undefined) continue;
        const safeKey = sanitizeSchemaKey(rawKey);
        const childPath = path === '' ? safeKey : `${path}.${safeKey}`;
        visitValue(childPath, childValue, depth + 1, seenPresent, seenNonNull, seenNull);
      }
    }
  }

  for (const record of records) {
    const seenPresent = new Set<string>();
    const seenNonNull = new Set<string>();
    const seenNull = new Set<string>();

    for (const [rawKey, value] of Object.entries(record)) {
      if (value === undefined) continue;
      const safeKey = sanitizeSchemaKey(rawKey);
      visitValue(safeKey, value, 1, seenPresent, seenNonNull, seenNull);
    }
  }

  return [...nodes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, node]) => ({
      path,
      types: [...node.types].sort(),
      present: node.present,
      nonNull: node.nonNull,
      nullCount: node.nullCount,
      totalRecords,
    }));
}

function extractRecordsFromUnknownPayload(payload: unknown): Record<string, unknown>[] {
  if (payload === null || payload === undefined) return [];
  if (Array.isArray(payload)) {
    return payload.filter((entry): entry is Record<string, unknown> => isRecord(entry));
  }
  if (isRecord(payload)) {
    if (Array.isArray(payload.results)) {
      const resultRecords = payload.results.filter((entry): entry is Record<string, unknown> =>
        isRecord(entry),
      );
      if (resultRecords.length > 0) return resultRecords;
    }
    return [payload];
  }
  return [];
}

function classifyAllowlistedEnum(value: unknown, allowlist: ReadonlySet<string>): string {
  if (value === null || value === undefined) return 'MISSING';
  if (typeof value !== 'string') return 'NON_STRING';
  const trimmed = value.trim();
  if (trimmed === '') return 'MISSING';
  return allowlist.has(trimmed) ? trimmed : 'OTHER';
}

function classifyDateFormat(value: unknown): DateFormatBucket {
  if (value === null || value === undefined) return 'MISSING';
  if (typeof value !== 'string') return 'NON_STRING';
  const trimmed = value.trim();
  if (trimmed === '') return 'MISSING';
  if (ISO_DATETIME_RE.test(trimmed)) return 'ISO_DATETIME';
  if (YYYY_MM_DD_RE.test(trimmed)) return 'YYYY_MM_DD';
  return 'OTHER';
}

function emptyDateFormatCounts(): Record<DateFormatBucket, number> {
  return {
    ISO_DATETIME: 0,
    YYYY_MM_DD: 0,
    OTHER: 0,
    MISSING: 0,
    NON_STRING: 0,
  };
}

function incrementCount(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

function sortRecordCounts(counts: Record<string, number>): Record<string, number> {
  const sorted: Record<string, number> = {};
  for (const key of Object.keys(counts).sort()) {
    sorted[key] = counts[key]!;
  }
  return sorted;
}

interface MutableSignCounts {
  positive: number;
  negative: number;
  zero: number;
  non_numeric: number;
  total: number;
}

function createMutableSignCounts(): MutableSignCounts {
  return { positive: 0, negative: 0, zero: 0, non_numeric: 0, total: 0 };
}

function recordSign(target: MutableSignCounts, rawAmount: unknown): void {
  target.total++;
  if (typeof rawAmount === 'number' && Number.isFinite(rawAmount)) {
    if (rawAmount > 0) target.positive++;
    else if (rawAmount < 0) target.negative++;
    else target.zero++;
  } else {
    target.non_numeric++;
  }
}

function measureKeyFieldPresence(
  records: readonly Record<string, unknown>[],
  fieldNames: readonly string[],
): Record<string, FieldPresenceStat> {
  const stats: Record<string, FieldPresenceStat> = {};
  const total = records.length;

  for (const field of fieldNames) {
    let present = 0;
    let nonNull = 0;
    for (const record of records) {
      if (Object.prototype.hasOwnProperty.call(record, field) && record[field] !== undefined) {
        present++;
        if (record[field] !== null) nonNull++;
      }
    }
    stats[field] = { present, nonNull, total };
  }

  return stats;
}

function summarizeEndpoints(records: readonly EndpointCallRecord[]): EndpointSummary[] {
  const map = new Map<
    string,
    {
      method: 'GET' | 'POST';
      template: string;
      totalCalls: number;
      okCalls: number;
      notFoundCalls: number;
    }
  >();

  for (const rec of records) {
    const safeTemplate = ALLOWED_ENDPOINT_TEMPLATES.has(rec.template)
      ? rec.template
      : 'OTHER_ENDPOINT';
    const key = `${rec.method} ${safeTemplate}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        method: rec.method,
        template: safeTemplate,
        totalCalls: 0,
        okCalls: 0,
        notFoundCalls: 0,
      };
      map.set(key, entry);
    }
    entry.totalCalls++;
    if (rec.outcome === 'ok') entry.okCalls++;
    else entry.notFoundCalls++;
  }

  return [...map.values()].sort((a, b) => a.template.localeCompare(b.template));
}

export function generateStructureReport(
  raw: ProbeRawData,
  options: GenerateStructureReportOptions = {},
): StructureReport {
  const generatedAt = options.generatedAt ?? raw.collectedAt;

  const itemRecords: Record<string, unknown>[] = [];
  const itemResourceRecords: Record<string, unknown>[] = [];
  const accountRecords: Record<string, unknown>[] = [];
  const transactionRecords: Record<string, unknown>[] = [];
  const billRecords: Record<string, unknown>[] = [];
  const investmentRecords: Record<string, unknown>[] = [];

  // Acumuladores de itens
  const itemByStatus: Record<string, number> = {};
  const itemByExecutionStatus: Record<string, number> = {};
  const itemByConnectorType: Record<string, number> = {};
  const itemProducts: Record<string, number> = {};
  const itemConsentExpiresAtFormats = emptyDateFormatCounts();
  let resourcesEndpointAvailableCount = 0;

  // Acumuladores de contas
  const accountByType: Record<string, number> = {};
  const accountBySubtype: Record<string, number> = {};
  const accountByCurrencyCode: Record<string, number> = {};

  // Acumuladores de transações
  const signsOverall = createMutableSignCounts();
  const signsByTransactionType = new Map<string, MutableSignCounts>();
  const signsByAccount = new Map<
    string,
    { overall: MutableSignCounts; byTransactionType: Map<string, MutableSignCounts> }
  >();
  const txByStatus: Record<string, number> = {};
  const txByStatusAndAccount = new Map<string, Record<string, number>>();
  const txDateFormats = emptyDateFormatCounts();
  const txCreatedAtFormats = emptyDateFormatCounts();

  // Acumuladores de faturas
  let creditAccountsQueried = 0;
  let creditAccountsWithBillsEndpoint = 0;
  const billDueDateFormats = emptyDateFormatCounts();
  const billPeriodStartFormats = emptyDateFormatCounts();
  const billPeriodEndFormats = emptyDateFormatCounts();

  // Acumuladores de investimentos
  let itemsWithInvestmentsEndpoint = 0;
  const invByType: Record<string, number> = {};
  const invBySubtype: Record<string, number> = {};
  const invByCurrencyCode: Record<string, number> = {};
  const invByStatus: Record<string, number> = {};

  for (const itemBundle of raw.items) {
    const item = itemBundle.item;
    itemRecords.push(item);

    incrementCount(itemByStatus, classifyAllowlistedEnum(item.status, ITEM_STATUS_ALLOWLIST));
    incrementCount(
      itemByExecutionStatus,
      classifyAllowlistedEnum(item.executionStatus, ITEM_EXECUTION_STATUS_ALLOWLIST),
    );

    const connectorType = isRecord(item.connector) ? item.connector.type : undefined;
    incrementCount(
      itemByConnectorType,
      classifyAllowlistedEnum(connectorType, CONNECTOR_TYPE_ALLOWLIST),
    );

    if (Array.isArray(item.products)) {
      for (const product of item.products) {
        incrementCount(itemProducts, classifyAllowlistedEnum(product, PRODUCT_ALLOWLIST));
      }
    }

    itemConsentExpiresAtFormats[classifyDateFormat(item.consentExpiresAt)]++;

    if (itemBundle.resources.available) {
      resourcesEndpointAvailableCount++;
      itemResourceRecords.push(...extractRecordsFromUnknownPayload(itemBundle.resources.payload));
    }

    for (const accBundle of itemBundle.accounts) {
      const account = accBundle.account;
      accountRecords.push(account);

      const accType = classifyAllowlistedEnum(account.type, ACCOUNT_TYPE_ALLOWLIST);
      const accSubtype = classifyAllowlistedEnum(account.subtype, ACCOUNT_SUBTYPE_ALLOWLIST);
      const accCurrency = classifyAllowlistedEnum(account.currencyCode, CURRENCY_CODE_ALLOWLIST);
      const accountGroupKey = `${accType}/${accSubtype}`;

      incrementCount(accountByType, accType);
      incrementCount(accountBySubtype, accSubtype);
      incrementCount(accountByCurrencyCode, accCurrency);

      for (const tx of accBundle.transactions) {
        transactionRecords.push(tx);

        const txType = classifyAllowlistedEnum(tx.type, TRANSACTION_TYPE_ALLOWLIST);
        const txStatus = classifyAllowlistedEnum(tx.status, TRANSACTION_STATUS_ALLOWLIST);

        recordSign(signsOverall, tx.amount);

        let globalTxTypeSigns = signsByTransactionType.get(txType);
        if (!globalTxTypeSigns) {
          globalTxTypeSigns = createMutableSignCounts();
          signsByTransactionType.set(txType, globalTxTypeSigns);
        }
        recordSign(globalTxTypeSigns, tx.amount);

        let accSignBucket = signsByAccount.get(accountGroupKey);
        if (!accSignBucket) {
          accSignBucket = {
            overall: createMutableSignCounts(),
            byTransactionType: new Map<string, MutableSignCounts>(),
          };
          signsByAccount.set(accountGroupKey, accSignBucket);
        }
        recordSign(accSignBucket.overall, tx.amount);

        let accTxTypeSigns = accSignBucket.byTransactionType.get(txType);
        if (!accTxTypeSigns) {
          accTxTypeSigns = createMutableSignCounts();
          accSignBucket.byTransactionType.set(txType, accTxTypeSigns);
        }
        recordSign(accTxTypeSigns, tx.amount);

        incrementCount(txByStatus, txStatus);

        let accStatusCounts = txByStatusAndAccount.get(accountGroupKey);
        if (!accStatusCounts) {
          accStatusCounts = {};
          txByStatusAndAccount.set(accountGroupKey, accStatusCounts);
        }
        incrementCount(accStatusCounts, txStatus);

        txDateFormats[classifyDateFormat(tx.date)]++;
        txCreatedAtFormats[classifyDateFormat(tx.createdAt)]++;
      }

      if (accBundle.bills.queried) {
        creditAccountsQueried++;
        if (accBundle.bills.available) {
          creditAccountsWithBillsEndpoint++;
        }
        for (const bill of accBundle.bills.results) {
          billRecords.push(bill);
          billDueDateFormats[classifyDateFormat(bill.dueDate)]++;
          billPeriodStartFormats[classifyDateFormat(bill.periodStart)]++;
          billPeriodEndFormats[classifyDateFormat(bill.periodEnd)]++;
        }
      }
    }

    if (itemBundle.investments.available) {
      itemsWithInvestmentsEndpoint++;
      for (const inv of itemBundle.investments.results) {
        investmentRecords.push(inv);
        incrementCount(invByType, classifyAllowlistedEnum(inv.type, INVESTMENT_TYPE_ALLOWLIST));
        incrementCount(
          invBySubtype,
          classifyAllowlistedEnum(inv.subtype, INVESTMENT_SUBTYPE_ALLOWLIST),
        );
        incrementCount(
          invByCurrencyCode,
          classifyAllowlistedEnum(inv.currencyCode, CURRENCY_CODE_ALLOWLIST),
        );
        incrementCount(
          invByStatus,
          classifyAllowlistedEnum(inv.status, INVESTMENT_STATUS_ALLOWLIST),
        );
      }
    }
  }

  const sortedSignsByTransactionType: Record<string, SignCounts> = {};
  for (const key of [...signsByTransactionType.keys()].sort()) {
    sortedSignsByTransactionType[key] = signsByTransactionType.get(key)!;
  }

  const sortedSignsByAccount: Record<
    string,
    { overall: SignCounts; byTransactionType: Record<string, SignCounts> }
  > = {};
  for (const accKey of [...signsByAccount.keys()].sort()) {
    const bucket = signsByAccount.get(accKey)!;
    const nestedByType: Record<string, SignCounts> = {};
    for (const txTypeKey of [...bucket.byTransactionType.keys()].sort()) {
      nestedByType[txTypeKey] = bucket.byTransactionType.get(txTypeKey)!;
    }
    sortedSignsByAccount[accKey] = {
      overall: bucket.overall,
      byTransactionType: nestedByType,
    };
  }

  const sortedTxByStatusAndAccount: Record<string, Record<string, number>> = {};
  for (const accKey of [...txByStatusAndAccount.keys()].sort()) {
    sortedTxByStatusAndAccount[accKey] = sortRecordCounts(txByStatusAndAccount.get(accKey)!);
  }

  return {
    schemaVersion: '1.0',
    generatedAt,
    counts: {
      items: itemRecords.length,
      accounts: accountRecords.length,
      transactions: transactionRecords.length,
      bills: billRecords.length,
      investments: investmentRecords.length,
    },
    endpointsConsulted: summarizeEndpoints(raw.endpoints),
    schemas: {
      item: collectSchemaFromRecords(itemRecords),
      itemResources: collectSchemaFromRecords(itemResourceRecords),
      accounts: collectSchemaFromRecords(accountRecords),
      transactions: collectSchemaFromRecords(transactionRecords),
      bills: collectSchemaFromRecords(billRecords),
      investments: collectSchemaFromRecords(investmentRecords),
    },
    items: {
      total: itemRecords.length,
      byStatus: sortRecordCounts(itemByStatus),
      byExecutionStatus: sortRecordCounts(itemByExecutionStatus),
      byConnectorType: sortRecordCounts(itemByConnectorType),
      products: sortRecordCounts(itemProducts),
      consentExpiresAtFormats: itemConsentExpiresAtFormats,
      keyFieldPresence: measureKeyFieldPresence(itemRecords, [
        'statusDetail',
        'consentExpiresAt',
        'lastUpdatedAt',
        'nextAutoSyncAt',
        'consecutiveFailedLoginAttempts',
        'connector',
        'products',
      ]),
      resourcesEndpointAvailableCount,
    },
    accounts: {
      total: accountRecords.length,
      byType: sortRecordCounts(accountByType),
      bySubtype: sortRecordCounts(accountBySubtype),
      byCurrencyCode: sortRecordCounts(accountByCurrencyCode),
      keyFieldPresence: measureKeyFieldPresence(accountRecords, [
        'bankData',
        'creditData',
        'balance',
        'number',
        'taxNumber',
        'owner',
        'marketingName',
      ]),
    },
    transactions: {
      total: transactionRecords.length,
      signsOverall,
      signsByTransactionType: sortedSignsByTransactionType,
      signsByAccount: sortedSignsByAccount,
      byStatus: sortRecordCounts(txByStatus),
      byStatusAndAccount: sortedTxByStatusAndAccount,
      dateFormats: {
        date: txDateFormats,
        createdAt: txCreatedAtFormats,
      },
      keyFieldPresence: measureKeyFieldPresence(transactionRecords, [
        'creditCardMetadata',
        'paymentData',
        'balance',
        'providerId',
        'category',
        'categoryId',
        'operationType',
        'amountInAccountCurrency',
        'currencyCode',
      ]),
    },
    bills: {
      total: billRecords.length,
      creditAccountsQueried,
      creditAccountsWithBillsEndpoint,
      dateFormats: {
        dueDate: billDueDateFormats,
        periodStart: billPeriodStartFormats,
        periodEnd: billPeriodEndFormats,
      },
      keyFieldPresence: measureKeyFieldPresence(billRecords, [
        'totalAmount',
        'minimumPaymentAmount',
        'financeCharges',
        'allowsInstallments',
      ]),
    },
    investments: {
      total: investmentRecords.length,
      itemsWithInvestmentsEndpoint,
      byType: sortRecordCounts(invByType),
      bySubtype: sortRecordCounts(invBySubtype),
      byCurrencyCode: sortRecordCounts(invByCurrencyCode),
      byStatus: sortRecordCounts(invByStatus),
      keyFieldPresence: measureKeyFieldPresence(investmentRecords, [
        'balance',
        'amount',
        'value',
        'quantity',
        'dueDate',
        'issuer',
        'code',
        'isin',
      ]),
    },
    verificationChecklist: SPEC_VERIFICATION_CHECKLIST,
  };
}

function formatKeyValueTable(
  headerKey: string,
  counts: Readonly<Record<string, number>>,
): string[] {
  const entries = Object.entries(counts);
  if (entries.length === 0) return ['_Nenhum registro observado._'];
  const lines = [`| ${headerKey} | Contagem |`, '| --- | ---: |'];
  for (const [key, value] of entries) {
    lines.push(`| \`${key}\` | ${value} |`);
  }
  return lines;
}

function formatPresenceTable(presence: Readonly<Record<string, FieldPresenceStat>>): string[] {
  const entries = Object.entries(presence);
  if (entries.length === 0) return ['_Nenhum campo avaliado._'];
  const lines = ['| Campo | Presente | Não nulo | Total |', '| --- | ---: | ---: | ---: |'];
  for (const [field, stat] of entries) {
    lines.push(`| \`${field}\` | ${stat.present} | ${stat.nonNull} | ${stat.total} |`);
  }
  return lines;
}

function formatSchemaTable(entries: readonly FieldSchemaEntry[]): string[] {
  if (entries.length === 0) return ['_Nenhum registro coletado para este recurso._'];
  const lines = [
    '| Caminho do campo | Tipos observados | Presente | Não nulo | Nulo | Total |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
  ];
  for (const entry of entries) {
    lines.push(
      `| \`${entry.path}\` | ${entry.types.map((t) => `\`${t}\``).join(', ')} | ${entry.present} | ${entry.nonNull} | ${entry.nullCount} | ${entry.totalRecords} |`,
    );
  }
  return lines;
}

export function formatStructureReportMarkdown(report: StructureReport): string {
  const lines: string[] = [
    '# Relatório de estrutura — Sondagem Pluggy (MeuPluggy)',
    '',
    '> **Privacidade:** este relatório contém **somente estrutura** (nomes de campos, tipos observados, contagens de enums permitidos, contagens de sinais e padrões de formato de data). Não contém valores monetários, descrições, nomes de estabelecimentos, titulares, CPF/CNPJ, números de conta/cartão, IDs, e-mails, datas reais nem credenciais.',
    '',
    '## 1. Metadados e resumo',
    '',
    `- **Versão do esquema do relatório:** \`${report.schemaVersion}\``,
    `- **Gerado em:** \`${report.generatedAt}\``,
    `- **Itens:** ${report.counts.items}`,
    `- **Contas:** ${report.counts.accounts}`,
    `- **Transações (/v2/transactions):** ${report.counts.transactions}`,
    `- **Faturas (/bills):** ${report.counts.bills}`,
    `- **Investimentos (/investments):** ${report.counts.investments}`,
    '',
    '## 2. Endpoints consultados',
    '',
  ];

  if (report.endpointsConsulted.length === 0) {
    lines.push('_Nenhum endpoint consultado._');
  } else {
    lines.push('| Método | Template de endpoint | Total | OK | 404 |');
    lines.push('| --- | --- | ---: | ---: | ---: |');
    for (const ep of report.endpointsConsulted) {
      lines.push(
        `| \`${ep.method}\` | \`${ep.template}\` | ${ep.totalCalls} | ${ep.okCalls} | ${ep.notFoundCalls} |`,
      );
    }
  }

  lines.push(
    '',
    '## 3. Itens (`GET /items/{itemId}`)',
    '',
    `- **Endpoint \`/items/{itemId}/resources\` disponível em:** ${report.items.resourcesEndpointAvailableCount}/${report.items.total} itens`,
    '',
    '### Status (`item.status`)',
    '',
    ...formatKeyValueTable('Status', report.items.byStatus),
    '',
    '### Status de execução (`item.executionStatus`)',
    '',
    ...formatKeyValueTable('ExecutionStatus', report.items.byExecutionStatus),
    '',
    '### Tipo do conector (`item.connector.type`)',
    '',
    ...formatKeyValueTable('Connector type', report.items.byConnectorType),
    '',
    '### Produtos declarados (`item.products[]`)',
    '',
    ...formatKeyValueTable('Produto', report.items.products),
    '',
    '### Padrão de formato em `consentExpiresAt` (sem datas reais)',
    '',
    ...formatKeyValueTable('Formato', report.items.consentExpiresAtFormats),
    '',
    '### Presença de campos-chave em itens',
    '',
    ...formatPresenceTable(report.items.keyFieldPresence),
    '',
    '## 4. Contas (`GET /accounts`)',
    '',
    '### Por tipo (`account.type`)',
    '',
    ...formatKeyValueTable('Tipo', report.accounts.byType),
    '',
    '### Por subtipo (`account.subtype`)',
    '',
    ...formatKeyValueTable('Subtipo', report.accounts.bySubtype),
    '',
    '### Por moeda (`account.currencyCode`)',
    '',
    ...formatKeyValueTable('Moeda', report.accounts.byCurrencyCode),
    '',
    '### Presença de campos-chave em contas',
    '',
    ...formatPresenceTable(report.accounts.keyFieldPresence),
    '',
    '## 5. Transações (`GET /v2/transactions`)',
    '',
    '### Contagem geral de sinais de `amount`',
    '',
    '| Positivo (`> 0`) | Negativo (`< 0`) | Zero (`0`) | Não numérico | Total |',
    '| ---: | ---: | ---: | ---: | ---: |',
    `| ${report.transactions.signsOverall.positive} | ${report.transactions.signsOverall.negative} | ${report.transactions.signsOverall.zero} | ${report.transactions.signsOverall.non_numeric} | ${report.transactions.signsOverall.total} |`,
    '',
    '### Sinais de `amount` por `accountType/accountSubtype` e `transaction.type`',
    '',
  );

  const accountGroups = Object.entries(report.transactions.signsByAccount);
  if (accountGroups.length === 0) {
    lines.push('_Nenhuma transação observada._');
  } else {
    lines.push(
      '| Conta (`type/subtype`) | `transaction.type` | Positivo | Negativo | Zero | Não numérico | Total |',
    );
    lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
    for (const [accGroup, bucket] of accountGroups) {
      lines.push(
        `| \`${accGroup}\` | *(todos)* | ${bucket.overall.positive} | ${bucket.overall.negative} | ${bucket.overall.zero} | ${bucket.overall.non_numeric} | ${bucket.overall.total} |`,
      );
      for (const [txType, counts] of Object.entries(bucket.byTransactionType)) {
        lines.push(
          `| \`${accGroup}\` | \`${txType}\` | ${counts.positive} | ${counts.negative} | ${counts.zero} | ${counts.non_numeric} | ${counts.total} |`,
        );
      }
    }
  }

  lines.push('', '### Sinais de `amount` por `transaction.type` (global)', '');

  const txTypeEntries = Object.entries(report.transactions.signsByTransactionType);
  if (txTypeEntries.length === 0) {
    lines.push('_Nenhuma transação observada._');
  } else {
    lines.push('| `transaction.type` | Positivo | Negativo | Zero | Não numérico | Total |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const [txType, counts] of txTypeEntries) {
      lines.push(
        `| \`${txType}\` | ${counts.positive} | ${counts.negative} | ${counts.zero} | ${counts.non_numeric} | ${counts.total} |`,
      );
    }
  }

  lines.push(
    '',
    '### Status (`transaction.status`)',
    '',
    ...formatKeyValueTable('Status', report.transactions.byStatus),
    '',
    '### Padrões de formato de data em `transaction.date` (sem datas reais)',
    '',
    ...formatKeyValueTable('Formato', report.transactions.dateFormats.date),
    '',
    '### Padrões de formato de data em `transaction.createdAt` (sem datas reais)',
    '',
    ...formatKeyValueTable('Formato', report.transactions.dateFormats.createdAt),
    '',
    '### Presença de campos-chave em transações',
    '',
    ...formatPresenceTable(report.transactions.keyFieldPresence),
    '',
    '## 6. Faturas de cartão (`GET /bills`) — [VERIFICAR]',
    '',
    `- **Contas \`CREDIT\` consultadas:** ${report.bills.creditAccountsQueried}`,
    `- **Contas \`CREDIT\` com \`/bills\` disponível (não 404):** ${report.bills.creditAccountsWithBillsEndpoint}`,
    `- **Total de faturas retornadas:** ${report.bills.total}`,
    '',
    '### Padrões de formato de data em `dueDate` (sem datas reais)',
    '',
    ...formatKeyValueTable('Formato', report.bills.dateFormats.dueDate),
    '',
    '### Presença de campos-chave em faturas',
    '',
    ...formatPresenceTable(report.bills.keyFieldPresence),
    '',
    '## 7. Investimentos (`GET /investments`) — [VERIFICAR]',
    '',
    `- **Itens com \`/investments\` disponível (não 404):** ${report.investments.itemsWithInvestmentsEndpoint}/${report.items.total}`,
    `- **Total de investimentos retornados:** ${report.investments.total}`,
    '',
    '### Por tipo (`investment.type`)',
    '',
    ...formatKeyValueTable('Tipo', report.investments.byType),
    '',
    '### Por subtipo (`investment.subtype`)',
    '',
    ...formatKeyValueTable('Subtipo', report.investments.bySubtype),
    '',
    '### Por moeda (`investment.currencyCode`)',
    '',
    ...formatKeyValueTable('Moeda', report.investments.byCurrencyCode),
    '',
    '### Por status (`investment.status`)',
    '',
    ...formatKeyValueTable('Status', report.investments.byStatus),
    '',
    '### Presença de campos-chave em investimentos',
    '',
    ...formatPresenceTable(report.investments.keyFieldPresence),
    '',
    '## 8. Inventário recursivo de esquema por recurso',
    '',
    '### 8.1 `item`',
    '',
    ...formatSchemaTable(report.schemas.item),
    '',
    '### 8.2 `itemResources`',
    '',
    ...formatSchemaTable(report.schemas.itemResources),
    '',
    '### 8.3 `accounts`',
    '',
    ...formatSchemaTable(report.schemas.accounts),
    '',
    '### 8.4 `transactions`',
    '',
    ...formatSchemaTable(report.schemas.transactions),
    '',
    '### 8.5 `bills`',
    '',
    ...formatSchemaTable(report.schemas.bills),
    '',
    '### 8.6 `investments`',
    '',
    ...formatSchemaTable(report.schemas.investments),
    '',
    '## 9. Checklist `[VERIFICAR]` (spec 8.5)',
    '',
    '| ID | Status | Referência | Ponto a confirmar após a sondagem real |',
    '| --- | --- | --- | --- |',
  );

  for (const item of report.verificationChecklist) {
    lines.push(`| ${item.id} | \`[${item.status}]\` | ${item.specRef} | ${item.question} |`);
  }

  lines.push('');
  return lines.join('\n');
}
