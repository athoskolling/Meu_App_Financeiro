// Fonte única das áreas das partes (ADR-0031): docs e agentes apontam para cá e não copiam as listas.
// ADR-0025 e ADR-0031: cada branch só pode mexer nos arquivos da sua área.
// Roda no CI (job "limites", .github/workflows/limites.yml) sobre a lista de arquivos do PR.
// Só lê nomes de arquivo: não executa nada do código do PR.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export type Resultado =
  { ok: true; regra: string } | { ok: false; regra: string; motivo: string; foraDaArea: string[] };

const CONTRATO = ['src/contrato/', 'src/composicao/', 'tests/contrato/'];

const AREA_A = [
  'src/domain/',
  'src/application/',
  'src/infrastructure/',
  'src/app/api/',
  'src/proxy.ts', // nome do middleware no Next 16
  'src/instrumentation.ts',
  'drizzle/',
  'config/drizzle.config.ts',
  'scripts/',
  'vercel.json',
  'infra/.env.example',
  'tests/domain/',
  'tests/application/',
  'tests/infrastructure/',
  'tests/integration/',
  'tests/fixtures/',
  'tests/lint/',
];

const API = ['src/app/api/'];

const AREA_B = ['src/app/', 'src/components/', 'public/', 'README.md', 'tests/ui/'];

const COMUM = ['tests/qa/', 'package.json', 'pnpm-lock.yaml'];

/**
 * Mudanças de estrutura aprovadas. A branch `estrutura/{slug}` só vale para os slugs desta
 * lista, cada um ligado a uma ADR aceita. Só entra slug por branch `cto/`.
 */
const ESTRUTURAS_APROVADAS: ReadonlyMap<string, string> = new Map([
  ['src-camadas', 'ADR-0029'],
  ['contrato-v1', 'ADR-0031'],
  ['contrato-v2', 'ADR-0032'],
  ['ponte-modelos', 'ADR-0036'],
  ['organizar-raiz', 'ADR-0040'],
]);

const AREAS_DE_CODIGO = [...AREA_A, ...AREA_B, ...CONTRATO, 'tests/qa/'];

const SLUG = /^[a-z0-9][a-z0-9._-]*$/;

function dentro(arquivo: string, area: readonly string[]): boolean {
  return area.some((p) => (p.endsWith('/') ? arquivo.startsWith(p) : arquivo === p));
}

function naAreaA(arquivo: string): boolean {
  return dentro(arquivo, AREA_A) || dentro(arquivo, COMUM);
}

function naAreaB(arquivo: string): boolean {
  return (!dentro(arquivo, API) && dentro(arquivo, AREA_B)) || dentro(arquivo, COMUM);
}

function porArea(
  regra: string,
  arquivos: readonly string[],
  naArea: (a: string) => boolean,
  motivo: string,
): Resultado {
  const fora = arquivos.filter((a) => !naArea(a));
  return fora.length === 0 ? { ok: true, regra } : { ok: false, regra, motivo, foraDaArea: fora };
}

export function verificarLimites(branch: string, arquivos: readonly string[]): Resultado {
  const parte = /^parte-(a|b)\/(.+)$/.exec(branch);
  if (parte) {
    const letra = parte[1] === 'a' ? 'A' : 'B';
    const id = parte[2] ?? '';
    const regra = `parte-${parte[1]}/${letra}{n}`;
    // ADR-0036: o código pode ter o sufixo do modelo (A3-gemini-4-neon); sem sufixo continua valendo.
    if (!new RegExp(`^${letra}\\d+(-[a-z0-9]+)*$`).test(id)) {
      return {
        ok: false,
        regra,
        motivo: `"${id}" não é o código de uma issue da Parte ${letra} (ex.: ${letra}7).`,
        foraDaArea: [],
      };
    }
    return letra === 'A'
      ? porArea(regra, arquivos, naAreaA, 'a branch da Parte A mexeu fora da área dela.')
      : porArea(regra, arquivos, naAreaB, 'a branch da Parte B mexeu fora da área dela.');
  }

  const integracao = /^integracao\/(.+)$/.exec(branch);
  if (integracao) {
    const regra = 'integracao/V{n}';
    if (!/^V\d+(-[a-z0-9]+)*$/.test(integracao[1] ?? '')) {
      return {
        ok: false,
        regra,
        motivo: `"${integracao[1] ?? ''}" não é o código de uma issue da integração (ex.: V1).`,
        foraDaArea: [],
      };
    }
    return porArea(
      regra,
      arquivos,
      (a) => !dentro(a, CONTRATO),
      'a integração não muda o contrato: use estrutura/{slug} com ADR.',
    );
  }

  const estrutura = /^estrutura\/(.+)$/.exec(branch);
  if (estrutura) {
    const slug = estrutura[1] ?? '';
    const adr = ESTRUTURAS_APROVADAS.get(slug);
    return adr
      ? { ok: true, regra: `estrutura/{slug} (${adr})` }
      : {
          ok: false,
          regra: 'estrutura/{slug}',
          motivo: `"${slug}" não é uma mudança de estrutura aprovada: registre a ADR e o slug em ESTRUTURAS_APROVADAS por uma branch cto/.`,
          foraDaArea: [],
        };
  }

  const processo = /^(cto|claude)\/(.+)$/.exec(branch);
  if (processo) {
    const regra = `${processo[1]}/{assunto}`;
    if (!SLUG.test(processo[2] ?? '')) {
      return { ok: false, regra, motivo: 'nome de branch inválido.', foraDaArea: [] };
    }
    const fora = arquivos.filter((a) => dentro(a, AREAS_DE_CODIGO));
    return fora.length === 0
      ? { ok: true, regra }
      : {
          ok: false,
          regra,
          motivo: 'branch de processo (cto/, claude/) não mexe em código: abra uma issue.',
          foraDaArea: fora,
        };
  }

  return {
    ok: false,
    regra: 'nenhuma',
    motivo:
      'nome de branch fora do padrão. Use parte-a/A{n}, parte-b/B{n}, integracao/V{n}, cto/{assunto} ou estrutura/{slug} (ADR-0031).',
    foraDaArea: [],
  };
}

function main(): void {
  const branch = process.env.HEAD_REF ?? '';
  const base = process.env.BASE_SHA ?? 'origin/main';
  const head = process.env.HEAD_SHA ?? 'HEAD';
  const saida = execFileSync('git', ['diff', '--name-only', '--no-renames', `${base}...${head}`], {
    encoding: 'utf8',
  });
  const arquivos = saida.split('\n').filter((l) => l.length > 0);
  const r = verificarLimites(branch, arquivos);
  if (r.ok) {
    console.log(`limites: OK (${arquivos.length} arquivos, regra ${r.regra})`);
    return;
  }
  console.error(`limites: FALHOU (regra ${r.regra}): ${r.motivo}`);
  for (const a of r.foraDaArea) console.error(`  fora da área: ${a}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
