# 0034 — Ponte Claude → Gemini por MCP

- **Status:** proposta em 04/12/2026, aguardando o dono (merge da branch `cto/ponte-gemini`)
- **Decisões do dono (04/12/2026):** o Gemini roda sem tela no modo que não pede permissão; só o `cto` do Claude delega; a ponte vai numa branch própria
- **Altera:** a ADR-0031 e a ADR-0023 só no **caminho** da delegação entre equipes (antes, o dono passava a tarefa ao `gemini-cto`). Cadeia, branches, áreas e merges continuam iguais
- **Número:** 0033 fica reservado para a ADR da atualização de segurança do Next.js (PR #197, que hoje usa o 0032 por engano)

## Contexto

Na rodada de 10 issues (`docs/equipes/RODADA_10_ISSUES.md`), o Claude faz a Parte A e a Gemini faz a Parte B, com revisão cruzada. Hoje, para uma tarefa ir do Claude para a Gemini, o dono precisa abrir o Antigravity, colar o pedido e depois trazer a resposta de volta. O dono pediu um MCP pequeno para os dois conversarem: **o Claude delega, a Gemini devolve a tarefa feita e revisada, e o Claude revisa de novo depois**.

O que foi verificado antes de decidir (04/12/2026, Antigravity CLI `agy` instalado na máquina do dono):

- `agy --print "<pedido>" --agent <agente> --model <modelo> --output-format json --json-schema <arquivo>` roda sem tela e devolve um JSON com `conversation_id`, `status` (`SUCCESS`), `response`, `duration_seconds` e `structured_output` (a resposta no esquema pedido).
- `--conversation <id>` continua a mesma conversa no modo `--print`.
- `--mode auto` **não está disponível nesta conta** (`warning: --mode auto is not available for this account; continuing in the default mode`). No modo padrão, sem tela, o `agy` rodou um comando de terminal e criou um arquivo sem pedir aprovação. Por isso a ponte não passa `--mode`.
- Os IDs dos modelos da rodada existem em `agy models` (`gemini-4-neon-xhigh`, `gemini-4-neon-high`, `gemini-4-hydrogen-high`).

## Decisão

### 1. O que é a ponte

Um servidor MCP por stdio, em `tools/ponte/servidor.ts`, **sem dependência nova**: o Node do projeto roda o TypeScript direto, como já faz com `tools/ci/limites.ts`. Ele fica registrado em `.mcp.json` com o nome `ponte-gemini`.

| Ferramenta | O que faz |
| --- | --- |
| `gemini_delegar(issue, codigo, pedido)` | roda o `gemini-cto` (Neon XHigh) em segundo plano com o pedido do `cto` do Claude e devolve o id da tarefa |
| `gemini_estado(id?)` | sem id: lista as tarefas; com id: situação e, se terminou, o JSON da Gemini ou o fim do log |
| `gemini_responder(id, mensagem)` | continua a mesma conversa numa rodada nova (por exemplo, com as ALTERAÇÕES do revisor do Claude) |
| `gemini_cancelar(id)` | interrompe a tarefa em andamento |

### 2. O fluxo

```
cto (Claude) ── gemini_delegar ──► gemini-cto (Neon XHigh, sem tela, worktree da ponte)
                                     dev → gemini-qa → gemini-revisor   (relatórios na issue, push da branch)
cto (Claude) ◄── gemini_estado ───── JSON: situação, branch, commits, vereditos, comandos, pendências
cto chama o revisor do Claude ─────► revisão cruzada; abre o PR (rascunho se pedir ALTERAÇÕES)
   └─ ALTERAÇÕES ── gemini_responder ──► mesma conversa, mesma branch, nova rodada (máx. 2, como sempre)
APROVADO ──► gemini-cto faz o merge (parte-b/), como manda a ADR-0031
```

- O `gemini-revisor` revisa como **revisor da mesma equipe**; o revisor do Claude continua sendo o **revisor cruzado** e é quem abre o PR. A Gemini não abre PR nem faz merge pela ponte.
- A resposta da Gemini segue um esquema JSON fixo (`ESQUEMA_RESPOSTA` no servidor): `situacao` (`pronto`, `bloqueado` ou `falhou`), `resumo`, `branch`, `commits`, `qa`, `revisao_gemini`, `comandos`, `pendencias` e `perguntas_para_o_claude`. O `cto` do Claude confere esse JSON contra a issue antes de chamar o revisor, como faz com qualquer relatório.

### 3. Travas

- **Só o `cto` delega.** Os agentes de trabalho do Claude têm lista fechada de ferramentas (`tools:` na frontmatter) e não enxergam a ponte. O `cto` não manda pela ponte nada que não seja uma issue da Gemini na rodada.
- **Uma tarefa por vez.** A ponte recusa uma delegação nova enquanto outra estiver em andamento.
- **Pasta separada.** A Gemini trabalha numa worktree só da ponte, fora do repositório (`~/.local/state/meu-financeiro-ponte/worktree`), para não trocar de branch debaixo do Claude. Antes de cada delegação nova, a ponte volta a worktree para `origin/main` e **recusa** se houver mudança sem commit.
- **Nada da ponte vai para o Git.** Pedidos, respostas e logs ficam em `~/.local/state/meu-financeiro-ponte/tarefas/`. Os relatórios oficiais continuam como comentário na issue.
- **O pedido nunca passa pelo shell como texto:** vai como argumento do `agy`.
- As regras de sempre continuam valendo para a Gemini dentro da ponte: nada de `.env*` com valores nem `private/`, CI com `limites` e `gitleaks`, contrato só com ADR.

### 4. Configuração (variáveis opcionais)

`PONTE_DIR` (pasta de estado), `PONTE_AGY` (caminho do `agy`), `PONTE_AGENTE` (padrão `gemini-cto`), `PONTE_MODELO` (padrão `gemini-4-neon-xhigh`), `PONTE_MODO` (passa `--mode`, se um dia a conta tiver o modo auto) e `PONTE_WORKTREE` (usa uma pasta pronta em vez da worktree; é o que os testes usam).

### 5. Ver ao vivo o que os agentes fazem

O dono pediu para ver, no terminal ou em outro terminal, tudo o que os subagentes das duas equipes estão fazendo. Para isso:

- A ponte roda o `agy` com `--output-format stream-json`: cada passo da Gemini (ferramenta iniciada, texto, fim) vira uma linha em `tarefas/<id>/saida.jsonl`, e o resultado final vem no último evento (`event: "result"`).
- **`pnpm acompanhar`** (`tools/ponte/acompanhar.ts`) mostra ao vivo, com hora e cor por equipe:
  - **Claude:** a sessão principal e cada subagente (`dev-backend`, `qa`, `revisor`…), lidos das transcrições locais do Claude Code (`~/.claude/projects/<projeto>/<sessão>.jsonl` e `<sessão>/subagents/agent-*.jsonl`, com o tipo do agente no `.meta.json`), incluindo as worktrees do projeto;
  - **Gemini:** cada tarefa da ponte.
- Opções: `pnpm acompanhar -- --so claude`, `-- --so gemini`, `-- --historico` (mostra também o que já tinha acontecido).
- Ele só lê arquivos locais e mostra um resumo de cada passo (nome da ferramenta e a descrição ou o comando, cortados em 120 a 160 caracteres). Não grava nem manda nada.
- No próprio Claude Code, os subagentes em segundo plano continuam aparecendo no painel e em `/tasks`.

## Consequências

- O dono deixa de ser o carteiro entre as equipes. Ele continua aprovando ADRs, segurando merges com `dono-segura` e fechando gates.
- O Claude passa a gastar contexto só com o pedido e a resposta, não com o trabalho da Gemini.
- **[VERIFICAR]** na primeira tarefa real:
  - se o modo padrão sem tela aprova também `git push` e `gh issue comment`, que o teste de 04/12 não cobriu;
  - se o `swarm` do `gemini-cto` funciona dentro do `agy --print`;
  - se os passos dos trabalhadores que o `gemini-cto` cria pelo `swarm` aparecem no stream; se não aparecerem, o acompanhador mostra só as chamadas ao `swarm`. Sessões da Gemini abertas à mão no Antigravity, fora da ponte, não aparecem no acompanhador;
  - se o Claude Code inicia o servidor na raiz do projeto, porque o `.mcp.json` usa um caminho relativo. Na primeira vez, o Claude Code pede para aprovar o servidor do projeto.
- Uma tarefa longa da Gemini continua rodando mesmo se a sessão do Claude fechar: a saída e o código de saída ficam gravados, e `gemini_estado` os lê depois.
- Testes: `tests/ponte/servidor.test.ts` (protocolo MCP, as quatro ferramentas, travas e um teste de ponta a ponta por stdio com um `agy` falso). Nenhum teste chama o `agy` de verdade.

## Emenda 1 (04/12/2026): permissões das sessões da ponte

Na primeira delegação real (B1), o `agy` sem tela parou: ele nega sozinho tudo que pediria aprovação, e o sandbox dele isola a worktree. Assim, o `git` não alcança o `.git` do repositório principal (a worktree aponta para ele) e o `gh` fica sem o login do dono. Teste manual na worktree da ponte, com `--settings '{"permissions":{"allow":["read_file","run_command"]}}'`: `git status` e `gh auth status` funcionaram.

**Decisão (aprovada pelo dono em 04/12/2026):** a ponte passa essas permissões com `--settings` em **cada** sessão que ela abre. Nada é gravado em `~/.gemini/antigravity-cli/settings.json`, então o uso do Gemini fora da ponte continua pedindo aprovação como antes. `--dangerously-skip-permissions` continua fora. Limite honesto: dentro da sessão da ponte, a Gemini roda qualquer comando de terminal sem perguntar. Quem segura o que ela faz é o pedido (arquivos permitidos, "não faça"), o job `limites` e a revisão cruzada do Claude.

**Ajuste da Emenda 1 (04/12/2026):** na segunda delegação (revisão da A39), o `read_file` geral não cobriu o arquivo `.git` da worktree, que o `agy` trata como caminho sensível. A ponte passa também `read_file(<worktree>/.git)`, com o caminho exato e só de leitura. Testado à mão: a leitura passou.
