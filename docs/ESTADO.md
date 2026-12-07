# Estado do projeto

> Atualizado em **07/12/2026**, com a divisão por equipe (Emenda 1 da ADR-0031) e as 10 skills em `Skills/`.
> Quem atualiza: o `cto`, a cada merge de gate. Este é o primeiro arquivo a ler para saber onde estamos.

## Em uma frase

A **base está pronta** (núcleo de domínio e as 6 telas com dados fictícios). Falta todo o resto, que está dividido em **duas partes independentes**: a **Parte A (Motor)**, que faz o back-end, e a **Parte B (Telas)**, que liga as telas ao contrato. Elas só se encontram no **gate V**, que entrega a v1.0.

## Onde estamos

| Etapa | Estado |
| --- | --- |
| G0 Fundação | **fechado** (tag `v0.0`, 15/10/2026) |
| Núcleo de domínio (Money, NormalizedTransaction, identidade e dedup) | **pronto na `main`**, falta o dono assinar (Gate Base, #131) |
| 6 telas com prévia (Entrar, Painel, Transações, Contas, Enviar print, Revisar print) | **prontas na `main`**, com a paleta nova (B14); falta a aprovação visual do dono (Gate Base) |
| Qualidade do código na `main` | typecheck, lint e 1204 testes verdes; **o `pnpm build` falha** por um aviso de segurança do Next.js (resolvido na issue A1) |
| Reorganização (ADR-0031) | **feita e mesclada** (X1 fechada em 02/12/2026) |
| Divisão por equipe (Emenda 1 da ADR-0031) | rótulos `equipe:claude`, `equipe:gemini` e `equipe:dono` em todas as issues abertas; coluna "Equipe" no `ROADMAP.md` e nos gates |

**Rodada atual (04/12/2026):** 5 issues para cada equipe, com modelos e ordem, em [`equipes/RODADA_10_ISSUES.md`](equipes/RODADA_10_ISSUES.md).

**Passo atual:** Gate Base (dono) e, em paralelo, gate A1 (Claude) e gate B1 (Gemini).

## O que fazer agora (por ordem)

1. **Dono:** merge dos PRs `cto/` que esperam por você: #197 (ADRs da A1, destrava A3 e A4), #217 (ADR-0035, A31), #198 (casos da A9, destrava A10–A12), #199 (modelo do `gemini-cto`) e o desta divisão.
2. **Dono, em paralelo, porque leva tempo:**
   - #133 (A2): criar Supabase, Google OAuth e Vercel.
   - #147 (A14): conta Pluggy e MeuPluggy, autorizar Santander e Nubank **no mesmo dia** (trial).
   - #165 (A30): guardar **um print do Caju por semana**, fora do Git, a partir de já (o gate V precisa de 4 semanas).
3. **Equipes**, sem esperar uma à outra: a ordem está em `equipes/RODADA_10_ISSUES.md`, seções 4.6 e 5.7.
4. **Dono:** fechar o Gate Base (#131): responder às perguntas, aprovar as telas, tag `v0.2`.

## Como o projeto está dividido

```
                     src/contrato/  (tipos + rotas, congelado: só muda com ADR)
                    ┌──────────────┴──────────────┐
   Parte A — Motor (back-end)            Parte B — Telas (front-end)
   implementa a fonte REAL               usa a fonte de PRÉVIA
   src/domain, application,              src/app (fora de api/), components,
   infrastructure, app/api, drizzle,     styles, public, README
   scripts
   Gates A1 → A2 → A3 → A4 → A5          Gates B1 → B2 → B3
                    └──────────────┬──────────────┘
                       Gate V: FONTE_DADOS=real → v1.0
```

- **O contrato** (`src/contrato/`) define o que cada tela recebe (ViewModels prontos, com dinheiro já formatado) e cada ação que ela pode pedir (`FonteDeDados`). `src/composicao/fonte.ts` escolhe a fonte: prévia (padrão) ou real (`FONTE_DADOS=real`).
- **A Parte B** constrói e testa tudo contra a fonte de prévia. **A Parte A** implementa a fonte real e prova com testes que ela cumpre o mesmo contrato. Nenhuma espera a outra.
- **Fechadas todas as issues, o projeto está pronto.** Não há trabalho fora delas.

## Gates

| Gate | Parte | Entrega | Tag | Issues |
| --- | --- | --- | --- | --- |
| [Base](gates/Base.md) | — | assinatura do que já está pronto | `v0.2` | #130, #131 |
| [A1](gates/A1.md) | A | banco, acesso, lançamento manual, deploy | `gate-A1` | #132–#140 |
| [A2](gates/A2.md) | A | regras de relatório | `gate-A2` | #141–#146 |
| [A3](gates/A3.md) | A | Pluggy (Santander e Nubank) | `gate-A3` | #147–#158 |
| [A4](gates/A4.md) | A | consultas reais e exportação | `gate-A4` | #159–#164 |
| [A5](gates/A5.md) | A | Caju por prints (motor) | `gate-A5` | #165–#172 |
| [B1](gates/B1.md) | B | telas ligadas ao contrato | `gate-B1` | #173–#176 |
| [B2](gates/B2.md) | B | ações e acabamento | `gate-B2` | #177–#181 |
| [B3](gates/B3.md) | B | telas do Caju | `gate-B3` | #182–#185 |
| [V](gates/V.md) | integração | dados reais, backup, README, licença, v1.0 | `v1.0` | #186–#193 |

No GitHub: filtre por milestone (um por gate), por `parte:A` / `parte:B` / `parte:V` / `parte:base`, por `area:dono` (o que só você faz) e por `pronto-agora` (o que pode começar já). A lista completa com dependências está em `docs/ROADMAP.md`.

## Branches

| Branch | Quando | Merge |
| --- | --- | --- |
| `parte-a/A{n}` (ex.: `parte-a/A7`) | issue da Parte A | `cto` |
| `parte-b/B{n}` (ex.: `parte-b/B4`) | issue da Parte B | `cto` |
| `integracao/V{n}` | issue do gate V | dono |
| `cto/{assunto}` (ex.: `cto/gate-a1`, `cto/A18-adr`) | ADR, gate, docs, CI, sem código | dono |
| `estrutura/{slug}` | mudança de estrutura ou de contrato com ADR aceita | dono |

O job `limites` do CI reprova qualquer outro nome e qualquer arquivo fora da área. As branches `equipe-claude/` e `equipe-gemini/` deixaram de valer.

## Quem faz o quê

- **Parte A:** equipe Claude (`dev-backend`, `qa`, `revisor`), **menos seis issues que são da Gemini em Neon**: A7 (CI), A13, A24, A29 e A36 (ataques de teste e QA) e A28 (exportação). A15 (sondagem) também é dela. Ver a Emenda 1 da ADR-0031.
- **Parte B:** equipe Gemini (`gemini-dev-frontend`, `gemini-qa`, `gemini-revisor`).
- **Filtro no GitHub:** `label:equipe:claude`, `label:equipe:gemini` ou `label:equipe:dono`.
- **CTO:** prepara ADRs e gates, faz o merge das tarefas. O orquestrador Claude (Opus) só entra quando outro modelo falhar.
- **Dono:** aprova ADRs, faz as ações de conta e dados reais (`area:dono`), responde às perguntas dos gates, faz o merge das branches `cto/`, `estrutura/` e `integracao/`, cria as tags.

## Skills (`Skills/`, 10 no total)

`Skills/` é a pasta única das duas equipes. `.claude/skills` e `.agents/skills` são links para ela, e o teste `tests/ci/skills-compartilhadas.test.ts` confere isso. Cada skill tem `SKILL.md` e `FONTE.md` (origem, commit e licença).

| Skill | Origem | Licença |
| --- | --- | --- |
| `autoresearch` | Athenaeum (próprio) | arquivo LICENSE na pasta |
| `caveman` | JuliusBrussee/caveman (terceiro) | a verificar (V7, #192) |
| `file-organizer` | JOHNadonis/claude-code-skills (terceiro) | a verificar (V7, #192); organiza arquivos do computador, não o repositório |
| `find-skills` | Athenaeum (próprio) | a verificar (V7, #192) |
| `git-worktree-map` | Athenaeum (próprio) | a verificar (V7, #192) |
| `harness2` | Athenaeum, de google-research/harness2 | Apache-2.0 pela descrição do upstream; a verificar (V7, #192) |
| `improve-codebase-architecture` | JOHNadonis/claude-code-skills (terceiro) | a verificar (V7, #192) |
| `playwright-cli` | Athenaeum (próprio) | a verificar (V7, #192); útil só se o E2E entrar (#96) |
| `run-workflow` | Antigravity (sistema) | **não declarada** (V7, #192) |
| `untangle-codebase` | Athenaeum, de caldoai/skills (terceiro) | a verificar (V7, #192) |

**Pendente:**
- Dono decide: manter ou remover `file-organizer` e `harness2`.
- Dono decide: `improve-codebase-architecture` e `untangle-codebase` se sobrepõem; manter uma.
- Ajuste: `improve-codebase-architecture` pede `CONTEXT.md` e `docs/adr/`, que não existem aqui (o projeto usa `docs/decisoes/`).
- Licenças: como o repositório é público, as skills de terceiros precisam de licença confirmada antes da v1.0 (#192).

## O que foi limpo em 01/12/2026

- 73 issues antigas fechadas com o rótulo `substituida` e um comentário apontando a issue nova; 5 do pós-MVP fechadas com `pos-v1`. Milestones G1–G9 e "Pós-MVP" fechados.
- PR #102 (nota da ADR-0022 sobre U+FEFF) incorporado ao PR da reorganização.
- Gates G0–G9, cartões de `docs/tasks/`, `GUIA_ATE_V1.md` e o roteiro antigo movidos para `docs/historico/`.
- Dúvida da issue #124 resolvida: o contrato saiu de `src/components/contratos/` para `src/contrato/`.
- Q16 (recorte e compressão dos prints) decidida na ADR-0031.
- Skills instaladas: `git-worktree-map`, `autoresearch`, `harness2`, `find-skills`, `playwright-cli`, `caveman`, `file-organizer`, `improve-codebase-architecture`, `run-workflow` e `untangle-codebase` (origem e licença em cada `FONTE.md`). Desde 04/12/2026 ficam numa pasta só, `Skills/`, e `.claude/skills/` e `.agents/skills/` são links para ela (ver a seção Skills abaixo).

## Equivalência com os ids antigos

| Antigo | Novo |
| --- | --- |
| G1 e G2 (T1.0–T1.4g, T2.5–T5.6b) | Gate Base: X1, X2 |
| G3 (T2.1–T2.11, ADR-0027, aviso do Next) | Gate A1: A1–A8 (lançamento manual na tela: B4; README: V6) |
| G4 (T1.5–T1.10) | Gate A2: A9–A13 |
| G5 (T1b.1–T1b.6) e G6 (T3.1–T3.10) | Gate A3: A14–A24 (telas de contas: B6; sincronização real: V2) |
| G7 (T4.1–T4.8) | Gate A4: A25–A29 e Gate B2: B5, B7 (mês ao centavo: V3) |
| G8 (T5.0–T5.9) | Gate A5: A30–A36 e Gate B3: B8–B10 (4 semanas de prints: V4) |
| G9 (T6.1–T6.5) | A28 (exportação) e Gate V: V5–V8 |

## Fora da v1.0 (sem issue aberta)

Playwright E2E (#96), lembrete de backup na interface (#97), relatórios extras e Excel/PDF (#98), orçamentos e notificações (#99), Google Sheets e IA (#100). Voltam a ser discutidos depois do gate V.
