// QA independente, rodada 5 — A15 (#148): sondagem Pluggy (scripts/probe/).
// Verifica os três achados da rodada 4 (commit d93b15f):
//   1. prazo timeoutMs cobre a leitura do corpo, sem vazar a mensagem original e sem timer pendurado;
//   2. pasta padrão private/probe-<carimbo>-<6 hex>, outputDir explícito sem sufixo, permissões 0700/0600;
//   3. item V14 [VERIFICAR] no relatório publicável.
// Todos os dados são SINTÉTICOS. Nenhum teste toca a rede: fetch é injetado.
// Artefatos vão para um diretório temporário de os.tmpdir() (repoRoot temporário), apagado no afterAll.
// Nunca lê .env nem private/ do repositório.
import { mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PluggyProbeError, createPluggyProbeClient } from '../../scripts/probe/pluggy-client';
import type { ProbeRawData } from '../../scripts/probe/pluggy-client';
import { saveProbeArtifacts } from '../../scripts/probe/storage';
import {
  KNOWN_PLUGGY_KEYS,
  formatStructureReportMarkdown,
  generateStructureReport,
  sanitizeSchemaKey,
} from '../../scripts/probe/structure-report';

const SENTINEL = 'SENTINELA_QA_R5_0001';
const SENTINEL_URL = 'https://api.pluggy.ai/items/itemSentinel-r5-0001';
const isPosix = process.platform !== 'win32';

const createdDirs: string[] = [];

afterAll(() => {
  for (const dir of createdDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function tmpRepo(label: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), `qa-a15-r5-${label}-`));
  createdDirs.push(dir);
  return dir;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// Transforma uma resposta síncrona fabricada no fetch assíncrono que o cliente espera.
function respond(factory: () => Response): typeof fetch {
  return () => Promise.resolve(factory());
}

function clientWith(fetchImpl: typeof fetch, timeoutMs?: number) {
  return createPluggyProbeClient({
    clientId: 'fake-client-qa',
    clientSecret: 'fake-secret-qa',
    fetchImpl,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
}

async function errorOf(promise: Promise<unknown>): Promise<PluggyProbeError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PluggyProbeError) {
      return error;
    }
    throw error;
  }
  throw new Error('esperava PluggyProbeError, mas a chamada resolveu');
}

function hangingBody(): ReadableStream<Uint8Array> {
  // Corpo que nunca termina e nunca falha: só o prazo pode encerrar a leitura.
  return new ReadableStream<Uint8Array>({
    start() {
      /* nunca fecha */
    },
  });
}

// Gerador pseudoaleatório determinístico (LCG) para o teste de propriedade ser reproduzível.
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const CODE_POINTS = ['a', 'Z', '7', '-', '_', 'ç', 'ã', '€', '日', '😀', '𝄞'] as const;

function randomApiKey(rng: () => number, targetLength: number): string {
  let out = '';
  while (out.length < targetLength) {
    out += CODE_POINTS[Math.floor(rng() * CODE_POINTS.length)];
  }
  return out;
}

function syntheticRaw(collectedAt: string): ProbeRawData {
  return { collectedAt, endpoints: [], items: [] };
}

describe('achado 1 — prazo cobre a leitura do corpo (executeFetch)', () => {
  it('resposta JSON normal devolve o apiKey', async () => {
    const client = clientWith(respond(() => jsonResponse({ apiKey: 'chave-sintetica-r5' })));
    await expect(client.authenticate()).resolves.toBe('chave-sintetica-r5');
  });

  it('fetch que nunca resolve é encerrado pelo prazo com NETWORK_ERROR, sem a mensagem original', async () => {
    const client = clientWith(() => new Promise<Response>(() => undefined), 50);
    const started = Date.now();
    const error = await errorOf(client.authenticate());
    expect(Date.now() - started).toBeLessThan(2000);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.endpointTemplate).toBe('POST /auth');
    expect(error.message).not.toContain(SENTINEL_URL);
  });

  it('corpo que nunca termina é encerrado pelo prazo com NETWORK_ERROR (regressão do achado 1)', async () => {
    const client = clientWith(
      respond(() => new Response(hangingBody(), { status: 200 })),
      50,
    );
    const started = Date.now();
    const error = await errorOf(client.authenticate());
    expect(Date.now() - started).toBeLessThan(2000);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toBe('Falha de rede ao consultar POST /auth.');
  });

  it('erro de rede com mensagem sensível não é repassado', async () => {
    const fetchImpl = (): Promise<Response> =>
      Promise.reject(new Error(`falha apontando para ${SENTINEL_URL} ${SENTINEL}`));
    const error = await errorOf(clientWith(fetchImpl, 1000).authenticate());
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).not.toContain(SENTINEL);
    expect(error.message).not.toContain('itemSentinel');
  });

  it('erro ao ler o corpo com mensagem sensível vira NETWORK_ERROR sem vazar a mensagem', async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error(`corpo quebrou com ${SENTINEL}`));
      },
    });
    const error = await errorOf(
      clientWith(
        respond(() => new Response(body, { status: 200 })),
        1000,
      ).authenticate(),
    );
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).not.toContain(SENTINEL);
  });

  it('corpo vazio com 200 continua AUTH_FAILED (não vira NETWORK_ERROR)', async () => {
    const error = await errorOf(
      clientWith(respond(() => new Response(null, { status: 200 }))).authenticate(),
    );
    expect(error.code).toBe('AUTH_FAILED');
    expect(error.httpStatus).toBe(200);
  });

  it('corpo não-JSON com 200 continua AUTH_FAILED', async () => {
    const error = await errorOf(
      clientWith(
        respond(() => new Response('<html>pagina de erro sintetica</html>', { status: 200 })),
      ).authenticate(),
    );
    expect(error.code).toBe('AUTH_FAILED');
    expect(error.message).toContain('Resposta JSON inválida');
  });

  it('204 sem conteúdo não quebra a reconstrução da resposta e cai em AUTH_FAILED tipado', async () => {
    const error = await errorOf(
      clientWith(respond(() => new Response(null, { status: 204 }))).authenticate(),
    );
    expect(error.code).toBe('AUTH_FAILED');
  });

  it('401 continua AUTH_FAILED com o status preservado', async () => {
    const error = await errorOf(
      clientWith(respond(() => jsonResponse({ message: 'nao autorizado' }, 401))).authenticate(),
    );
    expect(error.code).toBe('AUTH_FAILED');
    expect(error.httpStatus).toBe(401);
  });

  it('redirecionamento 3xx continua HTTP_ERROR e não segue o destino', async () => {
    const fetchImpl = respond(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://outro.exemplo.invalido/' },
        }),
    );
    const error = await errorOf(clientWith(fetchImpl).authenticate());
    expect(error.code).toBe('HTTP_ERROR');
    expect(error.httpStatus).toBe(302);
    expect(error.message).toContain('Redirecionamento HTTP 302');
    expect(error.message).not.toContain('outro.exemplo.invalido');
  });

  it('corpos grandes com UTF-8 multibyte são preservados (propriedade, 40 casos)', async () => {
    const rng = makeRng(20261209);
    for (let i = 0; i < 40; i++) {
      const target = i < 4 ? 200_000 + i * 37_000 : 1 + Math.floor(rng() * 3000);
      const apiKey = randomApiKey(rng, target);
      const client = clientWith(respond(() => jsonResponse({ apiKey })));
      await expect(client.authenticate(), `caso ${i}, tamanho ${target}`).resolves.toBe(apiKey);
    }
  });

  it('chamadas repetidas e concorrentes não compartilham estado nem prazo', async () => {
    let calls = 0;
    const fetchImpl = respond(() => {
      calls += 1;
      return jsonResponse({ apiKey: `chave-${calls}` });
    });
    const client = clientWith(fetchImpl, 5000);
    const results = await Promise.all([
      client.authenticate(),
      client.authenticate(),
      client.authenticate(),
    ]);
    expect(new Set(results).size).toBe(3);
    await expect(client.authenticate()).resolves.toMatch(/^chave-\d+$/);
  });

  it('todo timer criado pelo prazo é limpo (sem handle pendurado) após sucesso e após erro', async () => {
    // Marca único para isolar os timers do cliente dos timers internos do Vitest.
    const MARK_MS = 123_457;
    const originalSet = globalThis.setTimeout;
    const originalClear = globalThis.clearTimeout;
    const created: unknown[] = [];
    const cleared = new Set<unknown>();
    globalThis.setTimeout = ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
      const handle = originalSet(handler as () => void, ms, ...args);
      if (ms === MARK_MS) {
        created.push(handle);
      }
      return handle;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((handle: ReturnType<typeof setTimeout>) => {
      cleared.add(handle);
      return originalClear(handle);
    }) as typeof clearTimeout;
    try {
      await clientWith(
        respond(() => jsonResponse({ apiKey: 'chave-timer' })),
        MARK_MS,
      ).authenticate();
      await errorOf(
        clientWith(
          respond(() => jsonResponse({ message: 'x' }, 401)),
          MARK_MS,
        ).authenticate(),
      );
      await errorOf(
        clientWith(
          respond(() => new Response('nao-json', { status: 200 })),
          MARK_MS,
        ).authenticate(),
      );
    } finally {
      globalThis.setTimeout = originalSet;
      globalThis.clearTimeout = originalClear;
    }
    expect(created.length).toBeGreaterThanOrEqual(3);
    for (const handle of created) {
      expect(cleared.has(handle)).toBe(true);
    }
  });
});

describe('achado 2 — pasta padrão com sufixo aleatório e permissões', () => {
  const now = (): Date => new Date('2026-12-09T12:00:00.000Z');

  it('outputDir omitido gera private/probe-<carimbo>-<6 hex> dentro da raiz do repositório', async () => {
    const repoRoot = tmpRepo('default');
    const raw = syntheticRaw('RUN-DEFAULT');
    const report = generateStructureReport(raw, { generatedAt: 'RUN-DEFAULT' });
    const saved = await saveProbeArtifacts({
      repoRoot,
      raw,
      report,
      markdown: formatStructureReportMarkdown(report),
      now,
    });
    expect(path.basename(saved.outputDir)).toMatch(/^probe-20261209T120000Z-[0-9a-f]{6}$/);
    expect(path.dirname(saved.outputDir)).toBe(path.join(realpathSync(repoRoot), 'private'));
  });

  it('20 execuções simultâneas no mesmo carimbo ganham pastas distintas e mantêm o próprio conteúdo', async () => {
    const repoRoot = tmpRepo('paralelo');
    const runs = Array.from({ length: 20 }, (_, i) => {
      const raw = syntheticRaw(`RUN-${i}`);
      const report = generateStructureReport(raw, { generatedAt: `RUN-${i}` });
      return saveProbeArtifacts({
        repoRoot,
        raw,
        report,
        markdown: formatStructureReportMarkdown(report),
        now,
      });
    });
    const saved = await Promise.all(runs);
    expect(new Set(saved.map((s) => s.outputDir)).size).toBe(20);
    saved.forEach((s, i) => {
      expect(readFileSync(s.rawFilePath, 'utf8')).toContain(`RUN-${i}`);
    });
  });

  it('outputDir explícito fica exatamente no nome dado, sem sufixo', async () => {
    const repoRoot = tmpRepo('explicito');
    const raw = syntheticRaw('RUN-EXPLICITO');
    const report = generateStructureReport(raw, { generatedAt: 'RUN-EXPLICITO' });
    const saved = await saveProbeArtifacts({
      repoRoot,
      outputDir: path.join('private', 'probe-explicito-r5'),
      raw,
      report,
      markdown: formatStructureReportMarkdown(report),
      now,
    });
    expect(path.basename(saved.outputDir)).toBe('probe-explicito-r5');
  });

  it.runIf(isPosix)('permissões: pasta 0700, arquivos 0600 e private/ 0700 (padrão)', async () => {
    const repoRoot = tmpRepo('perm');
    const raw = syntheticRaw('RUN-PERM');
    const report = generateStructureReport(raw, { generatedAt: 'RUN-PERM' });
    const saved = await saveProbeArtifacts({
      repoRoot,
      raw,
      report,
      markdown: formatStructureReportMarkdown(report),
      now,
    });
    const mode = (p: string): number => statSync(p).mode & 0o777;
    expect(mode(path.join(repoRoot, 'private'))).toBe(0o700);
    expect(mode(saved.outputDir)).toBe(0o700);
    expect(mode(saved.rawFilePath)).toBe(0o600);
    expect(mode(saved.reportJsonPath)).toBe(0o600);
    expect(mode(saved.reportMarkdownPath)).toBe(0o600);
  });
});

describe('achado 3 — item V14 [VERIFICAR] no relatório publicável', () => {
  const raw = syntheticRaw('RUN-V14');
  const report = generateStructureReport(raw, { generatedAt: 'RUN-V14' });
  const markdown = formatStructureReportMarkdown(report);

  it('V14 existe no checklist JSON com status VERIFICAR e referência à spec 8.4', () => {
    const v14 = report.verificationChecklist.find((item) => item.id === 'V14');
    expect(v14).toBeDefined();
    expect(v14?.status).toBe('VERIFICAR');
    expect(v14?.specRef).toBe('spec 8.4');
  });

  it('IDs do checklist são únicos (sem V14 duplicado)', () => {
    const ids = report.verificationChecklist.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a linha do V14 aparece no Markdown com [VERIFICAR] e 4 colunas', () => {
    const row = markdown.split('\n').find((line) => line.startsWith('| V14 |'));
    expect(row).toBeDefined();
    expect(row).toContain('`[VERIFICAR]`');
    expect(row).toContain('| spec 8.4 |');
    expect(row).toContain('KNOWN_PLUGGY_KEYS');
    // 4 colunas => 5 barras verticais de borda (sem barra extra vinda da pergunta)
    expect((row ?? '').split('|').length - 1).toBe(5);
  });

  it('a afirmação do V14 corresponde ao comportamento: chave fora da allowlist vira <dynamic_key>', () => {
    expect(KNOWN_PLUGGY_KEYS.has('status')).toBe(true);
    expect(sanitizeSchemaKey('status')).toBe('status');
    expect(sanitizeSchemaKey('chaveInventadaSinteticaR5')).toBe('<dynamic_key>');
  });
});
