import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Mantém o .env.example sincronizado com o que o app lê: toda variável do schema de
// src/infrastructure/env.ts e todo process.env.X de src/ precisa ter nome no .env.example,
// e o arquivo nunca pode trazer valor preenchido.

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const ENV_EXAMPLE = join(RAIZ, 'infra', '.env.example');
const ENV_TS = join(RAIZ, 'src/infrastructure/env.ts');
const SRC = join(RAIZ, 'src');

// Lidas pelo Next e pelo runtime, não configuradas pelo dono: ficam de fora do .env.example.
const DO_FRAMEWORK = new Set(['NODE_ENV', 'NEXT_RUNTIME']);

/** Nomes do `z.object({ ... })` do schema de env.ts (uma chave por linha, com 2 espaços). */
function variaveisDoSchema(codigo: string): string[] {
  const inicio = codigo.indexOf('const schema = z.object({');
  if (inicio < 0) throw new Error('schema não encontrado em env.ts');
  const fim = codigo.indexOf('\n});', inicio);
  const bloco = codigo.slice(inicio, fim);
  return [...bloco.matchAll(/^ {2}([A-Z][A-Z0-9_]*):/gm)].map((m) => m[1]!);
}

/** Todo `process.env.X` lido em arquivos .ts/.tsx dentro de src/. */
function variaveisLidasEmSrc(dir: string): string[] {
  const nomes = new Set<string>();
  for (const item of readdirSync(dir)) {
    const caminho = join(dir, item);
    if (statSync(caminho).isDirectory()) {
      for (const n of variaveisLidasEmSrc(caminho)) nomes.add(n);
    } else if (/\.tsx?$/.test(item)) {
      for (const m of readFileSync(caminho, 'utf8').matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) {
        nomes.add(m[1]!);
      }
    }
  }
  return [...nomes].filter((n) => !DO_FRAMEWORK.has(n));
}

/** Linhas `NOME=valor` do .env.example (comentários ignorados). */
function atribuicoesDoExemplo(texto: string): Map<string, string> {
  const atribuicoes = new Map<string, string>();
  for (const linha of texto.split('\n')) {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(linha.trim());
    if (m) atribuicoes.set(m[1]!, m[2]!);
  }
  return atribuicoes;
}

describe('.env.example', () => {
  const exemplo = readFileSync(ENV_EXAMPLE, 'utf8');
  const atribuicoes = atribuicoesDoExemplo(exemplo);

  it('tem nome para toda variável do schema de env.ts', () => {
    const schema = variaveisDoSchema(readFileSync(ENV_TS, 'utf8'));
    expect(schema.length).toBeGreaterThan(0);
    const faltando = schema.filter((n) => !atribuicoes.has(n));
    expect(faltando, 'variáveis do schema sem entrada no .env.example').toEqual([]);
  });

  it('tem nome para todo process.env lido em src/', () => {
    const lidas = variaveisLidasEmSrc(SRC);
    expect(lidas).toContain('FONTE_DADOS');
    const faltando = lidas.filter((n) => !atribuicoes.has(n));
    expect(faltando, 'variáveis lidas em src/ sem entrada no .env.example').toEqual([]);
  });

  it('não tem nenhum valor preenchido', () => {
    const preenchidas = [...atribuicoes].filter(([, valor]) => valor.trim() !== '').map(([n]) => n);
    expect(preenchidas, 'variáveis com valor no .env.example').toEqual([]);
  });
});
