/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  argsOpencode,
  criarPonte,
  type Dependencias,
  extrairJson,
  lerEventosOpencode,
  lerModelos,
  type Modelo,
  nomeDaBranch,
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

function falsa(extra: Partial<Dependencias> = {}) {
  const chamadas: Chamada[] = [];
  const git: { args: string[]; cwd: string }[] = [];
  const vivos = new Set<number>();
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
    git: (args, cwd) => {
      git.push({ args, cwd });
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
    part: { text: '```json\n' + JSON.stringify(RESPOSTA) + '\n```' },
  },
  {
    type: 'step_finish',
    sessionID: 'ses_1',
    part: { cost: 0.5, tokens: { input: 10, output: 5, reasoning: 0 } },
  },
);

describe('modelos.json', () => {
  it('o arquivo real é versionado, tem o formato certo e começa vazio', () => {
    const bruto = JSON.parse(readFileSync('tools/ponte/modelos.json', 'utf8')) as unknown;
    expect(bruto).toEqual({ modelos: [] });
    expect(lerModelos()).toEqual([]);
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

  it('OPENCODE_CONFIG aponta para um arquivo na pasta da tarefa que começa negando tudo', () => {
    const f = falsa();
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    const cfg = f.chamadas[0]!.env.OPENCODE_CONFIG!;
    expect(cfg).toBe(join(dir, 'tarefas', id, 'opencode.json'));
    expect(existsSync(cfg)).toBe(true);
    const texto = readFileSync(cfg, 'utf8');
    const o = JSON.parse(texto) as { permission: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(Object.keys(o.permission)[0]).toBe('*');
    expect(o.permission['*']).toBe('deny');
    expect(o.permission.read).toBe('allow');
    expect(o.permission.edit).toBe('allow'); // caminho absoluto em edit não casa no v2.4.6
    expect(o.permission.external_directory).toBe('deny');
    for (const ferramenta of ['shell', 'bash']) {
      const regras = o.permission[ferramenta] as Record<string, string>;
      expect(Object.keys(regras)[0]).toBe('*');
      expect(regras['*']).toBe('deny');
      expect(Object.keys(regras).slice(1)).toEqual([
        'git status*',
        'git diff*',
        'git log*',
        'git add*',
        'git commit*',
        'git push origin parte-b/B7-opencode-big-pickle*',
        'git switch*',
        'git fetch*',
        'git merge origin/main*',
        'pnpm install --frozen-lockfile*',
        'pnpm typecheck*',
        'pnpm lint*',
        'pnpm test*',
        'pnpm format:check*',
        'pnpm build*',
        'node tools/ci/limites.ts*',
        'gh issue view*',
        'gh issue comment*',
      ]);
    }
    expect(texto).not.toContain('git push*');
    expect(texto).not.toMatch(/key|token|secret/i);
  });

  it('recusa a delegação se não conseguir gerar o arquivo de permissões', () => {
    const f = falsa();
    // a pasta da tarefa vira um arquivo, então o opencode.json não pode ser gravado
    writeFileSync(join(dir, 'tarefas'), 'x');
    const r = delegar(f, 'rapido', ['pickle']);
    expect(r.erro).toBe(true);
    expect(f.chamadas).toHaveLength(0);
  });

  it('o revisor só lê: sem edição e só git de leitura', () => {
    const o = permissoesOpencode(undefined, true).permission;
    expect(o.edit).toBe('deny');
    expect(o.external_directory).toBe('deny');
    expect(Object.keys(o.shell)).toEqual(['*', 'git status*', 'git diff*', 'git log*']);
  });
});

describe('opencode: leitura da saída', () => {
  it('lê sessão, custo, tokens e o JSON final (com cerca de código)', () => {
    const ev = lerEventosOpencode(SAIDA_OPENCODE);
    expect(ev).toMatchObject({ sessao: 'ses_1', custo: 0.5, tokens: 15 });
    expect(extrairJson(ev.textos)).toEqual(RESPOSTA);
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
      resposta: RESPOSTA,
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
    expect(c.env.OPENCODE_CONFIG).toContain(`${id}-r2`);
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
    expect(c.env.OPENCODE_CONFIG).toBeUndefined();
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

  it('revisor opencode: permissões só de leitura', () => {
    const f = falsa({
      modelos: [
        ...MODELOS,
        { id: 'rev-oc', executor: 'opencode', modelo: 'opencode/flint-40b-free', papel: 'revisao' },
      ],
    });
    const r = rev(f, 'rev-oc', 'parte-b/B7-gemini-4-neon-xhigh');
    expect(r.erro).toBe(false);
    const cfg = JSON.parse(readFileSync(f.chamadas[0]!.env.OPENCODE_CONFIG!, 'utf8')) as {
      permission: { edit: string; external_directory: string; shell: Record<string, string> };
    };
    expect(cfg.permission.edit).toBe('deny');
    expect(cfg.permission.external_directory).toBe('deny');
    expect(Object.keys(cfg.permission.shell)).not.toContain('git commit*');
  });
});

describe('ponte_escolher e limpeza', () => {
  it('remove as worktrees da comparação, sem mexer no remoto', () => {
    const f = falsa();
    delegar(f, 'comparar', ['pickle', 'mimo']);
    f.vivos.clear();
    const antes = f.git.length;
    const r = chamar(f, 'ponte_escolher', { codigo: 'B7', vencedora: 'pickle' });
    expect(r.erro).toBe(false);
    expect(r.json()).toMatchObject({
      vencedora: 'parte-b/B7-opencode-big-pickle',
      perdedoras: ['parte-b/B7-opencode-mimo-v2-6-flash-free'],
    });
    const novos = f.git.slice(antes).map((g) => g.args);
    expect(novos).toHaveLength(2);
    for (const a of novos) expect(a.slice(0, 3)).toEqual(['worktree', 'remove', '--force']);
    expect(f.git.some((g) => ['push', 'branch'].includes(g.args[0]!))).toBe(false);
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
});

describe('gemini_* continuam como antes, por cima da mesma base', () => {
  it('gemini_delegar usa a worktree única e uma tarefa por vez, mesmo com modelos configurados', () => {
    const f = falsa();
    const r = chamar(f, 'gemini_delegar', { issue: 204, codigo: 'B11', pedido: 'Faça.' });
    expect(r.json()).toMatchObject({ id: 'B11-20261208-120000', situacao: 'em_andamento' });
    expect(f.chamadas[0]!.cwd).toBe(join(dir, 'worktree'));
    expect(f.chamadas[0]!.env.OPENCODE_CONFIG).toBeUndefined();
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
  const REGRA = [
    'Não escreva fora da worktree',
    "--body-file - <<'FIM'",
    'gh pr create --body-file -',
    'apaga no fim',
  ];
  const tem = (texto: string) => {
    for (const trecho of REGRA) expect(texto).toContain(trecho);
  };
  const pedidoDe = (f: F, i: number) => {
    const a = f.chamadas[i]!.args;
    const j = a.indexOf('--print');
    return j >= 0 ? a[j + 1]! : a[a.length - 1]!;
  };

  it('está nos pedidos de opencode e agy, e nas rodadas seguintes', () => {
    const f = falsa();
    const id = delegar(f, 'comparar', ['gem', 'pickle']).json().tarefas[0].id as string;
    tem(pedidoDe(f, 0));
    tem(pedidoDe(f, 1));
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
    tem(pedidoDe(f, 2));
  });

  it('está no pedido antigo das gemini_*', () => {
    const f = falsa();
    chamar(f, 'gemini_delegar', { issue: 1, codigo: 'B1', pedido: 'x' });
    tem(pedidoDe(f, 0));
  });
});
