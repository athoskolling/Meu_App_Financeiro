import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  fontes,
  formatarClaude,
  formatarGemini,
  formatarOpencode,
  pastasDoClaude,
  resumoDeEntrada,
} from '../../tools/ponte/acompanhar';

describe('acompanhar: Claude', () => {
  it('mostra chamadas de ferramenta e texto do assistente', () => {
    const linha = {
      type: 'assistant',
      message: {
        content: [
          { type: 'text', text: 'Vou rodar os testes.' },
          {
            type: 'tool_use',
            name: 'Bash',
            input: { command: 'pnpm test', description: 'Roda os testes' },
          },
        ],
      },
    };
    expect(formatarClaude(linha)).toEqual(['💬 Vou rodar os testes.', '▶ Bash: Roda os testes']);
  });

  it('mostra só resultados de ferramenta com erro, e ignora o resto', () => {
    expect(
      formatarClaude({
        type: 'user',
        message: { content: [{ type: 'tool_result', is_error: true, content: 'falhou' }] },
      }),
    ).toEqual(['✖ erro: falhou']);
    expect(
      formatarClaude({
        type: 'user',
        message: { content: [{ type: 'tool_result', content: 'ok' }] },
      }),
    ).toEqual([]);
    expect(formatarClaude({ type: 'permission-mode' })).toEqual([]);
  });

  it('encontra a pasta do projeto e as das worktrees, e nenhuma outra', () => {
    const raiz = mkdtempSync(join(tmpdir(), 'acompanhar-'));
    try {
      for (const d of [
        '-home-x-Meu-App',
        '-home-x-Meu-App--claude-worktrees-a1',
        '-home-x-Outro',
      ]) {
        mkdirSync(join(raiz, d));
      }
      expect(
        pastasDoClaude(raiz, '/home/x/Meu_App')
          .map((p) => p.slice(raiz.length + 1))
          .sort(),
      ).toEqual(['-home-x-Meu-App', '-home-x-Meu-App--claude-worktrees-a1']);
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  });
});

describe('acompanhar: Gemini (stream-json do agy)', () => {
  it('mostra início, ferramenta, texto e fim', () => {
    expect(
      formatarGemini({
        event: 'init',
        conversation_id: 'c1',
        init: { model: 'gemini-4-neon-xhigh' },
      }),
    ).toEqual(['● começou (gemini-4-neon-xhigh), conversa c1']);
    expect(
      formatarGemini({
        event: 'step_update',
        step_update: {
          step_type: 'tool',
          state: 'ACTIVE',
          tool_name: 'run_command',
          tool_info: { parameters: { CommandLine: 'pnpm lint' } },
        },
      }),
    ).toEqual(['▶ run_command: pnpm lint']);
    expect(
      formatarGemini({
        event: 'step_update',
        step_update: { step_type: 'agent_response', text_delta: 'Pronto.' },
      }),
    ).toEqual(['💬 Pronto.']);
    expect(
      formatarGemini({ event: 'result', result: { status: 'SUCCESS', duration_seconds: 600 } }),
    ).toEqual(['■ terminou: SUCCESS em 10 min']);
  });

  it('não repete o fim de uma ferramenta que deu certo', () => {
    expect(
      formatarGemini({
        event: 'step_update',
        step_update: { step_type: 'tool', state: 'DONE', tool_name: 'x' },
      }),
    ).toEqual([]);
  });
});

describe('resumoDeEntrada', () => {
  it('prefere a descrição e encurta textos longos', () => {
    expect(resumoDeEntrada({ command: 'ls', description: 'Lista' })).toBe('Lista');
    expect(resumoDeEntrada({ prompt: 'a'.repeat(300) })).toHaveLength(120);
    expect(resumoDeEntrada(null)).toBe('');
  });
});

describe('acompanhar: opencode (JSONL do opencode run --format json)', () => {
  it('mostra texto, ferramenta, erro e fim de passo com custo e tokens', () => {
    expect(
      formatarOpencode({
        type: 'text',
        sessionID: 's1',
        part: { type: 'text', text: 'Vou rodar os testes.' },
      }),
    ).toEqual(['💬 Vou rodar os testes.']);
    expect(
      formatarOpencode({
        type: 'tool_use',
        part: { tool: 'shell', state: { status: 'completed', input: { command: 'pnpm lint' } } },
      }),
    ).toEqual(['▶ shell: pnpm lint']);
    expect(
      formatarOpencode({
        type: 'tool_use',
        part: { tool: 'shell', state: { status: 'error', error: 'Permission denied: shell' } },
      }),
    ).toEqual(['✖ shell: Permission denied: shell']);
    expect(
      formatarOpencode({
        type: 'step_finish',
        part: { cost: 0.02, tokens: { input: 100, output: 20, reasoning: 0 } },
      }),
    ).toEqual(['■ passo terminou (120 tokens, custo 0.02)']);
    expect(formatarOpencode({ type: 'step_start' })).toEqual([]);
  });

  it('separa as tarefas do opencode das da Gemini pela pasta da ponte', () => {
    const dir = mkdtempSync(join(tmpdir(), 'acompanhar-ponte-'));
    try {
      for (const [id, tarefa] of [
        ['B7-x-1', { executor: 'opencode' }],
        ['B11-1', {}],
      ] as const) {
        mkdirSync(join(dir, 'tarefas', id), { recursive: true });
        writeFileSync(join(dir, 'tarefas', id, 'tarefa.json'), JSON.stringify(tarefa));
        writeFileSync(join(dir, 'tarefas', id, 'saida.jsonl'), '');
      }
      const por = (so?: string) =>
        fontes(so, '/repo', dir, join(dir, 'nada')).map((f) => `${f.equipe}:${f.rotulo}`);
      expect(por().sort()).toEqual(['gemini:ponte B11-1', 'opencode:ponte B7-x-1']);
      expect(por('opencode')).toEqual(['opencode:ponte B7-x-1']);
      expect(por('gemini')).toEqual(['gemini:ponte B11-1']);
      expect(por('claude')).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('acompanhar: saídas reais do opencode v2.4.6 (fixtures)', () => {
  const linhas = (nome: string) =>
    readFileSync(join(__dirname, 'fixtures', nome), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);

  it('tool_use com sucesso, texto e fim de passo', () => {
    expect(linhas('opencode-sucesso.jsonl').flatMap(formatarOpencode)).toEqual([
      '▶ shell: echo teste > arquivo.txt',
      '■ passo terminou (9306 tokens, custo 0)',
      '💬 FEITO',
      '■ passo terminou (7248 tokens, custo 0)',
    ]);
  });

  it('tool_use negado mostra o erro de permissão', () => {
    const saida = linhas('opencode-negado.jsonl').flatMap(formatarOpencode);
    expect(saida.filter((l) => l.startsWith('✖'))).toEqual([
      '✖ shell: Permission denied: shell',
      '✖ shell: Permission denied: shell',
    ]);
    expect(saida.some((l) => l.startsWith('💬 Não consegui executar'))).toBe(true);
  });
});
