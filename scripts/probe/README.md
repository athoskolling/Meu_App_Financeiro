# Sondagem da API Pluggy (`scripts/probe/`)

Script descartável da issue **#148 (`A15`)** para o dono rodar localmente na **#149 (`A16`)** contra as conexões reais (Santander e Nubank via MeuPluggy) e produzir um relatório **somente de estrutura**, sem expor dados financeiros reais nem pessoais.

## O que o script consulta (somente leitura)

- `POST /auth` — obtém `apiKey` temporária (válida por 2h); demais chamadas usam header `X-API-KEY`.
- `GET /items/{itemId}` e `GET /items/{itemId}/resources` (404 tolerado). **Nunca** chama `PATCH /items/{itemId}`.
- `GET /accounts?itemId={itemId}&page={page}&pageSize=500` — paginação por `page`/`totalPages`.
- `GET /v2/transactions?accountId={accountId}` — paginação por cursor `next` (sem `page`/`pageSize` e com validação anti-SSRF).
- `GET /bills?accountId={accountId}` — somente contas `CREDIT` (404 tolerado; `[VERIFICAR]` paginação real).
- `GET /investments?itemId={itemId}` — investimentos (404 tolerado; `[VERIFICAR]` paginação real e caixinhas do Nubank).

## Como rodar localmente (Node 24)

Defina as credenciais apenas no seu terminal local (nunca em arquivos versionados no Git):

```bash
PLUGGY_CLIENT_ID="<seu-client-id>" \
PLUGGY_CLIENT_SECRET="<seu-client-secret>" \
PLUGGY_ITEM_IDS="<item-id-santander>,<item-id-nubank>" \
node --experimental-strip-types scripts/probe/index.ts
```

Variáveis opcionais:

- `PLUGGY_PROBE_OUTPUT_DIR`: subpasta customizada (o script recusa qualquer caminho fora de `private/`).

## O que é salvo em `private/`

Cada execução cria uma pasta `private/probe-<timestamp>/` com três arquivos (permissão `0600`):

1. `pluggy-probe.raw.json` — **dump bruto da Pluggy**. Contém dados reais. Fica **somente na sua máquina** (`private/` e `*.raw.json` estão no `.gitignore`). **Nunca commite nem compartilhe.**
2. `structure-report.json` — relatório somente de estrutura em JSON (nomes de campos, tipos, contagens de enums permitidos, contagens de sinais de `amount` por tipo de conta e padrões de formato de data).
3. `structure-report.md` — mesmo relatório de estrutura em Markdown, incluindo o checklist `[VERIFICAR]` da spec 8.5.

## Como publicar na issue #149 (`A16`)

1. Abra `private/probe-<timestamp>/structure-report.md` e faça uma conferência visual rápida garantindo que não há valores monetários, descrições, nomes, CPF/CNPJ, IDs, e-mails ou datas reais.
2. Copie **apenas** `structure-report.md` para `docs/probe-report.md` na branch `cto/A16-probe-report`.
3. Mantenha toda a pasta `private/` fora do Git (confira com `git status` antes de abrir o PR).
