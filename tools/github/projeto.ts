// Cria e mantém o quadro "Meu Financeiro" no GitHub Projects a partir das issues do repositório.
// Uso, no computador do dono (o quadro é da conta dele, não do repositório):
//   gh auth refresh -s project      (uma vez: dá ao gh a permissão de mexer em Projects)
//   pnpm projeto                     (cria o quadro, liga ao repositório e preenche)
//   pnpm projeto -- --simular        (só mostra o que faria)
// Pode rodar de novo quando quiser: o que já existe é reaproveitado e só o que mudou é gravado.
// Só usa o `gh` já logado. Não lê .env, não grava nada no repositório.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const REPO = 'athoskolling/Meu_App_Financeiro';
export const TITULO = 'Meu Financeiro';

/** Milestones da divisão atual (ADR-0031). Issues fechadas de milestones antigos ficam de fora. */
const MILESTONES_ATUAIS = /^(Base|A[1-5]|B[1-3]|V) —/;

export const CAMPOS = {
  Parte: ['A — Motor', 'B — Telas', 'V — Integração', 'Base'],
  Equipe: ['Claude', 'Gemini', 'Dono'],
} as const;

export type NomeCampo = keyof typeof CAMPOS;

export interface Issue {
  number: number;
  url: string;
  state: 'OPEN' | 'CLOSED';
  labels: { name: string }[];
  milestone: { title: string } | null;
}

/** Quais issues entram no quadro: todas as abertas e as fechadas dos gates atuais, menos as substituídas. */
export function entraNoQuadro(issue: Issue): boolean {
  if (issue.labels.some((l) => l.name === 'substituida')) return false;
  if (issue.state === 'OPEN') return true;
  return issue.milestone !== null && MILESTONES_ATUAIS.test(issue.milestone.title);
}

/** Valor de cada campo do quadro tirado dos rótulos da issue (undefined = sem rótulo). */
export function valoresDosRotulos(issue: Issue): Record<NomeCampo, string | undefined> {
  const nomes = new Set(issue.labels.map((l) => l.name));
  const parte = nomes.has('parte:A')
    ? 'A — Motor'
    : nomes.has('parte:B')
      ? 'B — Telas'
      : nomes.has('parte:V')
        ? 'V — Integração'
        : nomes.has('parte:base')
          ? 'Base'
          : undefined;
  const equipe = nomes.has('equipe:claude')
    ? 'Claude'
    : nomes.has('equipe:gemini')
      ? 'Gemini'
      : nomes.has('equipe:dono')
        ? 'Dono'
        : undefined;
  return { Parte: parte, Equipe: equipe };
}

/** Nomes aceitos para as colunas de Status (em inglês, como o GitHub cria, ou já traduzidas). */
const STATUS_FEITO = ['Done', 'Feito', 'Concluído'];
const STATUS_A_FAZER = ['Todo', 'A fazer'];

/**
 * Status a gravar: issue fechada vai para "Feito"; aberta sem status vai para "A fazer";
 * aberta que já tem status fica como está (respeita quem moveu o cartão à mão).
 */
export function statusDesejado(
  issue: Issue,
  statusAtual: string | undefined,
  opcoes: readonly string[],
): string | undefined {
  const achar = (nomes: readonly string[]) => opcoes.find((o) => nomes.includes(o));
  if (issue.state === 'CLOSED') {
    const feito = achar(STATUS_FEITO);
    return feito !== undefined && statusAtual !== feito ? feito : undefined;
  }
  if (statusAtual) return undefined;
  return achar(STATUS_A_FAZER);
}

// ---------------------------------------------------------------------------------------------
// Daqui para baixo: chamadas ao `gh`.

interface Campo {
  id: string;
  name: string;
  options?: { id: string; name: string }[];
}

interface Item {
  id: string;
  status?: string;
  content?: { url?: string };
  [campo: string]: unknown;
}

const simular = process.argv.includes('--simular');

function gh(args: string[]): string {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const erro = e as { stderr?: string; message: string };
    const texto = erro.stderr || erro.message;
    if (/scope/i.test(texto)) {
      throw new Error(
        `o gh não tem permissão de Projects. Rode: gh auth refresh -s project\n${texto}`,
        {
          cause: e,
        },
      );
    }
    throw new Error(`gh ${args.slice(0, 2).join(' ')} falhou: ${texto}`, { cause: e });
  }
}

function ghJson<T>(args: string[]): T {
  return JSON.parse(gh([...args, '--format', 'json'])) as T;
}

function acharOuCriarProjeto(): { number: number; id: string; url: string } {
  const { projects } = ghJson<{
    projects: { number: number; id: string; url: string; title: string; closed: boolean }[];
  }>(['project', 'list', '--owner', '@me', '--limit', '100']);
  const existente = projects.find((p) => p.title === TITULO && !p.closed);
  if (existente) {
    console.log(`quadro: "${TITULO}" já existe (${existente.url})`);
    return existente;
  }
  if (simular) throw new Error(`[simular] criaria o quadro "${TITULO}"; rode sem --simular.`);
  const novo = ghJson<{ number: number; id: string; url: string }>([
    'project',
    'create',
    '--owner',
    '@me',
    '--title',
    TITULO,
  ]);
  console.log(`quadro: criado ${novo.url}`);
  return novo;
}

function ligarAoRepositorio(numero: number): void {
  if (simular) return;
  try {
    gh(['project', 'link', String(numero), '--owner', '@me', '--repo', REPO]);
    console.log(`quadro: ligado a ${REPO}`);
  } catch {
    console.log(`quadro: já estava ligado a ${REPO}`);
  }
}

function campos(numero: number): Campo[] {
  return ghJson<{ fields: Campo[] }>([
    'project',
    'field-list',
    String(numero),
    '--owner',
    '@me',
    '--limit',
    '100',
  ]).fields;
}

function garantirCampos(numero: number): Campo[] {
  const atuais = campos(numero);
  for (const nome of Object.keys(CAMPOS) as NomeCampo[]) {
    if (atuais.some((c) => c.name === nome)) continue;
    console.log(`campo: criando "${nome}" (${CAMPOS[nome].join(', ')})`);
    if (!simular) {
      gh([
        'project',
        'field-create',
        String(numero),
        '--owner',
        '@me',
        '--name',
        nome,
        '--data-type',
        'SINGLE_SELECT',
        '--single-select-options',
        CAMPOS[nome].join(','),
      ]);
    }
  }
  return simular ? atuais : campos(numero);
}

function gravar(projetoId: string, itemId: string, campo: Campo | undefined, valor: string): void {
  const opcao = campo?.options?.find((o) => o.name === valor);
  if (!campo || !opcao) return;
  if (simular) return;
  gh([
    'project',
    'item-edit',
    '--project-id',
    projetoId,
    '--id',
    itemId,
    '--field-id',
    campo.id,
    '--single-select-option-id',
    opcao.id,
  ]);
}

function main(): void {
  const projeto = acharOuCriarProjeto();
  ligarAoRepositorio(projeto.number);
  const todosOsCampos = garantirCampos(projeto.number);
  const campo = (nome: string) => todosOsCampos.find((c) => c.name === nome);
  const status = campo('Status');
  const opcoesStatus = status?.options?.map((o) => o.name) ?? [];

  const issues = JSON.parse(
    gh([
      'issue',
      'list',
      '--repo',
      REPO,
      '--state',
      'all',
      '--limit',
      '1000',
      '--json',
      'number,url,state,labels,milestone',
    ]),
  ) as Issue[];
  const escolhidas = issues.filter(entraNoQuadro).sort((a, b) => a.number - b.number);

  const { items } = ghJson<{ items: Item[] }>([
    'project',
    'item-list',
    String(projeto.number),
    '--owner',
    '@me',
    '--limit',
    '1000',
  ]);
  const porUrl = new Map(items.filter((i) => i.content?.url).map((i) => [i.content?.url, i]));

  let adicionadas = 0;
  let alteradas = 0;
  for (const issue of escolhidas) {
    let item = porUrl.get(issue.url);
    if (!item) {
      adicionadas++;
      if (simular) {
        console.log(`[simular] adicionaria #${issue.number}`);
        continue;
      }
      item = ghJson<Item>([
        'project',
        'item-add',
        String(projeto.number),
        '--owner',
        '@me',
        '--url',
        issue.url,
      ]);
    }

    const mudancas: string[] = [];
    const valores = valoresDosRotulos(issue);
    for (const nome of Object.keys(valores) as NomeCampo[]) {
      const valor = valores[nome];
      if (valor === undefined || item[nome.toLowerCase()] === valor) continue;
      gravar(projeto.id, item.id, campo(nome), valor);
      mudancas.push(`${nome}=${valor}`);
    }
    const novoStatus = statusDesejado(issue, item.status, opcoesStatus);
    if (novoStatus !== undefined) {
      gravar(projeto.id, item.id, status, novoStatus);
      mudancas.push(`Status=${novoStatus}`);
    }
    if (mudancas.length > 0) {
      alteradas++;
      console.log(`${simular ? '[simular] ' : ''}#${issue.number}: ${mudancas.join(', ')}`);
    }
  }

  console.log(
    `\npronto: ${escolhidas.length} issues no quadro (${adicionadas} novas, ${alteradas} atualizadas).`,
  );
  console.log(`abra: ${projeto.url}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(`projeto: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
