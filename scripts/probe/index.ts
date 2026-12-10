// CLI descartável de sondagem da API Pluggy (issue #148 / A15, usado pelo dono na #149 / A16).
// Compatível com Node 24 nativo: `node --experimental-strip-types scripts/probe/index.ts`.
// Só lê process.env quando executado diretamente; nunca executa efeitos colaterais no import.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type * as PluggyClientModule from './pluggy-client';
import type * as StorageModule from './storage';
import type * as StructureReportModule from './structure-report';
import type * as LogModule from '../../src/infrastructure/log';

export interface ProbeEnvConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly itemIds: readonly string[];
  readonly baseUrl?: string;
  readonly outputDir?: string;
}

export interface RunProbeOptions {
  readonly config: ProbeEnvConfig;
  readonly repoRoot?: string;
  readonly fetchImpl?: typeof fetch;
  readonly logger?: LogModule.Logger;
  readonly now?: () => Date;
  readonly maxAccountPages?: number;
  readonly maxTransactionPages?: number;
  readonly timeoutMs?: number;
}

export interface RunProbeResult {
  readonly report: StructureReportModule.StructureReport;
  readonly markdown: string;
  readonly saved: StorageModule.SavedProbeArtifacts;
}

interface LoadedProbeModules {
  readonly pluggyClient: typeof PluggyClientModule;
  readonly structureReport: typeof StructureReportModule;
  readonly storage: typeof StorageModule;
  readonly logModule: typeof LogModule;
}

let cachedModules: Promise<LoadedProbeModules> | undefined;

function loadProbeModules(): Promise<LoadedProbeModules> {
  // Carregamento via URL explícita (.ts) para funcionar em `node --experimental-strip-types`,
  // mantendo `tsc --noEmit` (sem allowImportingTsExtensions) e Vitest 100% compatíveis.
  cachedModules ??= Promise.all([
    import(new URL('./pluggy-client.ts', import.meta.url).href) as Promise<
      typeof PluggyClientModule
    >,
    import(new URL('./structure-report.ts', import.meta.url).href) as Promise<
      typeof StructureReportModule
    >,
    import(new URL('./storage.ts', import.meta.url).href) as Promise<typeof StorageModule>,
    import(new URL('../../src/infrastructure/log.ts', import.meta.url).href) as Promise<
      typeof LogModule
    >,
  ]).then(([pluggyClient, structureReport, storage, logModule]) => ({
    pluggyClient,
    structureReport,
    storage,
    logModule,
  }));
  return cachedModules;
}

function readTrimmed(source: Record<string, string | undefined>, name: string): string | undefined {
  const raw = source[name];
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Lê e valida variáveis de ambiente da sondagem Pluggy.
 * Em caso de erro, cita apenas os NOMES das variáveis — nunca os valores.
 */
export function loadProbeEnv(source: Record<string, string | undefined>): ProbeEnvConfig {
  const missing: string[] = [];

  const clientId = readTrimmed(source, 'PLUGGY_CLIENT_ID');
  if (!clientId) missing.push('PLUGGY_CLIENT_ID');

  const clientSecret = readTrimmed(source, 'PLUGGY_CLIENT_SECRET');
  if (!clientSecret) missing.push('PLUGGY_CLIENT_SECRET');

  const rawItemIds = readTrimmed(source, 'PLUGGY_ITEM_IDS');
  const itemIds: string[] = [];
  if (rawItemIds) {
    const seen = new Set<string>();
    for (const part of rawItemIds.split(',')) {
      const trimmed = part.trim();
      if (trimmed !== '' && !seen.has(trimmed)) {
        seen.add(trimmed);
        itemIds.push(trimmed);
      }
    }
  }
  if (itemIds.length === 0) missing.push('PLUGGY_ITEM_IDS');

  if (missing.length > 0) {
    throw new Error(
      `Variáveis de ambiente ausentes ou vazias para a sondagem: ${missing.join(', ')}.`,
    );
  }

  const baseUrl = readTrimmed(source, 'PLUGGY_BASE_URL');
  const outputDir = readTrimmed(source, 'PLUGGY_PROBE_OUTPUT_DIR');

  return {
    clientId: clientId!,
    clientSecret: clientSecret!,
    itemIds,
    ...(baseUrl ? { baseUrl } : {}),
    ...(outputDir ? { outputDir } : {}),
  };
}

export function resolveDefaultRepoRoot(): string {
  return path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
}

export async function runProbe(options: RunProbeOptions): Promise<RunProbeResult> {
  const { pluggyClient, structureReport, storage, logModule } = await loadProbeModules();
  const logger = options.logger ?? logModule.log;
  const now = options.now ?? (() => new Date());
  const repoRoot = options.repoRoot ?? resolveDefaultRepoRoot();
  const startedAtMs = Date.now();

  if (options.config.outputDir) {
    storage.assertInsidePrivateDir(repoRoot, options.config.outputDir);
  }

  logger.info('probe.start', {
    source: 'pluggy',
    stage: 'collect',
    count: options.config.itemIds.length,
  });

  try {
    const client = pluggyClient.createPluggyProbeClient({
      clientId: options.config.clientId,
      clientSecret: options.config.clientSecret,
      ...(options.config.baseUrl ? { baseUrl: options.config.baseUrl } : {}),
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.maxAccountPages !== undefined
        ? { maxAccountPages: options.maxAccountPages }
        : {}),
      ...(options.maxTransactionPages !== undefined
        ? { maxTransactionPages: options.maxTransactionPages }
        : {}),
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      now: () => now().toISOString(),
    });

    const raw = await client.collect(options.config.itemIds);
    const report = structureReport.generateStructureReport(raw, {
      generatedAt: now().toISOString(),
    });
    const markdown = structureReport.formatStructureReportMarkdown(report);
    const saved = await storage.saveProbeArtifacts({
      repoRoot,
      ...(options.config.outputDir ? { outputDir: options.config.outputDir } : {}),
      raw,
      report,
      markdown,
      now,
    });

    logger.info('probe.done', {
      source: 'pluggy',
      stage: 'saved',
      count: report.counts.transactions,
      durationMs: Date.now() - startedAtMs,
      status: 'ok',
    });

    return { report, markdown, saved };
  } catch (err) {
    logger.error('probe.error', err, {
      source: 'pluggy',
      durationMs: Date.now() - startedAtMs,
      status: 'error',
    });
    throw err;
  }
}

async function main(): Promise<void> {
  const repoRoot = resolveDefaultRepoRoot();
  const config = loadProbeEnv(process.env);
  const { saved } = await runProbe({ config, repoRoot });
  const relDir = path.relative(repoRoot, saved.outputDir);
  const relReportMd = path.relative(repoRoot, saved.reportMarkdownPath);
  console.log(`Sondagem concluída. Artefatos gravados em: ${relDir}`);
  console.log(
    `Revise ${relReportMd} antes de publicar (nunca versione pluggy-probe.raw.json nem private/).`,
  );
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  main().catch((err: unknown) => {
    const rawCode: unknown = err instanceof Error ? (err as { code?: unknown }).code : undefined;
    const code = typeof rawCode === 'string' ? rawCode : undefined;
    const message = err instanceof Error ? err.message : 'Erro inesperado na sondagem.';
    console.error(code ? `[${code}] ${message}` : message);
    process.exitCode = 1;
  });
}
