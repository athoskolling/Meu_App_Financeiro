// Ponte Claude → Gemini (ADR-0034): servidor MCP por stdio, sem dependências.
// O cto do Claude delega uma issue; a ponte roda o gemini-cto sem tela (`agy --print`) numa
// worktree só dela, e o Gemini devolve a tarefa feita, testada pelo QA e revisada pelo
// gemini-revisor, num JSON com esquema fixo. Depois o revisor do Claude revisa de novo.
// Tudo o que a ponte guarda fica fora do repositório (PONTE_DIR).

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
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

export interface Dependencias {
  dir: string;
  repo: string;
  agy: string;
  agente: string;
  modelo: string;
  modo?: string;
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

const CODIGO = /^[ABVX]\d+$/;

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
] as const;

class ErroDaFerramenta extends Error {}

function pedidoInicial(t: Tarefa, pasta: string): string {
  return `Você é o gemini-cto do projeto Meu Financeiro, chamado pela ponte do Claude (ADR-0034). Quem pede é o cto da equipe Claude.

Tarefa: issue #${t.issue} (${t.codigo}).

Pedido do cto do Claude:
${t.pedido}

Como trabalhar:
1. Leia GEMINI.md, CLAUDE.md, docs/ESTADO.md, docs/equipes/RODADA_10_ISSUES.md (se existir) e a issue inteira, com os comentários (gh issue view ${t.issue} --comments).
2. Você está numa worktree só da ponte (${pasta}), separada da pasta em que o Claude trabalha. Se faltar node_modules, rode pnpm install --frozen-lockfile. Crie a branch da issue a partir de origin/main, como manda a ADR-0031.
3. Rode a cadeia inteira da equipe Gemini, com os modelos da rodada: dev → gemini-qa → gemini-revisor. Aqui o gemini-revisor revisa como revisor da mesma equipe.
4. Não abra PR e não faça merge: quem revisa de novo e abre o PR é o revisor do Claude. Faça push da branch.
5. Os relatórios do dev, do QA e do revisor vão como comentário na issue, como sempre.
6. Pare e responda com situacao "bloqueado" se precisar mudar contrato, regra financeira, dependência ou algo fora da área da issue, ou se falhar 2 vezes no mesmo ponto. Ponha as dúvidas em perguntas_para_o_claude.

No fim, responda só com o JSON do esquema.`;
}

function pedidoDeRodada(t: Tarefa): string {
  return `Nova rodada pela ponte (ADR-0034), issue #${t.issue} (${t.codigo}), rodada ${t.rodada}. Mensagem do Claude:

${t.pedido}

Corrija na mesma branch, rode de novo o gemini-qa e o gemini-revisor, comente na issue e faça push. Mesmas regras da primeira rodada: sem PR, sem merge, pare com "bloqueado" se sair da área da issue. No fim, responda só com o JSON do esquema.`;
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

  /** Resultado final do agy: o evento `result` do stream (ou o JSON único do formato `json`). */
  function saida(id: string): Record<string, unknown> | null {
    let texto: string;
    try {
      texto = readFileSync(arquivo(id, 'saida.jsonl'), 'utf8');
    } catch {
      return null;
    }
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

  function situacao(t: Tarefa): Situacao {
    if (existsSync(arquivo(t.id, 'cancelada'))) return 'cancelada';
    if (existsSync(arquivo(t.id, 'codigo'))) {
      const codigo = readFileSync(arquivo(t.id, 'codigo'), 'utf8').trim();
      const s = saida(t.id);
      return codigo === '0' && s?.status === 'SUCCESS' && s.structured_output
        ? 'concluida'
        : 'falhou';
    }
    return dep.vivo(t.pid) ? 'em_andamento' : 'interrompida';
  }

  function exigirNenhumaEmAndamento(): void {
    const ativa = todas().find((t) => situacao(t) === 'em_andamento');
    if (ativa)
      throw new ErroDaFerramenta(`já há uma tarefa em andamento: ${ativa.id}. Uma por vez.`);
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
    const esquema = arquivo(t.id, 'esquema.json');
    writeFileSync(esquema, JSON.stringify(ESQUEMA_RESPOSTA, null, 2));
    const args = [
      '--print',
      prompt,
      '--agent',
      dep.agente,
      '--model',
      dep.modelo,
      '--output-format',
      'stream-json', // cada passo vira uma linha: é o que `pnpm acompanhar` mostra ao vivo
      '--json-schema',
      esquema,
      // Sem tela, o agy nega sozinho o que precisaria de aprovação, e o sandbox dele isola a
      // worktree: o git não alcança o .git do repositório e o gh fica sem login. Liberamos só
      // leitura e terminal, e só nesta sessão (nada é gravado nas configurações do agy).
      '--settings',
      JSON.stringify(permissoesAgy(pastaTrabalho)),
      ...(t.conversa ? ['--conversation', t.conversa] : []),
      ...(dep.modo ? ['--mode', dep.modo] : []),
    ];
    // O sh guarda a saída e o código de saída em arquivos: a tarefa sobrevive ao fim da ponte.
    const pid = dep.iniciar(
      'sh',
      [
        '-c',
        '"$@" > "$PONTE_SAIDA" 2> "$PONTE_ERROS"; echo $? > "$PONTE_CODIGO"',
        'ponte',
        dep.agy,
        ...args,
      ],
      pastaTrabalho,
      {
        PONTE_SAIDA: arquivo(t.id, 'saida.jsonl'),
        PONTE_ERROS: arquivo(t.id, 'erros.log'),
        PONTE_CODIGO: arquivo(t.id, 'codigo'),
      },
    );
    const tarefa: Tarefa = { ...t, pid };
    writeFileSync(arquivo(t.id, 'tarefa.json'), JSON.stringify(tarefa, null, 2));
    return tarefa;
  }

  function resumo(t: Tarefa) {
    return {
      id: t.id,
      issue: t.issue,
      codigo: t.codigo,
      rodada: t.rodada,
      situacao: situacao(t),
      criadaEm: t.criadaEm,
    };
  }

  function detalhe(t: Tarefa) {
    const s = saida(t.id);
    const base = { ...resumo(t), conversa: s?.conversation_id ?? t.conversa ?? null };
    const sit = base.situacao;
    if (sit === 'concluida') {
      return {
        ...base,
        duracao_segundos: s?.duration_seconds ?? null,
        resposta: s?.structured_output,
      };
    }
    if (sit === 'falhou' || sit === 'interrompida') {
      let erros = '';
      try {
        erros = readFileSync(arquivo(t.id, 'erros.log'), 'utf8').split('\n').slice(-20).join('\n');
      } catch {
        /* sem log */
      }
      return {
        ...base,
        status_agy: s?.status ?? null,
        resposta_texto: s?.response ?? null,
        fim_do_log: erros,
      };
    }
    return base;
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

    gemini_estado(a) {
      if (a.id === undefined) return { tarefas: todas().map(resumo) };
      if (typeof a.id !== 'string') throw new ErroDaFerramenta('id inválido');
      return detalhe(ler(a.id));
    },

    gemini_responder(a) {
      if (typeof a.id !== 'string' || typeof a.mensagem !== 'string' || !a.mensagem.trim()) {
        throw new ErroDaFerramenta('id e mensagem são obrigatórios');
      }
      const anterior = ler(a.id);
      const sit = situacao(anterior);
      if (sit === 'em_andamento')
        throw new ErroDaFerramenta(`a tarefa ${anterior.id} ainda está em andamento`);
      const conversa = saida(anterior.id)?.conversation_id ?? anterior.conversa;
      if (typeof conversa !== 'string') {
        throw new ErroDaFerramenta(
          `a tarefa ${anterior.id} não tem conversa do Gemini para continuar`,
        );
      }
      exigirNenhumaEmAndamento();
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
      };
      if (existsSync(arquivo(t.id, 'tarefa.json'))) {
        throw new ErroDaFerramenta(
          `a rodada ${rodada} já existe (${t.id}); responda à rodada mais recente`,
        );
      }
      const criada = rodar(t, pedidoDeRodada({ ...t, pid: 0 }));
      return { ...resumo(criada), aviso: 'Rodando em segundo plano. Consulte com gemini_estado.' };
    },

    gemini_cancelar(a) {
      if (typeof a.id !== 'string') throw new ErroDaFerramenta('id é obrigatório');
      const t = ler(a.id);
      if (situacao(t) !== 'em_andamento')
        throw new ErroDaFerramenta(`a tarefa ${t.id} não está em andamento`);
      dep.matar(t.pid);
      writeFileSync(arquivo(t.id, 'cancelada'), dep.agora().toISOString());
      return resumo(t);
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
          serverInfo: { name: 'ponte-gemini', version: '0.1.0' },
          instructions:
            'Ponte Claude → Gemini (ADR-0034). Só o cto do Claude usa. Delegue com gemini_delegar, ' +
            'acompanhe com gemini_estado e mande as ALTERAÇÕES da revisão do Claude com gemini_responder.',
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
    worktreeFixa: process.env.PONTE_WORKTREE || undefined,
    git: (args, cwd) =>
      execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    iniciar: (comando, args, cwd, env) => {
      const filho = spawn(comando, args, {
        cwd,
        detached: true,
        stdio: 'ignore',
        env: { ...process.env, ...env },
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
