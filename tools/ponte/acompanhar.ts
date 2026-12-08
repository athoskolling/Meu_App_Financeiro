// Acompanha ao vivo, num terminal, o que os agentes do Claude, da Gemini e do opencode estão fazendo.
// Uso: `pnpm acompanhar` (tudo), `pnpm acompanhar -- --so claude`, `-- --so gemini`, `-- --so opencode`, `-- --historico`.
// Só lê arquivos locais: as transcrições do Claude Code (~/.claude/projects/) e a atividade das
// tarefas da ponte (PONTE_DIR/tarefas/*/saida.jsonl, ADR-0034). Não grava nada, não manda nada.

import {
  existsSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  statSync,
  closeSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LIMITE = 160;

function curto(texto: unknown, limite = LIMITE): string {
  const bruto = typeof texto === 'string' ? texto : texto == null ? '' : JSON.stringify(texto);
  const s = bruto.replace(/\s+/g, ' ').trim();
  return s.length > limite ? `${s.slice(0, limite - 1)}…` : s;
}

/** O resumo de uma chamada de ferramenta: o campo que mais diz o que ela faz. */
export function resumoDeEntrada(entrada: unknown): string {
  if (typeof entrada !== 'object' || entrada === null) return '';
  const e = entrada as Record<string, unknown>;
  for (const k of [
    'description',
    'command',
    'CommandLine',
    'file_path',
    'AbsolutePath',
    'TargetFile',
    'pattern',
    'Query',
    'url',
    'Url',
    'prompt',
    'brief',
    'action',
  ]) {
    if (typeof e[k] === 'string' && e[k]) return curto(e[k], 120);
  }
  return '';
}

/** Uma linha da transcrição do Claude Code → linhas para mostrar (vazio se não interessa). */
export function formatarClaude(o: Record<string, unknown>): string[] {
  const conteudo = (o.message as { content?: unknown } | undefined)?.content;
  if (!Array.isArray(conteudo)) return [];
  const saida: string[] = [];
  for (const item of conteudo as Record<string, unknown>[]) {
    if (o.type === 'assistant' && item.type === 'tool_use') {
      const r = resumoDeEntrada(item.input);
      saida.push(`▶ ${String(item.name)}${r ? `: ${r}` : ''}`);
    } else if (
      o.type === 'assistant' &&
      item.type === 'text' &&
      typeof item.text === 'string' &&
      item.text.trim()
    ) {
      saida.push(`💬 ${curto(item.text)}`);
    } else if (o.type === 'user' && item.type === 'tool_result' && item.is_error === true) {
      saida.push(
        `✖ erro: ${curto(Array.isArray(item.content) ? JSON.stringify(item.content) : item.content, 120)}`,
      );
    }
  }
  return saida;
}

/** Um evento do `agy --output-format stream-json` → linhas para mostrar. */
export function formatarGemini(o: Record<string, unknown>): string[] {
  if (o.event === 'init') {
    const init = o.init as { model?: string } | undefined;
    return [
      `● começou (${init?.model ?? '?'}), conversa ${typeof o.conversation_id === 'string' ? o.conversation_id : '?'}`,
    ];
  }
  if (o.event === 'result') {
    const r = o.result as { status?: string; duration_seconds?: number } | undefined;
    const s = r?.duration_seconds ? ` em ${Math.round(r.duration_seconds / 60)} min` : '';
    return [`■ terminou: ${r?.status ?? '?'}${s}`];
  }
  if (o.event !== 'step_update') return [];
  const p = o.step_update as Record<string, unknown> | undefined;
  if (!p) return [];
  if (p.step_type === 'tool' && p.state === 'ACTIVE') {
    const info = p.tool_info as { parameters?: unknown } | undefined;
    const r = resumoDeEntrada(info?.parameters);
    return [`▶ ${String(p.tool_name)}${r ? `: ${r}` : ''}`];
  }
  if (p.step_type === 'tool' && p.state !== 'DONE' && p.state !== 'ACTIVE') {
    return [`✖ ${String(p.tool_name)}: ${String(p.state)}`];
  }
  if (p.step_type === 'agent_response' && typeof p.text_delta === 'string' && p.text_delta.trim()) {
    return [`💬 ${curto(p.text_delta)}`];
  }
  return [];
}

/** Um evento do `opencode run --format json` (JSONL) → linhas para mostrar (ADR-0036). */
export function formatarOpencode(o: Record<string, unknown>): string[] {
  const p = (typeof o.part === 'object' && o.part !== null ? o.part : o) as Record<string, unknown>;
  if (o.type === 'text' && typeof p.text === 'string' && p.text.trim()) {
    return [`💬 ${curto(p.text)}`];
  }
  if (o.type === 'tool_use') {
    const estado = (p.state ?? {}) as Record<string, unknown>;
    const nome = typeof p.tool === 'string' ? p.tool : '?';
    if (estado.status === 'error') return [`✖ ${nome}: ${curto(estado.error, 100)}`];
    const r = resumoDeEntrada(estado.input ?? p.input);
    return [`▶ ${nome}${r ? `: ${r}` : ''}`];
  }
  if (o.type === 'step_finish') {
    const custo = p.cost ?? o.cost;
    const t = (p.tokens ?? o.tokens) as Record<string, unknown> | undefined;
    const n = (k: string) => (typeof t?.[k] === 'number' ? t[k] : 0);
    const tokens =
      typeof t?.total === 'number' ? t.total : n('input') + n('output') + n('reasoning');
    const partes = [
      tokens ? `${tokens} tokens` : '',
      typeof custo === 'number' ? `custo ${custo}` : '',
    ].filter(Boolean);
    return [`■ passo terminou${partes.length ? ` (${partes.join(', ')})` : ''}`];
  }
  return [];
}

type Equipe = 'claude' | 'gemini' | 'opencode';

interface Fonte {
  arquivo: string;
  equipe: Equipe;
  rotulo: string;
}

/** Pastas de transcrição deste projeto: a principal e as das worktrees (`.claude/worktrees/…`). */
export function pastasDoClaude(raiz: string, repo: string): string[] {
  const nome = repo.replace(/[^A-Za-z0-9]/g, '-');
  if (!existsSync(raiz)) return [];
  return readdirSync(raiz)
    .filter((d) => d === nome || d.startsWith(`${nome}-`))
    .map((d) => join(raiz, d));
}

function rotuloDoClaude(arquivo: string): string {
  if (basename(dirname(arquivo)) === 'subagents') {
    try {
      const meta = JSON.parse(readFileSync(arquivo.replace(/\.jsonl$/, '.meta.json'), 'utf8')) as {
        agentType?: string;
        description?: string;
      };
      return `${meta.agentType ?? 'subagente'}${meta.description ? ` · ${curto(meta.description, 40)}` : ''}`;
    } catch {
      return `subagente ${basename(arquivo).slice(6, 12)}`;
    }
  }
  return `sessão ${basename(arquivo).slice(0, 8)}`;
}

function listarJsonl(pasta: string, profundidade = 3): string[] {
  if (profundidade < 0 || !existsSync(pasta)) return [];
  const r: string[] = [];
  for (const e of readdirSync(pasta, { withFileTypes: true })) {
    const p = join(pasta, e.name);
    if (e.isDirectory()) r.push(...listarJsonl(p, profundidade - 1));
    else if (e.name.endsWith('.jsonl')) r.push(p);
  }
  return r;
}

/** `tarefa.json` das tarefas da ADR-0036 traz o executor; as antigas da Gemini não têm. */
function executorDaTarefa(pasta: string): string | undefined {
  try {
    const t = JSON.parse(readFileSync(join(pasta, 'tarefa.json'), 'utf8')) as { executor?: string };
    return t.executor;
  } catch {
    return undefined;
  }
}

export function fontes(
  so: string | undefined,
  repo: string,
  dirPonte: string,
  raizClaude: string,
): Fonte[] {
  const r: Fonte[] = [];
  if (so === undefined || so === 'claude') {
    for (const pasta of pastasDoClaude(raizClaude, repo)) {
      for (const arquivo of listarJsonl(pasta))
        r.push({ arquivo, equipe: 'claude', rotulo: rotuloDoClaude(arquivo) });
    }
  }
  if (so !== 'claude') {
    const tarefas = join(dirPonte, 'tarefas');
    if (existsSync(tarefas)) {
      for (const id of readdirSync(tarefas)) {
        const arquivo = join(tarefas, id, 'saida.jsonl');
        if (!existsSync(arquivo)) continue;
        const equipe: Equipe =
          executorDaTarefa(join(tarefas, id)) === 'opencode' ? 'opencode' : 'gemini';
        if (so === undefined || so === equipe) r.push({ arquivo, equipe, rotulo: `ponte ${id}` });
      }
    }
  }
  return r;
}

function main(): void {
  const args = process.argv.slice(2);
  const so = args.includes('--so') ? args[args.indexOf('--so') + 1] : undefined;
  const historico = args.includes('--historico');
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const estado = process.env.XDG_STATE_HOME ?? join(homedir(), '.local', 'state');
  const dirPonte = process.env.PONTE_DIR ?? join(estado, 'meu-financeiro-ponte');
  const raizClaude = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
  const cor = process.stdout.isTTY
    ? {
        claude: '\x1b[35m',
        gemini: '\x1b[36m',
        opencode: '\x1b[33m',
        cinza: '\x1b[2m',
        fim: '\x1b[0m',
      }
    : { claude: '', gemini: '', opencode: '', cinza: '', fim: '' };

  const posicao = new Map<string, number>();
  const resto = new Map<string, string>();
  let primeira = true;

  const varrer = () => {
    for (const f of fontes(so, repo, dirPonte, raizClaude)) {
      const tamanho = statSync(f.arquivo).size;
      if (!posicao.has(f.arquivo)) {
        // Arquivos que já existiam ao abrir: começa do fim, a não ser com --historico.
        posicao.set(f.arquivo, primeira && !historico ? tamanho : 0);
      }
      const de = posicao.get(f.arquivo)!;
      if (tamanho <= de) continue;
      const fd = openSync(f.arquivo, 'r');
      const buf = Buffer.alloc(tamanho - de);
      readSync(fd, buf, 0, buf.length, de);
      closeSync(fd);
      posicao.set(f.arquivo, tamanho);
      const linhas = ((resto.get(f.arquivo) ?? '') + buf.toString('utf8')).split('\n');
      resto.set(f.arquivo, linhas.pop() ?? '');
      for (const linha of linhas) {
        let o: Record<string, unknown>;
        try {
          o = JSON.parse(linha) as Record<string, unknown>;
        } catch {
          continue;
        }
        const mostrar =
          f.equipe === 'claude'
            ? formatarClaude(o)
            : f.equipe === 'opencode'
              ? formatarOpencode(o)
              : formatarGemini(o);
        const hora = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' });
        for (const m of mostrar) {
          console.log(
            `${cor.cinza}${hora}${cor.fim} ${cor[f.equipe]}[${f.equipe} · ${f.rotulo}]${cor.fim} ${m}`,
          );
        }
      }
    }
    primeira = false;
  };

  console.log(
    `Acompanhando ${so ?? 'Claude, Gemini e opencode'} (${historico ? 'com histórico' : 'só o que acontecer daqui em diante'}). Ctrl+C sai.`,
  );
  varrer();
  setInterval(varrer, 700);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
