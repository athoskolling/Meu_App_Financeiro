# Estado do projeto

> Atualizado em **11/12/2026** pelo `cto`.
> Quem atualiza: o `cto`, a cada merge de gate e a cada rodada. Este é o primeiro arquivo a ler para saber onde estamos.
> **Dono:** para saber o que fazer agora, passo a passo, abra `claude --agent guia-dono` numa segunda janela.

## Em uma frase

Base fechada (`v0.2`). A Parte A tem o banco, o acesso, o lançamento manual, as regras de relatório, a sondagem da Pluggy, as transações e a exportação na fonte real e o parser do Caju prontos. A Parte B tem as telas ligadas ao contrato, com estados e entrar/sair. **Quase tudo o que falta espera por uma ação do dono** (merges de PR `cto/` e `estrutura/`, decisões e as contas Supabase e Pluggy).

## Onde estamos (11/12/2026)

| Gate | Tag | Estado | Feito | Falta |
| --- | --- | --- | --- | --- |
| G0 Fundação | `v0.0` | **fechado** (15/10) | — | — |
| Base | `v0.2` | **fechado** (08/12) | núcleo de domínio e 6 telas com prévia | — |
| A1 Banco e acesso | `gate-A1` | aberto | A1, A3, A4, A5, A6, A7 | **A2 (dono: Supabase, OAuth, Vercel)** → A8 (deploy) → GA1 |
| A2 Regras de relatório | `gate-A2` | **pronto para o dono fechar** | A9–A13 (+ A38, A41) | PR #255: 3 perguntas, merge, tag |
| A3 Pluggy | `gate-A3` | aberto | A15 (sondagem) | **A14 (dono: Pluggy)** → A16 (dono: rodar a sondagem) → A17–A24 |
| A4 Consultas reais | `gate-A4` | aberto | A26, A28 | A25, A27, A29 esperam a A22 (Pluggy); A40 espera ADR e dados de fatura da Pluggy |
| A5 Caju (motor) | `gate-A5` | aberto | A31 (ADR-0035), A32 (parser) | A33 espera ADR-0037 (PR #258); A34 espera ADR-0038 (PR #262); A42 espera decisão do dono; depois A35, A36 |
| B1 Telas no contrato | `gate-B1` | **pronto para o dono fechar** | B1, B2, B3 (+ B11, B14) | PR #259: 2 perguntas, merge, tag |
| B2 Ações e acabamento | `gate-B2` | aberto | — | B4, B5, B6, B12 esperam o contrato v2 (PR #264); B7 e B13 depois |
| B3 Telas do Caju | `gate-B3` | aberto | B8 (dev, QA PASS, revisão cruzada APROVADA no PR #265) | merge da B8 (`gemini-cto`); B9 espera o contrato v2; B10 depois |
| V Integração | `v1.0` | aberto | — | depois de A5 e B3; **V4 precisa de 4 semanas de prints (A30)** |

Contrato v2 (X3, ADR-0032): implementado no PR #264 (`estrutura/contrato-v2`), CI verde. **É o maior desbloqueio agora:** sem ele, a Parte B não começa B4, B5, B6, B9 e B12 (o contrato muda os VMs delas) e a Parte A não começa a A37.

## O que espera pelo dono (por ordem)

O `guia-dono` mostra cada item com os comandos exatos. Tudo tem o rótulo `dono:agora` no GitHub.

1. **PR #264** (X3, contrato v2): merge. Destrava a equipe Gemini (B4–B6, B9, B12) e a A37.
2. **PRs #262 (ADR-0038, mesclador) e #258 (ADR-0037, dependências do extrator, 3 perguntas):** aprovar e fazer o merge. Destravam A34 e A33.
3. **#261 (A42):** decidir as duas perguntas do parser do Caju.
4. **Fechar os gates A2 (PR #255) e B1 (PR #259):** responder às perguntas, merge, tags `gate-A2` e `gate-B1`.
5. **PR #263 (X4):** decidir se a regra de lint contra importar a prévia entra; merge.
6. **Contas, que levam tempo:** #147 A14 (Pluggy e MeuPluggy, Santander e Nubank no mesmo dia: destrava todo o gate A3 e metade do A4), #133 A2 (Supabase, OAuth, Vercel: destrava o deploy e o gate A1), #165 A30 (um print do Caju por semana; sem comentário ainda, e o gate V precisa de 4 semanas).
7. **Limpeza:** fechar o PR #226 (obsoleto: as migrações já estão no Git) e decidir o PR #243 (quadro no GitHub Projects).

## Em andamento (agentes)

| Quem | O quê | Branch |
| --- | --- | --- |
| `revisor` (Claude) | revisão cruzada da B8: **APROVADO**, PR #265 aberto, sem conflito; 3 achados baixos (limite de 4,5 MB com o envelope do envio, erro de preparo mostrado como erro de rede, memória da prévia não liberada) | `parte-b/B8` |
| `gemini-cto` | merge do PR #265 com CI verde | `parte-b/B8` |

Próximo, assim que o PR #264 entrar: B6 para a equipe Gemini pela ponte (ADR-0034), depois B12, B4, B5 e B9, uma por vez.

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

No GitHub: filtre por milestone (um por gate), por `parte:A` / `parte:B` / `parte:V` / `parte:base`, por `area:dono` (o que só você faz) e por `pronto-agora` (o que pode começar já). A lista completa com dependências está em `docs/ROADMAP.md`. O quadro **Meu Financeiro** no GitHub Projects junta tudo isso numa tela só: como criar e manter em [`equipes/PROJETO_GITHUB.md`](equipes/PROJETO_GITHUB.md).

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

## O que foi limpo em 01/12/2026

- 73 issues antigas fechadas com o rótulo `substituida` e um comentário apontando a issue nova; 5 do pós-MVP fechadas com `pos-v1`. Milestones G1–G9 e "Pós-MVP" fechados.
- PR #102 (nota da ADR-0022 sobre U+FEFF) incorporado ao PR da reorganização.
- Gates G0–G9, cartões de `docs/tasks/`, `GUIA_ATE_V1.md` e o roteiro antigo movidos para `docs/historico/`.
- Dúvida da issue #124 resolvida: o contrato saiu de `src/components/contratos/` para `src/contrato/`.
- Q16 (recorte e compressão dos prints) decidida na ADR-0031.
- Skills novas instaladas em `.claude/skills/` e `.agents/skills/`: `git-worktree-map`, `autoresearch`, `harness2`, `find-skills` e `playwright-cli` (origem e licença em cada `FONTE.md`; licenças sem declaração ficam para a V7). Desde 04/12/2026 ficam numa pasta só, `Skills/`.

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
