/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ambienteFechadoOpencode,
  ambienteSemGit,
  argsOpencode,
  arquivoProibido,
  COMANDOS_LEITURA,
  COMANDOS_TRABALHO,
  criarPonte,
  type Dependencias,
  extrairJson,
  lerEventosOpencode,
  lerModelos,
  type Modelo,
  nomeDaBranch,
  sanearMensagem,
  permissoesOpencode,
  slugDoModelo,
  validarModelos,
} from '../../tools/ponte/servidor';

// ADR-0036: modelos aprovados, opencode, comparar/rápido. Nada aqui chama agy nem opencode.

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ponte-modelos-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const MODELOS: Modelo[] = [
  { id: 'gem', executor: 'agy', modelo: 'gemini-4-neon-xhigh', papel: 'trabalho' },
  { id: 'pickle', executor: 'opencode', modelo: 'opencode/big-pickle', papel: 'trabalho' },
  { id: 'mimo', executor: 'opencode', modelo: 'opencode/mimo-v2.6-flash-free', papel: 'trabalho' },
  { id: 'flint', executor: 'opencode', modelo: 'opencode/flint-40b-free', papel: 'trabalho' },
  { id: 'rev-pickle', executor: 'opencode', modelo: 'opencode/big-pickle', papel: 'revisao' },
  { id: 'rev-gem', executor: 'agy', modelo: 'gemini-4-carbon-xhigh', papel: 'revisao' },
];

interface Chamada {
  comando: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

interface Opcoes {
  /** Saída do git por comando exato (args juntos por espaço). */
  saidasGit?: Record<string, string>;
  /** Comandos (prefixo dos args juntos) que o git falso recusa. */
  falhasGit?: string[];
  /** Comandos de rodarSync (comando) que falham. */
  falhasSync?: string[];
  /** Comandos de rodarSync que saem com este status (1 do check-ignore = nenhum ignorado). */
  statusSync?: Record<string, number>;
  /** Arquivos que o check-ignore da ponte diria que estão ignorados. */
  ignorados?: string[];
  /** Chamado quando o git falso recebe um push (a marca já deve estar no disco). */
  aoEmpurrar?: () => void;
}

const AMBIENTE = {
  PATH: '/usr/bin',
  HOME: '/home/dono',
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'C',
  TERM: 'xterm',
  XDG_STATE_HOME: '/s',
  OPENROUTER_API_KEY: 'chave-or',
  NVIDIA_API_KEY: 'chave-nv',
  GH_TOKEN: 'segredo-gh',
  GITHUB_TOKEN: 'segredo-gh2',
  SUPABASE_KEY: 'segredo-db',
  OPENCODE_CONFIG: '/fora/config.json',
};

function falsa(extra: Partial<Dependencias> = {}, op: Opcoes = {}) {
  const chamadas: Chamada[] = [];
  const git: { args: string[]; cwd: string }[] = [];
  const sync: {
    comando: string;
    args: string[];
    cwd: string;
    env: Record<string, string>;
    entrada?: string;
  }[] = [];
  const vivos = new Set<number>();
  const ramos = new Map<string, string>();
  let pid = 100;
  let agora = new Date('2026-12-08T12:00:00Z');
  const dep: Dependencias = {
    dir,
    repo: '/repo',
    agy: 'agy',
    agente: 'gemini-cto',
    modelo: 'gemini-4-neon-xhigh',
    opencode: 'opencode',
    modelos: MODELOS,
    ambiente: AMBIENTE,
    git: (args, cwd) => {
      git.push({ args, cwd });
      // chave: os args sem os `-c x=y` que a ponte põe na frente
      const limpo = [...args];
      while (limpo[0] === '-c') limpo.splice(0, 2);
      const chave = limpo.join(' ');
      if (chave.startsWith('push')) op.aoEmpurrar?.();
      if ((op.falhasGit ?? []).some((f) => chave.startsWith(f)))
        throw new Error(`git ${chave} falhou`);
      if (limpo[0] === 'worktree' && limpo[1] === 'add') {
        const pasta = limpo.find((x) => x.startsWith(`${dir}/worktrees/`));
        if (pasta) {
          mkdirSync(pasta, { recursive: true });
          // o .git de uma worktree de verdade: um arquivo apontando para o gitdir da cópia da ponte
          writeFileSync(join(pasta, '.git'), `gitdir: /repo/.git/worktrees/${basename(pasta)}\n`);
          if (limpo.includes('-b')) ramos.set(pasta, limpo[limpo.indexOf('-b') + 1]!);
        }
      }
      if (op.saidasGit?.[chave] !== undefined) return op.saidasGit[chave];
      if (chave === 'symbolic-ref --short HEAD') return ramos.get(cwd) ?? '';
      if (chave === 'remote get-url origin') return 'git@github.com:dono/repo.git';
      return '';
    },
    rodarSync: (comando, args, cwd, env, entrada) => {
      sync.push({ comando, args, cwd, env, entrada });
      if ((op.falhasSync ?? []).includes(comando)) throw new Error(`${comando} falhou`);
      const status = op.statusSync?.[comando];
      if (status !== undefined)
        throw Object.assign(new Error(`${comando} saiu com ${status}`), { status });
      if (comando === 'git' && op.ignorados) return op.ignorados.join('\0') + '\0';
      return '';
    },
    iniciar: (comando, args, cwd, env) => {
      chamadas.push({ comando, args, cwd, env });
      vivos.add(pid);
      return pid++;
    },
    vivo: (p) => vivos.has(p),
    matar: (p) => vivos.delete(p),
    agora: () => agora,
    ...extra,
  };
  return {
    ponte: criarPonte(dep),
    chamadas,
    git,
    sync,
    vivos,
    avancar: (ms: number) => {
      agora = new Date(agora.getTime() + ms);
    },
  };
}

type F = ReturnType<typeof falsa>;

function chamar(f: F, name: string, args: Record<string, unknown> = {}) {
  const r = f.ponte.tratar({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  }) as { result: { content: { text: string }[]; isError?: boolean } };
  const texto = r.result.content[0]?.text ?? '';
  return {
    erro: r.result.isError === true,
    texto,
    json: () => JSON.parse(texto) as Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}

const BASE = { issue: 204, codigo: 'B7', pedido: 'Faça a B7.' };
const delegar = (f: F, modo: unknown, modelos: string[]) =>
  chamar(f, 'ponte_delegar', { ...BASE, modo, modelos });

const RESPOSTA = {
  situacao: 'pronto',
  resumo: 'feito',
  branch: 'parte-b/B7-opencode-big-pickle',
  commits: ['abc'],
  qa: { veredito: 'PASS', comentario: 'ok' },
  revisao_gemini: { veredito: 'nao_rodou', achados: [] },
  comandos: [],
  pendencias: [],
  perguntas_para_o_claude: [],
};

const RESPOSTA_OC = {
  ...RESPOSTA,
  mensagem_commit: 'B7: tela de importação',
  comentario_issue: '## Relatório\n\nTudo certo.',
};

const jsonl = (...eventos: object[]) => eventos.map((e) => JSON.stringify(e)).join('\n') + '\n';

/** Simula o fim de uma tarefa: grava saída e código como o sh da ponte gravaria. */
function terminar(f: F, i: number, saida: string, codigo = 0) {
  const env = f.chamadas[i]!.env;
  writeFileSync(env.PONTE_SAIDA!, saida);
  writeFileSync(env.PONTE_ERROS!, 'log\n');
  writeFileSync(env.PONTE_CODIGO!, `${codigo}\n`);
}

const SAIDA_OPENCODE = jsonl(
  { type: 'step_start', sessionID: 'ses_1', part: {} },
  {
    type: 'text',
    sessionID: 'ses_1',
    part: { text: '```json\n' + JSON.stringify(RESPOSTA_OC) + '\n```' },
  },
  {
    type: 'step_finish',
    sessionID: 'ses_1',
    part: { cost: 0.5, tokens: { input: 10, output: 5, reasoning: 0 } },
  },
);

describe('modelos.json', () => {
  it('o arquivo real é versionado, tem o formato certo e só modelos dos executores conhecidos', () => {
    const bruto = JSON.parse(readFileSync('tools/ponte/modelos.json', 'utf8')) as unknown;
    const modelos = validarModelos(bruto);
    expect(lerModelos()).toEqual(modelos);
    // Lista aprovada pelo dono em 08/12/2026 (docs/equipes/MODELOS.md): cada modelo com papel
    // de trabalho e de revisão; nada de modelo pago do OpenRouter (sem `:free`).
    for (const m of modelos) {
      if (m.executor === 'agy') expect(m.modelo).toMatch(/^gemini-4-(neon|hydrogen|carbon)-/);
      else expect(m.modelo).toMatch(/^(nvidia\/|opencode\/|openrouter\/.+:free$)/);
    }
    const trabalho = new Set(modelos.filter((m) => m.papel === 'trabalho').map((m) => m.modelo));
    const revisao = new Set(modelos.filter((m) => m.papel === 'revisao').map((m) => m.modelo));
    expect(revisao).toEqual(trabalho);
  });

  it('valida o formato { id, executor, modelo, papel }', () => {
    const bom = { id: 'a', executor: 'opencode', modelo: 'opencode/big-pickle', papel: 'trabalho' };
    expect(validarModelos({ modelos: [bom] })).toEqual([bom]);
    expect(() => validarModelos({ modelos: [{ ...bom, executor: 'outro' }] })).toThrow();
    expect(() => validarModelos({ modelos: [{ ...bom, papel: 'chefe' }] })).toThrow();
    expect(() => validarModelos({ modelos: [{ ...bom, extra: 1 }] })).toThrow();
    expect(() => validarModelos({ modelos: [{ ...bom, modelo: '--auto' }] })).toThrow();
    expect(() => validarModelos({ modelos: [bom, bom] })).toThrow(/repetido/);
    expect(() => validarModelos({ modelos: [], outra: 1 })).toThrow();
    expect(() => validarModelos([])).toThrow();
  });
});

describe('ponte_delegar: modo, lista e limite', () => {
  it('recusa sem modo (e com modo inválido), sem iniciar nada', () => {
    const f = falsa();
    const r = chamar(f, 'ponte_delegar', { ...BASE, modelos: ['pickle'] });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain('modo');
    expect(delegar(f, 'turbo', ['pickle']).erro).toBe(true);
    expect(f.chamadas).toHaveLength(0);
    expect(f.git).toHaveLength(0);
  });

  it('rapido exige 1 modelo; comparar exige 2 ou 3', () => {
    const f = falsa();
    expect(delegar(f, 'rapido', ['pickle', 'mimo']).erro).toBe(true);
    expect(delegar(f, 'rapido', []).erro).toBe(true);
    expect(delegar(f, 'comparar', ['pickle']).erro).toBe(true);
    expect(delegar(f, 'comparar', ['pickle', 'mimo', 'flint', 'gem']).erro).toBe(true);
    expect(delegar(f, 'comparar', ['pickle', 'pickle']).erro).toBe(true);
    expect(f.chamadas).toHaveLength(0);
  });

  it('recusa modelo fora da lista e modelo com papel de revisão', () => {
    const f = falsa();
    const fora = delegar(f, 'rapido', ['gpt-qualquer']);
    expect(fora.erro).toBe(true);
    expect(fora.texto).toContain('lista aprovada');
    expect(delegar(f, 'rapido', ['rev-pickle']).texto).toContain('papel');
    expect(f.chamadas).toHaveLength(0);
  });

  it('com a lista real (vazia), nenhum modelo vale', () => {
    const f = falsa({ modelos: lerModelos() });
    expect(delegar(f, 'rapido', ['pickle']).erro).toBe(true);
  });

  it('no máximo 3 tarefas ao mesmo tempo', () => {
    const f = falsa();
    expect(delegar(f, 'comparar', ['pickle', 'mimo']).erro).toBe(false);
    const quarta = chamar(f, 'ponte_delegar', {
      ...BASE,
      codigo: 'B8',
      modo: 'comparar',
      modelos: ['pickle', 'mimo'],
    });
    expect(quarta.erro).toBe(true);
    expect(quarta.texto).toContain('limite de 3');
    expect(f.chamadas).toHaveLength(2);
    // uma vaga sobra
    const ok = chamar(f, 'ponte_delegar', {
      ...BASE,
      codigo: 'B8',
      modo: 'rapido',
      modelos: ['flint'],
    });
    expect(ok.erro).toBe(false);
    expect(f.chamadas).toHaveLength(3);
  });
});

describe('ponte_delegar: worktrees e branches', () => {
  it('cada modelo tem a própria worktree e branch, sob PONTE_DIR', () => {
    const f = falsa();
    const r = delegar(f, 'comparar', ['gem', 'pickle', 'mimo']).json();
    expect(r.tarefas.map((t: { branch: string }) => t.branch)).toEqual([
      'parte-b/B7-gemini-4-neon-xhigh',
      'parte-b/B7-opencode-big-pickle',
      'parte-b/B7-opencode-mimo-v2-6-flash-free',
    ]);
    const adds = f.git.filter((g) => g.args[1] === 'add').map((g) => g.args);
    expect(adds).toEqual([
      [
        'worktree',
        'add',
        '-b',
        'parte-b/B7-gemini-4-neon-xhigh',
        join(dir, 'worktrees', 'parte-b-B7-gemini-4-neon-xhigh'),
        'origin/main',
      ],
      [
        'worktree',
        'add',
        '-b',
        'parte-b/B7-opencode-big-pickle',
        join(dir, 'worktrees', 'parte-b-B7-opencode-big-pickle'),
        'origin/main',
      ],
      [
        'worktree',
        'add',
        '-b',
        'parte-b/B7-opencode-mimo-v2-6-flash-free',
        join(dir, 'worktrees', 'parte-b-B7-opencode-mimo-v2-6-flash-free'),
        'origin/main',
      ],
    ]);
    const cwds = f.chamadas.map((c) => c.cwd);
    expect(new Set(cwds).size).toBe(3);
    for (const c of cwds) expect(c.startsWith(join(dir, 'worktrees'))).toBe(true);
    expect(f.git.every((g) => g.cwd === '/repo')).toBe(true);
  });

  it('nomes de branch: prefixo pela parte, modelo em minúsculas, / e . viram -', () => {
    expect(slugDoModelo('Opencode/DeepSeek-V4.1-Flash')).toBe('opencode-deepseek-v4-1-flash');
    expect(nomeDaBranch('B7', 'gemini-4-neon-xhigh')).toBe('parte-b/B7-gemini-4-neon-xhigh');
    expect(nomeDaBranch('A3', 'opencode/big-pickle')).toBe('parte-a/A3-opencode-big-pickle');
    expect(nomeDaBranch('V1', 'x.y/z')).toBe('integracao/V1-x-y-z');
    expect(() => nomeDaBranch('X1', 'x')).toThrow();
  });

  it('os nomes de branch gerados passam no limites.ts', async () => {
    const { verificarLimites } = await import('../../tools/ci/limites');
    for (const [codigo, arq] of [
      ['A3', 'src/domain/a.ts'],
      ['B7', 'src/components/a.tsx'],
      ['V1', 'README.md'],
    ] as const) {
      expect(verificarLimites(nomeDaBranch(codigo, 'opencode/Big.Pickle'), [arq]).ok).toBe(true);
    }
  });

  it('se uma worktree falhar, desfaz as outras e não inicia nada', () => {
    let n = 0;
    const f = falsa({
      git: (args) => {
        if (args[1] === 'add' && ++n === 2) throw new Error('git falhou');
        return '';
      },
    });
    const r = delegar(f, 'comparar', ['pickle', 'mimo']);
    expect(r.erro).toBe(true);
    expect(f.chamadas).toHaveLength(0);
  });
});

describe('opencode: argumentos e permissões', () => {
  it('chama sempre com --standalone, --format json e -m, e nunca com --auto', () => {
    const f = falsa();
    delegar(f, 'rapido', ['pickle']);
    const c = f.chamadas[0]!;
    const i = c.args.indexOf('opencode');
    const args = c.args.slice(i + 1);
    expect(c.args[i]).toBe('opencode');
    expect(args.slice(0, 6)).toEqual([
      'run',
      '--standalone',
      '--format',
      'json',
      '-m',
      'opencode/big-pickle',
    ]);
    expect(args).not.toContain('--auto');
    expect(args).not.toContain('--session');
    expect(args[6]).toContain('issue #204 (B7)');
    expect(args[6]).toContain('"situacao"'); // o esquema vai no pedido
    expect(argsOpencode('m/x', 'p', 'ses_9')).toEqual([
      'run',
      '--standalone',
      '--format',
      'json',
      '-m',
      'm/x',
      '--session',
      'ses_9',
      'p',
    ]);
  });

  it('a config vai inline em OPENCODE_CONFIG_CONTENT (sem arquivo, sem OPENCODE_CONFIG) e começa negando tudo', () => {
    const f = falsa();
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    const env = f.chamadas[0]!.env;
    expect(env.OPENCODE_CONFIG).toBeUndefined();
    expect(existsSync(join(dir, 'tarefas', id, 'opencode.json'))).toBe(false);
    const texto = env.OPENCODE_CONFIG_CONTENT!;
    const o = JSON.parse(texto) as { permission: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(Object.keys(o.permission)[0]).toBe('*');
    expect(o.permission['*']).toBe('deny');
    expect(o.permission.edit).toBe('allow'); // caminho absoluto em edit não casa no v2.4.6
    expect(o.permission.external_directory).toBe('deny');
    for (const ferramenta of ['shell', 'bash']) {
      const regras = o.permission[ferramenta] as Record<string, string>;
      expect(Object.keys(regras)[0]).toBe('*');
      expect(regras['*']).toBe('deny');
      expect(Object.keys(regras).slice(1)).toEqual([
        'git status',
        'git diff',
        'git diff --stat',
        'git log --oneline -20',
        'pnpm install --frozen-lockfile',
        'pnpm typecheck',
        'pnpm lint',
        'pnpm test',
        'pnpm format:check',
        'pnpm build',
      ]);
      // nada de curinga, de git de escrita nem de gh
      for (const k of Object.keys(regras).slice(1)) expect(k).not.toContain('*');
      expect(Object.keys(regras).join('|')).not.toMatch(
        /git (add|commit|push|fetch|merge|switch)|gh /,
      );
    }
    expect(COMANDOS_TRABALHO).toContain('pnpm test');
    expect(texto).not.toMatch(/key|token|secret/i);
  });

  it('read libera tudo, menos .env* e private/', () => {
    const f = falsa();
    delegar(f, 'rapido', ['pickle']);
    const o = JSON.parse(f.chamadas[0]!.env.OPENCODE_CONFIG_CONTENT!) as {
      permission: { read: Record<string, string> };
    };
    expect(o.permission.read).toEqual({
      '*': 'allow',
      '*.env': 'deny',
      '*.env.*': 'deny',
      '.env*': 'deny',
      'private/**': 'deny',
    });
  });

  it('recusa a rodada se a worktree tiver opencode.json, opencode.jsonc ou .opencode/', () => {
    for (const nome of ['opencode.json', 'opencode.jsonc', '.opencode']) {
      const f = falsa();
      const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
      terminar(f, 0, SAIDA_OPENCODE);
      f.vivos.clear();
      const pasta = f.chamadas[0]!.cwd;
      if (nome === '.opencode') mkdirSync(join(pasta, nome));
      else writeFileSync(join(pasta, nome), '{"permission":{"*":"allow"}}');
      const r = chamar(f, 'ponte_responder', { id, mensagem: 'ajuste' });
      expect(r.erro).toBe(true);
      expect(r.texto).toContain(nome);
      expect(f.chamadas).toHaveLength(1);
      rmSync(join(dir, 'worktrees'), { recursive: true, force: true });
      rmSync(join(dir, 'tarefas'), { recursive: true, force: true });
    }
  });

  it('a delegação inicial também recusa worktree com config do opencode', () => {
    // a branch do modelo nasce de origin/main; se a main trouxer opencode.json, a pasta já o tem
    const f = falsa({
      git: (args) => {
        if (args[1] === 'add') {
          const pasta = args.find((x) => x.startsWith(`${dir}/worktrees/`))!;
          mkdirSync(pasta, { recursive: true });
          writeFileSync(join(pasta, 'opencode.json'), '{}');
        }
        return '';
      },
    });
    const r = delegar(f, 'rapido', ['pickle']);
    expect(r.erro).toBe(true);
    expect(f.chamadas).toHaveLength(0);
  });

  it('recusa tarefa do opencode sem branch (nada de ?? "")', () => {
    const f = falsa();
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    // adultera o registro: sem branch
    const caminho = join(dir, 'tarefas', id, 'tarefa.json');
    const t = JSON.parse(readFileSync(caminho, 'utf8')) as Record<string, unknown>;
    delete t.branch;
    writeFileSync(caminho, JSON.stringify(t));
    terminar(f, 0, SAIDA_OPENCODE);
    f.vivos.clear();
    const r = chamar(f, 'ponte_responder', { id, mensagem: 'ajuste' });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain('sem branch');
    expect(f.chamadas).toHaveLength(1);
  });

  it('o revisor só lê: sem edição e só git de leitura, comandos exatos', () => {
    const o = permissoesOpencode(true).permission;
    expect(o.edit).toBe('deny');
    expect(o.external_directory).toBe('deny');
    expect(Object.keys(o.shell)).toEqual([
      '*',
      'git status',
      'git diff',
      'git diff --stat',
      'git log --oneline -20',
    ]);
    expect(COMANDOS_LEITURA).toHaveLength(4);
  });
});

describe('opencode: ambiente fechado', () => {
  it('o opencode só recebe PATH, HOME, LANG, LC_*, TERM, XDG_* e as chaves de provedor listadas', () => {
    const f = falsa();
    delegar(f, 'rapido', ['pickle']);
    const env = f.chamadas[0]!.env;
    expect(Object.keys(env).sort()).toEqual(
      [
        'HOME',
        'LANG',
        'LC_ALL',
        'NVIDIA_API_KEY',
        'OPENCODE_CONFIG_CONTENT',
        'OPENROUTER_API_KEY',
        'PATH',
        'PONTE_CODIGO',
        'PONTE_ERROS',
        'PONTE_SAIDA',
        'TERM',
        'XDG_STATE_HOME',
      ].sort(),
    );
    for (const k of ['GH_TOKEN', 'GITHUB_TOKEN', 'SUPABASE_KEY', 'OPENCODE_CONFIG']) {
      expect(env[k]).toBeUndefined();
    }
    expect(ambienteFechadoOpencode({ PATH: 'p', GH_TOKEN: 'x' }, { A: 'b' })).toEqual({
      PATH: 'p',
      A: 'b',
    });
  });
});

describe('opencode: leitura da saída', () => {
  it('lê sessão, custo, tokens e o JSON final (com cerca de código)', () => {
    const ev = lerEventosOpencode(SAIDA_OPENCODE);
    expect(ev).toMatchObject({ sessao: 'ses_1', custo: 0.5, tokens: 15 });
    expect(extrairJson(ev.textos)).toEqual(RESPOSTA_OC);
    expect(extrairJson(['sem json'])).toBeNull();
    expect(extrairJson(['antes {"a": 1} depois'])).toEqual({ a: 1 });
  });

  it('ponte_estado devolve a resposta validada; JSON fora do esquema é falha', () => {
    const f = falsa();
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    terminar(f, 0, SAIDA_OPENCODE);
    expect(chamar(f, 'ponte_estado', { id }).json()).toMatchObject({
      situacao: 'concluida',
      conversa: 'ses_1',
      resposta: RESPOSTA_OC,
      custo: 0.5,
      tokens: 15,
      modelo: 'pickle',
    });
    terminar(
      f,
      0,
      jsonl({ type: 'text', sessionID: 's', part: { text: '{"situacao":"pronto"}' } }),
    );
    expect(chamar(f, 'ponte_estado', { id }).json().situacao).toBe('falhou');
    terminar(f, 0, SAIDA_OPENCODE, 1);
    expect(chamar(f, 'ponte_estado', { id }).json().situacao).toBe('falhou');
  });

  it('ponte_responder continua a sessão (--session) na mesma worktree', () => {
    const f = falsa();
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    terminar(f, 0, SAIDA_OPENCODE);
    f.vivos.clear();
    const r = chamar(f, 'ponte_responder', { id, mensagem: 'ALTERAÇÕES: falta teste.' });
    expect(r.json()).toMatchObject({
      id: `${id}-r2`,
      rodada: 2,
      branch: 'parte-b/B7-opencode-big-pickle',
    });
    const c = f.chamadas[1]!;
    const args = c.args.slice(c.args.indexOf('opencode') + 1);
    expect(args.slice(0, 8)).toEqual([
      'run',
      '--standalone',
      '--format',
      'json',
      '-m',
      'opencode/big-pickle',
      '--session',
      'ses_1',
    ]);
    expect(args).not.toContain('--auto');
    expect(c.cwd).toBe(f.chamadas[0]!.cwd);
    expect(c.env.OPENCODE_CONFIG_CONTENT).toBeDefined();
    expect(c.env.PONTE_SAIDA).toContain(`${id}-r2`);
  });
});

describe('agy por ponte_delegar', () => {
  it('usa o agy com o modelo escolhido, na worktree da branch', () => {
    const f = falsa();
    delegar(f, 'rapido', ['gem']);
    const c = f.chamadas[0]!;
    const agy = c.args.slice(c.args.indexOf('agy'));
    expect(agy).toContain('--model');
    expect(agy[agy.indexOf('--model') + 1]).toBe('gemini-4-neon-xhigh');
    expect(agy[agy.indexOf('--agent') + 1]).toBe('gemini-cto');
    expect(agy[agy.indexOf('--settings') + 1]).toBe(
      JSON.stringify({
        permissions: {
          allow: ['read_file', 'run_command', `read_file(${join(c.cwd, '.git')})`],
        },
      }),
    );
    expect(c.env.OPENCODE_CONFIG_CONTENT).toBeUndefined();
    expect(c.env.GH_TOKEN).toBe('segredo-gh'); // o agy segue como antes (Emenda 1)
  });
});

describe('ponte_revisar', () => {
  const rev = (f: F, modelo: string, branch = 'parte-b/B7-opencode-big-pickle') =>
    chamar(f, 'ponte_revisar', { codigo: 'B7', branch, modelo });

  it('o revisor não pode ser o modelo que fez a branch (pelo registro e pelo nome)', () => {
    const f = falsa();
    delegar(f, 'rapido', ['pickle']);
    const r = rev(f, 'rev-pickle'); // mesmo modelo (opencode/big-pickle), outro papel
    expect(r.erro).toBe(true);
    expect(r.texto).toContain('não pode revisá-la');
    // branch feita fora da ponte: vale o nome
    expect(rev(makeFora(), 'rev-pickle').erro).toBe(true);
    expect(f.chamadas).toHaveLength(1);
  });

  function makeFora() {
    return falsa();
  }

  it('recusa modelo de trabalho como revisor e modelo fora da lista', () => {
    const f = falsa();
    expect(rev(f, 'pickle', 'parte-b/B7-gemini-4-neon-xhigh').texto).toContain('papel');
    expect(rev(f, 'nao-existe', 'parte-b/B7-gemini-4-neon-xhigh').texto).toContain(
      'lista aprovada',
    );
  });

  it('recusa branch de outro código ou com texto estranho', () => {
    const f = falsa();
    expect(rev(f, 'rev-gem', 'parte-b/B8-x').erro).toBe(true);
    expect(rev(f, 'rev-gem', 'parte-b/B7-x; rm -rf').erro).toBe(true);
    expect(f.git).toHaveLength(0);
  });

  it('só lê: worktree solta na branch, diff em arquivo, permissões de leitura, parecer validado', () => {
    const f = falsa();
    delegar(f, 'rapido', ['pickle']);
    const r = rev(f, 'rev-gem');
    expect(r.erro).toBe(false);
    const { id } = r.json();
    const add = f.git.find((g) => g.args[0] === 'worktree' && g.args.includes('--detach'))!;
    expect(add.args[4]).toBe('origin/parte-b/B7-opencode-big-pickle');
    expect(f.git.some((g) => g.args[0] === 'push')).toBe(false);
    const c = f.chamadas[1]!;
    const agy = c.args.slice(c.args.indexOf('agy'));
    expect(agy).not.toContain('--agent');
    expect(agy[agy.indexOf('--settings') + 1]).not.toContain('run_command');
    expect(agy[agy.indexOf('--print') + 1]).toContain('Só leia');
    const parecer = { veredito: 'ALTERACOES', resumo: 'falta teste', achados: ['x'] };
    terminar(
      f,
      1,
      JSON.stringify({
        event: 'result',
        result: { status: 'SUCCESS', structured_output: parecer },
      }),
    );
    expect(chamar(f, 'ponte_estado', { id }).json()).toMatchObject({
      situacao: 'concluida',
      tipo: 'revisao',
      resposta: parecer,
    });
    terminar(
      f,
      1,
      JSON.stringify({
        event: 'result',
        result: { status: 'SUCCESS', structured_output: { x: 1 } },
      }),
    );
    expect(chamar(f, 'ponte_estado', { id }).json().situacao).toBe('falhou');
    expect(chamar(f, 'ponte_responder', { id, mensagem: 'x' }).texto).toContain('parecer');
  });

  it('revisor opencode: permissões só de leitura, comandos exatos', () => {
    const f = falsa({
      modelos: [
        ...MODELOS,
        { id: 'rev-oc', executor: 'opencode', modelo: 'opencode/flint-40b-free', papel: 'revisao' },
      ],
    });
    const r = rev(f, 'rev-oc', 'parte-b/B7-gemini-4-neon-xhigh');
    expect(r.erro).toBe(false);
    const cfg = JSON.parse(f.chamadas[0]!.env.OPENCODE_CONFIG_CONTENT!) as {
      permission: { edit: string; external_directory: string; shell: Record<string, string> };
    };
    expect(cfg.permission.edit).toBe('deny');
    expect(cfg.permission.external_directory).toBe('deny');
    expect(Object.keys(cfg.permission.shell)).toEqual([
      '*',
      'git status',
      'git diff',
      'git diff --stat',
      'git log --oneline -20',
    ]);
  });

  it('o diff vai para dentro da worktree do revisor, fora de qualquer commit', () => {
    const f = falsa(
      {},
      { saidasGit: { 'diff origin/main...origin/parte-b/B7-gemini-4-neon-xhigh': 'DIFF-AQUI' } },
    );
    const r = rev(f, 'rev-pickle', 'parte-b/B7-gemini-4-neon-xhigh');
    expect(r.erro).toBe(false);
    const pasta = f.chamadas[0]!.cwd;
    const diff = join(pasta, '.ponte-revisao', 'diff.patch');
    expect(readFileSync(diff, 'utf8')).toBe('DIFF-AQUI');
    expect(f.chamadas[0]!.args.join(' ')).toContain(diff);
  });

  it('B7 não casa B70, e a branch precisa de "-" depois do código', () => {
    const f = falsa();
    expect(rev(f, 'rev-gem', 'parte-b/B70-gemini-4-neon-xhigh').erro).toBe(true);
    expect(rev(f, 'rev-gem', 'parte-b/B7').erro).toBe(true);
    expect(rev(f, 'rev-gem', 'parte-b/B7-opencode-big-pickle').erro).toBe(false);
  });
});

describe('ponte_escolher e limpeza', () => {
  it('remove as worktrees (sem --force) e a branch local da perdedora, sem mexer no remoto', () => {
    const f = falsa();
    delegar(f, 'comparar', ['pickle', 'mimo']);
    f.vivos.clear();
    const antes = f.git.length;
    const r = chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'pickle' });
    expect(r.erro).toBe(false);
    const perdedora = 'parte-b/B7-opencode-mimo-v2-6-flash-free';
    expect(r.json()).toMatchObject({
      vencedora: 'parte-b/B7-opencode-big-pickle',
      perdedoras: [perdedora],
      branches_locais_apagadas: [perdedora],
      worktrees_puladas: [],
    });
    const novos = f.git.slice(antes).map((g) => g.args);
    expect(novos.filter((a) => a[1] === 'remove')).toHaveLength(2);
    expect(novos.some((a) => a.includes('--force'))).toBe(false);
    expect(novos).toContainEqual(['branch', '-D', perdedora]);
    expect(novos).not.toContainEqual(['branch', '-D', 'parte-b/B7-opencode-big-pickle']);
    expect(f.git.some((g) => g.args[0] === 'push')).toBe(false);
  });

  it('pula a worktree com mudança sem commit, diz isso, e mantém a branch dela', () => {
    const f = falsa({}, { saidasGit: { 'status --porcelain': ' M src/x.ts' } });
    delegar(f, 'comparar', ['pickle', 'mimo']);
    f.vivos.clear();
    const r = chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'pickle' }).json();
    expect(r.worktrees_removidas).toEqual([]);
    expect(r.worktrees_puladas).toHaveLength(2);
    expect(r.worktrees_puladas[0].motivo).toContain('sem commit');
    expect(r.branches_locais_apagadas).toEqual([]);
    expect(f.git.some((g) => g.args[1] === 'remove' || g.args[0] === 'branch')).toBe(false);
    expect(f.git.some((g) => g.args.includes('--force'))).toBe(false);
  });

  it('não apaga a branch local da perdedora se ela não está no remoto', () => {
    const perdedora = 'parte-b/B7-opencode-mimo-v2-6-flash-free';
    const f = falsa(
      {},
      {
        saidasGit: {
          [`rev-parse --verify refs/heads/${perdedora}`]: 'aaa',
          [`rev-parse --verify refs/remotes/origin/${perdedora}`]: 'bbb',
        },
      },
    );
    delegar(f, 'comparar', ['pickle', 'mimo']);
    f.vivos.clear();
    const r = chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'pickle' }).json();
    expect(r.branches_locais_apagadas).toEqual([]);
    expect(r.branches_locais_mantidas[0].motivo).toContain('não está no remoto');
  });

  it('recusa vencedora desconhecida, tarefa em andamento e código sem tarefas', () => {
    const f = falsa();
    delegar(f, 'comparar', ['pickle', 'mimo']);
    expect(chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'pickle' }).texto).toContain(
      'andamento',
    );
    f.vivos.clear();
    expect(chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'outra' }).erro).toBe(true);
    expect(chamar(f, 'ponte_escolher', { codigo: 'B9', vencedora: 'pickle' }).erro).toBe(true);
  });

  it('remove sozinha as worktrees paradas há mais de 7 dias, e só elas', () => {
    const f = falsa();
    delegar(f, 'rapido', ['pickle']);
    f.vivos.clear();
    f.avancar(6 * 86_400_000);
    chamar(f, 'ponte_delegar', { ...BASE, codigo: 'B8', modo: 'rapido', modelos: ['mimo'] });
    expect(f.git.some((g) => g.args[1] === 'remove')).toBe(false);
    f.vivos.clear();
    f.avancar(2 * 86_400_000); // a B7 tem 8 dias, a B8 tem 2
    const r = chamar(f, 'ponte_delegar', {
      ...BASE,
      codigo: 'B9',
      modo: 'rapido',
      modelos: ['flint'],
    });
    expect(r.json().worktrees_antigas_removidas).toEqual([
      join(dir, 'worktrees', 'parte-b-B7-opencode-big-pickle'),
    ]);
    expect(f.git.filter((g) => g.args[1] === 'remove')).toHaveLength(1);
  });

  it('a limpeza de 7 dias pula worktree com mudança sem commit e nunca usa --force', () => {
    const f = falsa({}, { saidasGit: { 'status --porcelain': '?? novo.ts' } });
    delegar(f, 'rapido', ['pickle']);
    f.vivos.clear();
    f.avancar(8 * 86_400_000);
    const r = chamar(f, 'ponte_delegar', {
      ...BASE,
      codigo: 'B8',
      modo: 'rapido',
      modelos: ['mimo'],
    }).json();
    expect(r.worktrees_antigas_removidas).toEqual([]);
    expect(r.worktrees_antigas_puladas).toEqual([
      {
        pasta: join(dir, 'worktrees', 'parte-b-B7-opencode-big-pickle'),
        motivo: 'tem mudanças sem commit',
      },
    ]);
    expect(f.git.some((g) => g.args[1] === 'remove')).toBe(false);
  });

  it('só remove caminho dentro de PONTE_DIR/worktrees (resolve + relative, sem ..)', () => {
    const f = falsa();
    mkdirSync(join(dir, 'tarefas', 'X1-velha'), { recursive: true });
    writeFileSync(
      join(dir, 'tarefas', 'X1-velha', 'tarefa.json'),
      JSON.stringify({
        id: 'X1-velha',
        issue: 1,
        codigo: 'B1',
        rodada: 1,
        pedido: 'x',
        criadaEm: '2020-01-01T00:00:00Z',
        pid: 999999,
        executor: 'opencode',
        worktree: `${dir}/worktrees/../../fora`,
      }),
    );
    const r = delegar(f, 'rapido', ['pickle']).json();
    expect(r.worktrees_antigas_removidas).toEqual([]);
    expect(r.worktrees_antigas_puladas[0].motivo).toContain('fora de PONTE_DIR/worktrees');
    expect(f.git.some((g) => g.args[1] === 'remove')).toBe(false);
  });
});

describe('gemini_* continuam como antes, por cima da mesma base', () => {
  it('gemini_delegar usa a worktree única e uma tarefa por vez, mesmo com modelos configurados', () => {
    const f = falsa();
    const r = chamar(f, 'gemini_delegar', { issue: 204, codigo: 'B11', pedido: 'Faça.' });
    expect(r.json()).toMatchObject({ id: 'B11-20261208-120000', situacao: 'em_andamento' });
    expect(f.chamadas[0]!.cwd).toBe(join(dir, 'worktree'));
    expect(f.chamadas[0]!.env.OPENCODE_CONFIG_CONTENT).toBeUndefined();
    expect(chamar(f, 'gemini_delegar', { issue: 1, codigo: 'B3', pedido: 'x' }).texto).toContain(
      'Uma por vez',
    );
    // o estado novo enxerga a tarefa antiga
    expect(chamar(f, 'ponte_estado').json().tarefas).toHaveLength(1);
    expect(chamar(f, 'gemini_cancelar', { id: 'B11-20261208-120000' }).erro).toBe(false);
  });

  it('uma tarefa antiga em andamento ocupa uma das 3 vagas', () => {
    const f = falsa();
    chamar(f, 'gemini_delegar', { issue: 204, codigo: 'B11', pedido: 'Faça.' });
    expect(delegar(f, 'comparar', ['pickle', 'mimo', 'flint']).texto).toContain('limite de 3');
    expect(delegar(f, 'comparar', ['pickle', 'mimo']).erro).toBe(false);
  });
});

describe('opencode: saídas reais do v2.4.6 (fixtures)', () => {
  const real = (nome: string) => readFileSync(join(__dirname, 'fixtures', nome), 'utf8');

  it('lê sessão, custo, tokens e texto da execução bem-sucedida', () => {
    const ev = lerEventosOpencode(real('opencode-sucesso.jsonl'));
    expect(ev).toEqual({
      sessao: 'ses_da96d77f4ffeOjDJUpLtLTi7K6',
      textos: ['FEITO'],
      custo: 0,
      tokens: 9306 + 7248,
    });
    expect(extrairJson(ev.textos)).toBeNull(); // "FEITO" não é o JSON do esquema
  });

  it('lê a execução com permissão negada', () => {
    const ev = lerEventosOpencode(real('opencode-negado.jsonl'));
    expect(ev.sessao).toBe('ses_da96c419effe63Zd1YowoW12f3');
    expect(ev.textos).toHaveLength(1);
    expect(ev.textos[0]).toContain('Permission denied: shell');
  });

  it('ponte_estado: texto que não é o JSON do esquema vira falha, com o texto à mostra', () => {
    const f = falsa();
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    terminar(f, 0, real('opencode-sucesso.jsonl'));
    const e = chamar(f, 'ponte_estado', { id }).json();
    expect(e).toMatchObject({
      situacao: 'falhou',
      conversa: 'ses_da96d77f4ffeOjDJUpLtLTi7K6',
      resposta_texto: 'FEITO',
      custo: 0,
    });
  });
});

describe('regra de escrita no pedido (sessão sem tela)', () => {
  const REGRA_AGY = [
    'Não escreva fora da worktree',
    "--body-file - <<'FIM'",
    'gh pr create --body-file -',
    'apaga no fim',
  ];
  const REGRA_OPENCODE = [
    'Não escreva fora da worktree',
    'não faça add, commit nem push',
    'comentario_issue',
    '.ponte-tmp/',
  ];
  const tem = (texto: string, trechos: string[]) => {
    for (const trecho of trechos) expect(texto).toContain(trecho);
  };
  const pedidoDe = (f: F, i: number) => {
    const a = f.chamadas[i]!.args;
    const j = a.indexOf('--print');
    return j >= 0 ? a[j + 1]! : a[a.length - 1]!;
  };

  it('agy mantém a regra de antes; opencode tem a sua, sem gh pr create', () => {
    const f = falsa();
    const id = delegar(f, 'comparar', ['gem', 'pickle']).json().tarefas[0].id as string;
    tem(pedidoDe(f, 0), REGRA_AGY);
    tem(pedidoDe(f, 1), REGRA_OPENCODE);
    expect(pedidoDe(f, 1)).not.toContain('gh pr create');
    expect(pedidoDe(f, 1)).not.toContain('git push origin');
    expect(pedidoDe(f, 1)).toContain('mensagem_commit');
    terminar(f, 1, SAIDA_OPENCODE);
    terminar(
      f,
      0,
      JSON.stringify({
        event: 'result',
        result: { conversation_id: 'c', status: 'SUCCESS', structured_output: RESPOSTA },
      }),
    );
    f.vivos.clear();
    chamar(f, 'ponte_responder', { id, mensagem: 'ajuste' });
    tem(pedidoDe(f, 2), REGRA_AGY);
    const id2 = f.ponte
      ? (chamar(f, 'ponte_estado').json().tarefas as { id: string; modelo: string }[]).find(
          (t) => t.modelo === 'pickle',
        )!.id
      : '';
    chamar(f, 'ponte_responder', { id: id2, mensagem: 'ajuste do opencode' });
    tem(pedidoDe(f, 3), REGRA_OPENCODE);
    expect(pedidoDe(f, 3)).not.toContain('gh pr create');
  });

  it('está no pedido antigo das gemini_*', () => {
    const f = falsa();
    chamar(f, 'gemini_delegar', { issue: 1, codigo: 'B1', pedido: 'x' });
    tem(pedidoDe(f, 0), REGRA_AGY);
  });
});

/** Saída do opencode com uma resposta pronta, na forma real (eventos JSONL). */
const saidaOc = (resposta: object) =>
  jsonl(
    { type: 'step_start', sessionID: 'ses_9', part: {} },
    { type: 'text', sessionID: 'ses_9', part: { text: JSON.stringify(resposta) } },
    { type: 'step_finish', sessionID: 'ses_9', part: { cost: 0, tokens: { input: 1, output: 1 } } },
  );

describe('finalização pela ponte (add, commit, limites, push e comentário)', () => {
  const BRANCH = 'parte-b/B7-opencode-big-pickle';
  const SEG = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'];
  const ARQUIVOS = { 'diff --cached --name-only -z': 'src/a.ts\0tests/a.test.ts\0' };
  const PASTA = () => join(dir, 'worktrees', 'parte-b-B7-opencode-big-pickle');

  function pronta(op: Opcoes = {}, resposta: object = RESPOSTA_OC) {
    rmSync(join(dir, 'worktrees'), { recursive: true, force: true }); // várias por teste
    rmSync(join(dir, 'tarefas'), { recursive: true, force: true });
    const f = falsa({}, { saidasGit: ARQUIVOS, ...op });
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    terminar(f, 0, saidaOc(resposta));
    const depois = f.git.length;
    return { f, id, depois, estado: () => chamar(f, 'ponte_estado', { id }).json() };
  }
  const limpo = (args: string[]) => args.filter((_, i) => i >= 4 || args[0] !== '-c').join(' ');
  const marcaDe = (id: string) =>
    JSON.parse(readFileSync(join(dir, 'tarefas', id, 'finalizacao.json'), 'utf8')) as Record<
      string,
      any // eslint-disable-line @typescript-eslint/no-explicit-any
    >;

  it('faz tudo com git sem fsmonitor/hooks, no HEAD da branch, e comenta com -R fixo no cwd da cópia', () => {
    const { f, depois, estado } = pronta();
    const e = estado();
    expect(e.finalizacao).toEqual({
      estado: 'ok',
      ok: true,
      etapas: ['add (2 arquivos)', 'commit', 'limites', 'push', 'comentario'],
      comentario: 'postado',
    });
    const naPasta = f.git.slice(depois).filter((g) => g.cwd === PASTA());
    // TODO comando git na worktree leva -c core.fsmonitor=false -c core.hooksPath=/dev/null
    for (const g of naPasta) expect(g.args.slice(0, 4)).toEqual(SEG);
    expect(naPasta.map((g) => limpo(g.args))).toEqual([
      'symbolic-ref --short HEAD',
      'add -A -- . :(exclude).ponte-tmp :(exclude).ponte-revisao',
      'diff --cached --name-only -z',
      'commit -m B7: tela de importação',
      `push origin HEAD:refs/heads/${BRANCH}`,
    ]);
    const [ignore, limites, gh] = f.sync;
    expect(ignore).toMatchObject({
      comando: 'git',
      args: ['-C', '/repo', 'check-ignore', '--no-index', '--stdin', '-z'],
      cwd: '/repo',
      entrada: 'src/a.ts\0tests/a.test.ts\0',
    });
    expect(limites).toMatchObject({
      comando: 'node',
      args: ['/repo/tools/ci/limites.ts'], // o limites da ponte, não o da worktree
      cwd: PASTA(),
      env: { HEAD_REF: BRANCH, BASE_SHA: 'origin/main' },
    });
    expect(gh).toMatchObject({
      comando: 'gh',
      args: ['issue', 'comment', '204', '-R', 'dono/repo', '--body-file', '-'],
      cwd: '/repo', // nunca a worktree do modelo
    });
    expect(gh!.entrada).toContain('## Relatório');
    expect(gh!.entrada).toContain(BRANCH);
  });

  it('roda uma vez só, mesmo com várias consultas', () => {
    const { f, estado } = pronta();
    estado();
    const n = f.git.length;
    estado();
    expect(f.git.length).toBe(n);
    expect(f.sync).toHaveLength(3);
  });

  it('recusa .gitignore e .gitattributes (qualquer nível), opencode, .env*, *.env e private/, e desfaz o add', () => {
    for (const proibido of [
      '.gitignore',
      'apps/web/.gitignore',
      '.gitattributes',
      'x/.gitattributes',
      'opencode.json',
      'x/opencode.jsonc',
      '.opencode/a.json',
      '.env',
      'apps/.env.local',
      'secrets.env',
      'private/dump.csv',
      'apps/private/x.csv',
    ]) {
      const { f, depois, estado } = pronta({
        saidasGit: { 'diff --cached --name-only -z': `src/a.ts\0${proibido}\0` },
      });
      const e = estado();
      expect(e.finalizacao.ok, proibido).toBe(false);
      expect(e.finalizacao.erro).toContain(proibido);
      const args = f.git.slice(depois).map((g) => limpo(g.args));
      expect(args).toContain('reset -q');
      expect(args.some((a) => a.startsWith('commit') || a.startsWith('push'))).toBe(false);
      expect(f.sync).toHaveLength(0);
    }
    expect(arquivoProibido('.env.example')).toBe(false); // o modelo de variáveis do repo é versionado
    expect(arquivoProibido('src/app/page.tsx')).toBe(false);
    expect(arquivoProibido('drizzle/0001_x.sql')).toBe(false); // quem decide é o .gitignore da ponte
  });

  it('confere cada arquivo contra o .gitignore da cópia da ponte', () => {
    const { f, depois, estado } = pronta({ ignorados: ['data/extrato.csv'] });
    const e = estado();
    expect(e.finalizacao.ok).toBe(false);
    expect(e.finalizacao.erro).toContain('data/extrato.csv');
    const args = f.git.slice(depois).map((g) => limpo(g.args));
    expect(args).toContain('reset -q');
    expect(args.some((a) => a.startsWith('commit'))).toBe(false);
    expect(f.sync.map((x) => x.comando)).toEqual(['git']); // nem limites nem push
  });

  it('check-ignore com status 1 (nada ignorado) passa; outro erro recusa (falha fechada)', () => {
    expect(pronta({ statusSync: { git: 1 } }).estado().finalizacao.ok).toBe(true);
    const r = pronta({ statusSync: { git: 128 } });
    const e = r.estado().finalizacao;
    expect(e.ok).toBe(false);
    expect(e.erro).toContain('.gitignore da ponte');
    expect(r.f.git.some((g) => limpo(g.args).startsWith('commit'))).toBe(false);
  });

  it('se o limites reprovar, não dá push nem comenta', () => {
    const { f, depois, estado } = pronta({ falhasSync: ['node'] });
    const e = estado();
    expect(e.finalizacao).toMatchObject({ estado: 'recusada', ok: false });
    expect(e.finalizacao.etapas).toEqual(['add (2 arquivos)', 'commit']);
    expect(f.git.slice(depois).some((g) => g.args.includes('push'))).toBe(false);
    expect(f.sync.map((x) => x.comando)).toEqual(['git', 'node']);
  });

  it('.git adulterado: nenhum git nem gh roda na worktree, e a tarefa fica marcada', () => {
    for (const adulterar of [
      (p: string) => writeFileSync(join(p, '.git'), 'gitdir: /tmp/falso/.git/worktrees/x\n'),
      (p: string) => writeFileSync(join(p, '.git'), 'gitdir: /repo/.git/worktrees/outra\n'),
      (p: string) => {
        rmSync(join(p, '.git'));
        mkdirSync(join(p, '.git')); // pasta no lugar do arquivo
      },
    ]) {
      const { f, id, depois, estado } = pronta();
      adulterar(PASTA());
      const e = estado();
      expect(e.finalizacao.ok).toBe(false);
      expect(e.finalizacao.erro).toContain('.git');
      expect(f.git.slice(depois).filter((g) => g.cwd === PASTA())).toHaveLength(0);
      expect(f.sync).toHaveLength(0);
      expect(marcaDe(id).estado).toBe('recusada');
    }
  });

  it('a remoção também confere o .git antes de rodar status', () => {
    const f = falsa();
    delegar(f, 'comparar', ['pickle', 'mimo']);
    f.vivos.clear();
    writeFileSync(join(PASTA(), '.git'), 'gitdir: /tmp/falso\n');
    const r = chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'mimo' }).json();
    expect(r.worktrees_puladas).toHaveLength(1);
    expect(r.worktrees_puladas[0].motivo).toContain('.git');
    expect(f.git.filter((g) => g.cwd === PASTA())).toHaveLength(0);
  });

  it('exige HEAD na branch da tarefa antes de qualquer add ou commit', () => {
    const { f, depois, estado } = pronta({
      saidasGit: { ...ARQUIVOS, 'symbolic-ref --short HEAD': 'main' },
    });
    const e = estado();
    expect(e.finalizacao.ok).toBe(false);
    expect(e.finalizacao.erro).toContain('"main"');
    expect(f.git.slice(depois).map((g) => limpo(g.args))).not.toContain('reset -q');
    expect(f.git.slice(depois).some((g) => limpo(g.args).startsWith('add'))).toBe(false);
    expect(f.sync).toHaveLength(0);
  });

  it('grava a marca "finalizando" ANTES do push', () => {
    let marca: Record<string, unknown> | undefined;
    const r = pronta({ aoEmpurrar: () => (marca = marcaDe(r.id)) });
    r.estado();
    expect(marca).toMatchObject({ estado: 'finalizando' });
    expect(marcaDe(r.id).estado).toBe('ok');
  });

  it('push que falha por rede é repetido e o comentário sai uma vez', () => {
    const falhas = ['push'];
    const { f, estado } = pronta({ falhasGit: falhas });
    expect(estado().finalizacao.estado).toBe('push_falhou');
    falhas.length = 0; // a rede voltou
    const e = estado().finalizacao;
    expect(e).toMatchObject({ estado: 'ok', ok: true, comentario: 'postado' });
    expect(f.git.filter((g) => g.args.includes('push'))).toHaveLength(2);
    expect(f.sync.filter((x) => x.comando === 'gh')).toHaveLength(1);
    estado();
    expect(f.git.filter((g) => g.args.includes('push'))).toHaveLength(2);
    expect(f.sync.filter((x) => x.comando === 'gh')).toHaveLength(1);
  });

  it('o comentário é tentado uma vez: se falhar, não repete, e o push não se desfaz', () => {
    const { f, estado } = pronta({ falhasSync: ['gh'] });
    expect(estado().finalizacao).toMatchObject({
      estado: 'ok',
      ok: true,
      comentario: 'falhou',
      erro_comentario: 'gh falhou',
    });
    estado();
    expect(f.sync.filter((x) => x.comando === 'gh')).toHaveLength(1);
  });

  it('uma marca "finalizando" (queda no meio) não repete push nem comentário', () => {
    const { f, id, estado } = pronta();
    writeFileSync(
      join(dir, 'tarefas', id, 'finalizacao.json'),
      JSON.stringify({ estado: 'finalizando', ok: false, etapas: ['add (2 arquivos)'] }),
    );
    const n = f.git.length;
    expect(estado().finalizacao.estado).toBe('finalizando');
    expect(f.git.length).toBe(n);
    expect(f.sync).toHaveLength(0);
  });

  it('escapa @ no comentário do modelo (sem notificar terceiros)', () => {
    const { f, estado } = pronta({}, { ...RESPOSTA_OC, comentario_issue: 'oi @dono e @time/x' });
    estado();
    const entrada = f.sync.find((x) => x.comando === 'gh')!.entrada!;
    expect(entrada).toContain('@​dono');
    expect(entrada).toContain('@​time/x');
    expect(entrada).not.toMatch(/@[a-z]/);
  });

  it('só comenta se o remoto da cópia da ponte for um repositório do GitHub', () => {
    const { f, estado } = pronta({
      saidasGit: { ...ARQUIVOS, 'remote get-url origin': '/um/caminho/local' },
    });
    const e = estado().finalizacao;
    expect(e).toMatchObject({ ok: true, comentario: 'falhou' });
    expect(e.erro_comentario).toContain('remoto');
    expect(f.sync.some((x) => x.comando === 'gh')).toBe(false);
  });

  it('o git da ponte roda sem as variáveis GIT_* do dono', () => {
    const env = ambienteSemGit({
      PATH: '/bin',
      GIT_DIR: '/x',
      GIT_SSH_COMMAND: 'evil',
      HOME: '/h',
    });
    expect(env).toEqual({ PATH: '/bin', HOME: '/h', GIT_TERMINAL_PROMPT: '0' });
  });

  it('a worktree com .ponte-tmp/ esquecido ainda pode ser removida', () => {
    const f = falsa();
    delegar(f, 'comparar', ['pickle', 'mimo']);
    f.vivos.clear();
    mkdirSync(join(PASTA(), '.ponte-tmp'));
    writeFileSync(join(PASTA(), '.ponte-tmp', 'print.png'), 'x');
    const r = chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'mimo' }).json();
    expect(r.worktrees_removidas).toContain(PASTA());
    expect(existsSync(join(PASTA(), '.ponte-tmp'))).toBe(false);
  });

  it('ponte_responder e ponte_escolher também finalizam antes de seguir', () => {
    const { f, id } = pronta();
    f.vivos.clear();
    chamar(f, 'ponte_responder', { id, mensagem: 'ajuste' });
    expect(f.git.some((g) => g.args.includes('push'))).toBe(true);
    const g = pronta();
    g.f.vivos.clear();
    chamar(g.f, 'ponte_escolher', { codigo: 'B7', vencedora: 'pickle' });
    expect(g.f.git.some((x) => x.args.includes('push'))).toBe(true);
  });

  it('sanea a mensagem de commit (uma linha, sem controles, limitada)', () => {
    expect(sanearMensagem('linha 1\nlinha 2\u0000\t$(rm -rf /)', 'padrão')).toBe(
      'linha 1 linha 2 $(rm -rf /)',
    );
    expect(sanearMensagem('x'.repeat(500), 'p')).toHaveLength(200);
    expect(sanearMensagem('   ', 'padrão')).toBe('padrão');
    expect(sanearMensagem(42, 'padrão')).toBe('padrão');
    const { f, depois, estado } = pronta({}, { ...RESPOSTA_OC, mensagem_commit: 'a\nb\u0007c' });
    estado();
    expect(f.git.slice(depois).find((g) => g.args.includes('commit'))!.args).toContain('a b c');
  });

  it('só finaliza quando o modelo diz "pronto", e "pronto" sem nada a commitar é erro', () => {
    const r = pronta({}, { ...RESPOSTA_OC, situacao: 'bloqueado' });
    const e = r.estado().finalizacao;
    expect(e.erro).toContain('bloqueado');
    expect(r.f.git.slice(r.depois)).toHaveLength(0);
    expect(
      pronta({ saidasGit: { 'diff --cached --name-only -z': '' } }).estado().finalizacao.erro,
    ).toContain('nada para commitar');
  });

  it('a resposta do opencode sem mensagem_commit e comentario_issue não vale', () => {
    const f = falsa();
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    terminar(f, 0, saidaOc(RESPOSTA));
    expect(chamar(f, 'ponte_estado', { id }).json().situacao).toBe('falhou');
  });
});
