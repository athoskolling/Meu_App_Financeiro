import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Caminhos de domain/ que não são `.ts` (ADR-0017, emenda 1). `.gitkeep` é tolerado, e o
 * caminho exato `src/domain/tsconfig.json` também (ADR-0019); qualquer outro `.json` é rejeitado.
 */
function arquivosNaoTs(caminhos: string[]): string[] {
  return caminhos.filter(
    (c) => !c.endsWith('.ts') && !/(^|\/)\.gitkeep$/.test(c) && c !== 'src/domain/tsconfig.json',
  );
}

interface EntradaDir {
  caminho: string;
  isDirectory(): boolean;
}

/** Tudo o que não é diretório (arquivo, link simbólico etc.) conta como arquivo de domain/. */
function caminhosConsiderados(entradas: EntradaDir[]): string[] {
  return entradas.filter((e) => !e.isDirectory()).map((e) => e.caminho);
}

function linkPossivel(): boolean {
  const raizTmp = mkdtempSync(join(tmpdir(), 'domain-files-symlink-'));
  try {
    mkdirSync(join(raizTmp, 'probe'));
    symlinkSync(join(raizTmp, 'probe'), join(raizTmp, 'probe-link'), 'dir');
    return true;
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    if (code === 'EPERM' || code === 'EACCES') return false;
    throw err;
  } finally {
    rmSync(raizTmp, { recursive: true, force: true });
  }
}

const podeLink = linkPossivel();

describe('caminhosConsiderados', () => {
  it('inclui arquivo e link simbólico; exclui diretório', () => {
    expect(
      caminhosConsiderados([
        { caminho: 'a.ts', isDirectory: () => false },
        { caminho: 'sub', isDirectory: () => true },
        { caminho: 'l.ts', isDirectory: () => false },
      ]),
    ).toEqual(['a.ts', 'l.ts']);
  });

  it('exclui diretório mesmo com nome que lembra arquivo (src/domain/sub.mjs)', () => {
    expect(
      caminhosConsiderados([
        { caminho: 'src/domain/sub.mjs', isDirectory: () => true },
        { caminho: 'src/domain/x.ts', isDirectory: () => false },
      ]),
    ).toEqual(['src/domain/x.ts']);
  });

  it('link simbólico para .mjs entra em caminhosConsiderados e é pego por arquivosNaoTs', () => {
    const entradas: EntradaDir[] = [
      { caminho: 'src/domain/a.ts', isDirectory: () => false },
      { caminho: 'src/domain/l.mjs', isDirectory: () => false },
    ];
    const considerados = caminhosConsiderados(entradas);
    expect(considerados).toEqual(['src/domain/a.ts', 'src/domain/l.mjs']);
    expect(arquivosNaoTs(considerados)).toEqual(['src/domain/l.mjs']);
  });

  it('lista vazia devolve lista vazia', () => {
    expect(caminhosConsiderados([])).toEqual([]);
  });
});

describe('domain/ só aceita arquivos .ts', () => {
  it('aceita .gitkeep, .ts, .test.ts e .d.ts', () => {
    expect(
      arquivosNaoTs([
        'src/domain/.gitkeep',
        'src/domain/a.ts',
        'src/domain/sub/b.test.ts',
        'src/domain/c.d.ts',
      ]),
    ).toEqual([]);
  });

  it('aceita o caminho exato domain/tsconfig.json (ADR-0019)', () => {
    expect(arquivosNaoTs(['src/domain/tsconfig.json'])).toEqual([]);
  });

  it.each(['sub/tsconfig.json', 'x.json'])('continua rejeitando domain/%s', (nome) => {
    expect(arquivosNaoTs([`src/domain/${nome}`])).toEqual([`src/domain/${nome}`]);
  });

  it.each(['y.mjs', 'w.js', 'p.cjs', 'b.jsx', 'c.tsx', 'd.mts', 'e.json'])(
    'rejeita domain/%s',
    (nome) => {
      expect(arquivosNaoTs([`src/domain/${nome}`])).toEqual([`src/domain/${nome}`]);
    },
  );

  it('domain/ real só tem .ts', () => {
    const todos = caminhosConsiderados(
      readdirSync(`${RAIZ}src/domain`, { recursive: true, withFileTypes: true }).map((e) => ({
        caminho: relative(RAIZ, `${e.parentPath}/${e.name}`).replaceAll('\\', '/'),
        isDirectory: () => e.isDirectory(),
      })),
    );
    expect(arquivosNaoTs(todos)).toEqual([]);
  });
});

describe.runIf(podeLink)('link simbólico real', () => {
  it('readdirSync recursivo: link para .mjs entra; diretório fica fora', () => {
    const raiz = mkdtempSync(join(tmpdir(), 'domain-files-symlink-real-'));
    try {
      const dom = join(raiz, 'src', 'domain');
      mkdirSync(join(dom, 'sub'), { recursive: true });
      writeFileSync(join(dom, 'a.ts'), '');
      symlinkSync(join(dom, 'a.ts'), join(dom, 'l.mjs'), 'file');
      symlinkSync(join(dom, 'sub'), join(dom, 'dl'), 'dir');
      const todos = caminhosConsiderados(
        readdirSync(dom, { recursive: true, withFileTypes: true }).map((e) => ({
          caminho: relative(raiz, `${e.parentPath}/${e.name}`).replaceAll('\\', '/'),
          isDirectory: () => e.isDirectory(),
        })),
      );
      expect(todos.sort()).toEqual(['src/domain/a.ts', 'src/domain/dl', 'src/domain/l.mjs'].sort());
      expect(arquivosNaoTs(todos).sort()).toEqual(['src/domain/dl', 'src/domain/l.mjs'].sort());
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  });
});
