/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarPonte, type Dependencias, type Modelo } from '../../tools/ponte/servidor';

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

describe('QA: finalização pela ponte sob entrada hostil', () => {
  const ARQUIVOS = { 'diff --cached --name-only -z': 'src/a.ts\0tests/a.test.ts\0' };

  function pronta(op: Opcoes = {}, resposta: object = RESPOSTA_OC) {
    rmSync(join(dir, 'worktrees'), { recursive: true, force: true });
    rmSync(join(dir, 'tarefas'), { recursive: true, force: true });
    const f = falsa({}, { saidasGit: ARQUIVOS, ...op });
    const id = delegar(f, 'rapido', ['pickle']).json().tarefas[0].id as string;
    terminar(f, 0, saidaOc(resposta));
    const depois = f.git.length;
    return { f, id, depois, estado: () => chamar(f, 'ponte_estado', { id }).json() };
  }

  it('mensagem com quebras, "--", aspas e texto enorme vira um argumento de uma linha', () => {
    const msg = `--amend "x" 'y'\n\nlinha2 $(id) \`ls\`\n${'z'.repeat(20_000)}`;
    const { f, depois, estado } = pronta({}, { ...RESPOSTA_OC, mensagem_commit: msg });
    expect(estado().finalizacao.ok).toBe(true);
    const commit = f.git.slice(depois).find((g) => g.args.includes('commit'))!.args;
    expect(commit[commit.length - 2]).toBe('-m');
    const valor = commit[commit.length - 1]!;
    expect(valor).not.toMatch(/[\n\r\0]/);
    expect(valor.length).toBeLessThanOrEqual(200);
    expect(valor.startsWith('--amend "x"')).toBe(true);
  });

  it('comentário vazio cai no resumo; comentário de 200 mil caracteres vai truncado', () => {
    const { f, estado } = pronta({}, { ...RESPOSTA_OC, comentario_issue: '   ' });
    estado();
    expect(f.sync.find((s) => s.comando === 'gh')!.entrada).toContain('feito');

    const g = pronta({}, { ...RESPOSTA_OC, comentario_issue: 'c'.repeat(200_000) });
    g.estado();
    const entrada = g.f.sync.find((s) => s.comando === 'gh')!.entrada!;
    expect(entrada.length).toBeLessThan(61_000);
  });

  it('nomes com espaço e começando por "-" passam; nomes proibidos são recusados e desfeitos', () => {
    const ok = pronta({ saidasGit: { 'diff --cached --name-only -z': 'src/a b.ts\0--rf.ts\0' } });
    expect(ok.estado().finalizacao.ok).toBe(true);

    for (const proibido of ['src/opencode.jsonc', '.opencode', 'apps/.env', 'private/x.csv']) {
      const r = pronta({
        saidasGit: { 'diff --cached --name-only -z': `src/a b.ts\0${proibido}\0` },
      });
      const e = r.estado().finalizacao;
      expect(e.ok, proibido).toBe(false);
      expect(r.f.git.slice(r.depois).some((g) => g.args.includes('reset'))).toBe(true);
      expect(r.f.git.slice(r.depois).some((g) => g.args.includes('commit'))).toBe(false);
    }
  });

  it('não empurra quando o limites falha', () => {
    const { f, estado } = pronta({ falhasSync: ['node'] });
    const e = estado().finalizacao;
    expect(e.ok).toBe(false);
    expect(e.etapas).not.toContain('push');
    expect(f.git.some((g) => g.args.includes('push'))).toBe(false);
  });
});
/** Saída do opencode com uma resposta pronta, na forma real (eventos JSONL). */
const saidaOc = (resposta: object) =>
  jsonl(
    { type: 'step_start', sessionID: 'ses_9', part: {} },
    { type: 'text', sessionID: 'ses_9', part: { text: JSON.stringify(resposta) } },
    { type: 'step_finish', sessionID: 'ses_9', part: { cost: 0, tokens: { input: 1, output: 1 } } },
  );
