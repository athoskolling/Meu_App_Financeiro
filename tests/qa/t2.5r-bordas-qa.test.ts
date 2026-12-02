// QA independente da T2.5r: bordas de infra e domínio nos trechos refatorados. Dados sintéticos.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cents } from '../../src/domain/money';
import {
  validateTransaction,
  type NormalizedTransaction,
} from '../../src/domain/transactions/transaction';
import { loadEnv } from '../../src/infrastructure/env';
import { createLogger, log } from '../../src/infrastructure/log';

const TX_BASE: NormalizedTransaction = {
  source: 'manual',
  accountRef: 'conta-1',
  date: '2026-10-15',
  description: 'Padaria Exemplo',
  amount: -1250 as Cents,
  currency: 'BRL',
  type: 'expense',
  status: 'posted',
};

const ENV_BASE = {
  DATABASE_URL: 'postgres://user:pass@127.0.0.1:5432/app',
  OWNER_EMAIL: 'dono@example.com',
};

describe('QA T2.5r: bordas de src/infrastructure/log.ts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('singleton log roteia info e warn para console.log e error para console.error sem JSON.parse nem vazamento', () => {
    const spyLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const spyError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    log.info('qa.info', { count: 1 });
    log.warn('qa.warn', { attempt: 2 });
    log.error('qa.err', Object.assign(new Error('segredo-nao-logar'), { code: 'E_SYNTH' }), {
      stage: 'qa',
    });

    expect(spyLog).toHaveBeenCalledTimes(2);
    expect(spyError).toHaveBeenCalledTimes(1);

    const linhaInfo = String(spyLog.mock.calls[0]?.[0] ?? '');
    const linhaWarn = String(spyLog.mock.calls[1]?.[0] ?? '');
    const linhaErro = String(spyError.mock.calls[0]?.[0] ?? '');

    expect(JSON.parse(linhaInfo)).toMatchObject({ level: 'info', event: 'qa.info', count: 1 });
    expect(JSON.parse(linhaWarn)).toMatchObject({ level: 'warn', event: 'qa.warn', attempt: 2 });
    expect(JSON.parse(linhaErro)).toMatchObject({
      level: 'error',
      event: 'qa.err',
      errorName: 'Error',
      errorCode: 'E_SYNTH',
      stage: 'qa',
    });
    expect(linhaErro).not.toContain('segredo-nao-logar');
  });

  it('error.name não-string faz fallback para Error sem lançar nem vazar dados', () => {
    const linhas: string[] = [];
    const logger = createLogger({
      now: () => '2026-10-15T12:00:00.000Z',
      write: (line) => linhas.push(line),
    });

    for (const nomeInvalido of [123, null, undefined, { segredo: 'x' }, ['x']]) {
      const err = Object.assign(new Error('segredo-mensagem'), { name: nomeInvalido });
      expect(() => logger.error('falha', err)).not.toThrow();
    }

    expect(linhas).toHaveLength(5);
    for (const linha of linhas) {
      expect(JSON.parse(linha)).toMatchObject({ level: 'error', errorName: 'Error' });
      expect(linha).not.toContain('segredo');
    }
  });

  it('chaves de protótipo em fields são descartadas por CHAVES_PERMITIDAS_SET e contabilizadas em droppedKeys', () => {
    const linhas: string[] = [];
    const logger = createLogger({
      now: () => '2026-10-15T12:00:00.000Z',
      write: (line) => linhas.push(line),
    });

    const fields = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(fields, {
      constructor: { value: 'x', enumerable: true },
      toString: { value: 'y', enumerable: true },
      hasOwnProperty: { value: 'z', enumerable: true },
      ['__proto__']: { value: 'w', enumerable: true },
      count: { value: 3, enumerable: true },
    });

    logger.info('proto.test', fields);
    const obj = JSON.parse(linhas[0]!) as Record<string, unknown>;

    expect(obj).toEqual({
      ts: '2026-10-15T12:00:00.000Z',
      level: 'info',
      event: 'proto.test',
      count: 3,
      droppedKeys: 4,
    });
  });
});

describe('QA T2.5r: bordas de chaves de protótipo em transaction.ts (Map/Set)', () => {
  const CHAVES_PROTO = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'];

  it.each(CHAVES_PROTO)(
    'chave de protótipo "%s" em type, source e status é rejeitada sem sign_mismatch',
    (chave) => {
      const rTypeNeg = validateTransaction({
        ...TX_BASE,
        type: chave as never,
        amount: -500 as Cents,
      });
      const rTypePos = validateTransaction({
        ...TX_BASE,
        type: chave as never,
        amount: 500 as Cents,
      });
      const rSource = validateTransaction({ ...TX_BASE, source: chave as never });
      const rStatus = validateTransaction({ ...TX_BASE, status: chave as never });

      expect(rTypeNeg.problems.map((p) => p.code)).toEqual(['invalid_type']);
      expect(rTypePos.problems.map((p) => p.code)).toEqual(['invalid_type']);
      expect(rSource.problems.map((p) => p.code)).toEqual(['invalid_source']);
      expect(rStatus.problems.map((p) => p.code)).toEqual(['invalid_status']);
    },
  );
});

describe('QA T2.5r: bordas de textoOpcional em src/infrastructure/env.ts', () => {
  it('trata espaços em branco como ausente nos campos opcionais e rejeita CRON_SECRET com 31 chars sem vazar valor', () => {
    const parsed = loadEnv({
      ...ENV_BASE,
      SUPABASE_ANON_KEY: '   ',
      CRON_SECRET: ' '.repeat(32),
      PLUGGY_CLIENT_ID: 'id-sintetico',
      PLUGGY_CLIENT_SECRET: 'secret-sintetico',
    });

    expect(parsed.SUPABASE_ANON_KEY).toBeUndefined();
    expect(parsed.CRON_SECRET).toBeUndefined();
    expect(parsed.PLUGGY_CLIENT_ID).toBe('id-sintetico');
    expect(parsed.PLUGGY_CLIENT_SECRET).toBe('secret-sintetico');

    const segredo31 = 's'.repeat(31);
    let msg = '';
    try {
      loadEnv({ ...ENV_BASE, CRON_SECRET: segredo31 });
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain('CRON_SECRET');
    expect(msg).not.toContain(segredo31);
  });
});
