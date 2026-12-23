# Meu Financeiro — instruções para o agente

App pessoal e open source de controle financeiro (Santander e Nubank via MeuPluggy; Caju por prints). **Onde estamos: `docs/ESTADO.md` (leia primeiro).** Spec completa em `docs/spec/Meu_financeiro.md`; plano em `docs/ROADMAP.md` e nas issues do GitHub; gates em `docs/gates/`; roteiro do núcleo de domínio em `docs/spec/Fase0_roteiro.md`; como os agentes trabalham em `docs/equipes/AGENTES.md`. A divisão do projeto em duas partes está na ADR-0031, que vale sobre qualquer texto mais antigo.

## Como trabalhamos

- O projeto usa uma equipe de agentes (`.claude/agents/`): **cto** (Opus), **dev-backend** e **dev-frontend** (Sonnet), **revisor** (Sonnet, esforço alto), **fixer** e **qa** (Haiku), mais o **tutor** (Haiku), que só explica ao dono, e o **guia-dono** (Sonnet), que diz ao dono, passo a passo, o que ele precisa fazer (fila: rótulo `dono:agora`). Esse é o modelo inicial de cada papel: quando um agente quebra regra firme, erra um julgamento confirmado ou não termina, o CTO repete a rodada com ele em **Opus** (ADR-0039). Só o CTO delega, e ele não chama o tutor. Ninguém trabalha sem uma **issue do GitHub** (ela é o cartão da tarefa, ADR-0031); os cartões antigos de `docs/tasks/` estão em `docs/historico/cartoes/`.
- **O dono (Athos) não escreve código.** Os agentes escrevem; o dono aprova issues e ADRs, lê os resumos, pode vetar um merge (rótulo `dono-segura`) e fecha o gate. Por isso os relatórios e explicações devem ser claros: ele precisa entender o que foi feito.
- **Duas partes independentes, ligadas por um contrato congelado (ADR-0031).** **Parte A — Motor** (regra financeira, banco, auth, Pluggy, Caju e a fonte **real** de dados; pastas em `AREA_A` de `tools/ci/limites.ts`). **Parte B — Telas** (páginas, ações, componentes e estilos, testados contra a fonte de **prévia**; pastas em `AREA_B` de `tools/ci/limites.ts`). O contrato e a composição (`CONTRATO` em `tools/ci/limites.ts`: ViewModels, `FonteDeDados`, rotas) não mudam sem ADR e branch `estrutura/{slug}`. Nenhuma issue de uma parte espera a outra; só o gate V (integração) junta as duas. Por padrão a Parte A é da equipe Claude e a Parte B da equipe Gemini (`GEMINI.md`, `.agents/agents/`); com o Claude pausado, a equipe Gemini faz as duas (ADR-0026).
- **Branches com limites (ADR-0031):** `parte-a/A{n}` e `parte-b/B{n}` (código da issue, a partir de `origin/main`): o dev e o QA fazem commit nela, só na área da parte, em `tests/qa/` e em `package.json`/`pnpm-lock.yaml` (dependência só com ADR aceita). `integracao/V{n}` para as issues do gate V. `cto/{assunto}` só para o que não é código (ADRs, gates, docs, CI, configs). `estrutura/{slug}` só para mudança de estrutura ou de contrato aprovada em ADR, com o slug liberado no `limites.ts`. Ninguém faz commit na `main`. O job `limites` do CI reprova branch fora do padrão ou arquivo fora da área. As branches `equipe-claude/` e `equipe-gemini/` não valem mais.
- **Cadeia de cada tarefa:** dev → `qa` da mesma equipe → revisor da **outra** equipe (sempre) → revisor da mesma equipe (em regra financeira, auth, banco, sincronização e segurança) → `cto` faz o merge. O dev e o QA só fazem push; **o revisor cruzado abre o PR** (rascunho se pedir ALTERAÇÕES), o da mesma equipe comenta nele, e o `cto` faz o merge com CI verde e os pareceres APROVADO. PR de branch `cto/`, `claude/`, `estrutura/` ou `integracao/` é o dono quem faz o merge. Relatórios do dev, do QA e dos revisores vão como comentário na issue ou no PR.
- **Rodada atual:** as 5 issues de cada equipe, os modelos e a ordem estão em `docs/equipes/RODADA_10_ISSUES.md`.
- **Skills:** ficam em `Skills/`, uma pasta só para as duas equipes; `.claude/skills` e `.agents/skills` são links para ela. Skill nova vai em `Skills/{nome}/` com `SKILL.md` e `FONTE.md`.
- **Ver os agentes trabalhando:** `pnpm acompanhar`, em outro terminal, mostra ao vivo cada passo da sessão principal, dos subagentes do Claude e das tarefas da Gemini que passam pela ponte (ADR-0034).
- **Dúvidas do dono** vão para o `tutor` (`claude --agent tutor`), não para o fluxo de tarefas.
- **O que o dono precisa fazer** (merges, perguntas de gate, decisões, contas): o `cto` põe o rótulo `dono:agora` e um comentário `**Para o dono:**` na issue ou no PR; o dono abre `claude --agent guia-dono` numa segunda janela, que mostra os passos exatos.
- Antes de qualquer coisa, leia `docs/ESTADO.md` e confira o gate da issue (`docs/gates/`). Dentro de uma parte, não trabalhe num gate cujo anterior não fechou; entre partes, não há espera.
- Mudança de escopo, de dependência ou de regra financeira vira ADR em `docs/decisoes/` antes do código.
- O dono se comunica em português do Brasil; responda assim.

## Regras do projeto

- Dinheiro é inteiro em centavos (`Cents`); `bigint` no banco. Nunca `float`.
- `amount` tem sinal: entrada positiva, saída negativa. Cada adapter converte a convenção da fonte.
- Datas são strings civis `YYYY-MM-DD`; fuso `America/Sao_Paulo`; a transação pertence ao mês da própria `date`.
- `src/domain/` é TypeScript puro: não importa `fs`, `fetch`, Drizzle, Next nem `node:*`. O lint barra.
- Identidade de transação: `baseKey` + ocorrência, com `existingCounts` e dois modos (`complete` e `incremental`); o id da Pluggy é só uma dica. Exclusão é lógica.
- Pagamento de fatura e movimento para caixinha (`investment`) nunca contam como gasto ou receita.
- Nada vai para `transactions` sem confirmação do usuário nos prints do Caju.
- A interface nunca calcula regra financeira; só exibe o que o back-end entrega.

## Segurança e privacidade

- Nunca no Git: credenciais, tokens, `itemId`, dados financeiros reais, prints, dumps, JSON bruto da Pluggy.
- Nenhum agente lê `.env*` com valores reais nem `private/`. Os agentes recebem apenas relatórios de **estrutura** e fixtures **sintéticas**.
- Fixtures são fictícias e ficam em `tests/fixtures/`.
- Logs sem valores, descrições, tokens ou dados pessoais.
- Banco: Drizzle só no servidor, RLS ligado sem políticas. Login só com Google e `OWNER_EMAIL`.
- Não fazer scraping bancário, não pedir senhas, não contornar autenticação. Respeitar os termos do MeuPluggy (uso pessoal, até 5 conexões).

## Antes de integrar algo externo

Não inventar APIs. Conferir a documentação oficial e marcar o que não foi verificado como **[VERIFICAR]**. Em desenvolvimento, usar mocks.

## Antes de dizer "pronto"

Rode `pnpm typecheck && pnpm lint && pnpm test` e relate os comandos e o resultado. Sem comando executado, não há "pronto".
