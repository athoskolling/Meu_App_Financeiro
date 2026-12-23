# Decisões (índice)

Cada decisão relevante vira um arquivo `NNNN-titulo.md` com contexto, decisão e consequências. Este índice resume o que já foi decidido na rodada de arquitetura (detalhes na spec v2.3).

| # | Decisão | Onde na spec |
|---|---------|--------------|
| 0001 | Dinheiro em centavos inteiros; `bigint` no banco | 5.1 |
| 0002 | `amount` com sinal; adapters convertem (cartão da Pluggy chega invertido) | 5.2 |
| 0003 | Datas civis em string; mês = `date` da própria linha; `pending` do cartão entra | 5.3 |
| 0004 | Identidade = `baseKey` + ocorrência com `existingCounts` (modos `complete` e `incremental`); índice único é a garantia final | 5.4 |
| 0005 | Id da Pluggy é só dica; exclusão lógica; reconectar não duplica | 5.4 |
| 0006 | Caixinhas e investimentos como `holdings`; movimentos são `investment`, fora de gastos | 5.5, 5.9 |
| 0007 | Conferência de lacunas na Pluggy marca a conta como incompleta | 5.10 |
| 0008 | Vercel Hobby + Supabase Free; Docker-ready; VPS como plano B | 6 |
| 0009 | Drizzle só no servidor; pooler 6543 com `prepare: false`; RLS sem políticas | 6 |
| 0010 | Login só com Google; `OWNER_EMAIL`; cadastro público desligado | 14 |
| 0011 | API `/v2/transactions` da Pluggy | 8.1 |
| 0012 | Backup: export no app + dump mensal manual fora do repo | 14 |
| 0013 | CI, logs, variáveis de ambiente e política de testes | 14, 15 |
| 0014 | Entrega em estágios com gates; sem feature flags | 4.5, 17 |
| 0015 | Caminho rápido: o dono não escreve código; agentes escrevem tudo; cadeia dev → QA → revisor → CTO → dono; E1 em duas partes; mesclador de prints no E5; E5 em paralelo ao E3 e ao E4; até 3 escritores; Playwright, relatórios extras e lembrete de backup ficam na v1.x; agente `tutor` somente leitura | 17, `docs/ROADMAP.md`, `docs/equipes/AGENTES.md` |
| 0016 | Toolchain: Node 24 LTS, pnpm 12.11.2, ESLint 10 flat, TS ~6.0 (emenda 1), TS strict + `noUncheckedIndexedAccess`, Vitest, LF; isolamento de `domain/` provado por teste permanente | `0016-toolchain.md` |
| 0017 | Isolamento de `domain/` por lista de permitidos (só relativos; pacote novo exige ADR), sem `eslint-disable`, imports relativos presos a `domain/`; mudanças nas travas do projeto exigem revisor | `0017-isolamento-domain-allowlist.md` |
| 0018 | Núcleo E1 parte A: `Cents` como `number` com brand; `parseBRL`/`formatBRL` sem `Intl`; erros com código sem ecoar a entrada; `date` civil; validação devolve todos os problemas; `baseKey` com a descrição normalizada (sem `merchantName`, `status`, `type`, `externalId`), texto canônico em JSON, hash injetado | `0018-nucleo-e1-parte-a.md` |
| 0019 | Base do app no E2: dependências Next/React/Tailwind/Zod aprovadas; tsconfig próprio de `domain/` sem DOM nem Node; variáveis obrigatórias por etapa; log por lista de permitidos; Postgres local em Docker | `0019-base-do-app-e2.md` |
| 0022 | Identidade (T1.3): espaço em branco da Unicode em `normalizeText`; inteiro seguro em `existingCounts` e `occurrence`; linhas excluídas logicamente contam no `existingCounts`; `incremental` sem reenvio; SHA-256 completo em produção | `0022-identidade-detalhes-t1.3.md` |
| 0023 | Duas equipes divididas por área (Claude: `domain/`, `lib/`, `drizzle/`, `app/api/`; Gemini: telas e README); só o `cto` Claude planeja; uma branch por tarefa (`equipe-claude/T{nn}`, `equipe-gemini/T{nn}`); revisão cruzada sempre, dupla em regra; `main` protegida | `0023-divisao-das-equipes.md` |
| 0024 | Equivalência de modelos: Neon = Opus (líder) e = Sonnet (back-end e revisor); Hydrogen xhigh = Sonnet (front-end); Hydrogen high = Haiku (QA, fixer, tutor); esforço do Hydrogen fixado pelo swarm | `0024-modelos-da-equipe-gemini.md` |
| 0025 | Limites das branches (`equipe-claude/T{id}`, `equipe-gemini/T{id}`, `cto/{assunto}`), checados pelo job `limites`; o revisor cruzado abre o PR; o `cto` faz o merge das tarefas; o dono faz o merge de `cto/` e `claude/`, fecha gates e veta com `dono-segura` | `0025-branches-pr-e-merge.md` |
| 0026 | Modo unificado em Gemini 4 enquanto o Claude estiver pausado (Emenda 1 de 02/12/2026: CTO em Neon XHigh por velocidade; back-end em Neon Medium, UI e QA em Hydrogen XHigh, revisor único em Neon XHigh, fixer e tutor em Hydrogen High via `swarm`); `.claude/` segue pronto para retomada imediata | `0026-operacao-unificada-gemini.md` |
| 0029 | Código em `src/` por camada (clean architecture): `domain/`, `application/`, `infrastructure/` (ex-`lib/`), `app/`, `components/`; setas de dependência só para dentro, checadas pelo lint; áreas das equipes nos caminhos novos; transição em 2 PRs com a branch `estrutura/{slug}`, só para slugs aprovados em ADR e com merge do dono | `0029-estrutura-src-em-camadas.md` |
| 0030 | Gates renumerados por trilha na ordem real: G0 Fundação, G1 Núcleo, G2 Telas com prévia, G3 Esqueleto do back-end, G4 Regras, G5 Sondagem, G6 Pluggy, G7 Painel com dados reais, G8 Caju, G9 Fechamento; tags v0.0 a v0.7 e v1.0 na ordem; ids de tarefa e pastas de cartão não mudam | `0030-gates-por-trilhas.md` |
| 0031 | Projeto em duas partes independentes (A — Motor, B — Telas) ligadas por um contrato congelado em `src/contrato/` (ViewModels, `FonteDeDados`, rotas) e pela composição `src/composicao/` (`FONTE_DADOS=previa\|real`); gates Base, A1–A5, B1–B3 e V (v1.0); a issue do GitHub é o cartão; branches `parte-a/A{n}`, `parte-b/B{n}`, `integracao/V{n}`, `cto/`, `estrutura/`; Q16 decidida. **Substitui a 0030** e as partes de branch e cartão da 0023, 0025 e 0026. **Emenda 1 (04/12/2026):** rótulos `equipe:*`; A7, A13, A24, A28, A29 e A36 passam para a Gemini em Neon | `0031-duas-partes-independentes.md` |
| 0032 | Contrato v2: formato de dinheiro único nos ViewModels (`−R$ 12,80`, `+R$ 3.200,00`, `R$ 0,00`) com função de exibição no domínio; campos só da prévia saem do contrato; `PAGINAS` e funções de `href` no contrato, com filtros por id (`OpcaoVM[]`, "todas" = sem filtro); um jeito só de dizer cada coisa e testes do contrato limpos (itens propostos, aprovados com o merge). Código na branch `estrutura/contrato-v2`, depois da issue #173 (B1). **Altera a 0031 (seção 2)** | `0032-contrato-v2.md` |
| 0034 | Ponte Claude → Gemini por MCP (`tools/ponte/servidor.ts`, `.mcp.json`): o `cto` do Claude delega uma issue da Gemini, o `gemini-cto` roda sem tela (`agy --print`) numa worktree própria, faz dev → QA → revisão e responde num JSON fixo; o revisor do Claude revisa de novo e abre o PR. Uma tarefa por vez, nada da ponte no Git. `pnpm acompanhar` mostra ao vivo, em outro terminal, o que os agentes das duas equipes fazem. **Proposta** | `0034-ponte-claude-gemini.md` |
| 0036 | Ponte com opencode, qualquer modelo aprovado pelo dono (`tools/ponte/modelos.json`), comparação entre modelos com uma branch por modelo e worktrees limitadas | `0036-ponte-multi-modelo-e-comparacao.md` |

## Propostas (aguardam o dono)

| # | Decisão | Arquivo / Issue |
|---|---------|-----------------|
| 0027 | Dependências do back-end no Gate A1 (`drizzle-orm`, `postgres`, `drizzle-kit`, `@supabase/ssr`, `@supabase/supabase-js` só servidor/auth), schema do MVP, RLS sem políticas e `DATABASE_URL_MIGRATIONS` | `0027-banco-schema-drizzle-e2.md` (#132 `A1`) |
| 0028 | Estratégia UI-First: 6 telas com ViewModels puros e prévia sintética antes do back-end | `0028-estrategia-ui-first-viewmodels.md` (#131 `X2`) |
| 0033 | Atualização de segurança do Next.js (`16.4.1` → `^16.5.0`) fechando 7 advisories do `pnpm audit` | `0033-atualizacao-seguranca-nextjs.md` (#132 `A1`) |
| 0034 | Ponte Claude → Gemini por MCP | `0034-ponte-claude-gemini.md` (branch `cto/ponte-gemini`) |
| 0035 | Como medir o extrator dos prints do Caju: caminho extrator + parser, taxa de linhas erradas, barreira de privacidade e desempate pelo OCR local | `0035-medicao-do-extrator-caju.md` (#166 `A31`) |
| 0037 | Dependências do extrator do Caju: `@anthropic-ai/sdk` (`vision`) e `tesseract.js` (`local`), só no servidor; OpenAI fora até emenda (proposta) | `0037-dependencias-do-extrator-caju.md` (#168 `A33`) |
| 0038 | Mesclador de prints do Caju: ordem canônica, igualdade de linhas, âncora mínima de 3 (ou 2 com hora), ambiguidade vai para a revisão e aviso de lacuna (aceita; Emenda 1 proposta) | `0038-mesclador-de-prints-caju.md` (#169 `A34`) |
| 0039 | Opus como fallback dos agentes (Haiku e Sonnet) quando há quebra de regra firme, erro de julgamento confirmado ou rodada que não termina; regra firme de autenticação no arquivo de cada agente (aceita) | `0039-fallback-opus-dos-agentes.md` (pedido do dono) |
| 0040 | Organizar a raiz: configs em `config/`, docker e `.env.example` em `infra/`, `CHANGELOG` em `docs/`, `GEMINI.md` em `.agents/` (aceita) | `0040-organizar-a-raiz.md` (pedido do dono) |

## Adiadas, com prazo

| # | Decisão | Vence |
|---|---------|-------|
| Q15 | Sincronização (cron diário, botão, lock em `sync_logs`, polling) | issue A18 (gate A3) |
| Q14 | Motor de extração dos prints (Claude × GPT-5.6 Luna × OCR local): o **método** está na ADR-0035; o vencedor sai da medição | issue A33 (gate A5) |

## A resolver na sondagem (issue A18, gate A3)

Sinal da conta corrente; significado de `date` no cartão; comportamento de `pending`; se as caixinhas chegam; webhooks; validade da API key.
