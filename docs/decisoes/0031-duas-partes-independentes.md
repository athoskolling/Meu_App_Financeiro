# 0031 — Projeto em duas partes independentes, ligadas por um contrato congelado

- **Status:** aceita pelo dono em 01/12/2026 (escolheu "Back-end × Front-end", "fechar e recriar as issues" e "gates por parte")
- **Emenda 1 (04/12/2026):** quem faz cada issue (rótulos `equipe:*`; seis issues da Parte A passam para a Gemini)
- **Substitui:** ADR-0030 (gates G0–G9 por trilha) e as partes da ADR-0023, ADR-0025 e ADR-0026 que falam de branch por equipe (`equipe-claude/T{id}`, `equipe-gemini/T{id}`) e de cartão em `docs/tasks/`
- **Resolve:** a dúvida da issue #124 (onde ficam os contratos de ViewModel diante da regra de dependência) e a Q16 (recorte e compressão dos prints)
- **Verificação automática:** job `limites` (`tools/ci/limites.ts`) e lint (`eslint.config.mjs`)

## Contexto

Em 01/12/2026 o projeto estava assim:

- O código estava saudável: typecheck, lint e 1202 testes passavam. O `pnpm build` falhava por um aviso de segurança do Next.js (issue #123).
- O processo estava embolado: três gates abertos ao mesmo tempo (G1 "em conferência", G2 "em andamento", G3 "em andamento"), 73 issues abertas, algumas duplicadas, algumas já obsoletas, um PR de 26/11 parado (#102), cartões em `docs/tasks/` e um roteiro (`GUIA_ATE_V1.md`) que já não batiam com o que tinha sido feito.
- As duas equipes dependiam uma da outra em quase toda tarefa: a tela esperava o back-end e o back-end esperava a aprovação da tela.

O dono pediu: limpar, reorganizar os gates, escrever em que passo estamos, e dividir o resto do projeto em **duas partes completamente independentes e modularizadas**, organizadas em issues do GitHub, de modo que, **fechadas todas as issues, o projeto esteja pronto, sem mudança por fora**.

## Decisão

### 1. Duas partes, mais uma integração curta no fim

| Parte | Nome | O que é | Pastas | Quem faz, por padrão |
| --- | --- | --- | --- | --- |
| **A** | Motor | regras financeiras, banco, auth, Pluggy, Caju (extração e importação), API, e a **fonte real** de dados das telas | `src/domain/`, `src/application/`, `src/infrastructure/`, `src/app/api/`, `src/proxy.ts`, `drizzle/`, `scripts/` | equipe Claude (ou Gemini no modo unificado, ADR-0026) |
| **B** | Telas | páginas, componentes, formulários, estados de tela, recorte e compressão de imagem no navegador | `src/app/` (fora de `api/`), `src/components/`, `src/styles/`, `public/`, `README.md` | equipe Gemini |
| **V** | Integração | ligar a fonte real em produção e fazer as conferências com dados reais | qualquer pasta, menos o contrato | CTO + dono |

As partes A e B **não dependem uma da outra**: nenhuma issue da A espera uma issue da B, e vice-versa. Só a integração (V) espera as duas.

### 2. O contrato congelado

O que liga as duas partes é o **contrato**, em `src/contrato/`, criado uma vez pela branch `estrutura/contrato-v1`:

- `viewmodels.ts`: os ViewModels de cada tela (os de `src/components/contratos/ui.ts`, mais os campos que faltavam para as ações). Todo valor em dinheiro chega à tela como **texto já formatado**; a tela não calcula regra financeira.
- `fonte.ts`: a interface `FonteDeDados`, com uma consulta por tela (`painel`, `transacoes`, `contas`, `enviarPrint`, `revisarPrint`, `formularioLancamento`, `cabecalho`) e uma ação por botão (`criarLancamento`, `recategorizar`, `excluirTransacao`, `editarLinhaImportada`, `adicionarLinhaImportada`, `descartarLinhaImportada`, `confirmarImportacao`, `sincronizarAgora`, `receberPrint`, `exportar`). As entradas chegam como o usuário digitou (ex.: valor `"12,34"`); quem valida e converte é a Parte A.
- `rotas.ts`: os caminhos das rotas de API e os limites de upload.

E a **composição**, em `src/composicao/fonte.ts`: `obterFonte()` devolve a fonte de **prévia** (dados fictícios, Parte B, `src/components/previa/fonte-previa.ts`) ou a fonte **real** (Parte A, `src/infrastructure/fonte-real.ts`), conforme a variável `FONTE_DADOS` (`previa`, o padrão, ou `real`).

Assim:

- A Parte B constrói e testa todas as telas e ações contra a fonte de prévia, sem esperar o back-end.
- A Parte A implementa a fonte real e prova, com testes, que ela cumpre o contrato, sem esperar as telas.
- Na integração, só muda `FONTE_DADOS=real`.

**O contrato não muda sem ADR.** Nenhuma das partes mexe em `src/contrato/`, `src/composicao/` ou `tests/contrato/`; o job `limites` barra. Se uma parte precisar de um campo novo, o CTO escreve uma ADR curta e faz a mudança numa branch `estrutura/contrato-v{n}`, com merge do dono, mantendo a fonte de prévia e a real compilando.

Isto resolve a issue #124: o contrato sai de `src/components/` (onde a `application/` não podia importá-lo) e vai para uma pasta neutra que só tem tipos e constantes e não importa nada.

### 3. Q16 decidida (recorte e compressão dos prints)

Para a Parte B não esperar uma decisão da Parte A: o navegador recorta a área da lista, remove os metadados (EXIF) e comprime para JPEG; um print por requisição, abaixo de 4,5 MB (limite da Vercel); o servidor guarda só as linhas extraídas e o hash da imagem (spec 9.6). Os limites ficam em `src/contrato/rotas.ts`. A Q14 (motor de extração) continua com a Parte A (issue A31), medindo.

### 4. Gates novos

| Gate | Parte | Entrega | Tag |
| --- | --- | --- | --- |
| **Base** | — | G0 + G1 (núcleo de domínio) + G2 (telas com prévia), já feitos; falta o dono assinar | `v0.2` |
| **A1** | A | banco, auth, lançamento manual, deploy | `gate-A1` |
| **A2** | A | regras de relatório (gastos do período, transferências, categorizador) | `gate-A2` |
| **A3** | A | sondagem e sincronização Pluggy | `gate-A3` |
| **A4** | A | painel, transações e contas com dados do banco; exportação | `gate-A4` |
| **A5** | A | Caju por prints (extração, mesclagem, importação com revisão) | `gate-A5` |
| **B1** | B | telas lendo a `FonteDeDados`; estados de carregando, erro e vazio; entrar e sair | `gate-B1` |
| **B2** | B | ações: lançamento manual, recategorizar, excluir, sincronizar, exportar; acabamento e acessibilidade | `gate-B2` |
| **B3** | B | telas do Caju: enviar (recorte e compressão) e revisar (editar, descartar, adicionar, confirmar) | `gate-B3` |
| **V** | integração | fonte real em produção, conferências reais, backup, README, licença; critérios da spec 19 | `v1.0` |

Dentro de cada parte os gates fecham em ordem (A1 → A5, B1 → B3), mas **uma parte nunca espera a outra**. O gate V só abre com A5 e B3 fechados.

### 5. A issue é o cartão

Cada tarefa é uma issue do GitHub com código (`A7`, `B4`, `V2`), milestone do gate, rótulos (`parte:A`, `parte:B`, `parte:V` ou `parte:base`, mais `area:dono` nas ações do dono e `pronto-agora` no que pode começar já), objetivo, arquivos permitidos, critérios de aceite, dependências e seções da spec. Não se criam mais cartões em `docs/tasks/` (os antigos foram para `docs/historico/cartoes/`). O relatório do dev, do QA e dos revisores vai como comentário na issue ou no PR.

**Fechadas todas as issues, o projeto está pronto.** O que é pós-v1.0 (Playwright, relatórios extras, orçamentos, notificações, Sheets, IA) não tem issue aberta; fica listado em `docs/ESTADO.md`.

### 6. Branches

| Branch | Para | Pode mexer em | Merge |
| --- | --- | --- | --- |
| `parte-a/A{n}` | issue A{n} | área da Parte A, `tests/qa/`, `package.json` e `pnpm-lock.yaml` (dependência só com ADR aceita) | `cto` |
| `parte-b/B{n}` | issue B{n} | área da Parte B, `tests/qa/`, `package.json` e `pnpm-lock.yaml` (idem) | `cto` |
| `integracao/V{n}` | issue V{n} | qualquer arquivo, menos o contrato | dono |
| `cto/{assunto}` | ADR, gate, docs, configs, CI | nada de código | dono |
| `estrutura/{slug}` | mudança de estrutura ou de contrato com ADR aceita e slug liberado no `limites.ts` | qualquer arquivo | dono |

`{n}` é só o número da issue no código da parte, sem sufixo (ex.: `parte-a/A7`). Uma issue que precise de ADR antes do código usa primeiro `cto/A{n}-adr` e depois `parte-a/A{n}`. As branches antigas `equipe-claude/` e `equipe-gemini/` deixam de valer.

A cadeia de cada tarefa continua a da ADR-0025: dev → QA da mesma equipe → revisor da outra equipe (abre o PR) → revisor da mesma equipe em regra financeira, auth, banco, sincronização e segurança → `cto` faz o merge com CI verde. O dono pode vetar com o rótulo `dono-segura`.

## Consequências

- As duas equipes trabalham em paralelo de verdade, sem fila uma da outra.
- A fonte de prévia vira dublê permanente nos testes de tela; a fonte real é testada contra o mesmo contrato.
- Mudar o contrato fica caro de propósito (ADR + merge do dono). Isso protege a independência.
- Os ids antigos (T1.6, T3.4…) somem do fluxo; a tabela de equivalência está em `docs/ESTADO.md`.
- As 73 issues antigas foram fechadas como "substituída", com link para a nova; podem ser reabertas se preciso.

## Emenda 1 (04/12/2026): quem faz cada issue

Aprovada pelo dono em 04/12/2026. Muda só a coluna "Quem faz, por padrão" da seção 1. Partes, pastas, contrato, branches e merges continuam iguais.

**Por quê:** pela divisão por parte, o Claude ficava com 44 issues abertas e a Gemini com 16. Além disso, quem ataca com testes as regras do motor deve ser de **outra família de modelos** que não a de quem as escreveu, para não repetir os mesmos pontos cegos.

**Regra:** cada issue tem um rótulo `equipe:claude`, `equipe:gemini` ou `equipe:dono`, e o `docs/ROADMAP.md` tem a coluna "Equipe". O padrão continua: a Parte A é do Claude, a Parte B é da Gemini, e o dono faz as ações de conta e de dados reais. As exceções são **seis issues da Parte A que passam para a Gemini**:

| Issue | O que é | Por que a Gemini |
| --- | --- | --- |
| #138 `A7` | CI: `pnpm build`, Postgres nos testes e `.env.example` | configuração, sem regra financeira |
| #145 `A13` | ataque de testes das regras de relatório | outra família ataca o que o Claude escreveu |
| #157 `A24` | QA da sincronização | idem |
| #162 `A28` | exportação em JSON e CSV | lê o que já existe, sem regra nova |
| #163 `A29` | QA da camada de consulta | outra família ataca o que o Claude escreveu |
| #171 `A36` | QA da importação do Caju | idem |

A #148 `A15` (sondagem) já era da Gemini e continua com ela. Na integração, a #191 `V6` (README) também é da Gemini, porque o README é da área da Parte B.

**Condições para essas seis:**

1. Quem faz é o `gemini-dev-backend` (ou o `gemini-qa`, nas issues de QA) em **Neon**, nunca em Hydrogen. O Hydrogen continua sem decidir regra financeira, banco, auth, sincronização nem segurança (`GEMINI.md`, seção 4).
2. A branch continua `parte-a/A{n}`. O job `limites` não muda, porque ele confere a área, não a equipe.
3. Cadeia: Gemini (dev ou QA em Neon) → `gemini-qa` → `revisor` do Claude (cruzado, abre o PR) → `gemini-revisor` (mesma equipe), quando a issue toca regra financeira, sincronização ou dados pessoais (A13, A24, A28, A29 e A36) → o `cto` do Claude faz o merge, porque é Parte A.
4. Se um ataque de testes (A13, A24, A29, A36) achar um bug, o teste que falha fica na branch da Gemini e a **correção** vira uma issue nova do Claude (`dev-backend`). A Gemini não corrige o código do motor.
5. As issues de QA esperam o código que atacam, como já estava no `docs/ROADMAP.md`. A mudança de equipe não muda nenhuma dependência.

**Resultado (issues abertas em 04/12/2026):** 39 com o Claude, 24 com a Gemini (contando as issues de gate de cada parte) e 9 com o dono.
