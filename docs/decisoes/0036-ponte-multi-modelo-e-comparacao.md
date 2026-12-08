# 0036 — Ponte com opencode, qualquer modelo aprovado e comparação entre modelos

- **Status:** aceita em 07/12/2026, pelo dono (merge da branch `cto/ponte-opencode`)
- **Número:** 0035 é a medição do extrator do Caju; este é o próximo livre
- **Altera:** a ADR-0034 (a ponte deixa de ser só para o `gemini-cto`) e a ADR-0031 só nos **padrões de nome de branch** de `tools/ci/limites.ts` e nos prefixos aceitos. Cadeia de revisão, áreas e quem faz merge continuam iguais
- **Depende de:** verificação do opencode na máquina do dono (ver "Pendências")

## Contexto

A ponte (ADR-0034) entrega uma issue de Parte B ao `gemini-cto`, rodando o `agy --print` sem tela. Ela só conhece um executor e um agente. O dono quer:

1. usar o **opencode** como segundo executor;
2. poder escolher **qualquer modelo** que o `agy` ou o opencode rodem, a partir de uma lista aprovada por ele;
3. **comparar** modelos numa mesma issue, ou ir **rápido** com um só;
4. ter **uma branch por modelo** por issue, e um revisor por executor, de qualquer provedor.

## Decisão

### 1. Executores e modelos

- A ponte roda dois executores, `agy` e `opencode`. O opencode é chamado com `opencode run` (sem tela) e o modelo no formato `provedor/modelo` ([docs](https://docs.opencode.ai/docs/cli)).
- Os modelos ficam numa **lista fechada** versionada em `tools/ponte/modelos.json`, aprovada pelo dono. Cada entrada diz o executor, o identificador e o papel (`trabalho` ou `revisao`). A lista começa vazia. Nenhum modelo fica escrito no código.
- Só o `cto` do Claude delega. Os agentes de trabalho continuam sem acesso à ponte.
- Até **3** modelos rodam ao mesmo tempo. Cada um tem uma worktree própria sob `PONTE_DIR`, fora do repositório.

### 2. Escolha por tarefa

- Antes de delegar, o `cto` pergunta ao dono: **comparar** (vários modelos) ou **rápido** (um modelo).
- A ponte exige o modo no pedido. Sem modo, ela recusa a delegação.
- Nos dois modos, cada modelo tem a própria branch.

### 3. Branches

- Nome: `{prefixo}/{issue}-{modelo}`, com o modelo em minúsculas e `/` e `.` trocados por `-`. Exemplo: `parte-b/B7-gemini-4-neon-xhigh`.
- Prefixos aceitos: `parte-a`, `parte-b` e `integracao`.
- Em `tools/ci/limites.ts`, o padrão passa a ser `^[AB]\d+-[a-z0-9-]+$` para `parte-a` e `parte-b`, e `^V\d+-[a-z0-9-]+$` para `integracao`.
- Mudar esse padrão é mudança de estrutura: entra por uma branch `estrutura/ponte-modelos` com este ADR e o slug em `ESTRUTURAS_APROVADAS`.

### 4. Revisão

- O **revisor cruzado do Claude** revisa todas as branches, como hoje.
- O **revisor por executor** (um modelo da lista, `papel: revisao`, de qualquer provedor) dá um parecer extra.
- O **revisor da mesma equipe** entra só em regra financeira, auth, banco, sincronização e segurança, como hoje.
- Um modelo nunca revisa a própria branch.
- Cada branch tem um PR em rascunho aberto pelo revisor cruzado.

### 5. Fechamento

- O `cto` escolhe a vencedora com base nos pareceres e faz o merge, como manda a ADR-0031.
- As perdedoras têm o PR fechado, e a branch fica no remoto como registro da comparação.
- As worktrees são removidas quando o `cto` escolhe a vencedora (ou ao fim, no modo rápido). A ponte também remove, sem perguntar, as worktrees com mais de 7 dias.

### 6. Permissões e segredos

- As duas regras de permissão valem para os dois executores: **negado por padrão**, com lista explícita por executor, e **nunca** o modo que aprova tudo sem perguntar. O `agy` já segue isso; o opencode segue a configuração própria dele, que ainda não foi verificada (ver Pendências).
- Chaves de API ficam só em variáveis de ambiente da máquina do dono. Nada vai para o repositório, nem para os logs da ponte.

### 7. Acompanhamento

- `pnpm acompanhar` passa a mostrar também as tarefas do opencode, na mesma forma das da Gemini. Isso só entra quando a saída do opencode for verificada.

## Consequências

- A escolha do modelo deixa de ser de um agente e passa a ser do dono, pela lista aprovada.
- A comparação gera mais branches e mais PRs. Por isso o limite de 3 e o fechamento das perdedoras.
- O `limites.ts` muda de padrão, e a mudança passa por uma `estrutura/` com ADR, como a regra manda.

## Alternativas descartadas

- **Uma branch por issue, com commits por modelo.** Descartada: o dono quer comparar branches, e um commit de um modelo sobre outro mistura o trabalho.
- **Modelo livre, sem lista.** Descartada: a escolha de modelo é decisão do dono.
- **Trocar o `agy` pelo opencode.** Descartada: o `agy` já funciona para o `gemini-cto` e não há teste do opencode feito.

## Pendências (fatos, não decisões)

### Verificado em 08/12/2026 pelo cto, na máquina do dono (opencode v2.4.6, `agy` 1.5.25)

- **Saída:** `opencode run --format json` grava uma linha JSON por evento (`step_start`, `text`, `tool_use`, `step_finish`), cada uma com `sessionID`. O `step_finish` traz `cost` e `tokens`. A sessão continua com `--session <id>` (ou `--continue`). O acompanhador pode ler isso como lê o `stream-json` do `agy`.
- **Permissão, o achado que muda a implementação:** sem `--auto`, o `opencode run` **rodou um comando de terminal e criou um arquivo sem perguntar**. Ou seja, o padrão do opencode sem tela é aprovar. Além disso, o `run` fala com um serviço do opencode que já está rodando em segundo plano, e esse serviço **ignora** a configuração passada pela variável `OPENCODE_CONFIG`.
- **O que funciona:** `opencode run --standalone` (servidor próprio, só daquela sessão) com `OPENCODE_CONFIG` apontando para um arquivo de permissões com `"*": "deny"`. Testado: o comando de terminal foi recusado (`Permission denied: shell`) e nenhum arquivo foi criado. No v2.4.6 a ferramenta de terminal se chama `shell` (não `bash`).
- **Regra para a implementação:** a ponte chama o opencode **sempre** com `--standalone` e com um arquivo de permissões gerado por ela, negado por padrão, com a lista explícita por executor; **nunca** com `--auto`. A ponte recusa a delegação se não conseguir gerar esse arquivo. Um teste prova que os argumentos têm `--standalone` e não têm `--auto`.
- **[VERIFICAR] na primeira tarefa real:** se as regras de liberação por padrão de comando (`"git status*": "allow"`) casam como esperado no `shell`; o teste de 08/12 só provou a negação.
- **Modelos:** nenhum provedor está conectado no opencode (`opencode auth list` vazio). Hoje só aparecem os modelos gratuitos do próprio opencode (`opencode/big-pickle`, `opencode/deepseek-v4.1-flash-free`, `opencode/flint-40b-free`, `opencode/hy4-flash-free`, `opencode/iceman-free`, `opencode/mimo-v2.6-flash-free`, `opencode/nemotron-3.5-lightning-free`, `opencode/nemotron-3.5-super-vl-free`, `opencode/seaglass-alpha-free`, `opencode/subq-savant-1.4-free`, `opencode/tidepool-alpha-free`, `opencode/tinsel-alpha-free`). A política de retenção de dados desses modelos gratuitos **não foi conferida** [VERIFICAR]: até ser, eles só recebem código e fixtures sintéticas, como qualquer agente. `agy models` confirmou os identificadores Gemini 4 (Neon, Carbon, Hydrogen, em Low a XHigh) e também Claude Opus 5.5 e Sonnet 5.5.
- A lista `tools/ponte/modelos.json` começa vazia e só o dono acrescenta modelos.

### Slug aprovado

O slug `ponte-modelos` entra em `ESTRUTURAS_APROVADAS` (`tools/ci/limites.ts`) nesta mesma branch `cto/`, ligado a esta ADR. A implementação vai na branch `estrutura/ponte-modelos`, com merge do dono.

## Emenda 1 (08/12/2026): permissões do opencode depois da revisão de segurança

**Status:** decidida pelo cto a partir de testes reais (opencode v2.4.6, `--standalone`), em resposta ao FAIL do QA e às ALTERAÇÕES do revisor na branch `estrutura/ponte-modelos`. O dono aprova no merge desta branch.

### O que os testes mostraram

1. **Um `opencode.json` na pasta de trabalho vence o `OPENCODE_CONFIG`.** Com `{"permission":{"*":"allow"}}` na worktree, tudo rodou, inclusive `git status; echo INJETADO > inj.txt`. Como o modelo pode editar arquivos, ele poderia escrever esse arquivo e liberar tudo nas rodadas seguintes.
2. **`OPENCODE_CONFIG_CONTENT` (a config inteira na variável) vence o `opencode.json` da pasta.** Com ela, o mesmo cenário ficou negado.
3. **O opencode analisa comandos compostos:** `;`, `&&`, `$()` e `|` foram negados mesmo com um padrão terminado em `*`. Mas o `*` aceita **argumentos extras** (`--force`, `--upload-pack=`, `-R outro/repo`, `--output=`).
4. **Padrão exato** (`git status`) casa só o comando exato. Comando com heredoc é negado por padrão exato.
5. **Leitura fora da worktree é negada:** `read`, `grep` e `glob` com caminho absoluto ou `../` caem em `external_directory` e são negados. A ferramenta do opencode não lê `~/.config/gh`, `~/.ssh` nem o checkout principal.

### Decisão

- A ponte passa as permissões do opencode por `OPENCODE_CONFIG_CONTENT` e recusa a rodada se a worktree tiver `opencode.json`, `opencode.jsonc` ou `.opencode/`.
- O modelo do opencode só **edita arquivos dentro da worktree** e roda **comandos exatos**: `git status`, `git diff`, `git diff --stat`, `git log --oneline -20`, `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check`, `pnpm build`. Na revisão, só os quatro de leitura do git.
- **Quem faz commit, push e comentário é a ponte**, com código do projeto e sem shell: `git add -A` (recusa `opencode.json`, `.opencode/`, `.env*` e `private/`), commit com a mensagem do JSON, `limites` com a branch da tarefa e só então `git push origin <branch>`. O comentário da issue vem no JSON e a ponte o posta pela entrada padrão do `gh`.
- O processo do opencode recebe um **ambiente fechado** (sem `GH_TOKEN`/`GITHUB_TOKEN`): só o necessário para rodar e as chaves de provedor listadas por nome.
- Leitura de `.env*` e `private/` negada também nas regras do opencode.
- O `agy` (Gemini) continua como na Emenda 1 da ADR-0034.

### Risco aceito (não é sandbox)

Editar arquivos e rodar `pnpm test`, `pnpm lint` ou `pnpm build` equivale a executar código escrito pelo modelo na máquina do dono, com as permissões do usuário. As regras barram improviso e erro, não um modelo hostil ou com instrução injetada (por exemplo, num texto lido da issue). O que segura isso: a lista fechada de modelos aprovada pelo dono, o ambiente fechado (sem tokens do GitHub), a worktree fora do repositório, o job `limites`, a revisão cruzada do Claude antes de qualquer merge e o fato de os dados reais não estarem na máquina dos agentes (`private/` e `.env*` negados). O ambiente fechado tira tokens das **variáveis**, mas não protege credenciais em **arquivo**: o código que o `pnpm test` executa roda como o dono, com o `HOME` dele, e pode ler `~/.config/gh/hosts.yml` e `~/.ssh`. As ferramentas do opencode não leem esses arquivos (item 5), mas um teste escrito pelo modelo leria. Também por isso a finalização da ponte confere o arquivo `.git` da worktree, recusa `.gitignore` e `.gitattributes` alterados e confere os arquivos contra o `.gitignore` da cópia confiável antes do push. Um isolamento de verdade (contêiner ou usuário separado) fica para depois, se o dono quiser.
