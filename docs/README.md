# Documentação: onde está cada coisa

| Pasta ou arquivo | O que tem | Quem escreve |
| --- | --- | --- |
| **`ESTADO.md`** | **onde estamos, o que fazer agora, como o projeto está dividido** (leia primeiro) | `cto` |
| `ROADMAP.md` | todas as issues até a v1.0, por gate, com dependências | `cto` |
| `gates/` | o checklist de cada gate (Base, A1–A5, B1–B3, V) e o índice `README.md` | `cto` preenche, o dono fecha |
| `spec/Meu_financeiro.md` | a especificação completa do app | dono e `cto` |
| `spec/Fase0_roteiro.md` | o roteiro do núcleo de domínio (contratos e casos) | `cto` |
| `equipes/AGENTES.md` | como as equipes de agentes trabalham | `cto` |
| `decisoes/` | as ADRs (decisões registradas) e o índice `README.md`; a divisão atual está na ADR-0031 | `cto`, com aprovação do dono |
| `design/` | o design de referência das telas (`*.dc.html`) | dono |
| `historico/` | o que já terminou e serve só de consulta: gates G0–G9 (`gates-g0-g9/`), cartões antigos (`cartoes/`), o roteiro e o guia antigos, a auditoria da zen-mayer e a delegação ao Gemini | ninguém mais edita |

As tarefas não têm mais cartão em arquivo: cada uma é uma issue do GitHub (ADR-0031). Os arquivos de `historico/` foram mantidos como foram escritos, então citam caminhos e nomes antigos.

## Raiz do repositório

Todo o código fica em `src/`, separado por camada (ADR-0029): `domain/` (regras puras), `application/` (casos de uso), `infrastructure/` (env, log, banco, auth, integrações), `app/` (rotas do Next), `components/` (telas), `contrato/` (o contrato congelado entre as duas partes) e `composicao/` (escolhe a fonte de dados). As setas de dependência só apontam para dentro, e o lint barra o contrário.

Na raiz ficam as pastas `src/`, `tests/`, `docs/`, `tools/`, `scripts/` (scripts da Parte A: sonda da Pluggy e seed), `drizzle/` (migrações do banco), `config/` (Vitest, ESLint e Drizzle), `infra/` (Postgres local em Docker e o modelo `.env.example`), `.claude/` (agentes e instruções do Claude), `.agents/` (agentes e instruções da Gemini) e `.github/`. Arquivos soltos, só os que a ferramenta procura na raiz (ADR-0040): `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `next.config.ts`, `next-env.d.ts`, `postcss.config.mjs`, `.gitignore`, `.gitattributes`, `.gitleaksignore`, `.editorconfig`, `.prettierignore` e `.mcp.json`. O histórico de versões fica em `docs/CHANGELOG.md`.

| Pasta de código | Parte (ADR-0031) |
| --- | --- |
| `tools/ci/limites.ts`, constante `AREA_A` | A — Motor |
| `tools/ci/limites.ts`, constante `AREA_B` | B — Telas |
| `tools/ci/limites.ts`, constante `CONTRATO` | contrato: só com ADR e branch `estrutura/{slug}` |
| `tests/` | a parte da tarefa (o QA escreve em `tests/qa/`) |
| `tools/ci/` | a verificação de limites do CI |
| `tools/ponte/` e `.mcp.json` | a ponte MCP Claude → Gemini e o `pnpm acompanhar`, que mostra ao vivo o que os agentes fazem (ADR-0034) |
| `.claude/` e `.agents/` | os agentes de cada equipe (só o `cto` ou o dono mudam) |
