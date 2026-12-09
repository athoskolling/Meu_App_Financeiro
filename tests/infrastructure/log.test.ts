import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger, log as logUnico, type LogLevel } from '../../src/infrastructure/log';

function novo() {
  const linhas: string[] = [];
  const niveis: LogLevel[] = [];
  const log = createLogger({
    now: () => '2026-10-15T12:00:00.000Z',
    write: (l, level) => {
      linhas.push(l);
      niveis.push(level);
    },
  });
  return { log, linhas, niveis };
}

describe('createLogger', () => {
  it('escreve a linha JSON com os campos esperados', () => {
    const { log, linhas } = novo();
    log.info('sync.start', { syncId: 's1', count: 3 });
    expect(linhas).toHaveLength(1);
    expect(JSON.parse(linhas[0]!)).toEqual({
      ts: '2026-10-15T12:00:00.000Z',
      level: 'info',
      event: 'sync.start',
      syncId: 's1',
      count: 3,
    });
  });

  it('passa o level correto para write em info, warn e error', () => {
    const { log, niveis } = novo();
    log.info('a');
    log.warn('b');
    log.error('c', new Error('x'));
    expect(niveis).toEqual(['info', 'warn', 'error']);
  });

  it('warn usa level warn', () => {
    const { log, linhas } = novo();
    log.warn('x');
    expect(JSON.parse(linhas[0]!)).toMatchObject({ level: 'warn', event: 'x' });
  });

  it('descarta chaves fora da lista e conta sem citar nomes', () => {
    const { log, linhas } = novo();
    log.info('x', { amount: -1230, description: 'Padaria', count: 1 } as never);
    const linha = linhas[0]!;
    expect(linha).not.toContain('amount');
    expect(linha).not.toContain('description');
    expect(linha).not.toContain('Padaria');
    expect(linha).not.toContain('1230');
    expect(JSON.parse(linha)).toMatchObject({ count: 1, droppedKeys: 2 });
  });

  it('descarta string com mais de 64 caracteres', () => {
    const { log, linhas } = novo();
    log.info('x', { code: 'a'.repeat(65) });
    const obj = JSON.parse(linhas[0]!) as Record<string, unknown>;
    expect(obj).not.toHaveProperty('code');
    expect(obj.droppedKeys).toBe(1);
  });

  it('aceita string de 64 caracteres, boolean e null', () => {
    const { log, linhas } = novo();
    log.info('x', { code: 'a'.repeat(64), status: null, stage: true });
    const obj = JSON.parse(linhas[0]!) as Record<string, unknown>;
    expect(obj.code).toBe('a'.repeat(64));
    expect(obj.status).toBeNull();
    expect(obj.stage).toBe(true);
    expect(obj).not.toHaveProperty('droppedKeys');
  });

  it('descarta valor de tipo não permitido (objeto)', () => {
    const { log, linhas } = novo();
    log.info('x', { count: { a: 1 } } as never);
    const obj = JSON.parse(linhas[0]!) as Record<string, unknown>;
    expect(obj).not.toHaveProperty('count');
    expect(obj.droppedKeys).toBe(1);
  });

  it('error registra só name e code do erro', () => {
    const { log, linhas } = novo();
    log.error('falhou', Object.assign(new Error('token=abc R$ 12,30'), { code: 'PLUGGY_401' }));
    const linha = linhas[0]!;
    expect(JSON.parse(linha)).toMatchObject({
      level: 'error',
      errorName: 'Error',
      errorCode: 'PLUGGY_401',
    });
    expect(linha).not.toContain('token');
    expect(linha).not.toContain('abc');
    expect(linha).not.toContain('12,30');
    expect(linha).not.toContain('stack');
  });

  it('error com valor que não é Error registra unknown e não lança', () => {
    const { log, linhas } = novo();
    expect(() => log.error('falhou', 'texto qualquer')).not.toThrow();
    const linha = linhas[0]!;
    expect(JSON.parse(linha)).toMatchObject({ errorName: 'unknown' });
    expect(linha).not.toContain('texto qualquer');
  });

  it('error aceita fields e registra o evento', () => {
    const { log, linhas } = novo();
    log.error('falhou', undefined, { count: 2 });
    expect(JSON.parse(linhas[0]!)).toMatchObject({ level: 'error', count: 2 });
  });

  it('code do erro que não é string é ignorado', () => {
    const { log, linhas } = novo();
    log.error('f', Object.assign(new Error('m'), { code: 500 }));
    expect(JSON.parse(linhas[0]!) as object).not.toHaveProperty('errorCode');
  });

  it('error.name acima de 64 caracteres ou vazio faz fallback para Error sem vazar o conteúdo', () => {
    const { log, linhas } = novo();
    const longo = Object.assign(new Error('segredo'), { name: 'E'.repeat(65) });
    const vazio = Object.assign(new Error('segredo'), { name: '' });
    const limite = Object.assign(new Error('segredo'), { name: 'N'.repeat(64) });
    log.error('falhou', longo);
    log.error('falhou', vazio);
    log.error('falhou', limite);
    expect(JSON.parse(linhas[0]!)).toMatchObject({ errorName: 'Error' });
    expect(linhas[0]).not.toContain('E'.repeat(10));
    expect(JSON.parse(linhas[1]!)).toMatchObject({ errorName: 'Error' });
    expect(JSON.parse(linhas[2]!)).toMatchObject({ errorName: 'N'.repeat(64) });
  });

  it('cada chamada escreve exatamente uma linha JSON válida', () => {
    const { log, linhas } = novo();
    log.info('a');
    log.warn('b', { count: 1 });
    log.error('c', new Error('x'));
    expect(linhas).toHaveLength(3);
    for (const l of linhas) {
      expect(l).not.toContain('\n');
      expect(() => {
        JSON.parse(l);
      }).not.toThrow();
    }
  });
});

describe('log: singleton e bordas de error.name e de fields', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('singleton roteia info e warn para console.log e error para console.error, sem vazar a mensagem do erro', () => {
    const spyLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const spyError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    logUnico.info('qa.info', { count: 1 });
    logUnico.warn('qa.warn', { attempt: 2 });
    logUnico.error('qa.err', Object.assign(new Error('segredo-nao-logar'), { code: 'E_SYNTH' }), {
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
    const { log, linhas } = novo();
    for (const nomeInvalido of [123, null, undefined, { segredo: 'x' }, ['x']]) {
      const err = Object.assign(new Error('segredo-mensagem'), { name: nomeInvalido });
      expect(() => log.error('falha', err)).not.toThrow();
    }

    expect(linhas).toHaveLength(5);
    for (const linha of linhas) {
      expect(JSON.parse(linha)).toMatchObject({ level: 'error', errorName: 'Error' });
      expect(linha).not.toContain('segredo');
    }
  });

  it('chaves de protótipo em fields são descartadas e contadas em droppedKeys', () => {
    const { log, linhas } = novo();
    const fields = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(fields, {
      constructor: { value: 'x', enumerable: true },
      toString: { value: 'y', enumerable: true },
      hasOwnProperty: { value: 'z', enumerable: true },
      ['__proto__']: { value: 'w', enumerable: true },
      count: { value: 3, enumerable: true },
    });

    log.info('proto.test', fields);
    expect(JSON.parse(linhas[0]!)).toEqual({
      ts: '2026-10-15T12:00:00.000Z',
      level: 'info',
      event: 'proto.test',
      count: 3,
      droppedKeys: 4,
    });
  });
});
