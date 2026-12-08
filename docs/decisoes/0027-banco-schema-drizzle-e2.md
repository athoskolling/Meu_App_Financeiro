# 0027 — Dependências do back-end no Gate A1: Drizzle, `postgres.js`, `@supabase/ssr`, schema do MVP, RLS e `DATABASE_URL_MIGRATIONS`

- **Status:** proposta (aguarda aprovação do dono — Issue #132 `A1`)
- **Gate / Parte:** Parte A — Gate A1 (`A1`, `A3`, `A4`, `A6`; ADR-0031); caminhos em `src/` por camada (ADR-0029)
- **Spec:** `docs/spec/Meu_financeiro.md`, seções 5.1, 5.4, 6, 10 e 14
- **Complementa:** ADR-0009 (Drizzle no servidor, pooler 6543 com `prepare: false`, RLS sem políticas), ADR-0010 (login só com Google e `OWNER_EMAIL`), ADR-0019 (dependências novas exigem ok explícito do dono; variáveis obrigatórias por etapa) e ADR-0031 (duas partes independentes e contrato congelado)

## Contexto

Para destravar todo o **Gate A1** — schema Drizzle e migrações das 11 tabelas do MVP com RLS sem políticas (`#134 A3`), autenticação Google via Supabase Auth + `src/proxy.ts` (`#135 A4`) e testes de integração em Postgres (`#137 A6`) — precisamos aprovar formalmente as dependências do back-end antes de alterar `package.json` e `pnpm-lock.yaml` (ADR-0019 e ADR-0031):

1. Fixar o ORM e o driver PostgreSQL compatível com o pooler transacional do Supabase (porta 6543, `prepare: false`) e com `bigint` seguro para a borda `fromDb` de `src/domain/money/`.
2. Incluir o cliente oficial SSR do Supabase para gerenciar sessão OAuth Google apenas por cookies no servidor (`#135 A4`), preservando o bloqueio total de consultas ao banco pelo navegador.
3. Formalizar como o RLS sem políticas entra nas migrações versionadas em `drizzle/` para que toda tabela nasça fechada desde a primeira migração.
4. Tornar `DATABASE_URL_MIGRATIONS` obrigatória em `src/infrastructure/env.ts` na etapa de banco (`A3`), conforme previsto na ADR-0019.

## Decisão (proposta)

### 1. Dependências novas (versões estáveis conferidas em 02/12/2026 via `pnpm view`)

| Pacote | Tipo | Versão estável | Motivo |
| --- | --- | --- | --- |
| `drizzle-orm` | `dependencies` | `^0.45.4` | ORM tipado somente no servidor (spec 6 / ADR-0009) |
| `postgres` (`postgres.js`) | `dependencies` | `^4.2.0` | Driver PostgreSQL recomendado pela Drizzle para o Supabase Transaction Pooler (suporta `prepare: false` nativamente, sem binários nativos) |
| `drizzle-kit` | `devDependencies` | `^0.31.11` | Geração e execução de migrações SQL versionadas em `drizzle/` |
| `@supabase/ssr` | `dependencies` | `^0.12.7` | Integração de cookies de sessão do Supabase Auth no Next.js (`src/proxy.ts` e rotas de login/callback/sair na issue `#135 A4`) |
| `@supabase/supabase-js` | `dependencies` | `^2.120.0` | Peer dependency obrigatória do `@supabase/ssr` (`^2.114.0`), usada **exclusivamente no servidor para autenticação (OAuth Google)** — nunca no navegador nem para ler/gravar tabelas (ADR-0009) |

- **Proibição explícita:** `@supabase/supabase-js` e `@supabase/ssr` **nunca** podem ser importados em componentes de cliente (`'use client'`), em `src/domain/` ou para consultas às 11 tabelas do app. A chave `service_role` continua fora do projeto (spec 14).
- **Execução (ADR-0031):** somente após o dono aprovar e mesclar esta ADR (junto com a ADR-0033 na branch `cto/a1-adr`), a branch `parte-a/A1` instala essas dependências, cria `drizzle.config.ts` e atualiza `package.json` e `pnpm-lock.yaml`. Nenhuma outra dependência entra sem ADR.

### 2. Conexões: app (6543) vs migrações (5432)

- **Aplicação (`src/infrastructure/database/client.ts`):** conecta usando `env().DATABASE_URL` com `postgres(url, { prepare: false })`, obrigatório no pooler em modo transação (porta 6543) do Supabase. Somente no servidor.
- **Migrações (`drizzle.config.ts` e runner de migração):** usa `DATABASE_URL_MIGRATIONS` (porta 5432, pooler em modo sessão no Supabase ou Postgres local em Docker `127.0.0.1:5432`).
- **`src/infrastructure/env.ts`:** na issue `#134 (A3)`, `DATABASE_URL_MIGRATIONS` deixa de ser opcional e passa a **obrigatória** (URL `postgres://` ou `postgresql://`), mantendo o padrão de falha rápida sem vazar valores (ADR-0019).

### 3. Schema do MVP e dinheiro em `bigint`

- As **11 tabelas do MVP** da spec seção 10 entram no schema em `src/infrastructure/database/schema.ts` (`#134 A3`):
  1. `users`
  2. `institutions`
  3. `connections`
  4. `accounts`
  5. `transactions`
  6. `categories`
  7. `merchant_rules`
  8. `imports`
  9. `import_items`
  10. `holdings`
  11. `sync_logs`
- Todas as tabelas de dados carregam `user_id` referenciando `users.id`.
- **Dinheiro:** todas as colunas monetárias (`accounts.balance`, `accounts.available_balance`, `accounts.reconciliation_diff`, `transactions.amount`, `import_items.parsed_amount`, `holdings.balance`) usam `bigint({ mode: 'bigint' })` (centavos inteiros, nunca `numeric`, `real`, `double precision` nem `float`). Na borda com o domínio, a conversão para `Cents` passa sempre por `fromDb` de `src/domain/money/`.
- **Datas civis:** `transactions.date`, `transactions.posted_at`, `imports.period_start`, `imports.period_end` e `import_items.parsed_date` usam `date(..., { mode: 'string' })` (`YYYY-MM-DD`, ADR-0003/ADR-0018). Timestamps de auditoria/sync usam `timestamp(..., { withTimezone: true })` em UTC.
- **Identidade e dedup:** `transactions.identity_key` é `NOT NULL`, com índice único `UNIQUE (account_id, identity_key)` (garantia final de deduplicação, ADR-0004/ADR-0022). `transactions.deleted_at` implementa exclusão lógica.
- **Segredos em colunas:** `connections.external_item_id` recebe comentário explícito lembrando que valores reais devem ser gravados criptografados (`Gate A3`) e nunca logados.

### 4. RLS ligado sem políticas em todas as tabelas

- Toda tabela criada pela migração inicial recebe explicitamente:
  ```sql
  ALTER TABLE "<tabela>" ENABLE ROW LEVEL SECURITY;
  ```
- **Nenhuma política `CREATE POLICY` é criada.** Como o Supabase expõe a API REST para as roles `anon` e `authenticated`, isso bloqueia 100% do acesso externo pelo navegador; apenas o servidor (conectando via role privilegiada do Postgres na `DATABASE_URL`) lê e grava dados.
- Um teste de integração (`#134 A3` e aprofundado na `#137 A6`) contra o Postgres local em Docker usa uma role sem `BYPASSRLS` e comprova que `SELECT` e `INSERT` falham ou retornam vazio em todas as 11 tabelas.

### 5. Verificação em Postgres (Docker)

- A validação real de `docker compose up -d postgres` aplicando a migração do zero contra Postgres 17.11 fica coberta pelas issues `#134 (A3)` e `#137 (A6)` (e integrada ao CI na `#138 A7`).

## Consequências

- A branch `parte-a/A1` só começa após o dono aprovar e mesclar este PR (`cto/a1-adr`) junto com a ADR-0033.
- Na `#134 (A3)`, os testes unitários que chamam `loadEnv` serão atualizados para incluir `DATABASE_URL_MIGRATIONS`.
- `src/domain/` permanece 100% isolado (ADR-0017), `src/application/` não importa o Drizzle nem o Supabase (ADR-0029), e `src/contrato/` permanece intacto (ADR-0031).

## Aprovação do dono

- [ ] Aprovo as dependências (`drizzle-orm`, `postgres`, `drizzle-kit`, `@supabase/ssr`, `@supabase/supabase-js` apenas no servidor para auth) e as decisões dos itens 1 a 5 desta ADR.

## Nota de 04/12/2026 (A1, passo 2): scripts de instalação

Com o `drizzle-kit`, o pnpm 12 recusa a instalação limpa (`pnpm install --frozen-lockfile`, a que o CI usa) enquanto os scripts de build do `esbuild` não forem aprovados ou negados (`ERR_PNPM_IGNORED_BUILDS`). O pnpm 12 não lê mais o campo `"pnpm"` do `package.json`; a lista fica em `pnpm-workspace.yaml`, na raiz, com `allowBuilds: { esbuild: false }`. O script do esbuild só confere o binário, que chega por pacote opcional da plataforma. **Se o `drizzle-kit` falhar na A3 por falta desse script**, a troca para `true` vai num PR `cto/` com o motivo.

O `drizzle-kit@0.31.11` traz `esbuild@0.18.20`, com um aviso moderado no `pnpm audit` (`esbuild <=0.24.2`, só o servidor de desenvolvimento do esbuild, que o projeto não usa). Fica aceito enquanto o `drizzle-kit` não atualizar: é dependência de desenvolvimento e não entra no build de produção.
