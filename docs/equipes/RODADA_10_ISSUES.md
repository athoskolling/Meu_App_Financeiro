# Rodada de 10 issues: 5 da equipe Claude, 5 da equipe Gemini

> Decidida pelo dono em **04/12/2026**. Vale até as 10 issues abaixo fecharem.
> Quem atualiza: o `cto` de cada equipe, marcando o estado na tabela da seção 7.
> Regras gerais: `CLAUDE.md`, `GEMINI.md`, ADR-0031 e `docs/ESTADO.md`. Este arquivo só diz **quem faz o quê nesta rodada, com que modelo e em que ordem**.

## 1. Resumo

| Equipe | Parte | Issues (5) |
| --- | --- | --- |
| **Claude** | A — Motor | #132 `A1`, #134 `A3`, #135 `A4`, #166 `A31`, #208 `A39` |
| **Gemini** | B — Telas | #173 `B1`, #174 `B2`, #175 `B3`, #204 `B11`, #205 `B12` |

- É a divisão padrão da ADR-0031: Claude no motor, Gemini nas telas, revisão cruzada entre as famílias.
- Nenhuma equipe espera a outra. Só o gate V junta as duas partes.
- A **#148 `A15`** (sondagem Pluggy) foi começada pela equipe Gemini e está na 2ª rodada de QA. Ela **não conta** nas 5 de ninguém: a Gemini termina o QA, e a revisão cruzada é do Claude (seção 5.6).

## 2. Modelos desta rodada

### Equipe Claude (padrão do `CLAUDE.md`, sem mudança)

| Agente (`.claude/agents/`) | Modelo | Nesta rodada |
| --- | --- | --- |
| `cto` | Opus | ADR da A31, correção do número da ADR na A1, merge das branches `parte-a/` |
| `dev-backend` | Sonnet | A1, A3, A4 |
| `revisor` | Sonnet (esforço alto) | revisor **cruzado** das 5 issues da Gemini (abre o PR); revisor da **mesma equipe** em A1, A3, A4 (banco, auth, segurança) |
| `qa` | Haiku | QA das 5 issues do Claude |
| `fixer` | Haiku | A39 |
| `tutor` | Haiku | só dúvidas do dono, fora do fluxo |

### Equipe Gemini (decisão do dono de 04/12/2026)

| Agente (`.agents/agents/`) | Modelo (`swarm`) | Nesta rodada |
| --- | --- | --- |
| `gemini-cto` | **Gemini 4 Neon (XHigh)** — `gemini-4-neon-xhigh` | coordena, delega, faz o merge das branches `parte-b/` |
| `gemini-revisor` | **Gemini 4 Neon (High)** — `gemini-4-neon-high` | revisor **cruzado** das 5 issues do Claude (abre o PR); revisor da mesma equipe na A15 |
| `gemini-dev-frontend` | **Gemini 4 Hydrogen (High)** — `gemini-4-hydrogen-high` | B1, B2, B3, B11, B12 |
| `gemini-qa` | **Gemini 4 Hydrogen (High)** — `gemini-4-hydrogen-high` | QA das 5 issues da Gemini e 2ª rodada de QA da A15 |
| `gemini-fixer` | **Gemini 4 Hydrogen (High)** — `gemini-4-hydrogen-high` | consertos pequenos já diagnosticados nas telas |
| `gemini-tutor` | **Gemini 4 Hydrogen (High)** — `gemini-4-hydrogen-high` | só dúvidas do dono |
| `gemini-dev-backend` | **Gemini 4 Hydrogen (High)** — `gemini-4-hydrogen-high` | **não é usado nesta rodada** (ver abaixo) |

**O que muda em relação ao `GEMINI.md` e à ADR-0026:** o dev-frontend e o QA descem de Hydrogen XHigh para Hydrogen High; o revisor desce de Neon XHigh para Neon High; o CTO fica em Neon XHigh (Emenda 1, PR #199). Isso precisa virar uma **Emenda 2 da ADR-0026** numa branch `cto/` (merge do dono), ou ser incluído no próprio PR #199 antes do merge. Até lá, **esta tabela vale sobre a seção 2 do `GEMINI.md`** nesta rodada.

**Regra que continua valendo:** o Hydrogen nunca decide regra financeira, banco, auth, sincronização nem segurança (`GEMINI.md`, seção 4). Como a Gemini só faz a Parte B nesta rodada, isso não pesa. Se a A15 precisar de nova correção de código depois do QA, ela **não** vai para o `gemini-dev-backend` (que agora seria Hydrogen): vai para o `dev-backend` do Claude, que é da Parte A.

**Hydrogen High no lugar de XHigh** pede briefings ainda mais explícitos: arquivo exato, componente exato, um exemplo de entrada e saída e o comando que prova que funcionou (`GEMINI.md`, seção 5). Duas falhas no mesmo ponto: parar e reescrever o briefing, sem terceira tentativa.

## 3. Antes de começar: o que só o dono faz

Em ordem. Nada aqui é código.

1. **Merge do PR desta reorganização** (`cto/skills-compartilhadas`): skills numa pasta só (`Skills/`) e este arquivo.
2. **PR #199** (`cto/cto-neon-xhigh`): decidir se ele recebe também a Emenda 2 (modelos da seção 2) ou se a Emenda 2 vai num PR próprio.
3. **PR #197** (`cto/a1-adr`, ADRs da A1): **não fazer o merge como está.** Ele cria `docs/decisoes/0032-atualizacao-seguranca-nextjs.md`, mas a ADR-0032 já existe na `main` (`0032-contrato-v2.md`, PR #210). O `cto` do Claude renumera para **0033** (seção 4.1, passo 1); depois o dono aprova e faz o merge.
4. **PR #198** (`parte-a/A9`): aprovar os 68 casos de teste com um comentário na #141 e fazer o merge. Não é uma das 10, mas destrava A10, A11 e A12 para a próxima rodada.
5. Em paralelo, como já está no `ESTADO.md`: #133 `A2` (Supabase, OAuth, Vercel), #147 `A14` (Pluggy) e #165 `A30` (um print do Caju por semana).

## 4. Equipe Claude — Parte A

Sessão principal: `claude --agent cto`. Só o `cto` delega. Cada issue segue a cadeia: **dev → `qa` → `gemini-revisor` (cruzado, abre o PR) → `revisor` do Claude (só em banco, auth e segurança) → `cto` faz o merge**. Relatórios vão como comentário na issue.

### 4.1 #132 `A1` — Dependências do back-end e correção de segurança do Next.js

- **Quem:** `cto` (passo 1), `dev-backend` (passo 2), `qa`, `gemini-revisor`, `revisor`.
- **Branches:** `cto/a1-adr` (já existe, PR #197) e depois `parte-a/A1`.
- **Arquivos permitidos:** `package.json`, `pnpm-lock.yaml`, `drizzle.config.ts`.
- **Depende de:** nada da rodada. É a **primeira** do Claude, porque A3 e A4 esperam por ela.
- **Passos:**
  1. `cto`, na `cto/a1-adr`: renomear `docs/decisoes/0032-atualizacao-seguranca-nextjs.md` para `0033-…`, trocar "ADR-0032" por "ADR-0033" nesse arquivo, no `docs/decisoes/README.md` e no corpo do PR #197; trazer a `main` para a branch (`git merge origin/main`) e conferir que o CI fica verde. Avisar o dono na #132.
  2. Depois do merge do dono: `dev-backend` cria `parte-a/A1` a partir de `origin/main` e instala **exatamente** as versões das ADRs 0027 e 0033 (Drizzle, `postgres`, `drizzle-kit` como devDependency, `@supabase/ssr` e o Next.js corrigido). Nenhuma outra dependência.
  3. Rodar `pnpm audit` e `pnpm build` (que hoje falha) e colar o resultado no relatório.
- **Feito quando:** `pnpm build` verde; `pnpm typecheck && pnpm lint && pnpm test && pnpm format:check` verdes; QA PASS; parecer cruzado e da mesma equipe APROVADOS.

### 4.2 #134 `A3` — Schema Drizzle, migrações, RLS sem políticas e índice único

- **Quem:** `dev-backend`, `qa`, `gemini-revisor`, `revisor` (obrigatório: banco).
- **Branch:** `parte-a/A3`. **Área:** Parte A e `tests/qa/`.
- **Depende de:** A1 mesclada. Pode correr **em paralelo com a A4** (pastas diferentes: `drizzle/` e `src/infrastructure/db` × `src/proxy.ts` e `src/app/api/`). Usar worktrees separadas.
- **O que entregar:**
  - As 11 tabelas do MVP com os campos da spec, seção 10. Dinheiro em `bigint` (centavos), nunca `float`.
  - `identity_key` NOT NULL e índice único `(account_id, identity_key)`. Exclusão lógica.
  - RLS ligado em todas as tabelas, **sem políticas**.
  - Migrações geradas pelo `drizzle-kit` que rodam do zero no Postgres do `docker-compose.yml`.
  - Seed idempotente das categorias padrão (spec 10): rodar duas vezes não duplica nada.
- **O QA confere:** migração do zero num banco vazio; seed rodado duas vezes; inserção repetida com a mesma `identity_key` recusada pelo índice; RLS ligado em cada tabela (`pg_class.relrowsecurity`).

### 4.3 #135 `A4` — Autenticação Google, `proxy.ts`, rotas de login e guarda `OWNER_EMAIL`

- **Quem:** `dev-backend`, `qa`, `gemini-revisor`, `revisor` (obrigatório: auth e segurança).
- **Branch:** `parte-a/A4`. **Área:** Parte A e `tests/qa/`.
- **Depende de:** A1 mesclada. Paralela à A3.
- **O que entregar:**
  - Rotas `ROTAS.entrar`, `ROTAS.callback` e `ROTAS.sair` de `src/contrato/rotas.ts` (o contrato **não** muda).
  - `src/proxy.ts` validando a sessão em toda rota: sem sessão, página vai para `/entrar` e API devolve 401.
  - E-mail diferente de `OWNER_EMAIL` → `/entrar?erro=recusado`. Falha do provedor → `/entrar?erro=falha`.
  - Testes com **mocks** do Supabase para os quatro casos. Nunca conta real, nunca ler `.env` com valores.
- **Cuidado:** conferir na documentação oficial do Supabase Auth e do `@supabase/ssr` como a sessão é lida no `proxy.ts` do Next 16; o que não for conferido vai marcado como **[VERIFICAR]** no relatório.

### 4.4 #166 `A31` — ADR da Q14 (motor de extração) e casos de teste do parser do Caju

- **Quem:** `cto` prepara; o **dono** aprova e faz o merge. QA e `gemini-revisor` nos testes.
- **Branches:** `cto/A31-adr` (a ADR) e `parte-a/A31` (os casos de teste, só em `tests/domain/caju/`).
- **Depende de:** nada. **Pode começar no primeiro dia**, junto com a A1.
- **O que entregar:**
  - ADR com o **método de medição** Claude × GPT-5.6 Luna × OCR local: o que medir (taxa de correção manual, campos errados por print), com que conjunto (prints sintéticos ou anonimizados, nunca no Git) e a **política de retenção de dados** de cada provedor, conferida na documentação oficial e marcada **[VERIFICAR]** onde não der para confirmar. A ADR decide como medir, não o vencedor.
  - Casos do parser em texto (sem imagem), como `it.todo` ou `it.fails` até a A32: datas relativas ("hoje", "ontem"), ano inferido na virada do ano, sinal pela cor ou pelo prefixo, descrição truncada, lançamento pendente.
- **Feito quando:** ADR aceita pelo dono; casos aprovados por ele num comentário na #166; comandos verdes; QA PASS; parecer cruzado APROVADO.

### 4.5 #208 `A39` — Comentários da Parte A

- **Quem:** `fixer`, `qa`, `gemini-revisor`.
- **Branch:** `parte-a/A39`. **Área:** Parte A.
- **Depende de:** nada. **Primeiro dia**, e mesclar logo: ela mexe em `src/infrastructure/env.ts`, que a A4 também vai mexer (variáveis do Supabase).
- **O que entregar:** exatamente a lista da issue. Tirar menções a tarefas antigas (`env.ts:3-4`, `src/application/README.md:5-9`) e comentários que repetem o código (`identity.ts:25`, `transaction.ts:59`, `env.ts:10`). Os comentários da lista "ficam como estão" não mudam.
- **Feito quando:** o diff só tem comentários (o QA confere com `git diff` que nenhuma linha de código mudou); comandos verdes; QA PASS; parecer cruzado APROVADO.

### 4.6 Ordem da equipe Claude

```
Dia 1:  A39 (fixer)  ∥  A31 (cto: ADR + casos)  ∥  A1 passo 1 (cto: renumerar ADR)
        └─ e o revisor do Claude faz a revisão cruzada da B1 (seção 5.1), que está parada esperando por ele
Depois do merge do PR #197 pelo dono:  A1 passo 2 (dev-backend)
Depois da A1 mesclada:  A3 ∥ A4 (worktrees separadas)
```

## 5. Equipe Gemini — Parte B (próximos passos)

Sessão principal: `gemini-cto` em **Neon XHigh** (`agy --agent gemini-cto --model gemini-4-neon-xhigh`). Só o `gemini-cto` delega. Cada issue segue a cadeia: **`gemini-dev-frontend` → `gemini-qa` → `revisor` do Claude (cruzado, abre o PR) → `gemini-cto` faz o merge**. Nenhuma destas toca regra financeira, banco, auth ou sincronização, então não há segundo revisor.

Comandos do `swarm` nesta rodada:

```
swarm{action:"add", name:"dev-frontend", model:"gemini-4-hydrogen-high", workspace:"share", brief:"…"}
swarm{action:"add", name:"qa",           model:"gemini-4-hydrogen-high", brief:"…"}
swarm{action:"add", name:"fixer",        model:"gemini-4-hydrogen-high", workspace:"share", brief:"…"}
swarm{action:"add", name:"revisor",      model:"gemini-4-neon-high",     brief:"…"}   # só para as issues do Claude e a A15
```

O briefing segue o modelo da seção 5 do `GEMINI.md`, com o arquivo e o componente exatos.

### 5.1 #173 `B1` — Páginas lendo `obterFonte()`, faixa de prévia só no modo prévia, navegação de mês

- **Estado:** dev feito (`fda580e`), QA **PASS** (`deb6b19`). **Falta:** atualizar a branch e a revisão cruzada.
- **Branch:** `parte-b/B1`.
- **Próximos passos:**
  1. `gemini-dev-frontend`: `git merge origin/main` na `parte-b/B1` (a `main` recebeu depois a paleta nova da B14 e a X4; **merge, não rebase**, para não precisar de force push). Resolver conflitos sem mudar o comportamento e rodar os quatro comandos.
  2. `gemini-qa`: reconferir os critérios depois do merge (rápido: imports da prévia, faixa com `FONTE_DADOS=real`, botões de mês, screenshots em 1280px e 360px **com a paleta nova**).
  3. Avisar na #173 que está pronta para o `revisor` do Claude, que abre o PR.
  4. `gemini-cto` faz o merge com CI verde (`check`, `gitleaks`, `limites`) e parecer APROVADO.
- **Por que primeiro:** B2, B3, B11 e B12 dependem dela.

### 5.2 #204 `B11` — Dados fictícios da prévia escritos uma vez só

- **Branch:** `parte-b/B11`. **Área:** Parte B e `tests/qa/`. **Depende de:** B1 mesclada.
- **O que entregar:** um só conjunto de dados fictícios (contas, lançamentos, conexões e a data de "hoje"), e os VMs da prévia montados a partir dele. A lista exata de repetições está na issue: o horário "06:12" em quatro arquivos, os saldos e a divergência de R$ 23,90, as 6 "últimas movimentações" copiadas à mão, as tabelas somadas à mão, o `dataPadrao: '2026-10-28'` contra o "hoje" de 14 de outubro e os links da prévia escritos à mão.
- **Cuidado:** a prévia **não** vira regra financeira. Totais continuam como texto pronto (ADR-0028); só deixam de estar copiados.
- **O QA confere:** screenshots **antes e depois** em 1280px e 360px; as telas mostram exatamente o mesmo.

### 5.3 #175 `B3` — Botão Sair e mensagens de erro do login

- **Branch:** `parte-b/B3`. **Depende de:** B1 mesclada. Paralela à B11 (arquivos diferentes).
- **O que entregar:** botão Sair como formulário `POST` para `ROTAS.sair`, no cabeçalho e na navegação do celular; a tela Entrar usando `ROTAS.entrar`; mensagens para `?erro=recusado` e `?erro=falha`, com teste para cada uma.
- **Não espere a A4:** as rotas reais são do Claude (A4). Aqui tudo é testado contra a prévia e contra `ROTAS` do contrato. Nenhum caminho de API escrito à mão.

### 5.4 #205 `B12` — Peças visuais repetidas viram componentes

- **Branch:** `parte-b/B12`. **Depende de:** B1 mesclada. **Começar depois da B11 mesclada**, porque as duas mexem nos mesmos componentes de tela.
- **O que entregar:** `TituloPagina`, um botão secundário e um botão indisponível em `src/components/ui/`, usados em todos os lugares listados na issue; nenhum código de tarefa (`E3`, `E4`, `T6.1`) em texto visível; os caminhos das telas numa constante da Parte B até a implementação do contrato v2 trazer `PAGINAS`.
- **O QA confere:** mesma aparência (screenshots antes e depois) e `grep` sem `E3`, `E4` e `T6.1` em texto visível.

### 5.5 #174 `B2` — Estados de carregando, erro, vazio e 404

- **Branch:** `parte-b/B2`. **Depende de:** B1. **Começar depois da B12 mesclada**, para os estados vazios já usarem os componentes novos.
- **O que entregar:** `loading.tsx`, `error.tsx` e `not-found.tsx` nas rotas do app; estado vazio desenhado em cada lista; erro da fonte com mensagem útil e botão de tentar de novo (nunca "Error 500"); testes de UI de cada estado.

### 5.6 Fora da conta: terminar a #148 `A15`

- `gemini-qa` (Hydrogen High) faz a 2ª rodada de QA sobre o commit `a9050c9`, com a bateria de `tests/qa/a15-pluggy-probe-qa.test.ts`.
- **PASS:** o `revisor` do Claude faz a revisão cruzada e abre o PR; o `gemini-revisor` (Neon High) dá o parecer da mesma equipe (segurança); o `cto` do Claude faz o merge (é Parte A).
- **FAIL:** a correção vai para o `dev-backend` do **Claude**, não para o Hydrogen.

### 5.7 Ordem da equipe Gemini

```
Dia 1:  B1 (merge da main + QA de novo)  ∥  QA da A15
        └─ e o gemini-revisor fica livre para a revisão cruzada da A39 e da A31, que o Claude entrega no dia 1
Depois da B1 mesclada:  B11 ∥ B3
Depois da B11 mesclada:  B12
Depois da B12 mesclada:  B2
```

## 6. Quem revisa e quem faz o merge

| Issue | Dev | QA | Revisor cruzado (abre o PR) | Revisor da mesma equipe | Merge |
| --- | --- | --- | --- | --- | --- |
| A1 | `dev-backend` | `qa` | `gemini-revisor` | `revisor` | `cto` (Claude); as ADRs, o dono |
| A3 | `dev-backend` | `qa` | `gemini-revisor` | `revisor` | `cto` (Claude) |
| A4 | `dev-backend` | `qa` | `gemini-revisor` | `revisor` | `cto` (Claude) |
| A31 | `cto` | `qa` | `gemini-revisor` | — | **dono** |
| A39 | `fixer` | `qa` | `gemini-revisor` | — | `cto` (Claude) |
| B1, B2, B3, B11, B12 | `gemini-dev-frontend` | `gemini-qa` | `revisor` (Claude) | — | `gemini-cto` |
| A15 (fora da conta) | — | `gemini-qa` | `revisor` (Claude) | `gemini-revisor` | `cto` (Claude) |

O dono pode segurar qualquer merge com o rótulo `dono-segura`.

## 7. Placar

| Issue | Equipe | Estado em 04/12/2026 |
| --- | --- | --- |
| #132 A1 | Claude | ADRs no PR #197, com número de ADR repetido para corrigir |
| #134 A3 | Claude | espera a A1 |
| #135 A4 | Claude | espera a A1 |
| #166 A31 | Claude | pode começar |
| #208 A39 | Claude | pode começar |
| #173 B1 | Gemini | QA PASS; falta merge da `main` e revisão cruzada |
| #204 B11 | Gemini | espera a B1 |
| #175 B3 | Gemini | espera a B1 |
| #205 B12 | Gemini | espera a B1 e a B11 |
| #174 B2 | Gemini | espera a B1 e a B12 |

## 8. Fora desta rodada (e por quê)

- **Implementação do contrato v2** (ADR-0032, slug `contrato-v2` já liberado no `limites.ts`, issue #202 `X3`): mexe no contrato e nas duas partes, então vai numa branch `estrutura/contrato-v2` com merge do dono. Fica para a próxima rodada, **depois da B1**, porque a B1 tira as telas antigas que os campos opcionais seguram. Destrava a #203 `A37`.
- **#206 `B13`** (testes de tela): depende da B11 e da B12; pela regra da X5, testes vêm por último em cada parte.
- **#207 `A38`** (testes do núcleo sem duplicatas): idem, depois das mudanças de código da Parte A.
- **#209 `X4`**: o texto já foi mesclado (PR #211); falta só a regra de lint contra importar a prévia nas páginas, que o `cto` faz depois da B1.
- **A10, A11 e A12**: esperam o dono aprovar a A9 (PR #198).
- Issues `area:dono` e de gate: são do dono e do `cto`, não contam como trabalho das equipes.

## 9. Skills

As skills das duas equipes ficam numa pasta só, **`Skills/`**, na raiz. `.claude/skills` (Claude Code) e `.agents/skills` (Antigravity) são links simbólicos para ela, então uma skill nova ou alterada vale para as duas equipes de uma vez. Cada skill tem um `FONTE.md` com a origem e a licença. O teste `tests/ci/skills-compartilhadas.test.ts` reprova se um dos links virar pasta de cópias.
