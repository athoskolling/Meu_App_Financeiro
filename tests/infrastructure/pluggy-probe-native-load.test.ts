import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Smoke: o CLI roda pelo Node nativo (type stripping), sem resolver de bundler.
// Credenciais fictícias e URL local inválida: nenhuma rede real é usada.
const root = path.resolve(__dirname, '../..');

function runNode(args: string[], env: Record<string, string> = {}) {
  try {
    const stdout = execFileSync(process.execPath, ['--experimental-strip-types', ...args], {
      cwd: root,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30_000,
    });
    return { code: 0, out: stdout };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
}

describe('A15: carga pelo Node nativo', () => {
  it('structure-report.ts carrega e exporta sanitizeSchemaKey', () => {
    const r = runNode([
      '--input-type=module',
      '-e',
      "import('./scripts/probe/structure-report.ts').then(m=>{console.log(m.sanitizeSchemaKey('MariaSilva'))})",
    ]);
    expect(r.out).not.toMatch(/ERR_MODULE_NOT_FOUND|ERR_UNSUPPORTED/);
    expect(r.code).toBe(0);
    expect(r.out.trim()).toBe('<dynamic_key>');
  });

  it('index.ts executa sem erro de import (falha, se houver, é de rede/config)', () => {
    const r = runNode(['scripts/probe/index.ts'], {
      PLUGGY_CLIENT_ID: 'fake-id',
      PLUGGY_CLIENT_SECRET: 'fake-secret',
      PLUGGY_ITEM_IDS: '00000000-0000-0000-0000-000000000000',
      PLUGGY_BASE_URL: 'http://127.0.0.1:1',
    });
    expect(r.out).not.toMatch(/ERR_MODULE_NOT_FOUND|ERR_UNKNOWN_FILE_EXTENSION|SyntaxError/);
  });
});
