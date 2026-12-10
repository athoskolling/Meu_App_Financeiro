// QA do T1.0a: variações de reflexão e de import.meta no lint de domain/. Dados sintéticos.
import { describe, expect, it } from 'vitest';
import { MENSAGEM_DOMAIN, MENSAGEM_REFLEXAO, mensagensLint } from './eslint-probe';

const P = 'src/domain/__probe__.ts';

/** Classifica o resultado: 'REFLEXAO', 'DOMAIN', 'NENHUMA' ou 'FATAL'. */
async function classificar(codigo: string, filePath: string): Promise<string> {
  const msgs = await mensagensLint(codigo, filePath);
  if (msgs.some((m) => m.fatal)) return 'FATAL';
  const ref = msgs.some((m) => m.message === MENSAGEM_REFLEXAO);
  const dom = msgs.some((m) => m.message === MENSAGEM_DOMAIN);
  if (ref && dom) return 'REFLEXAO+DOMAIN';
  if (ref) return 'REFLEXAO';
  if (dom) return 'DOMAIN';
  return 'NENHUMA';
}

// [rótulo, código, filePath, classificação esperada]
const casos: [string, string, string, string][] = [
  // Variações de optional chaining e chamadas
  ['x?.constructor', 'export const c = (x as unknown as object)?.constructor;', P, 'REFLEXAO'],
  [
    'x?.constructor?.name',
    'export const c = (x as unknown as object)?.constructor?.name;',
    P,
    'REFLEXAO',
  ],
  ['x?.constructor()', 'export const c = (x as unknown as object)?.constructor();', P, 'REFLEXAO'],
  [
    'new (x.constructor)()',
    'export const c = new ((x as unknown as object).constructor)();',
    P,
    'REFLEXAO',
  ],
  // new.target em lugares diferentes
  [
    'new.target dentro de arrow em função',
    'export function F() { const g = () => new.target; return g; }',
    P,
    'REFLEXAO',
  ],
  ['new.target ?? 1', 'export function F() { return new.target ?? 1; }', P, 'REFLEXAO'],
  [
    'new.target no constructor de classe de erro',
    'export class E extends Error { constructor() { super(); this.name = new.target.name; } }',
    P,
    'REFLEXAO',
  ],
  // import.meta em variações: continua com a mensagem de I/O
  ['import.meta.env', 'export const e = import.meta.env;', P, 'DOMAIN'],
  ['import.meta?.url', 'export const e = import.meta?.url;', P, 'DOMAIN'],
  ['typeof import.meta', 'export const t = typeof import.meta;', P, 'DOMAIN'],
  // this.constructor em método estático e no topo do módulo
  [
    'this.constructor em método estático',
    'export class A { static m() { return this.constructor; } }',
    P,
    'REFLEXAO',
  ],
  [
    'this.constructor.name em método estático',
    'export class A { static m() { return this.constructor.name; } }',
    P,
    'REFLEXAO',
  ],
  ['this.constructor no topo do módulo', 'export const c = this.constructor;', P, 'REFLEXAO'],
  [
    'Object.getPrototypeOf(x).constructor',
    'export const c = Object.getPrototypeOf({}).constructor;',
    P,
    'REFLEXAO',
  ],
  // Arquivos e subpastas de domain/: a regra vale para todos
  [
    '.constructor em domain/*.test.ts',
    'export const c = (() => 0).constructor;',
    'src/domain/__probe__.test.ts',
    'REFLEXAO',
  ],
  [
    '.constructor em domain/x.js',
    'export const c = (() => 0).constructor;',
    'src/domain/x.js',
    'REFLEXAO',
  ],
  [
    'new.target em domain/x.mjs',
    'export function F() { return new.target; }',
    'src/domain/x.mjs',
    'REFLEXAO',
  ],
  // Não são reflexão: não devem dar erro de reflexão (falsos positivos)
  ['chave "constructor" em objeto', 'export const o = { constructor: 1 };', P, 'NENHUMA'],
  [
    'método constructor de classe',
    'export class A { constructor() { this.x = 1; } x = 0; }',
    P,
    'NENHUMA',
  ],
  ['constructor em interface TS', 'export interface I { constructor: number }', P, 'NENHUMA'],
  ['constructor em tipo literal', 'export type T = { constructor: string };', P, 'NENHUMA'],
  ['identificador constructorName', 'export const constructorName = "x";', P, 'NENHUMA'],
  // Casos que antes ficavam em domain-isolation.test.ts (bloco de reflexão, T1.0a)
  [
    'this.constructor.name em classe de erro (arquivo de domínio)',
    'export class E extends Error { constructor() { super(); this.name = this.constructor.name; } }',
    P,
    'REFLEXAO',
  ],
  ['.constructor por alias (const)', 'export const k = (() => 0).constructor;', P, 'REFLEXAO'],
  [
    'new.target em função (arquivo de domínio)',
    'export function F() { return new.target; }',
    P,
    'REFLEXAO',
  ],
  ['import.meta.url', 'export const u = import.meta.url;', P, 'DOMAIN'],
];

describe('QA T1.0a: classificação das mensagens do lint em domain/', () => {
  it.each(casos)('%s -> %s', async (_rotulo, codigo, filePath, esperado) => {
    expect(await classificar(codigo, filePath)).toBe(esperado);
  });
});
