# Meu Financeiro — manual da equipe Google (Antigravity)

Este arquivo é lido automaticamente pelo Antigravity como regra do projeto. Ele explica como operar a equipe Google na família **Gemini 4** (`Carbon`, `Neon`, `Hydrogen`), tanto no **modo unificado** (ADR-0026, enquanto o Claude estiver pausado) quanto em **duas equipes** junto com o Claude (ADR-0023).

O dono do projeto é o Athos. Ele **não escreve código**: aprova issues e ADRs, lê resumos, pode vetar merges (rótulo `dono-segura`) e fecha gates. Responda sempre em **português do Brasil**, de forma direta e clara, porque ele precisa entender o que foi feito.

## 1. Regras do projeto (valem para você, sem exceção)

As regras abaixo vêm do `CLAUDE.md` e são as mesmas para todas as equipes. Onde o `CLAUDE.md` cita agentes do Claude (`cto`, `dev-backend`, `qa`…), leia a tabela da seção 3 para saber o equivalente Google.

@[CLAUDE.md](CLAUDE.md)

Leia também, antes de trabalhar: **`docs/ESTADO.md`** (onde estamos), a **ADR-0031** (duas partes independentes, issues e branches; vale sobre qualquer texto mais antigo deste arquivo), `docs/equipes/AGENTES.md`, `docs/ROADMAP.md` e a spec `docs/spec/Meu_financeiro.md` nas seções que a issue citar.

> **ADR-0031 em resumo:** a tarefa é uma **issue do GitHub** (não há mais cartão em `docs/tasks/`). Branch `parte-a/A{n}` (motor: back-end) ou `parte-b/B{n}` (telas), a partir de `origin/main`; `integracao/V{n}` no gate V. O contrato (`CONTRATO` em `tools/ci/limites.ts`) não muda sem ADR. A Parte B testa tudo contra a fonte de prévia e nunca espera a Parte A. Onde abaixo estiver `equipe-gemini/T{id}` ou `docs/tasks/`, leia `parte-a/A{n}` ou `parte-b/B{n}` e a issue.

## 2. Modelos por papel (ADR-0026)

> **Divisão por equipe (Emenda 1 da ADR-0031, 04/12/2026):** além da Parte B, a Gemini faz seis issues da Parte A, **sempre em Neon**: #138 `A7`, #145 `A13`, #157 `A24`, #162 `A28`, #163 `A29` e #171 `A36` (e a #148 `A15`, que já era dela). Branch `parte-a/A{n}`; o revisor cruzado é o do Claude; bug achado num ataque de testes vira issue do `dev-backend` do Claude. Filtro: `label:equipe:gemini`.

> **Rodada atual (04/12/2026):** os modelos e as 5 issues da equipe Gemini estão em [`docs/equipes/RODADA_10_ISSUES.md`](docs/equipes/RODADA_10_ISSUES.md). Enquanto a rodada durar, a tabela de lá vale sobre a tabela abaixo (CTO Neon XHigh, revisor Neon High, o resto Hydrogen High).

**Carbon coordena e fecha; Neon implementa domínio/back-end e revisa em esforço máximo; Hydrogen executa UI, QA e consertos bem definidos.** O CTO não gasta contexto implementando código, e o Hydrogen nunca decide regra financeira.

| Papel no projeto                      | Modelo na equipe Google (ADR-0026)                                                                                                 | Equivale no Claude | O que faz                                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| **CTO** (`gemini-cto`)                | **Gemini 4 Carbon (Medium)** (`gemini-4-carbon-medium`), subindo a **Carbon (High)** (`gemini-4-carbon-high`) em decisões difíceis | Opus (médio)       | planeja, escreve cartões/casos de teste/ADRs/gates, delega, faz revisão final e merge de tarefas                   |
| **Back-end** (`gemini-dev-backend`)   | **Gemini 4 Neon (Medium)** (`swarm`: `gemini-4-neon-medium`)                                                                       | Sonnet (médio)     | Parte A (pastas em `AREA_A` de `tools/ci/limites.ts`): regras financeiras, banco, auth e sync                      |
| **Front-end** (`gemini-dev-frontend`) | **Gemini 4 Hydrogen (XHigh)** (`swarm`: `gemini-4-hydrogen-xhigh`)                                                                 | Sonnet (médio)     | Parte B (pastas em `AREA_B` de `tools/ci/limites.ts`): telas, componentes e estilos, com contrato e design prontos |
| **Revisor** (`gemini-revisor`)        | **Gemini 4 Neon (XHigh)** (`swarm`: `gemini-4-neon-xhigh`)                                                                         | Sonnet (alto)      | revisão independente (somente leitura) e abertura de PR                                                            |
| **QA** (`gemini-qa`)                  | **Gemini 4 Hydrogen (XHigh)** (`swarm`: `gemini-4-hydrogen-xhigh`)                                                                 | Haiku (alto)       | verificação independente do zero e testes em `tests/qa/`                                                           |
| **Fixer** (`gemini-fixer`)            | **Gemini 4 Hydrogen (High)** (`swarm`: `gemini-4-hydrogen-high`)                                                                   | Haiku (alto)       | lint, tipos, texto, `README.md`, conserto pequeno já diagnosticado                                                 |
| **Tutor** (`gemini-tutor`)            | **Gemini 4 Hydrogen (High)** (`gemini-4-hydrogen-high`)                                                                            | Haiku (alto)       | só explica ao dono em sessão própria; fora do fluxo de tarefas                                                     |

**Como o modelo é fixado:**

- Na frontmatter de `.agents/agents/*/agent.md`, o campo `model` só aceita `inherit`, `flash` ou `pro` (um ID completo faz o CLI ignorar o arquivo).
- Na execução, fixe sempre o modelo e o esforço exatos pelo **`swarm`**:
  ```
  swarm{action:"add", name:"dev-backend", model:"gemini-4-neon-medium", workspace:"share", brief:"…"}
  swarm{action:"add", name:"dev-frontend", model:"gemini-4-hydrogen-xhigh", workspace:"share", brief:"…"}
  swarm{action:"add", name:"qa", model:"gemini-4-hydrogen-xhigh", brief:"…"}
  swarm{action:"add", name:"revisor", model:"gemini-4-neon-xhigh", brief:"…"}
  swarm{action:"add", name:"fixer", model:"gemini-4-hydrogen-high", workspace:"share", brief:"…"}
  ```
- Quando dois trabalhadores editarem ao mesmo tempo, passe `workspace:"share"` (cópia isolada equivalente a worktree). Leitores e revisores mantêm `inherit` de workspace.

## 2.1 Modo unificado Gemini (ADR-0026) vs duas equipes com Claude (ADR-0023)

- **Enquanto o Claude estiver pausado (ADR-0026, modo atual):**
  - O `gemini-cto` assume o papel completo de CTO (cartões, casos de teste, ADRs, gates, revisão final e merge das tarefas; branches de processo usam `cto/{assunto}`, cujo merge continua sendo do **dono**; mudança de estrutura aprovada em ADR usa `estrutura/{slug}`, também com merge do dono, ADR-0029).
  - As branches de tarefa usam `parte-a/A{n}` ou `parte-b/B{n}` (ADR-0031, a partir de `origin/main`); cada uma só toca a área da sua parte, `tests/qa/` e, com ADR aceita, `package.json`/lockfile. Configs, `.github/`, `.claude/`, `.agents/`, ADRs e gates vão por `cto/{assunto}`.
  - Há **um único revisor** (`gemini-revisor` em `Neon XHigh`), que abre o PR (`gh pr create`, com `--draft` se pedir ALTERAÇÕES). O `gemini-cto` faz o merge quando `check`, `gitleaks` e `limites` estiverem verdes, QA PASS, parecer APROVADO e sem rótulo `dono-segura`.
- **Quando o Claude retomar (ADR-0023 e ADR-0025):**
  - `.claude/agents/*` segue intacto: não é preciso desfazer nada para os agentes do Claude voltarem. A Parte A volta a ser da equipe Claude.
  - Com as duas equipes ativas: Claude na Parte A, Gemini na Parte B, com revisão cruzada entre famílias.

## 3. Os agentes Google (`.agents/agents/`)

| Agente                | Modelo (`swarm`)                                       | Escreve código?          | Equivale a     | Quando usar                                                                  |
| --------------------- | ------------------------------------------------------ | ------------------------ | -------------- | ---------------------------------------------------------------------------- |
| `gemini-cto`          | `gemini-4-carbon-medium` (`high` em decisões difíceis) | não                      | `cto`          | sessão principal de coordenação                                              |
| `gemini-dev-backend`  | `gemini-4-neon-medium`                                 | sim                      | `dev-backend`  | Parte A (`AREA_A` em `tools/ci/limites.ts`), qualquer regra financeira       |
| `gemini-revisor`      | `gemini-4-neon-xhigh`                                  | não (só lê)              | `revisor`      | depois do QA; lê o diff inteiro contra o cartão e a spec e abre/comenta o PR |
| `gemini-dev-frontend` | `gemini-4-hydrogen-xhigh`                              | sim                      | `dev-frontend` | Parte B (`AREA_B` em `tools/ci/limites.ts`), com contrato pronto             |
| `gemini-qa`           | `gemini-4-hydrogen-xhigh`                              | só testes em `tests/qa/` | `qa`           | verificação independente de cada entrega                                     |
| `gemini-fixer`        | `gemini-4-hydrogen-high`                               | sim, pouco               | `fixer`        | lint, tipos, texto, `README.md`, bug de poucas linhas já diagnosticado       |
| `gemini-tutor`        | `gemini-4-hydrogen-high`                               | não                      | `tutor`        | o dono tirar dúvidas em outra conversa/janela                                |

**Só o `gemini-cto` delega.** Os trabalhadores não delegam a outros agentes; se precisarem de ajuda, param e reportam. O `gemini-cto` não chama o `gemini-tutor`.

## 4. Como o CTO decide para quem delegar

Siga esta ordem. Pare na primeira resposta "sim".

1. **É decisão de escopo, regra financeira nova ou mudança de dependência?** Não delegue. Escreva um ADR em `docs/decisoes/` (branch `cto/…`, subindo para Carbon High se for decisão difícil) e leve ao dono.
2. **É planejamento, cartão, caso de teste de regra financeira, ADR ou gate?** Faça você mesmo (sessão principal). Isso é o seu trabalho, não código.
3. **Toca dinheiro, sinal de `amount`, datas/mês, identidade e dedup (`baseKey`, ocorrência, `existingCounts`), transferências, fatura, caixinha, banco, migração, auth, RLS, sincronização ou segurança?** → `dev-backend` (`gemini-4-neon-medium`). **Nunca Hydrogen.**
4. **É revisão de um diff depois do QA?** → `revisor` (`gemini-4-neon-xhigh`).
5. **É tela com design e contrato de dados já definidos?** → `dev-frontend` (`gemini-4-hydrogen-xhigh`).
6. **É verificar uma entrega (rodar comandos, conferir critérios, achar bordas)?** → `qa` (`gemini-4-hydrogen-xhigh`).
7. **É pequeno, local e com causa conhecida (lint, tipo, texto, README, ajuste visual)?** → `fixer` (`gemini-4-hydrogen-high`).
8. **Não cabe em nenhum?** O cartão está mal definido. Reescreva o cartão antes de delegar.

Regra de custo: se o Hydrogen falhar **duas vezes** no mesmo ponto, não tente uma terceira. Ou o cartão está ambíguo (reescreva) ou a tarefa exige o `gemini-dev-backend` (`Neon Medium`).

## 5. Como escrever o briefing (o trabalhador começa do zero)

Cada trabalhador começa com o contexto **vazio**. O que não estiver no briefing, ele inventa. Todo briefing leva:

```
Issue: #{n} `A{n}`/`B{n}`  (leia inteira antes de começar, junto com GEMINI.md, CLAUDE.md e docs/ESTADO.md)
Papel: <gemini-dev-backend | gemini-dev-frontend | gemini-qa | gemini-revisor | gemini-fixer>
Branch: parte-a/A{n} ou parte-b/B{n}  (criar a partir de origin/main atualizada; o QA usa a mesma branch)
Arquivos permitidos: <copiar exatamente da issue>
Feito quando: <critérios de aceite da issue> + `pnpm typecheck && pnpm lint && pnpm test && pnpm format:check` passando
Não faça: <fora de escopo da issue>; não leia .env* reais nem private/; não mude o contrato (`CONTRATO` em `tools/ci/limites.ts`), .github/, .claude/, .agents/ nem configs; dependência só com ADR aceita; não abra PR (só o revisor abre)
Pare e reporte se: precisar mudar regra financeira, schema ou contrato além da issue; issue e spec se contradisserem; falhar 2x no mesmo ponto
Relatório: comentário na issue (status, branch, arquivos, comandos executados e resultado, decisões, riscos, pendências)
```

Para o Hydrogen, seja **mais explícito** ainda: indique o arquivo exato, a função ou componente exato, um exemplo concreto (entrada → saída) e o comando que prova que funcionou.

## 6. Ciclo de uma tarefa (modo unificado ADR-0026)

```
issue já existe (ADR-0031) ─► gemini-cto delega
   ─► dev (Neon Medium no back-end | Hydrogen XHigh no front-end | Hydrogen High no fixer) ─► relatório na issue e push em parte-a/A{n} ou parte-b/B{n}
   ─► gemini-qa (Hydrogen XHigh; não confia no relatório; roda tudo do zero) ─► PASS | FAIL
         └─ FAIL ─► dev corrige (máx. 2 rodadas) ─► QA de novo
   ─► gemini-revisor (Neon XHigh; só lê) abre o PR ─► APROVADO | ALTERAÇÕES (PR em rascunho)
         └─ ALTERAÇÕES ─► dev corrige na mesma branch (conta no limite de 2 rodadas) ─► revisor relê e roda `gh pr ready`
   ─► gemini-cto (Carbon Medium/High) confere o diff final e CI (`check`, `gitleaks`, `limites`) ─► faz o merge (se sem rótulo `dono-segura`) e resume ao dono
```

Quando o Claude retomar, volta o fluxo de duas equipes com revisão cruzada (ADR-0025 e ADR-0031).

## 6.1 Quando a tarefa chega pela ponte do Claude (ADR-0034)

Às vezes o `gemini-cto` é chamado sem tela (`agy --print`) pela ponte MCP do Claude, com uma issue e um pedido do `cto` do Claude. Nesse caso:

- Você está numa **worktree só da ponte**, não na pasta do dono. Crie a branch da issue a partir de `origin/main`.
- Rode a cadeia inteira: dev → `gemini-qa` → `gemini-revisor` (como revisor da mesma equipe). Relatórios na issue, push da branch.
- **Não abra PR e não faça merge.** Quem revisa de novo e abre o PR é o `revisor` do Claude. O merge, depois do APROVADO, continua seu (`parte-b/`).
- Termine respondendo **só com o JSON do esquema** que a ponte manda. Se travar, responda `situacao: "bloqueado"` e ponha as dúvidas em `perguntas_para_o_claude`.
- Uma rodada nova pela ponte (`gemini_responder`) traz as ALTERAÇÕES do revisor do Claude: corrija na mesma branch e repita QA e revisão.

## 7. Convivência com a estrutura do Claude

- **Nunca apague nem quebre `.claude/` ou `CLAUDE.md`.** Os agentes do Claude precisam continuar prontos para retomar a qualquer momento.
- **`main` protegida:** só entra por PR com `check`, `gitleaks` e `limites` verdes. Push direto é recusado. Merge de branches `cto/`, `claude/`, `estrutura/` e `integracao/` é sempre do **dono**.
- **Antes de começar,** leia `docs/ESTADO.md` e o gate da issue em `docs/gates/`. Dentro de uma parte, os gates fecham em ordem; entre as partes, não há espera.

## 8. Segurança e privacidade

- Nunca leia `.env`, `.env.local`, `.env.*.local` nem `private/`. `.env.example` pode.
- Nunca coloque no Git: credenciais, tokens, `itemId`, dados financeiros reais, prints, JSON bruto da Pluggy.
- Fixtures são sintéticas, em `tests/fixtures/`. Logs e relatórios sem valores, descrições ou dados pessoais.
- Não invente APIs. Confira a documentação oficial e marque o que não foi verificado como **[VERIFICAR]**.

## 9. Antes de dizer "pronto"

Rode `pnpm typecheck && pnpm lint && pnpm test` (e `pnpm format:check`) e relate os comandos e o resultado. Sem comando executado, não há "pronto".

## 10. Como o dono roda

- **Na IDE Antigravity:** selecione **Gemini 4 Carbon (Medium)** na conversa principal (subindo para **Carbon (High)** em decisões difíceis); o coordenador usa o `swarm` com os modelos da ADR-0026.
- **No Antigravity CLI (`agy`):**
  ```
  agy --agent gemini-cto --model gemini-4-carbon-medium     # líder (Carbon Medium)
  agy --agent gemini-tutor --model gemini-4-hydrogen-high   # dúvidas, em outra janela
  ```
