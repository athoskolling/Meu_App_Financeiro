# 0036 — Ponte com opencode, qualquer modelo aprovado e comparação entre modelos

- **Status:** proposta em 07/12/2026, aguardando o dono (merge da branch `cto/ponte-opencode`)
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

- **[VERIFICAR]** a saída do `opencode run` (JSON ou texto) e a opção de permissão dele. A documentação oficial confirma `opencode run` sem tela e o modelo em `provedor/modelo`, mas não confirmou a saída em JSON nem o modo que aprova tudo. Verificar com `opencode run --help` na máquina do dono.
- **[VERIFICAR]** `agy models` na máquina do dono, para confirmar os identificadores da lista.
- **[VERIFICAR]** se o acompanhador consegue ler a saída do opencode. Sem isso, o item 7 fica para depois.
- Nada disso bloqueia a aprovação deste ADR, mas bloqueia a implementação.
