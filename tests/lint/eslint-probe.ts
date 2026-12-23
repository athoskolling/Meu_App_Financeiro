import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';

// O arquivo-sonda não existe em disco, então o project service do lint real não o
// encontraria. Desligamos só o type-check (overrideConfig vem por último); as regras
// de isolamento e camadas em config/eslint.config.mjs continuam sendo as testadas.
const eslint = new ESLint({
  cwd: fileURLToPath(new URL('../../', import.meta.url)),
  overrideConfigFile: 'config/eslint.config.mjs',
  overrideConfig: tseslint.configs.disableTypeChecked,
});

export const MENSAGEM_DOMAIN =
  'domain/ é TypeScript puro: sem I/O, framework ou banco (ver CLAUDE.md).';
export const MENSAGEM_REFLEXAO =
  "domain/ não usa reflexão (.constructor, new.target). Em classe de erro, use nome literal: this.name = 'MeuErro' (ADR-0017).";

export async function mensagensLint(codigo: string, filePath: string) {
  const [resultado] = await eslint.lintText(codigo, { filePath });
  return resultado?.messages ?? [];
}
