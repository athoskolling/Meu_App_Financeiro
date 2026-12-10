// Persistência segura dos artefatos da sondagem Pluggy estritamente em <repoRoot>/private/ (issue #148 / A15).
// Protege contra path traversal (".."), caminhos absolutos externos e escape via symlink.

import { constants as fsConstants } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { ProbeRawData } from './pluggy-client';
import type { StructureReport } from './structure-report';

export type ProbeStorageErrorCode = 'UNSAFE_OUTPUT_DIR' | 'WRITE_FAILED';

export class ProbeStorageError extends Error {
  readonly code: ProbeStorageErrorCode;

  constructor(code: ProbeStorageErrorCode, message: string) {
    super(message);
    this.name = 'ProbeStorageError';
    this.code = code;
  }
}

export interface SaveProbeArtifactsOptions {
  readonly repoRoot: string;
  readonly outputDir?: string;
  readonly raw: ProbeRawData;
  readonly report: StructureReport;
  readonly markdown: string;
  readonly now?: () => Date;
}

export interface SavedProbeArtifacts {
  readonly outputDir: string;
  readonly rawFilePath: string;
  readonly reportJsonPath: string;
  readonly reportMarkdownPath: string;
}

export function formatProbeStamp(date: Date): string {
  const iso = date.toISOString();
  // Ex.: "2026-12-02T17:20:50.123Z" -> "20261202T172050Z"
  return iso.slice(0, 19).replace(/[-:]/g, '') + 'Z';
}

function isStrictlyInside(parentDir: string, candidatePath: string): boolean {
  const rel = path.relative(parentDir, candidatePath);
  return rel !== '' && rel !== '.' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Valida que `outputDir` resolve estritamente dentro de `<repoRoot>/private/`.
 * Rejeita segmentos `..`, bytes nulos, o próprio diretório `private/` e qualquer caminho externo.
 */
export function assertInsidePrivateDir(repoRoot: string, outputDir: string): string {
  if (
    repoRoot.trim() === '' ||
    outputDir.trim() === '' ||
    repoRoot.includes('\0') ||
    outputDir.includes('\0')
  ) {
    throw new ProbeStorageError(
      'UNSAFE_OUTPUT_DIR',
      'Caminho inválido: informe um diretório de saída válido dentro de private/.',
    );
  }

  const segments = outputDir.split(/[\\/]+/);
  if (segments.includes('..')) {
    throw new ProbeStorageError(
      'UNSAFE_OUTPUT_DIR',
      'Path traversal ("..") não é permitido no diretório de saída da sondagem.',
    );
  }

  const resolvedRepoRoot = path.resolve(repoRoot);
  const privateRoot = path.resolve(resolvedRepoRoot, 'private');
  const resolvedOutput = path.resolve(resolvedRepoRoot, outputDir);

  if (!isStrictlyInside(privateRoot, resolvedOutput)) {
    throw new ProbeStorageError(
      'UNSAFE_OUTPUT_DIR',
      'O diretório de saída da sondagem deve ficar estritamente dentro de private/.',
    );
  }

  return resolvedOutput;
}

async function statOrNull(targetPath: string): Promise<Awaited<ReturnType<typeof lstat>> | null> {
  try {
    return await lstat(targetPath);
  } catch (err) {
    if (err instanceof Error && (err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

async function ensureSafeRealOutputDir(repoRoot: string, resolvedOutput: string): Promise<string> {
  const resolvedRepoRoot = path.resolve(repoRoot);
  const realRepoRoot = await realpath(resolvedRepoRoot);
  const privateRoot = path.resolve(resolvedRepoRoot, 'private');

  const existingPrivate = await statOrNull(privateRoot);
  if (existingPrivate !== null) {
    if (existingPrivate.isSymbolicLink() || !existingPrivate.isDirectory()) {
      throw new ProbeStorageError(
        'UNSAFE_OUTPUT_DIR',
        'O diretório private/ deve ser um diretório real, não symlink ou arquivo.',
      );
    }
  } else {
    await mkdir(privateRoot, { recursive: true, mode: 0o700 });
  }

  const realPrivateRoot = await realpath(privateRoot);
  if (!isStrictlyInside(realRepoRoot, realPrivateRoot)) {
    throw new ProbeStorageError(
      'UNSAFE_OUTPUT_DIR',
      'O diretório private/ resolve fora da raiz do repositório.',
    );
  }

  // Valida cada segmento intermediário existente antes de criar o diretório final.
  const relSegments = path.relative(privateRoot, resolvedOutput).split(path.sep).filter(Boolean);
  let cursor = privateRoot;
  for (const segment of relSegments) {
    cursor = path.join(cursor, segment);
    const st = await statOrNull(cursor);
    if (st === null) break;
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new ProbeStorageError(
        'UNSAFE_OUTPUT_DIR',
        'Symlink ou arquivo não permitido no caminho de saída dentro de private/.',
      );
    }
    const realCursor = await realpath(cursor);
    if (!isStrictlyInside(realPrivateRoot, realCursor)) {
      throw new ProbeStorageError(
        'UNSAFE_OUTPUT_DIR',
        'O caminho de saída escapa do diretório private/.',
      );
    }
  }

  await mkdir(resolvedOutput, { recursive: true, mode: 0o700 });

  const realOutput = await realpath(resolvedOutput);
  if (!isStrictlyInside(realPrivateRoot, realOutput)) {
    throw new ProbeStorageError(
      'UNSAFE_OUTPUT_DIR',
      'O diretório final de saída resolve fora de private/.',
    );
  }

  return realOutput;
}

async function assertSafeTargetFile(filePath: string): Promise<void> {
  let existing: Awaited<ReturnType<typeof lstat>> | null;
  try {
    existing = await statOrNull(filePath);
  } catch {
    throw new ProbeStorageError(
      'WRITE_FAILED',
      'Falha ao inspecionar o arquivo de destino dentro de private/.',
    );
  }
  if (existing !== null && (existing.isSymbolicLink() || !existing.isFile())) {
    throw new ProbeStorageError(
      'UNSAFE_OUTPUT_DIR',
      'Arquivo de destino dentro de private/ não pode ser symlink nem arquivo especial.',
    );
  }
}

async function writeSafePrivateFile(filePath: string, content: string): Promise<void> {
  await assertSafeTargetFile(filePath);

  let fileHandle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    fileHandle = await open(
      filePath,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_TRUNC | fsConstants.O_NOFOLLOW,
      0o600,
    );
    const handleStat = await fileHandle.stat();
    if (!handleStat.isFile()) {
      throw new ProbeStorageError(
        'UNSAFE_OUTPUT_DIR',
        'Arquivo de destino dentro de private/ deve ser um arquivo regular.',
      );
    }
    await fileHandle.writeFile(content, 'utf8');
  } catch (err) {
    if (err instanceof ProbeStorageError) {
      throw err;
    }
    if (err instanceof Error && (err as NodeJS.ErrnoException).code === 'ELOOP') {
      throw new ProbeStorageError(
        'UNSAFE_OUTPUT_DIR',
        'Symlink não permitido no arquivo de destino dentro de private/.',
      );
    }
    throw new ProbeStorageError(
      'WRITE_FAILED',
      'Falha ao gravar os artefatos da sondagem dentro de private/.',
    );
  } finally {
    if (fileHandle !== undefined) {
      await fileHandle.close();
    }
  }
}

export async function saveProbeArtifacts(
  options: SaveProbeArtifactsOptions,
): Promise<SavedProbeArtifacts> {
  const stamp = formatProbeStamp((options.now ?? (() => new Date()))());
  const requestedDir =
    options.outputDir ?? path.join('private', `probe-${stamp}-${randomBytes(3).toString('hex')}`);
  const validatedDir = assertInsidePrivateDir(options.repoRoot, requestedDir);

  const safeRealDir = await ensureSafeRealOutputDir(options.repoRoot, validatedDir);

  const rawFilePath = path.join(safeRealDir, 'pluggy-probe.raw.json');
  const reportJsonPath = path.join(safeRealDir, 'structure-report.json');
  const reportMarkdownPath = path.join(safeRealDir, 'structure-report.md');

  // Valida todos os alvos antes de qualquer escrita para evitar gravação parcial caso algum seja symlink.
  await Promise.all([
    assertSafeTargetFile(rawFilePath),
    assertSafeTargetFile(reportJsonPath),
    assertSafeTargetFile(reportMarkdownPath),
  ]);

  await Promise.all([
    writeSafePrivateFile(rawFilePath, `${JSON.stringify(options.raw, null, 2)}\n`),
    writeSafePrivateFile(reportJsonPath, `${JSON.stringify(options.report, null, 2)}\n`),
    writeSafePrivateFile(reportMarkdownPath, options.markdown),
  ]);

  return {
    outputDir: safeRealDir,
    rawFilePath,
    reportJsonPath,
    reportMarkdownPath,
  };
}
