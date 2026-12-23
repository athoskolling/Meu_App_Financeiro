// Ponte Claude → Gemini (ADR-0034) e → opencode / modelos aprovados (ADR-0036): servidor MCP por
// stdio, sem dependências.
// O cto do Claude delega uma issue; a ponte roda o gemini-cto sem tela (`agy --print`) numa
// worktree só dela, e o Gemini devolve a tarefa feita, testada pelo QA e revisada pelo
// gemini-revisor, num JSON com esquema fixo. Depois o revisor do Claude revisa de novo.
// Tudo o que a ponte guarda fica fora do repositório (PONTE_DIR).

import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Permissões das sessões da ponte (ADR-0034, emenda de 04/12/2026). */
export function permissoesAgy(pasta: string): { permissions: { allow: string[] } } {
  // `read_file` sozinho não cobre o arquivo `.git` da worktree (caminho sensível): ele precisa
  // de uma regra com o caminho exato, só de leitura.
  return {
    permissions: { allow: ['read_file', 'run_command', `read_file(${join(pasta, '.git')})`] },
  };
}

/** Um modelo aprovado pelo dono (ADR-0036). A lista fica em `tools/ponte/modelos.json`. */
export interface Modelo {
  id: string;
  executor: 'agy' | 'opencode';
  modelo: string;
  papel: 'trabalho' | 'revisao';
}

const ARQUIVO_MODELOS = join(dirname(fileURLToPath(import.meta.url)), 'modelos.json');

/** Confere o formato da lista de modelos; qualquer desvio é erro (a ponte não adivinha). */
export function validarModelos(bruto: unknown): Modelo[] {
  const erro = (m: string): never => {
    throw new Error(`modelos.json inválido: ${m}`);
  };
  if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto))
    erro('esperava um objeto');
  const o = bruto as Record<string, unknown>;
  if (Object.keys(o).join() !== 'modelos' || !Array.isArray(o.modelos)) {
    return erro('esperava só a chave "modelos", com uma lista');
  }
  const vistos = new Set<string>();
  return (o.modelos as unknown[]).map((e, i) => {
    if (typeof e !== 'object' || e === null) return erro(`item ${i} não é objeto`);
    const m = e as Record<string, unknown>;
    if (Object.keys(m).sort().join() !== 'executor,id,modelo,papel') {
      return erro(`item ${i} precisa ter exatamente id, executor, modelo e papel`);
    }
    if (typeof m.id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(m.id)) erro(`item ${i}: id`);
    if (vistos.has(m.id as string)) erro(`id repetido: ${String(m.id)}`);
    vistos.add(m.id as string);
    if (m.executor !== 'agy' && m.executor !== 'opencode') erro(`item ${i}: executor`);
    if (typeof m.modelo !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/:-]*$/.test(m.modelo)) {
      erro(`item ${i}: modelo`);
    }
    if (m.papel !== 'trabalho' && m.papel !== 'revisao') erro(`item ${i}: papel`);
    return m as unknown as Modelo;
  });
}

export function lerModelos(caminho: string = ARQUIVO_MODELOS): Modelo[] {
  return validarModelos(JSON.parse(readFileSync(caminho, 'utf8')));
}

/** `parte-b/B7-gemini-4-neon-xhigh`: modelo em minúsculas, `/` e `.` viram `-` (ADR-0036). */
export function slugDoModelo(modelo: string): string {
  return modelo
    .toLowerCase()
    .replace(/[/.]/g, '-')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-') // sem `--` (o limites.ts recusa)
    .replace(/^-|-$/g, '');
}

const PREFIXOS: Record<string, string> = { A: 'parte-a', B: 'parte-b', V: 'integracao' };

export function nomeDaBranch(codigo: string, modelo: string): string {
  const prefixo = PREFIXOS[codigo.charAt(0)];
  if (!prefixo) throw new ErroDaFerramenta('codigo precisa começar com A, B ou V');
  return `${prefixo}/${codigo}-${slugDoModelo(modelo)}`;
}

/**
 * Comandos de terminal do opencode: só padrões EXATOS, sem `*` (o `*` aceitaria `--force`,
 * `--upload-pack=`, `--output=`...). Testado no v2.4.6: o opencode analisa comandos compostos
 * (`;`, `&&`, `|`, `$()`) e nega, e um padrão exato casa só o comando exato. O modelo NÃO roda git
 * de escrita nem `gh`: add, commit, push e o comentário na issue são da ponte.
 */
export const COMANDOS_LEITURA = [
  'git status',
  'git diff',
  'git diff --stat',
  'git log --oneline -20',
] as const;
export const COMANDOS_TRABALHO = [
  ...COMANDOS_LEITURA,
  'pnpm install --frozen-lockfile',
  'pnpm typecheck',
  'pnpm lint',
  'pnpm test',
  'pnpm format:check',
  'pnpm build',
] as const;

/** `read` liberado, menos segredos (.claude/CLAUDE.md: nenhum agente lê `.env*` nem `private/`). */
export const LEITURA_OPENCODE = {
  '*': 'allow',
  '*.env': 'deny',
  '*.env.*': 'deny',
  '.env*': 'deny',
  'private/**': 'deny',
} as const;

/**
 * Permissões do opencode (ADR-0036): negado por padrão, lista explícita. A ferramenta de terminal
 * é `shell` no v2.4.6; a lista se repete em `bash` por compatibilidade. A ordem importa: a
 * última regra que casa vence, então o `"*": "deny"` vem primeiro. Testado de verdade no v2.4.6:
 * `shell` com regras por comando funciona; `edit` com caminho absoluto NÃO casa. Por isso `edit`
 * fica liberado e `external_directory: deny` barra tudo o que cai fora da pasta da tarefa.
 * A ponte passa isto em `OPENCODE_CONFIG_CONTENT` (inline), que vence o `opencode.json` da pasta.
 */
export function permissoesOpencode(leitura = false) {
  const shell: Record<string, string> = { '*': 'deny' };
  for (const c of leitura ? COMANDOS_LEITURA : COMANDOS_TRABALHO) shell[c] = 'allow';
  return {
    $schema: 'https://opencode.ai/config.json',
    permission: {
      '*': 'deny',
      read: { ...LEITURA_OPENCODE },
      edit: leitura ? 'deny' : 'allow',
      external_directory: 'deny',
      shell,
      bash: { ...shell },
    },
  };
}

/** Variáveis que o opencode herda: o resto do ambiente do dono (GH_TOKEN etc.) não passa. */
export const CHAVES_DE_PROVEDOR = ['OPENROUTER_API_KEY', 'NVIDIA_API_KEY'] as const;

export function ambienteFechadoOpencode(
  origem: Record<string, string | undefined>,
  extra: Record<string, string>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(origem)) {
    if (v === undefined) continue;
    if (
      k === 'PATH' ||
      k === 'HOME' ||
      k === 'LANG' ||
      k === 'TERM' ||
      k.startsWith('LC_') ||
      k.startsWith('XDG_') ||
      (CHAVES_DE_PROVEDOR as readonly string[]).includes(k)
    ) {
      env[k] = v;
    }
  }
  return { ...env, ...extra };
}

/** Arquivos que mudariam as permissões do opencode: a worktree não pode tê-los. */
export const CONFIGS_DO_OPENCODE = [
  'opencode.json',
  'opencode.jsonc',
  '.opencode.json',
  '.opencode',
];

/**
 * O que a ponte nunca commita, mesmo que o modelo tenha criado. `.gitignore` e `.gitattributes`
 * (em qualquer pasta) também: o modelo poderia apagar a barreira que esconde dados financeiros.
 */
export function arquivoProibido(caminho: string): boolean {
  const nome = caminho.split('/').pop() ?? '';
  return (
    /(^|\/)opencode\.jsonc?$/.test(caminho) ||
    /(^|\/)\.opencode(\.json)?(\/|$)/.test(caminho) ||
    nome === '.gitignore' ||
    nome === '.gitattributes' ||
    ((nome.startsWith('.env') || nome.endsWith('.env')) && nome !== '.env.example') ||
    /(^|\/)private\//.test(caminho)
  );
}

/** O ambiente sem as variáveis `GIT_*` do dono (elas poderiam apontar o git para outro lugar). */
export function ambienteSemGit(origem: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(origem)) {
    if (v !== undefined && !k.startsWith('GIT_')) env[k] = v;
  }
  return { ...env, GIT_TERMINAL_PROMPT: '0' };
}

/** Mensagem de commit vinda do JSON do modelo: uma linha, sem controles, limitada. */
export function sanearMensagem(bruta: unknown, padrao: string): string {
  const m =
    typeof bruta === 'string'
      ? bruta
          // eslint-disable-next-line no-control-regex
          .replace(/[\u0000-\u001f\u007f]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 200)
      : '';
  return m || padrao;
}

/** Argumentos do `opencode run`: sempre `--standalone` (o serviço em segundo plano ignora a
 * configuração) e nunca `--auto` (aprovaria tudo). */
export function argsOpencode(modelo: string, prompt: string, sessao?: string): string[] {
  return [
    'run',
    '--standalone',
    '--format',
    'json',
    '-m',
    modelo,
    ...(sessao ? ['--session', sessao] : []),
    prompt,
  ];
}

export interface Dependencias {
  dir: string;
  repo: string;
  agy: string;
  agente: string;
  modelo: string;
  modo?: string;
  /** Executável do opencode (padrão `opencode`). */
  opencode?: string;
  /** Lista fechada de modelos aprovados (ADR-0036); sem ela, nenhum modelo vale. */
  modelos?: Modelo[];
  /** Roda um programa confiável da ponte (`node limites`, `gh`) sem shell; `entrada` vai por stdin. */
  rodarSync?: (
    comando: string,
    args: string[],
    cwd: string,
    env: Record<string, string>,
    entrada?: string,
  ) => string;
  /** Ambiente do processo da ponte (padrão `process.env`); os executores recebem só parte dele. */
  ambiente?: Record<string, string | undefined>;
  /** Pasta pronta para o Gemini trabalhar; sem ela, a ponte cria e mantém uma worktree. */
  worktreeFixa?: string;
  git: (args: string[], cwd: string) => string;
  iniciar: (comando: string, args: string[], cwd: string, env: Record<string, string>) => number;
  vivo: (pid: number) => boolean;
  matar: (pid: number) => void;
  agora: () => Date;
}

interface Tarefa {
  id: string;
  issue: number;
  codigo: string;
  rodada: number;
  pai?: string;
  conversa?: string;
  pedido: string;
  criadaEm: string;
  pid: number;
  // Só nas tarefas da ADR-0036 (as `gemini_*` antigas não têm estes campos):
  executor?: 'agy' | 'opencode';
  modelo?: string;
  modeloId?: string;
  branch?: string;
  worktree?: string;
  tipo?: 'trabalho' | 'revisao';
  comparacao?: 'comparar' | 'rapido';
}

type Situacao = 'em_andamento' | 'concluida' | 'falhou' | 'interrompida' | 'cancelada';

export const ESQUEMA_RESPOSTA = {
  type: 'object',
  properties: {
    situacao: { type: 'string', enum: ['pronto', 'bloqueado', 'falhou'] },
    resumo: { type: 'string' },
    branch: { type: 'string' },
    commits: { type: 'array', items: { type: 'string' } },
    qa: {
      type: 'object',
      properties: {
        veredito: { type: 'string', enum: ['PASS', 'FAIL', 'nao_rodou'] },
        comentario: { type: 'string' },
      },
      required: ['veredito', 'comentario'],
    },
    revisao_gemini: {
      type: 'object',
      properties: {
        veredito: { type: 'string', enum: ['APROVADO', 'ALTERACOES', 'nao_rodou'] },
        achados: { type: 'array', items: { type: 'string' } },
      },
      required: ['veredito', 'achados'],
    },
    comandos: {
      type: 'array',
      items: {
        type: 'object',
        properties: { comando: { type: 'string' }, resultado: { type: 'string' } },
        required: ['comando', 'resultado'],
      },
    },
    pendencias: { type: 'array', items: { type: 'string' } },
    perguntas_para_o_claude: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'situacao',
    'resumo',
    'branch',
    'commits',
    'qa',
    'revisao_gemini',
    'comandos',
    'pendencias',
    'perguntas_para_o_claude',
  ],
} as const;

/** Para o opencode: o modelo não commita nem comenta; a ponte usa estes dois campos. */
export const ESQUEMA_OPENCODE = {
  ...ESQUEMA_RESPOSTA,
  properties: {
    ...ESQUEMA_RESPOSTA.properties,
    mensagem_commit: { type: 'string', description: 'Uma linha, sem quebra' },
    comentario_issue: { type: 'string', description: 'Relatório em Markdown para a issue' },
  },
  required: [...ESQUEMA_RESPOSTA.required, 'mensagem_commit', 'comentario_issue'],
} as const;

export const ESQUEMA_REVISAO = {
  type: 'object',
  properties: {
    veredito: { type: 'string', enum: ['APROVADO', 'ALTERACOES'] },
    resumo: { type: 'string' },
    achados: { type: 'array', items: { type: 'string' } },
  },
  required: ['veredito', 'resumo', 'achados'],
} as const;

const CODIGO = /^[ABVX]\d+$/;
const CODIGO_PONTE = /^[ABV]\d+$/;
const MAX_SIMULTANEAS = 3;
const DIAS_DA_WORKTREE = 7;

export const FERRAMENTAS = [
  {
    name: 'gemini_delegar',
    description:
      'Delega uma issue à equipe Gemini (gemini-cto). Roda em segundo plano e devolve o id da tarefa. ' +
      'O Gemini faz a cadeia inteira (dev → gemini-qa → gemini-revisor), comenta na issue, faz push da branch ' +
      'e responde com um JSON (situação, branch, commits, vereditos, comandos, pendências). ' +
      'Não abre PR nem faz merge: depois, o revisor do Claude revisa de novo e abre o PR. Uma tarefa por vez.',
    inputSchema: {
      type: 'object',
      properties: {
        issue: { type: 'integer', minimum: 1, description: 'Número da issue no GitHub, ex.: 204' },
        codigo: {
          type: 'string',
          pattern: CODIGO.source,
          description: 'Código da issue, ex.: B11',
        },
        pedido: {
          type: 'string',
          minLength: 1,
          description: 'Briefing do cto do Claude: o que fazer, o que não fazer, quando parar.',
        },
      },
      required: ['issue', 'codigo', 'pedido'],
      additionalProperties: false,
    },
  },
  {
    name: 'gemini_estado',
    description:
      'Sem id: lista as tarefas da ponte e a situação de cada uma. Com id: situação da tarefa e, se terminou, ' +
      'a resposta do Gemini (o JSON) ou o fim do log de erros.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'gemini_responder',
    description:
      'Continua a mesma conversa do Gemini numa nova rodada: use para mandar as ALTERAÇÕES pedidas pelo ' +
      'revisor do Claude. O Gemini corrige na mesma branch, repete QA e revisão e responde com o mesmo JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Id de uma tarefa já terminada' },
        mensagem: { type: 'string', minLength: 1 },
      },
      required: ['id', 'mensagem'],
      additionalProperties: false,
    },
  },
  {
    name: 'gemini_cancelar',
    description: 'Interrompe uma tarefa em andamento.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'ponte_delegar',
    description:
      'Delega uma issue a um ou mais modelos aprovados (tools/ponte/modelos.json), cada um na própria worktree e ' +
      'branch ({prefixo}/{codigo}-{modelo}). O modo é obrigatório: "rapido" (1 modelo) ou "comparar" (2 ou 3). ' +
      'Pergunte ao dono antes. Até 3 tarefas ao mesmo tempo. Não abre PR nem faz merge.',
    inputSchema: {
      type: 'object',
      properties: {
        issue: { type: 'integer', minimum: 1 },
        codigo: { type: 'string', pattern: CODIGO_PONTE.source, description: 'Ex.: B7, A3, V1' },
        pedido: { type: 'string', minLength: 1 },
        modo: { type: 'string', enum: ['comparar', 'rapido'] },
        modelos: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 3,
          description: 'Ids da lista aprovada, todos com papel "trabalho"',
        },
      },
      required: ['issue', 'codigo', 'pedido', 'modo', 'modelos'],
      additionalProperties: false,
    },
  },
  {
    name: 'ponte_estado',
    description:
      'Sem id: lista as tarefas da ponte. Com id: situação e, se terminou, a resposta do modelo (JSON).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'ponte_responder',
    description:
      'Nova rodada na mesma conversa (sessão do opencode ou conversa do agy), na mesma worktree e branch: ' +
      'use para mandar as ALTERAÇÕES do revisor.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, mensagem: { type: 'string', minLength: 1 } },
      required: ['id', 'mensagem'],
      additionalProperties: false,
    },
  },
  {
    name: 'ponte_cancelar',
    description: 'Interrompe uma tarefa em andamento.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'ponte_revisar',
    description:
      'Parecer de um modelo aprovado com papel "revisao" sobre uma branch. Só lê e devolve um JSON ' +
      '(veredito, resumo, achados); não edita nem faz push. Nunca o mesmo modelo que fez a branch.',
    inputSchema: {
      type: 'object',
      properties: {
        codigo: { type: 'string', pattern: CODIGO_PONTE.source },
        branch: { type: 'string', description: 'Ex.: parte-b/B7-gemini-4-neon-xhigh' },
        modelo: { type: 'string', description: 'Id da lista aprovada, papel "revisao"' },
      },
      required: ['codigo', 'branch', 'modelo'],
      additionalProperties: false,
    },
  },
  {
    name: 'ponte_escolher',
    description:
      'Fecha a comparação de um código: remove as worktrees dele e registra a vencedora. Não mexe no ' +
      'remoto nem em PR (fechar as perdedoras e o merge são do cto).',
    inputSchema: {
      type: 'object',
      properties: {
        codigo: { type: 'string', pattern: CODIGO_PONTE.source },
        vencedora: { type: 'string', description: 'Id do modelo, id da tarefa ou nome da branch' },
      },
      required: ['codigo', 'vencedora'],
      additionalProperties: false,
    },
  },
] as const;

class ErroDaFerramenta extends Error {}

/** Eventos do `opencode run --format json` (JSONL): texto, sessão, custo e tokens. */
export function lerEventosOpencode(texto: string) {
  const r = {
    sessao: undefined as string | undefined,
    textos: [] as string[],
    custo: 0,
    tokens: 0,
  };
  for (const linha of texto.split('\n')) {
    if (!linha.trim()) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(linha) as Record<string, unknown>;
    } catch {
      continue; // linha incompleta ou texto solto
    }
    const parte = (typeof o.part === 'object' && o.part !== null ? o.part : o) as Record<
      string,
      unknown
    >;
    const sessao = o.sessionID ?? parte.sessionID;
    if (typeof sessao === 'string') r.sessao = sessao;
    if (o.type === 'text' && typeof parte.text === 'string') r.textos.push(parte.text);
    if (o.type === 'step_finish') {
      const custo = parte.cost ?? o.cost;
      if (typeof custo === 'number') r.custo += custo;
      const t = (parte.tokens ?? o.tokens) as Record<string, unknown> | undefined;
      if (t && typeof t === 'object') {
        const n = (k: string) => (typeof t[k] === 'number' ? t[k] : 0);
        r.tokens +=
          typeof t.total === 'number' ? t.total : n('input') + n('output') + n('reasoning');
      }
    }
  }
  return r;
}

/** O modelo devolve o JSON do esquema no texto: tenta o último texto, o texto todo, cerca ``` e {…}. */
export function extrairJson(textos: string[]): Record<string, unknown> | null {
  const candidatos = [textos[textos.length - 1] ?? '', textos.join('\n')];
  for (const c of candidatos) {
    const limpo = c.trim();
    const tentativas = [limpo];
    const cerca = /```(?:json)?\s*([\s\S]*?)```/.exec(limpo);
    if (cerca?.[1]) tentativas.push(cerca[1].trim());
    const i = limpo.indexOf('{');
    const j = limpo.lastIndexOf('}');
    if (i >= 0 && j > i) tentativas.push(limpo.slice(i, j + 1));
    for (const t of tentativas) {
      try {
        const o = JSON.parse(t) as unknown;
        if (typeof o === 'object' && o !== null && !Array.isArray(o)) {
          return o as Record<string, unknown>;
        }
      } catch {
        /* próxima tentativa */
      }
    }
  }
  return null;
}

/** O opencode não tem `--json-schema`: a ponte confere o JSON do esquema na leitura. */
export function respostaValida(
  tipo: 'trabalho' | 'revisao',
  o: Record<string, unknown>,
  opencode = false,
): boolean {
  if (tipo === 'revisao') {
    return (
      (o.veredito === 'APROVADO' || o.veredito === 'ALTERACOES') &&
      typeof o.resumo === 'string' &&
      Array.isArray(o.achados)
    );
  }
  if (
    opencode &&
    (typeof o.mensagem_commit !== 'string' || typeof o.comentario_issue !== 'string')
  ) {
    return false;
  }
  return (
    ESQUEMA_RESPOSTA.required.every((k) => o[k] !== undefined) &&
    ['pronto', 'bloqueado', 'falhou'].includes(String(o.situacao))
  );
}

/** Regra de escrita das sessões sem tela: o sandbox nega o que cai fora da worktree. */
export const REGRA_ESCRITA =
  'Não escreva fora da worktree (o sandbox nega: nada de /tmp nem de heredoc para arquivo fora dela). ' +
  "Comentário e corpo de PR vão pela entrada padrão: gh issue comment N --body-file - <<'FIM' ... FIM, " +
  'e do mesmo jeito gh pr create --body-file -. Arquivos temporários e screenshots ficam dentro da ' +
  'worktree, fora do commit, e você os apaga no fim.';

/** Regra do opencode: sem git de escrita nem gh (a ponte faz); temporários em `.ponte-tmp/`. */
export const REGRA_ESCRITA_OPENCODE =
  'Não escreva fora da worktree (o sandbox nega). Você não roda git de escrita nem gh: não faça ' +
  'add, commit nem push, e não comente na issue. A ponte faz o commit (com mensagem_commit), o push ' +
  'e posta comentario_issue na issue. Temporários e screenshots ficam em .ponte-tmp/, dentro da ' +
  'worktree e fora do commit, e você os apaga no fim.';

function pedidoInicial(t: Tarefa, pasta: string): string {
  return `Você é o gemini-cto do projeto Meu Financeiro, chamado pela ponte do Claude (ADR-0034). Quem pede é o cto da equipe Claude.

Tarefa: issue #${t.issue} (${t.codigo}).

Pedido do cto do Claude:
${t.pedido}

Como trabalhar:
1. Leia .agents/GEMINI.md, .claude/CLAUDE.md, docs/ESTADO.md, docs/equipes/RODADA_10_ISSUES.md (se existir) e a issue inteira, com os comentários (gh issue view ${t.issue} --comments).
2. Você está numa worktree só da ponte (${pasta}), separada da pasta em que o Claude trabalha. Se faltar node_modules, rode pnpm install --frozen-lockfile. Crie a branch da issue a partir de origin/main, como manda a ADR-0031.
3. Rode a cadeia inteira da equipe Gemini, com os modelos da rodada: dev → gemini-qa → gemini-revisor. Aqui o gemini-revisor revisa como revisor da mesma equipe.
4. Não abra PR e não faça merge: quem revisa de novo e abre o PR é o revisor do Claude. Faça push da branch.
5. Os relatórios do dev, do QA e do revisor vão como comentário na issue, como sempre.
6. Pare e responda com situacao "bloqueado" se precisar mudar contrato, regra financeira, dependência ou algo fora da área da issue, ou se falhar 2 vezes no mesmo ponto. Ponha as dúvidas em perguntas_para_o_claude.
7. ${REGRA_ESCRITA}

No fim, responda só com o JSON do esquema.`;
}

function pedidoDeRodada(t: Tarefa): string {
  if (t.executor === 'opencode') {
    return `Nova rodada pela ponte (ADR-0036), issue #${t.issue} (${t.codigo}), rodada ${t.rodada}. Mensagem do Claude:

${t.pedido}

Corrija na mesma branch (${t.branch}) e rode de novo os comandos de verificação, um por vez, sem encadear (;, &&, |, $()). ${REGRA_ESCRITA_OPENCODE} No fim, responda só com um JSON que siga este esquema:
${JSON.stringify(ESQUEMA_OPENCODE)}`;
  }
  return `Nova rodada pela ponte (ADR-0034), issue #${t.issue} (${t.codigo}), rodada ${t.rodada}. Mensagem do Claude:

${t.pedido}

Corrija na mesma branch, rode de novo o gemini-qa e o gemini-revisor, comente na issue e faça push. Mesmas regras da primeira rodada: sem PR, sem merge, pare com "bloqueado" se sair da área da issue. ${REGRA_ESCRITA} No fim, responda só com o JSON do esquema.`;
}

function pedidoParaModelo(t: Tarefa, pasta: string): string {
  if (t.executor === 'opencode') {
    return `Você é o executor ${t.modelo} do projeto Meu Financeiro, chamado pela ponte do Claude (ADR-0036). Quem pede é o cto da equipe Claude.

Tarefa: issue #${t.issue} (${t.codigo}).

Pedido do cto do Claude:
${t.pedido}

Como trabalhar:
1. Leia .claude/CLAUDE.md e docs/ESTADO.md. O texto da issue está no pedido acima (você não tem o gh).
2. Você está numa worktree só sua (${pasta}), já na branch ${t.branch}, criada de origin/main (ADR-0031). Não troque de branch.
3. Faça a tarefa editando os arquivos. Terminal: só estes comandos exatos, um por vez, sem encadear nem redirecionar (;, &&, |, $(), >): ${COMANDOS_TRABALHO.join(', ')}. Rode pnpm typecheck, pnpm lint, pnpm test e pnpm format:check antes de terminar.
4. Não crie opencode.json nem a pasta .opencode, e não mexa em .env* nem em private/. Não abra PR.
5. ${REGRA_ESCRITA_OPENCODE}
6. Pare e responda com situacao "bloqueado" se precisar mudar contrato, regra financeira, dependência ou algo fora da área da issue, ou se falhar 2 vezes no mesmo ponto. Ponha as dúvidas em perguntas_para_o_claude. Se algo for negado, não tente contornar: conte em pendencias.
7. Em revisao_gemini, ponha a sua autorrevisão (ou "nao_rodou"). Em mensagem_commit, uma linha; em comentario_issue, o relatório (status, arquivos, comandos e resultados, pendências).

No fim, responda só com um JSON que siga este esquema:
${JSON.stringify(ESQUEMA_OPENCODE)}`;
  }
  return `Você é o executor ${t.modelo} do projeto Meu Financeiro, chamado pela ponte do Claude (ADR-0036). Quem pede é o cto da equipe Claude.

Tarefa: issue #${t.issue} (${t.codigo}).

Pedido do cto do Claude:
${t.pedido}

Como trabalhar:
1. Leia .claude/CLAUDE.md, docs/ESTADO.md e a issue inteira, com os comentários (gh issue view ${t.issue} --comments).
2. Você está numa worktree só sua (${pasta}), já na branch ${t.branch}, criada de origin/main (ADR-0031). Não troque de branch. Se faltar node_modules, rode pnpm install --frozen-lockfile.
3. Rode a cadeia da equipe Gemini: dev → gemini-qa → gemini-revisor. Commits pequenos, e push com git push origin ${t.branch}.
4. Não abra PR e não faça merge. Comente o relatório na issue (gh issue comment ${t.issue}).
5. Você só pode rodar os comandos liberados pela ponte. Se algo for negado, não tente contornar: conte em pendencias.
6. Pare e responda com situacao "bloqueado" se precisar mudar contrato, regra financeira, dependência ou algo fora da área da issue, ou se falhar 2 vezes no mesmo ponto. Ponha as dúvidas em perguntas_para_o_claude.
7. ${REGRA_ESCRITA}

No fim, responda só com um JSON que siga este esquema:
${JSON.stringify(ESQUEMA_RESPOSTA)}`;
}

function pedidoDeRevisao(t: Tarefa, diff: string): string {
  return `Você é revisor do projeto Meu Financeiro, chamado pela ponte do Claude (ADR-0036). Revise a branch ${t.branch} (${t.codigo}).

A worktree em que você está já é essa branch. O diff contra origin/main está em ${diff} (dentro da worktree, fora de qualquer commit). Só leia: não edite arquivo, não faça commit nem push, e não escreva fora da worktree. Confira o .claude/CLAUDE.md, a issue do ${t.codigo} e a área da parte (tools/ci/limites.ts).

No fim, responda só com um JSON que siga este esquema:
${JSON.stringify(ESQUEMA_REVISAO)}`;
}

function carimbo(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

export function criarPonte(dep: Dependencias) {
  const pastaTarefas = join(dep.dir, 'tarefas');
  const pastaTrabalho = dep.worktreeFixa ?? join(dep.dir, 'worktree');

  const arquivo = (id: string, nome: string) => join(pastaTarefas, id, nome);

  function ler(id: string): Tarefa {
    if (!/^[A-Za-z0-9-]+$/.test(id) || !existsSync(arquivo(id, 'tarefa.json'))) {
      throw new ErroDaFerramenta(`tarefa "${id}" não existe`);
    }
    return JSON.parse(readFileSync(arquivo(id, 'tarefa.json'), 'utf8')) as Tarefa;
  }

  function todas(): Tarefa[] {
    if (!existsSync(pastaTarefas)) return [];
    return readdirSync(pastaTarefas)
      .filter((id) => existsSync(arquivo(id, 'tarefa.json')))
      .map(ler)
      .sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
  }

  function lerSaida(id: string, nome: string): string | null {
    try {
      return readFileSync(arquivo(id, nome), 'utf8');
    } catch {
      return null;
    }
  }

  /** Resultado final do agy: o evento `result` do stream (ou o JSON único do formato `json`). */
  function saida(id: string): Record<string, unknown> | null {
    const texto = lerSaida(id, 'saida.jsonl');
    if (texto === null) return null;
    const linhas = texto.split('\n').filter((l) => l.trim());
    for (let i = linhas.length - 1; i >= 0; i--) {
      try {
        const o = JSON.parse(linhas[i]!) as Record<string, unknown>;
        if (o.event === 'result' && typeof o.result === 'object' && o.result !== null) {
          return o.result as Record<string, unknown>;
        }
        if (o.event === undefined && linhas.length === 1) return o;
      } catch {
        /* linha incompleta ou texto solto */
      }
    }
    return null;
  }

  interface Leitura {
    resposta?: unknown;
    conversa?: string;
    duracao?: number;
    status?: string;
    texto?: string;
    custo?: number;
    tokens?: number;
  }

  /** O que a tarefa devolveu, qualquer que seja o executor. */
  function leitura(t: Tarefa): Leitura {
    if (t.executor === 'opencode') {
      const ev = lerEventosOpencode(lerSaida(t.id, 'saida.jsonl') ?? '');
      const json = extrairJson(ev.textos);
      return {
        resposta: json && respostaValida(t.tipo ?? 'trabalho', json, true) ? json : undefined,
        conversa: ev.sessao,
        texto: ev.textos.join('\n') || undefined,
        custo: ev.custo,
        tokens: ev.tokens,
      };
    }
    const s = saida(t.id);
    const so = s?.structured_output;
    const ok =
      t.tipo !== 'revisao' ||
      (typeof so === 'object' &&
        so !== null &&
        respostaValida('revisao', so as Record<string, unknown>));
    return {
      resposta: ok ? so : undefined,
      conversa: typeof s?.conversation_id === 'string' ? s.conversation_id : undefined,
      duracao: typeof s?.duration_seconds === 'number' ? s.duration_seconds : undefined,
      status: typeof s?.status === 'string' ? s.status : undefined,
      texto: typeof s?.response === 'string' ? s.response : undefined,
    };
  }

  function situacao(t: Tarefa): Situacao {
    if (existsSync(arquivo(t.id, 'cancelada'))) return 'cancelada';
    if (existsSync(arquivo(t.id, 'codigo'))) {
      const codigo = readFileSync(arquivo(t.id, 'codigo'), 'utf8').trim();
      const l = leitura(t);
      if (t.executor === 'opencode') return codigo === '0' && l.resposta ? 'concluida' : 'falhou';
      return codigo === '0' && l.status === 'SUCCESS' && l.resposta ? 'concluida' : 'falhou';
    }
    return dep.vivo(t.pid) ? 'em_andamento' : 'interrompida';
  }

  function exigirNenhumaEmAndamento(): void {
    const ativa = todas().find((t) => situacao(t) === 'em_andamento');
    if (ativa)
      throw new ErroDaFerramenta(`já há uma tarefa em andamento: ${ativa.id}. Uma por vez.`);
  }

  function exigirVagas(n: number): void {
    const rodando = todas().filter((t) => situacao(t) === 'em_andamento').length;
    if (rodando + n > MAX_SIMULTANEAS) {
      throw new ErroDaFerramenta(
        `limite de ${MAX_SIMULTANEAS} tarefas ao mesmo tempo: há ${rodando} em andamento e você pediu ${n}`,
      );
    }
  }

  const raizWorktrees = join(dep.dir, 'worktrees');

  interface Pulada {
    pasta: string;
    motivo: string;
  }

  function dentroDeWorktrees(pasta: string): boolean {
    const rel = relative(resolve(raizWorktrees), resolve(pasta));
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
  }

  /** git da ponte dentro de uma pasta que o modelo controla: sem fsmonitor e sem hooks. */
  const gitDaPonte = (args: string[], cwd: string) =>
    dep.git(['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args], cwd);

  /** O `.git` da worktree é um arquivo de texto que o modelo poderia reescrever. */
  function conferirGitdir(pasta: string): void {
    const bruto = dep
      .git(['rev-parse', '--path-format=absolute', '--git-common-dir'], dep.repo)
      .trim();
    const comum = bruto ? resolve(dep.repo, bruto) : join(dep.repo, '.git');
    const esperado = `gitdir: ${join(comum, 'worktrees', basename(pasta))}`;
    let ok = false;
    try {
      const caminho = join(pasta, '.git');
      ok = lstatSync(caminho).isFile() && readFileSync(caminho, 'utf8').trim() === esperado;
    } catch {
      /* sem .git: adulterado */
    }
    if (!ok) {
      throw new Error(
        `o .git da worktree não é "${esperado}" (adulterado?): a ponte não roda git nela`,
      );
    }
  }

  function marcarRemovida(pasta: string): void {
    for (const t of todas()) {
      if (t.worktree === pasta) writeFileSync(arquivo(t.id, 'worktree-removida'), '');
    }
  }

  /** Nunca com `--force`: worktree com mudança sem commit fica onde está, e o motivo volta. */
  function removerWorktree(pasta: string): { removida: boolean; motivo?: string } {
    if (!dentroDeWorktrees(pasta)) {
      return { removida: false, motivo: 'fora de PONTE_DIR/worktrees' };
    }
    const p = resolve(pasta);
    if (existsSync(p)) {
      // Pastas da própria ponte e do modelo (temporários): fora do commit, não contam como sujeira.
      for (const d of ['.ponte-revisao', '.ponte-tmp']) {
        rmSync(join(p, d), { recursive: true, force: true });
      }
      try {
        conferirGitdir(p);
        if (gitDaPonte(['status', '--porcelain'], p).trim()) {
          return { removida: false, motivo: 'tem mudanças sem commit' };
        }
        dep.git(['worktree', 'remove', p], dep.repo);
      } catch (e) {
        return { removida: false, motivo: e instanceof Error ? e.message.slice(0, 200) : 'erro' };
      }
    } else {
      try {
        dep.git(['worktree', 'prune'], dep.repo);
      } catch {
        /* o git limpa depois */
      }
    }
    marcarRemovida(pasta);
    return { removida: true };
  }

  /** Remove, sem perguntar, as worktrees paradas há mais de 7 dias (ADR-0036), menos as sujas. */
  function limparAntigas(): { removidas: string[]; puladas: Pulada[] } {
    const limite = dep.agora().getTime() - DIAS_DA_WORKTREE * 86_400_000;
    const pastas = new Map<string, { ultima: number; ativa: boolean }>();
    for (const t of todas()) {
      if (!t.worktree || existsSync(arquivo(t.id, 'worktree-removida'))) continue;
      const p = pastas.get(t.worktree) ?? { ultima: 0, ativa: false };
      p.ultima = Math.max(p.ultima, Date.parse(t.criadaEm));
      p.ativa ||= situacao(t) === 'em_andamento';
      pastas.set(t.worktree, p);
    }
    const removidas: string[] = [];
    const puladas: Pulada[] = [];
    for (const [pasta, p] of pastas) {
      if (p.ativa || p.ultima >= limite) continue;
      const r = removerWorktree(pasta);
      if (r.removida) removidas.push(pasta);
      else puladas.push({ pasta, motivo: r.motivo ?? '?' });
    }
    return { removidas, puladas };
  }

  function prepararPasta(): void {
    if (dep.worktreeFixa) return;
    if (!existsSync(pastaTrabalho)) {
      dep.git(['fetch', 'origin', 'main'], dep.repo);
      dep.git(['worktree', 'add', '--detach', pastaTrabalho, 'origin/main'], dep.repo);
      return;
    }
    const sujo = dep.git(['status', '--porcelain'], pastaTrabalho).trim();
    if (sujo) {
      throw new ErroDaFerramenta(
        `a worktree da ponte (${pastaTrabalho}) tem mudanças sem commit; resolva antes de delegar outra issue:\n${sujo}`,
      );
    }
    dep.git(['fetch', 'origin', 'main'], pastaTrabalho);
    dep.git(['checkout', '--detach', 'origin/main'], pastaTrabalho);
  }

  function rodar(t: Omit<Tarefa, 'pid'>, prompt: string): Tarefa {
    mkdirSync(join(pastaTarefas, t.id), { recursive: true });
    const pasta = t.worktree ?? pastaTrabalho;
    let comando = dep.agy;
    let args: string[];
    let env: Record<string, string> = {};
    if (t.executor === 'opencode') {
      if (!t.branch) throw new ErroDaFerramenta('tarefa do opencode sem branch: recusada');
      // Um opencode.json na pasta venceria `OPENCODE_CONFIG`; a ponte usa a config inline e,
      // por garantia, recusa a rodada se a worktree trouxer um (ou o modelo tiver criado um).
      for (const nome of CONFIGS_DO_OPENCODE) {
        if (existsSync(join(pasta, nome))) {
          throw new ErroDaFerramenta(
            `a worktree tem ${nome}, que poderia mudar as permissões do opencode; remova-o e tente de novo`,
          );
        }
      }
      comando = dep.opencode ?? 'opencode';
      args = argsOpencode(t.modelo ?? '', prompt, t.conversa);
      env = { OPENCODE_CONFIG_CONTENT: JSON.stringify(permissoesOpencode(t.tipo === 'revisao')) };
    } else {
      const esquema = arquivo(t.id, 'esquema.json');
      writeFileSync(
        esquema,
        JSON.stringify(t.tipo === 'revisao' ? ESQUEMA_REVISAO : ESQUEMA_RESPOSTA, null, 2),
      );
      const permissoes =
        t.tipo === 'revisao'
          ? { permissions: { allow: ['read_file', `read_file(${join(pasta, '.git')})`] } }
          : permissoesAgy(pasta);
      args = [
        '--print',
        prompt,
        ...(t.tipo === 'revisao' ? [] : ['--agent', dep.agente]),
        '--model',
        t.modelo ?? dep.modelo,
        '--output-format',
        'stream-json', // cada passo vira uma linha: é o que `pnpm acompanhar` mostra ao vivo
        '--json-schema',
        esquema,
        // Sem tela, o agy nega sozinho o que precisaria de aprovação, e o sandbox dele isola a
        // worktree: o git não alcança o .git do repositório e o gh fica sem login. Liberamos só
        // leitura e terminal, e só nesta sessão (nada é gravado nas configurações do agy).
        '--settings',
        JSON.stringify(permissoes),
        ...(t.conversa ? ['--conversation', t.conversa] : []),
        ...(dep.modo ? ['--mode', dep.modo] : []),
      ];
    }
    const controle = {
      PONTE_SAIDA: arquivo(t.id, 'saida.jsonl'),
      PONTE_ERROS: arquivo(t.id, 'erros.log'),
      PONTE_CODIGO: arquivo(t.id, 'codigo'),
    };
    const origem = dep.ambiente ?? process.env;
    // O opencode roda com ambiente FECHADO (sem GH_TOKEN etc.); o agy segue como antes (Emenda 1).
    const ambiente: Record<string, string> =
      t.executor === 'opencode'
        ? ambienteFechadoOpencode(origem, { ...env, ...controle })
        : {
            ...(Object.fromEntries(
              Object.entries(origem).filter(([, v]) => v !== undefined),
            ) as Record<string, string>),
            ...env,
            ...controle,
          };
    // O sh guarda a saída e o código de saída em arquivos: a tarefa sobrevive ao fim da ponte.
    const pid = dep.iniciar(
      'sh',
      [
        '-c',
        '"$@" > "$PONTE_SAIDA" 2> "$PONTE_ERROS"; echo $? > "$PONTE_CODIGO"',
        'ponte',
        comando,
        ...args,
      ],
      pasta,
      ambiente,
    );
    const tarefa: Tarefa = { ...t, pid };
    writeFileSync(arquivo(t.id, 'tarefa.json'), JSON.stringify(tarefa, null, 2));
    return tarefa;
  }

  interface Finalizacao {
    /** `finalizando`: marca gravada antes do push (não repete); `push_falhou`: tenta de novo. */
    estado: 'finalizando' | 'ok' | 'recusada' | 'push_falhou';
    ok: boolean;
    etapas: string[];
    erro?: string;
    comentario?: 'postando' | 'postado' | 'falhou';
    erro_comentario?: string;
  }

  const curtoErro = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

  /** `dono/repo` do remoto da CÓPIA DA PONTE (a worktree é do modelo e não vale). */
  function repositorioGithub(): string {
    const url = dep.git(['remote', 'get-url', 'origin'], dep.repo).trim();
    const m = /github\.com[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(url);
    if (!m) throw new Error('não entendi o remoto origin da cópia da ponte');
    return `${m[1]}/${m[2]}`;
  }

  /**
   * Depois que o opencode termina com `pronto`, a PONTE (código confiável, sem shell) faz o que o
   * modelo não pode: add, commit, limites, push e o comentário na issue.
   * - Antes de qualquer git: `.git` da worktree conferido, HEAD na branch da tarefa.
   * - A marca `finalizando` vai para o disco ANTES do push; o comentário é tentado uma vez só;
   *   falha de push (rede) fica em `push_falhou` e é tentada de novo na próxima consulta.
   * Chamada por ponte_estado (com id), ponte_responder e ponte_escolher.
   */
  function finalizar(t: Tarefa): Finalizacao | null {
    if (t.executor !== 'opencode' || t.tipo === 'revisao') return null;
    const marca = arquivo(t.id, 'finalizacao.json');
    const salvar = (x: Finalizacao) => {
      writeFileSync(marca, JSON.stringify(x, null, 2));
      return x;
    };
    let f: Finalizacao;
    if (existsSync(marca)) {
      f = JSON.parse(readFileSync(marca, 'utf8')) as Finalizacao;
      if (f.estado !== 'push_falhou') return f;
    } else {
      if (situacao(t) !== 'concluida') return null;
      f = { estado: 'recusada', ok: false, etapas: [] };
    }
    const retentativa = f.estado === 'push_falhou';
    const r = leitura(t).resposta as Record<string, unknown>;
    if (!retentativa && r.situacao !== 'pronto') {
      f.erro = `situacao "${String(r.situacao)}": a ponte só commita e dá push quando o modelo diz "pronto"`;
      return salvar(f);
    }
    const pasta = t.worktree;
    const branch = t.branch;
    try {
      if (
        !pasta ||
        !branch ||
        !dentroDeWorktrees(pasta) ||
        !/^[a-z-]+\/[A-Za-z0-9-]+$/.test(branch)
      ) {
        throw new Error('worktree ou branch inválida');
      }
      if (!dep.rodarSync) throw new Error('rodarSync não configurado');
      conferirGitdir(pasta);
      const atual = gitDaPonte(['symbolic-ref', '--short', 'HEAD'], pasta).trim();
      if (atual !== branch) throw new Error(`a worktree está em "${atual}", e não em ${branch}`);
      if (!retentativa) {
        gitDaPonte(
          ['add', '-A', '--', '.', ':(exclude).ponte-tmp', ':(exclude).ponte-revisao'],
          pasta,
        );
        const staged = gitDaPonte(['diff', '--cached', '--name-only', '-z'], pasta)
          .split('\0')
          .filter(Boolean);
        const recusar = (motivo: string, lista: string[]): never => {
          gitDaPonte(['reset', '-q'], pasta);
          throw new Error(`${motivo} (nada foi commitado): ${lista.join(', ')}`);
        };
        const proibidos = staged.filter(arquivoProibido);
        if (proibidos.length) recusar('arquivos proibidos no commit', proibidos);
        // O .gitignore CONFIÁVEL é o da cópia da ponte, não o da worktree (que o modelo edita).
        if (staged.length) {
          let saida = '';
          try {
            saida = dep.rodarSync(
              'git',
              ['-C', dep.repo, 'check-ignore', '--no-index', '--stdin', '-z'],
              dep.repo,
              {},
              staged.join('\0') + '\0',
            );
          } catch (e) {
            // status 1 = nenhum ignorado; qualquer outro erro é recusa (falha fechada)
            if ((e as { status?: number }).status !== 1) {
              recusar('não consegui conferir o .gitignore da ponte', [curtoErro(e)]);
            }
          }
          const ignorados = saida.split('\0').filter(Boolean);
          if (ignorados.length) recusar('arquivos que o .gitignore da ponte ignora', ignorados);
        }
        f.etapas.push(`add (${staged.length} arquivos)`);
        if (staged.length) {
          const msg = sanearMensagem(
            r.mensagem_commit,
            `${t.codigo}: alterações de ${t.modelo ?? 'modelo'}`,
          );
          gitDaPonte(['commit', '-m', msg], pasta);
          f.etapas.push('commit');
        } else if (
          Number(gitDaPonte(['rev-list', '--count', 'origin/main..HEAD'], pasta).trim() || '0') ===
          0
        ) {
          throw new Error('o modelo disse "pronto", mas não há nada para commitar');
        }
      }
      dep.rodarSync('node', [join(dep.repo, 'tools', 'ci', 'limites.ts')], pasta, {
        HEAD_REF: branch,
        BASE_SHA: 'origin/main',
      });
      if (!f.etapas.includes('limites')) f.etapas.push('limites');
    } catch (e) {
      f.estado = 'recusada';
      f.ok = false;
      f.erro = curtoErro(e);
      return salvar(f);
    }
    // Marca ANTES do push: outra consulta, outra sessão ou uma queda não repetem o push.
    f.estado = 'finalizando';
    delete f.erro;
    if (retentativa) salvar(f);
    else {
      try {
        writeFileSync(marca, JSON.stringify(f, null, 2), { flag: 'wx' });
      } catch {
        return JSON.parse(readFileSync(marca, 'utf8')) as Finalizacao; // outra sessão já cuida
      }
    }
    try {
      gitDaPonte(['push', 'origin', `HEAD:refs/heads/${branch}`], pasta);
    } catch (e) {
      f.estado = 'push_falhou';
      f.erro = curtoErro(e);
      return salvar(f);
    }
    f.etapas.push('push');
    f.ok = true;
    if (f.comentario) {
      f.estado = 'ok'; // o comentário já foi tentado: só uma vez
      return salvar(f);
    }
    f.comentario = 'postando';
    salvar(f);
    try {
      const texto =
        typeof r.comentario_issue === 'string' && r.comentario_issue.trim()
          ? r.comentario_issue
          : String(r.resumo);
      dep.rodarSync(
        'gh',
        ['issue', 'comment', String(t.issue), '-R', repositorioGithub(), '--body-file', '-'],
        dep.repo,
        {},
        // `@` seguido de espaço invisível não notifica ninguém (o texto é do modelo)
        `Relatório do modelo ${t.modelo ?? '?'} (branch ${branch}), postado pela ponte.\n\n${texto.slice(0, 60_000).replace(/@/g, '@\u200b')}`,
      );
      f.comentario = 'postado';
      f.etapas.push('comentario');
    } catch (e) {
      f.comentario = 'falhou';
      f.erro_comentario = curtoErro(e);
    }
    f.estado = 'ok';
    return salvar(f);
  }

  function resumo(t: Tarefa) {
    return {
      id: t.id,
      issue: t.issue,
      codigo: t.codigo,
      rodada: t.rodada,
      situacao: situacao(t),
      criadaEm: t.criadaEm,
      ...(t.executor
        ? {
            executor: t.executor,
            tipo: t.tipo ?? 'trabalho',
            modelo: t.modeloId ?? t.modelo,
            branch: t.branch,
          }
        : {}),
    };
  }

  function detalhe(t: Tarefa) {
    const l = leitura(t);
    const base = { ...resumo(t), conversa: l.conversa ?? t.conversa ?? null };
    const sit = base.situacao;
    const fin = lerSaida(t.id, 'finalizacao.json');
    const extra = t.executor
      ? {
          worktree: t.worktree,
          custo: l.custo ?? null,
          tokens: l.tokens ?? null,
          ...(fin ? { finalizacao: JSON.parse(fin) as Finalizacao } : {}),
        }
      : {};
    if (sit === 'concluida') {
      return {
        ...base,
        ...extra,
        duracao_segundos: l.duracao ?? null,
        resposta: l.resposta,
      };
    }
    if (sit === 'falhou' || sit === 'interrompida') {
      return {
        ...base,
        ...extra,
        status_agy: l.status ?? null,
        resposta_texto: l.texto ?? null,
        fim_do_log: (lerSaida(t.id, 'erros.log') ?? '').split('\n').slice(-20).join('\n'),
      };
    }
    return base;
  }

  function achar(id: unknown, papel: Modelo['papel']): Modelo {
    if (typeof id !== 'string') throw new ErroDaFerramenta('modelos precisa ser uma lista de ids');
    const m = (dep.modelos ?? []).find((x) => x.id === id);
    if (!m) {
      throw new ErroDaFerramenta(
        `modelo "${id}" não está na lista aprovada (tools/ponte/modelos.json); só o dono acrescenta modelos`,
      );
    }
    if (m.papel !== papel) {
      throw new ErroDaFerramenta(
        `modelo "${id}" tem papel "${m.papel}", e aqui precisa de "${papel}"`,
      );
    }
    return m;
  }

  function responder(a: Record<string, unknown>) {
    if (typeof a.id !== 'string' || typeof a.mensagem !== 'string' || !a.mensagem.trim()) {
      throw new ErroDaFerramenta('id e mensagem são obrigatórios');
    }
    const anterior = ler(a.id);
    if (anterior.tipo === 'revisao') {
      throw new ErroDaFerramenta('parecer não tem rodada: peça outro com ponte_revisar');
    }
    if (anterior.worktree && existsSync(arquivo(anterior.id, 'worktree-removida'))) {
      throw new ErroDaFerramenta(`a worktree da tarefa ${anterior.id} já foi removida`);
    }
    const sit = situacao(anterior);
    if (sit === 'em_andamento')
      throw new ErroDaFerramenta(`a tarefa ${anterior.id} ainda está em andamento`);
    finalizar(anterior);
    const conversa = leitura(anterior).conversa ?? anterior.conversa;
    if (typeof conversa !== 'string') {
      throw new ErroDaFerramenta(
        `a tarefa ${anterior.id} não tem conversa do Gemini para continuar`,
      );
    }
    if (anterior.executor) exigirVagas(1);
    else exigirNenhumaEmAndamento();
    const raiz = anterior.pai ?? anterior.id;
    const rodada = anterior.rodada + 1;
    const t = {
      id: `${raiz}-r${rodada}`,
      issue: anterior.issue,
      codigo: anterior.codigo,
      rodada,
      pai: raiz,
      conversa,
      pedido: a.mensagem,
      criadaEm: dep.agora().toISOString(),
      ...(anterior.executor
        ? {
            executor: anterior.executor,
            modelo: anterior.modelo,
            modeloId: anterior.modeloId,
            branch: anterior.branch,
            worktree: anterior.worktree,
            tipo: anterior.tipo,
            comparacao: anterior.comparacao,
          }
        : {}),
    };
    if (existsSync(arquivo(t.id, 'tarefa.json'))) {
      throw new ErroDaFerramenta(
        `a rodada ${rodada} já existe (${t.id}); responda à rodada mais recente`,
      );
    }
    const criada = rodar(t, pedidoDeRodada({ ...t, pid: 0 }));
    return { ...resumo(criada), aviso: 'Rodando em segundo plano. Consulte com gemini_estado.' };
  }

  function estado(a: Record<string, unknown>) {
    if (a.id === undefined) return { tarefas: todas().map(resumo) };
    if (typeof a.id !== 'string') throw new ErroDaFerramenta('id inválido');
    const t = ler(a.id);
    finalizar(t);
    return detalhe(t);
  }

  function cancelar(a: Record<string, unknown>) {
    if (typeof a.id !== 'string') throw new ErroDaFerramenta('id é obrigatório');
    const t = ler(a.id);
    if (situacao(t) !== 'em_andamento')
      throw new ErroDaFerramenta(`a tarefa ${t.id} não está em andamento`);
    dep.matar(t.pid);
    writeFileSync(arquivo(t.id, 'cancelada'), dep.agora().toISOString());
    return resumo(t);
  }

  const ferramentas: Record<string, (a: Record<string, unknown>) => unknown> = {
    gemini_delegar(a) {
      const issue = a.issue;
      const codigo = a.codigo;
      const pedido = a.pedido;
      if (typeof issue !== 'number' || !Number.isInteger(issue) || issue < 1) {
        throw new ErroDaFerramenta('issue precisa ser um número inteiro positivo');
      }
      if (typeof codigo !== 'string' || !CODIGO.test(codigo)) {
        throw new ErroDaFerramenta('codigo precisa ser como B11, A15 ou V1');
      }
      if (typeof pedido !== 'string' || !pedido.trim()) throw new ErroDaFerramenta('pedido vazio');
      exigirNenhumaEmAndamento();
      prepararPasta();
      const agora = dep.agora();
      const t = {
        id: `${codigo}-${carimbo(agora)}`,
        issue,
        codigo,
        rodada: 1,
        pedido,
        criadaEm: agora.toISOString(),
      };
      const criada = rodar(t, pedidoInicial({ ...t, pid: 0 }, pastaTrabalho));
      return { ...resumo(criada), aviso: 'Rodando em segundo plano. Consulte com gemini_estado.' };
    },

    gemini_estado: estado,
    gemini_responder: responder,
    gemini_cancelar: cancelar,
    ponte_estado: estado,
    ponte_responder: responder,
    ponte_cancelar: cancelar,

    ponte_delegar(a) {
      const { issue, codigo, pedido, modo, modelos } = a;
      if (typeof issue !== 'number' || !Number.isInteger(issue) || issue < 1) {
        throw new ErroDaFerramenta('issue precisa ser um número inteiro positivo');
      }
      if (typeof codigo !== 'string' || !CODIGO_PONTE.test(codigo)) {
        throw new ErroDaFerramenta('codigo precisa ser como B11, A15 ou V1');
      }
      if (typeof pedido !== 'string' || !pedido.trim()) throw new ErroDaFerramenta('pedido vazio');
      if (modo !== 'comparar' && modo !== 'rapido') {
        throw new ErroDaFerramenta(
          'informe o modo: "rapido" (1 modelo) ou "comparar" (2 ou 3 modelos). Sem modo a ponte não delega: pergunte ao dono.',
        );
      }
      if (!Array.isArray(modelos) || new Set(modelos).size !== modelos.length) {
        throw new ErroDaFerramenta('modelos precisa ser uma lista de ids, sem repetir');
      }
      if (modo === 'rapido' && modelos.length !== 1) {
        throw new ErroDaFerramenta('o modo rapido usa exatamente 1 modelo');
      }
      if (modo === 'comparar' && (modelos.length < 2 || modelos.length > 3)) {
        throw new ErroDaFerramenta('o modo comparar usa 2 ou 3 modelos');
      }
      const modoOk: 'comparar' | 'rapido' = modo;
      const escolhidos = modelos.map((id) => achar(id, 'trabalho'));
      const branches = escolhidos.map((m) => nomeDaBranch(codigo, m.modelo));
      if (new Set(branches).size !== branches.length) {
        throw new ErroDaFerramenta('dois modelos dariam o mesmo nome de branch');
      }
      const { removidas, puladas } = limparAntigas();
      exigirVagas(escolhidos.length);

      const agora = dep.agora();
      const criadas: number[] = [];
      const pastas = branches.map((b) => join(raizWorktrees, b.replace('/', '-')));
      try {
        mkdirSync(raizWorktrees, { recursive: true });
        if (pastas.some((p) => existsSync(p))) {
          throw new ErroDaFerramenta(
            'já existe worktree desta issue e deste modelo; feche a anterior com ponte_escolher',
          );
        }
        dep.git(['fetch', 'origin', 'main'], dep.repo);
        pastas.forEach((pasta, i) => {
          dep.git(['worktree', 'add', '-b', branches[i]!, pasta, 'origin/main'], dep.repo);
          criadas.push(i);
        });
      } catch (e) {
        for (const i of criadas) {
          try {
            dep.git(['worktree', 'remove', '--force', pastas[i]!], dep.repo);
            dep.git(['branch', '-D', branches[i]!], dep.repo);
          } catch {
            /* melhor esforço */
          }
        }
        throw e;
      }

      const iniciadas: Tarefa[] = [];
      try {
        escolhidos.forEach((m, i) => {
          const t = {
            id: `${codigo}-${slugDoModelo(m.modelo)}-${carimbo(agora)}`,
            issue,
            codigo,
            rodada: 1,
            pedido,
            criadaEm: agora.toISOString(),
            executor: m.executor,
            modelo: m.modelo,
            modeloId: m.id,
            branch: branches[i]!,
            worktree: pastas[i]!,
            tipo: 'trabalho' as const,
            comparacao: modoOk,
          };
          iniciadas.push(rodar(t, pedidoParaModelo({ ...t, pid: 0 }, pastas[i]!)));
        });
      } catch (e) {
        for (const t of iniciadas) {
          dep.matar(t.pid);
          writeFileSync(arquivo(t.id, 'cancelada'), agora.toISOString());
        }
        throw e;
      }
      return {
        modo: modoOk,
        tarefas: iniciadas.map(resumo),
        worktrees_antigas_removidas: removidas,
        worktrees_antigas_puladas: puladas,
        aviso: 'Rodando em segundo plano. Consulte com ponte_estado.',
      };
    },

    ponte_revisar(a) {
      const { codigo, branch, modelo } = a;
      if (typeof codigo !== 'string' || !CODIGO_PONTE.test(codigo)) {
        throw new ErroDaFerramenta('codigo precisa ser como B11, A15 ou V1');
      }
      const prefixo = PREFIXOS[codigo.charAt(0)];
      if (
        typeof branch !== 'string' ||
        !branch.startsWith(`${prefixo}/${codigo}-`) || // com o `-`: B7 não casa B70
        !/^[a-z0-9-]+\/[A-Za-z0-9][A-Za-z0-9-]*$/.test(branch)
      ) {
        throw new ErroDaFerramenta(`branch precisa ser como ${prefixo}/${codigo}-{modelo}`);
      }
      const m = achar(modelo, 'revisao');
      // Um modelo nunca revisa a própria branch: vale pelo registro da ponte e pelo nome.
      const autora = todas().some(
        (t) =>
          t.branch === branch &&
          (t.tipo ?? 'trabalho') === 'trabalho' &&
          (t.modeloId === m.id || t.modelo === m.modelo),
      );
      if (autora || branch.endsWith(`-${slugDoModelo(m.modelo)}`)) {
        throw new ErroDaFerramenta(
          `o modelo "${m.id}" fez esta branch e não pode revisá-la; escolha outro revisor`,
        );
      }
      limparAntigas();
      exigirVagas(1);
      const agora = dep.agora();
      const slug = slugDoModelo(m.modelo);
      const id = `R-${codigo}-${slug}-${carimbo(agora)}`;
      const pasta = join(raizWorktrees, `rev-${codigo}-${slug}-${carimbo(agora)}`);
      mkdirSync(raizWorktrees, { recursive: true });
      dep.git(['fetch', 'origin', 'main', branch], dep.repo);
      dep.git(['worktree', 'add', '--detach', pasta, `origin/${branch}`], dep.repo);
      // O diff vai para DENTRO da worktree (external_directory é negado), fora de qualquer commit.
      const diff = join(pasta, '.ponte-revisao', 'diff.patch');
      mkdirSync(dirname(diff), { recursive: true });
      writeFileSync(diff, dep.git(['diff', `origin/main...origin/${branch}`], dep.repo));
      const t = {
        id,
        issue: 0,
        codigo,
        rodada: 1,
        pedido: `Revisar ${branch}`,
        criadaEm: agora.toISOString(),
        executor: m.executor,
        modelo: m.modelo,
        modeloId: m.id,
        branch,
        worktree: pasta,
        tipo: 'revisao' as const,
      };
      const criada = rodar(t, pedidoDeRevisao({ ...t, pid: 0 }, diff));
      return { ...resumo(criada), aviso: 'Rodando em segundo plano. Consulte com ponte_estado.' };
    },

    ponte_escolher(a) {
      const { codigo, vencedora } = a;
      if (typeof codigo !== 'string' || !CODIGO_PONTE.test(codigo)) {
        throw new ErroDaFerramenta('codigo precisa ser como B11, A15 ou V1');
      }
      if (typeof vencedora !== 'string' || !vencedora) {
        throw new ErroDaFerramenta('informe a vencedora');
      }
      const doCodigo = todas().filter((t) => t.executor && t.codigo === codigo);
      if (doCodigo.length === 0) {
        throw new ErroDaFerramenta(`nenhuma tarefa da ponte para ${codigo}`);
      }
      const ativa = doCodigo.find((t) => situacao(t) === 'em_andamento');
      if (ativa) throw new ErroDaFerramenta(`a tarefa ${ativa.id} ainda está em andamento`);
      const trabalho = doCodigo.filter((t) => t.tipo !== 'revisao');
      const branches = [...new Set(trabalho.map((t) => t.branch))];
      const v = trabalho.find(
        (t) => t.id === vencedora || t.modeloId === vencedora || t.branch === vencedora,
      );
      if (!v) {
        throw new ErroDaFerramenta(
          `"${vencedora}" não é uma das branches de ${codigo}: ${branches.join(', ')}`,
        );
      }
      for (const t of doCodigo) finalizar(t);
      const pastas = [...new Set(doCodigo.map((t) => t.worktree).filter((p): p is string => !!p))];
      const removidas: string[] = [];
      const puladas: Pulada[] = [];
      for (const p of pastas) {
        const r = removerWorktree(p);
        if (r.removida) removidas.push(p);
        else puladas.push({ pasta: p, motivo: r.motivo ?? '?' });
      }
      // A branch local das perdedoras sai junto (o remoto fica como registro), mas só se a
      // worktree foi removida e a branch local não tem nada que o remoto não tenha.
      const perdedoras = branches.filter((b): b is string => !!b && b !== v.branch);
      const branches_apagadas: string[] = [];
      const branches_mantidas: Pulada[] = [];
      for (const b of perdedoras) {
        const pastaB = trabalho.find((t) => t.branch === b)?.worktree;
        if (pastaB && !removidas.includes(pastaB)) {
          branches_mantidas.push({ pasta: b, motivo: 'a worktree não foi removida' });
          continue;
        }
        try {
          const local = dep.git(['rev-parse', '--verify', `refs/heads/${b}`], dep.repo).trim();
          const remoto = dep
            .git(['rev-parse', '--verify', `refs/remotes/origin/${b}`], dep.repo)
            .trim();
          if (local !== remoto) {
            branches_mantidas.push({ pasta: b, motivo: 'a branch local não está no remoto' });
            continue;
          }
          dep.git(['branch', '-D', b], dep.repo);
          branches_apagadas.push(b);
        } catch (e) {
          branches_mantidas.push({ pasta: b, motivo: curtoErro(e) });
        }
      }
      return {
        vencedora: v.branch,
        perdedoras,
        worktrees_removidas: removidas,
        worktrees_puladas: puladas,
        branches_locais_apagadas: branches_apagadas,
        branches_locais_mantidas: branches_mantidas,
        aviso:
          'Worktrees com mudanças sem commit não são removidas (sem --force). Remoto e PRs ficam como estão: fechar os PRs das perdedoras e o merge são do cto.',
      };
    },
  };

  const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05'];

  /** Trata uma mensagem JSON-RPC; devolve a resposta, ou null para notificações. */
  function tratar(msg: unknown): object | null {
    if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'requisição inválida' } };
    }
    const { id, method, params } = msg as {
      id?: string | number;
      method?: unknown;
      params?: unknown;
    };
    if (id === undefined) return null; // notificação (ex.: notifications/initialized)
    const responder = (result: object) => ({ jsonrpc: '2.0', id, result });
    const p = (typeof params === 'object' && params !== null ? params : {}) as Record<
      string,
      unknown
    >;

    switch (method) {
      case 'initialize': {
        const pedida = typeof p.protocolVersion === 'string' ? p.protocolVersion : '';
        return responder({
          protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'ponte-gemini', version: '0.2.0' },
          instructions:
            'Ponte Claude → Gemini (ADR-0034) e modelos aprovados (ADR-0036). Só o cto do Claude usa. ' +
            'Delegue com ponte_delegar (modo comparar ou rapido, escolhido pelo dono), acompanhe com ponte_estado, ' +
            'mande as ALTERAÇÕES com ponte_responder, peça parecer com ponte_revisar e feche com ponte_escolher. ' +
            'gemini_* continuam valendo.',
        });
      }
      case 'ping':
        return responder({});
      case 'tools/list':
        return responder({ tools: FERRAMENTAS });
      case 'tools/call': {
        const nome = typeof p.name === 'string' ? p.name : '';
        const fn = ferramentas[nome];
        if (!fn)
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `ferramenta desconhecida: ${nome}` },
          };
        const args = (
          typeof p.arguments === 'object' && p.arguments !== null ? p.arguments : {}
        ) as Record<string, unknown>;
        try {
          const r = fn(args);
          return responder({ content: [{ type: 'text', text: JSON.stringify(r, null, 2) }] });
        } catch (e) {
          const texto = e instanceof Error ? e.message : String(e);
          return responder({ content: [{ type: 'text', text: texto }], isError: true });
        }
      }
      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `método desconhecido: ${String(method)}` },
        };
    }
  }

  return { tratar };
}

function dependenciasReais(): Dependencias {
  const estado = process.env.XDG_STATE_HOME ?? join(homedir(), '.local', 'state');
  return {
    dir: process.env.PONTE_DIR ?? join(estado, 'meu-financeiro-ponte'),
    repo: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'),
    agy: process.env.PONTE_AGY ?? 'agy',
    agente: process.env.PONTE_AGENTE ?? 'gemini-cto',
    modelo: process.env.PONTE_MODELO ?? 'gemini-4-neon-xhigh',
    modo: process.env.PONTE_MODO || undefined,
    opencode: process.env.PONTE_OPENCODE ?? 'opencode',
    modelos: lerModelos(),
    worktreeFixa: process.env.PONTE_WORKTREE || undefined,
    git: (args, cwd) =>
      execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        env: ambienteSemGit(process.env) as NodeJS.ProcessEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
      }),
    rodarSync: (comando, args, cwd, env, entrada) =>
      execFileSync(comando, args, {
        cwd,
        encoding: 'utf8',
        input: entrada,
        env: { ...ambienteSemGit(process.env), ...env } as NodeJS.ProcessEnv,
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
      }),
    // O ambiente já vem montado por `rodar` (fechado para o opencode): nada é somado aqui.
    iniciar: (comando, args, cwd, env) => {
      const filho = spawn(comando, args, {
        cwd,
        detached: true,
        stdio: 'ignore',
        env: env as NodeJS.ProcessEnv,
      });
      filho.unref();
      if (filho.pid === undefined) throw new ErroDaFerramenta(`não consegui iniciar ${comando}`);
      return filho.pid;
    },
    vivo: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    },
    matar: (pid) => process.kill(-pid, 'SIGTERM'), // o grupo inteiro: sh e agy
    agora: () => new Date(),
  };
}

function main(): void {
  const ponte = criarPonte(dependenciasReais());
  const linhas = createInterface({ input: process.stdin });
  linhas.on('line', (linha) => {
    if (!linha.trim()) return;
    let msg: unknown;
    try {
      msg = JSON.parse(linha);
    } catch {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'JSON inválido' },
        }) + '\n',
      );
      return;
    }
    const r = ponte.tratar(msg);
    if (r) process.stdout.write(JSON.stringify(r) + '\n');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
