import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatarClaude,
  formatarGemini,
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
