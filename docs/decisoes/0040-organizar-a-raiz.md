# 0040 — Organizar a raiz do repositório

- **Status:** aceita em 23/12/2026, pelo dono (pedido direto: "organiza tudo, bota em pastas organizadas tudo o que conseguir", com as opções escolhidas por ele)
- **Altera:** só caminhos de arquivos. Nenhuma regra, área, contrato ou dependência muda
- **Branch de execução:** `estrutura/organizar-raiz`

## Contexto

A raiz tinha 23 arquivos soltos. O `CLAUDE.md` já foi para `.claude/` (PR #290). O dono pediu para mover tudo o que for possível. Uma parte dos arquivos só funciona na raiz, porque é lá que cada ferramenta procura por eles.

## Decisão

| Arquivo | Vai para | Como continua funcionando |
| --- | --- | --- |
| `vitest.config.ts` | `config/vitest.config.ts` | scripts `test` e `test:integracao` passam `--config`; o arquivo fixa `root` na raiz do repositório |
| `eslint.config.mjs` | `config/eslint.config.mjs` | script `lint` passa `--config`; `tests/lint/eslint-probe.ts` usa `overrideConfigFile` |
| `drizzle.config.ts` | `config/drizzle.config.ts` | scripts `db:generate` e `db:migrate` passam `--config` |
| `.prettierrc.json` | campo `prettier` do `package.json` | o Prettier lê esse campo |
| `.nvmrc` | removido | o CI usa `node-version: 24`; o `package.json` já declara `engines.node` |
| `docker-compose.yml` | `infra/docker-compose.yml` | scripts `db:up` e `db:down` |
| `.env.example` | `infra/.env.example` | o `.env.local` real continua na raiz (o Next só lê lá): `cp infra/.env.example .env.local` |
| `CHANGELOG.md` | `docs/CHANGELOG.md` | só documentação |
| `GEMINI.md` | `.agents/GEMINI.md` | junto dos agentes da Gemini, como o `CLAUDE.md` em `.claude/`. **[VERIFICAR]** se o Antigravity lê o arquivo nesse lugar; se não ler, ele volta para a raiz |

Ficam na raiz, porque a ferramenta só procura ali: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` (pnpm), `tsconfig.json` (TypeScript e editor), `next.config.ts`, `next-env.d.ts`, `postcss.config.mjs` (Next), `.gitignore`, `.gitattributes` (Git), `.editorconfig` (editor), `.prettierignore` (Prettier), `.gitleaksignore` (gitleaks) e `.mcp.json` (Claude Code).

`tools/ci/limites.ts` troca `drizzle.config.ts` e `.env.example` da `AREA_A` pelos caminhos novos.

## Consequências

- A raiz fica com 13 arquivos e as pastas.
- Extensões de editor (ESLint e Vitest no VS Code) podem não achar a configuração sozinhas; quem usar aponta o caminho nas configurações do editor.
- ADRs e cartões antigos citam os caminhos antigos; eles são histórico e não mudam.
