import { spawn } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarPonte, type Dependencias, FERRAMENTAS } from '../../tools/ponte/servidor';

// Ponte Claude → Gemini (ADR-0034). Nada aqui chama o agy de verdade: os testes de unidade
// usam dependências falsas, e o de ponta a ponta usa um agy falso escrito em shell.

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ponte-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface Chamada {
  comando: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

function falsa(extra: Partial<Dependencias> = {}) {
  const chamadas: Chamada[] = [];
  const git: string[][] = [];
  const vivos = new Set<number>();
  const mortos: number[] = [];
  let proximoPid = 100;
  const dep: Dependencias = {
    dir,
    repo: '/repo',
    agy: 'agy',
    agente: 'gemini-cto',
    modelo: 'gemini-4-neon-xhigh',
    git: (args) => {
      git.push(args);
      return '';
    },
    iniciar: (comando, args, cwd, env) => {
      chamadas.push({ comando, args, cwd, env });
      const pid = proximoPid++;
      vivos.add(pid);
      return pid;
    },
    vivo: (pid) => vivos.has(pid),
    matar: (pid) => {
      mortos.push(pid);
      vivos.delete(pid);
    },
    agora: () => new Date('2026-12-04T18:30:00Z'),
    ...extra,
  };
  return { ponte: criarPonte(dep), chamadas, git, vivos, mortos };
}

function chamar(
  ponte: ReturnType<typeof criarPonte>,
  name: string,
  args: Record<string, unknown> = {},
) {
  const r = ponte.tratar({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  }) as {
    result: { content: { text: string }[]; isError?: boolean };
  };
  const texto = r.result.content[0]?.text ?? '';
  return {
    erro: r.result.isError === true,
    texto,
    json: () => JSON.parse(texto) as Record<string, unknown>,
  };
}

/** Simula o fim do agy: grava saída e código como o sh da ponte gravaria. */
function terminar(f: ReturnType<typeof falsa>, i: number, saida: object | string, codigo = 0) {
  const env = f.chamadas[i]!.env;
  writeFileSync(env.PONTE_SAIDA!, typeof saida === 'string' ? saida : JSON.stringify(saida));
  writeFileSync(env.PONTE_ERROS!, 'linha de log\n');
  writeFileSync(env.PONTE_CODIGO!, `${codigo}\n`);
  f.vivos.clear();
}

const RESPOSTA = {
  situacao: 'pronto',
  resumo: 'feito',
  branch: 'parte-b/B11',
  commits: ['abc1234'],
  qa: { veredito: 'PASS', comentario: 'link' },
  revisao_gemini: { veredito: 'APROVADO', achados: [] },
  comandos: [{ comando: 'pnpm test', resultado: 'verde' }],
  pendencias: [],
  perguntas_para_o_claude: [],
};
const SUCESSO = {
  conversation_id: 'conv-1',
  status: 'SUCCESS',
  duration_seconds: 12,
  structured_output: RESPOSTA,
};

/** O mesmo sucesso no formato stream-json do agy: uma linha por evento, o resultado no fim. */
const STREAM = [
  { event: 'init', conversation_id: 'conv-1', init: { model: 'gemini-4-neon-xhigh' } },
  {
    event: 'step_update',
    step_update: {
      state: 'ACTIVE',
      step_type: 'tool',
      tool_name: 'run_command',
      tool_info: { parameters: { CommandLine: 'pnpm test' } },
    },
  },
  { event: 'result', result: SUCESSO },
]
  .map((e) => JSON.stringify(e))
  .join('\n');

const DELEGAR = { issue: 204, codigo: 'B11', pedido: 'Faça a B11 conforme a issue.' };

describe('protocolo MCP', () => {
  it('initialize devolve a versão pedida quando ela é conhecida, e as ferramentas', () => {
    const { ponte } = falsa();
    const r = ponte.tratar({
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    });
    expect(r).toMatchObject({
      id: 0,
      result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } },
    });
  });

  it('initialize com versão desconhecida devolve a mais nova que a ponte conhece', () => {
    const { ponte } = falsa();
    const r = ponte.tratar({
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: { protocolVersion: '1999-01-01' },
    });
    expect(r).toMatchObject({ result: { protocolVersion: '2025-06-18' } });
  });

  it('tools/list lista as quatro gemini_* (compatibilidade) e as ferramentas da ADR-0036', () => {
    const { ponte } = falsa();
    const r = ponte.tratar({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as {
      result: { tools: { name: string }[] };
    };
    expect(r.result.tools.map((t) => t.name)).toEqual(FERRAMENTAS.map((t) => t.name));
    expect(r.result.tools.map((t) => t.name)).toEqual([
      'gemini_delegar',
      'gemini_estado',
      'gemini_responder',
      'gemini_cancelar',
      'ponte_delegar',
      'ponte_estado',
      'ponte_responder',
      'ponte_cancelar',
      'ponte_revisar',
      'ponte_escolher',
    ]);
  });

  it('notificação não tem resposta; método desconhecido dá -32601; ferramenta desconhecida dá -32602', () => {
    const { ponte } = falsa();
    expect(ponte.tratar({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(ponte.tratar({ jsonrpc: '2.0', id: 3, method: 'nada' })).toMatchObject({
      error: { code: -32601 },
    });
    expect(
      ponte.tratar({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'apagar_tudo' },
      }),
    ).toMatchObject({ error: { code: -32602 } });
  });
});

describe('gemini_delegar', () => {
  it('roda o gemini-cto sem tela, na worktree da ponte, com esquema e modelo', () => {
    const f = falsa();
    const r = chamar(f.ponte, 'gemini_delegar', DELEGAR);
    expect(r.erro).toBe(false);
    expect(r.json()).toMatchObject({
      id: 'B11-20261204-183000',
      situacao: 'em_andamento',
      rodada: 1,
    });

    const c = f.chamadas[0]!;
    expect(c.comando).toBe('sh');
    expect(c.cwd).toBe(join(dir, 'worktree'));
    const agy = c.args.slice(c.args.indexOf('agy'));
    expect(agy.slice(0, 2)).toEqual(['agy', '--print']);
    expect(agy[2]).toContain('issue #204 (B11)');
    expect(agy[2]).toContain('Faça a B11 conforme a issue.');
    expect(agy[2]).toContain('Não abra PR e não faça merge');
    expect(agy.slice(3)).toEqual([
      '--agent',
      'gemini-cto',
      '--model',
      'gemini-4-neon-xhigh',
      '--output-format',
      'stream-json',
      '--json-schema',
      join(dir, 'tarefas', 'B11-20261204-183000', 'esquema.json'),
      '--settings',
      JSON.stringify({
        permissions: {
          allow: ['read_file', 'run_command', `read_file(${join(dir, 'worktree', '.git')})`],
        },
      }),
    ]);
    expect(existsSync(join(dir, 'tarefas', 'B11-20261204-183000', 'esquema.json'))).toBe(true);
  });

  it('o pedido vai como argumento, nunca dentro do texto do shell', () => {
    const f = falsa();
    chamar(f.ponte, 'gemini_delegar', { ...DELEGAR, pedido: '"; rm -rf / #' });
    expect(f.chamadas[0]!.args[1]).not.toContain('rm -rf');
  });

  it('cria a worktree na primeira vez e a volta para origin/main nas seguintes', () => {
    const f = falsa();
    chamar(f.ponte, 'gemini_delegar', DELEGAR);
    expect(f.git).toEqual([
      ['fetch', 'origin', 'main'],
      ['worktree', 'add', '--detach', join(dir, 'worktree'), 'origin/main'],
    ]);
  });

  it('passa --mode só quando configurado', () => {
    const f = falsa({ modo: 'plan' });
    chamar(f.ponte, 'gemini_delegar', DELEGAR);
    expect(f.chamadas[0]!.args.slice(-2)).toEqual(['--mode', 'plan']);
  });

  it('recusa entrada inválida', () => {
    const f = falsa();
    expect(chamar(f.ponte, 'gemini_delegar', { ...DELEGAR, issue: 0 }).erro).toBe(true);
    expect(chamar(f.ponte, 'gemini_delegar', { ...DELEGAR, codigo: 'b11; ls' }).erro).toBe(true);
    expect(chamar(f.ponte, 'gemini_delegar', { ...DELEGAR, pedido: '  ' }).erro).toBe(true);
    expect(f.chamadas).toHaveLength(0);
  });

  it('uma tarefa por vez', () => {
    const f = falsa({ worktreeFixa: join(dir, 'pronta') });
    chamar(f.ponte, 'gemini_delegar', DELEGAR);
    const r = chamar(f.ponte, 'gemini_delegar', { ...DELEGAR, issue: 175, codigo: 'B3' });
    expect(r.erro).toBe(true);
    expect(r.texto).toContain('já há uma tarefa em andamento');
    expect(f.chamadas).toHaveLength(1);
  });
});

describe('gemini_estado', () => {
  it('concluída devolve o JSON do Gemini e a conversa', () => {
    const f = falsa();
    const id = chamar(f.ponte, 'gemini_delegar', DELEGAR).json().id as string;
    terminar(f, 0, SUCESSO);
    expect(chamar(f.ponte, 'gemini_estado', { id }).json()).toMatchObject({
      situacao: 'concluida',
      conversa: 'conv-1',
      resposta: RESPOSTA,
    });
  });

  it('lê o resultado do formato stream-json (evento result no fim)', () => {
    const f = falsa();
    const id = chamar(f.ponte, 'gemini_delegar', DELEGAR).json().id as string;
    terminar(f, 0, STREAM + '\n');
    expect(chamar(f.ponte, 'gemini_estado', { id }).json()).toMatchObject({
      situacao: 'concluida',
      conversa: 'conv-1',
    });
  });

  it('código diferente de zero ou saída sem JSON estruturado é falha, com o fim do log', () => {
    const f = falsa();
    const id = chamar(f.ponte, 'gemini_delegar', DELEGAR).json().id as string;
    terminar(f, 0, 'não é json', 1);
    const estado = chamar(f.ponte, 'gemini_estado', { id }).json();
    expect(estado.situacao).toBe('falhou');
    expect(estado.fim_do_log).toContain('linha de log');
  });

  it('processo morto sem código de saída é tarefa interrompida', () => {
    const f = falsa();
    const id = chamar(f.ponte, 'gemini_delegar', DELEGAR).json().id as string;
    f.vivos.clear();
    expect(chamar(f.ponte, 'gemini_estado', { id }).json()).toMatchObject({
      situacao: 'interrompida',
    });
  });

  it('sem id lista as tarefas; id inexistente ou com caminho é erro', () => {
    const f = falsa();
    chamar(f.ponte, 'gemini_delegar', DELEGAR);
    expect(chamar(f.ponte, 'gemini_estado').json()).toMatchObject({ tarefas: [{ codigo: 'B11' }] });
    expect(chamar(f.ponte, 'gemini_estado', { id: 'X1-nada' }).erro).toBe(true);
    expect(chamar(f.ponte, 'gemini_estado', { id: '../../etc' }).erro).toBe(true);
  });
});

describe('gemini_responder', () => {
  it('continua a mesma conversa numa rodada nova, sem mexer na worktree', () => {
    const f = falsa();
    const id = chamar(f.ponte, 'gemini_delegar', DELEGAR).json().id as string;
    terminar(f, 0, SUCESSO);
    const gitAntes = f.git.length;

    const r = chamar(f.ponte, 'gemini_responder', {
      id,
      mensagem: 'ALTERAÇÕES: falta o teste do estado vazio.',
    });
    expect(r.json()).toMatchObject({ id: `${id}-r2`, rodada: 2, situacao: 'em_andamento' });
    const args = f.chamadas[1]!.args;
    expect(args[args.indexOf('--print') + 1]).toContain('falta o teste do estado vazio');
    expect(args.slice(args.indexOf('--conversation'), args.indexOf('--conversation') + 2)).toEqual([
      '--conversation',
      'conv-1',
    ]);
    expect(f.git.length).toBe(gitAntes);

    terminar(f, 1, SUCESSO);
    const r3 = chamar(f.ponte, 'gemini_responder', { id: `${id}-r2`, mensagem: 'mais uma' });
    expect(r3.json()).toMatchObject({ id: `${id}-r3`, rodada: 3 });
  });

  it('recusa responder a tarefa em andamento ou sem conversa', () => {
    const f = falsa();
    const id = chamar(f.ponte, 'gemini_delegar', DELEGAR).json().id as string;
    expect(chamar(f.ponte, 'gemini_responder', { id, mensagem: 'x' }).texto).toContain(
      'em andamento',
    );
    terminar(f, 0, 'sem json', 1);
    expect(chamar(f.ponte, 'gemini_responder', { id, mensagem: 'x' }).texto).toContain(
      'não tem conversa',
    );
  });
});

describe('gemini_cancelar', () => {
  it('mata o grupo do processo e marca a tarefa como cancelada', () => {
    const f = falsa();
    const id = chamar(f.ponte, 'gemini_delegar', DELEGAR).json().id as string;
    expect(chamar(f.ponte, 'gemini_cancelar', { id }).erro).toBe(false);
    expect(f.mortos).toEqual([100]);
    expect(chamar(f.ponte, 'gemini_estado', { id }).json()).toMatchObject({
      situacao: 'cancelada',
    });
    expect(chamar(f.ponte, 'gemini_cancelar', { id }).erro).toBe(true);
  });
});

describe('ponta a ponta, por stdio, com um agy falso', () => {
  it('delega, espera e lê a resposta', async () => {
    const pronta = join(dir, 'pronta');
    const agyFalso = join(dir, 'agy-falso.sh');
    writeFileSync(
      agyFalso,
      `#!/bin/sh\nprintf '%s\\n' "$@" > "${join(dir, 'args.txt')}"\ncat <<'FIM'\n${STREAM}\nFIM\n`,
    );
    chmodSync(agyFalso, 0o755);
    mkdirSync(pronta);

    const filho = spawn(process.execPath, ['tools/ponte/servidor.ts'], {
      env: { ...process.env, PONTE_DIR: dir, PONTE_AGY: agyFalso, PONTE_WORKTREE: pronta },
    });
    const respostas: Record<number, { result: { content: { text: string }[] } }> = {};
    let buffer = '';
    filho.stdout.on('data', (d: Buffer) => {
      buffer += d.toString();
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const r = JSON.parse(buffer.slice(0, i)) as {
          id: number;
          result: { content: { text: string }[] };
        };
        respostas[r.id] = r;
        buffer = buffer.slice(i + 1);
      }
    });
    const enviar = (m: object) => filho.stdin.write(JSON.stringify(m) + '\n');
    const esperar = async (id: number) => {
      for (let t = 0; t < 100 && !respostas[id]; t++) await new Promise((r) => setTimeout(r, 50));
      return respostas[id]!;
    };

    try {
      enviar({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18' },
      });
      enviar({ jsonrpc: '2.0', method: 'notifications/initialized' });
      expect((await esperar(1)).result).toMatchObject({ serverInfo: { name: 'ponte-gemini' } });

      enviar({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'gemini_delegar', arguments: DELEGAR },
      });
      const id = (JSON.parse((await esperar(2)).result.content[0]!.text) as { id: string }).id;

      let estado: Record<string, unknown> = {};
      for (let n = 3; n < 60; n++) {
        enviar({
          jsonrpc: '2.0',
          id: n,
          method: 'tools/call',
          params: { name: 'gemini_estado', arguments: { id } },
        });
        estado = JSON.parse((await esperar(n)).result.content[0]!.text) as Record<string, unknown>;
        if (estado.situacao !== 'em_andamento') break;
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(estado).toMatchObject({ situacao: 'concluida', resposta: RESPOSTA });
      expect(readFileSync(join(dir, 'args.txt'), 'utf8')).toContain('gemini-4-neon-xhigh');
    } finally {
      filho.kill();
    }
  });
});
