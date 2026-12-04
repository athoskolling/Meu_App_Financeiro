# Origem da skill `run-workflow`

- Fonte: skill de sistema do Antigravity (`metadata.namespace: system`). Apareceu sozinha em `skills/system/run-workflow/` na raiz do projeto em 04/12/2026, fora do Git; o dono pediu para movê-la para `Skills/`.
- Arquivo copiado sem alteração (`SKILL.md`).
- Licença: não declarada. [VERIFICAR] na V7 (#192), junto com as outras skills copiadas, antes da v1.0.
- Fica em `Skills/run-workflow/`, a pasta única das duas equipes: `.claude/skills` (Claude Code) e `.agents/skills` (Antigravity) são links para `Skills/`. O teste `tests/ci/skills-compartilhadas.test.ts` reprova se alguém voltar a fazer cópias.

## Como usar

Só a equipe Gemini: a skill depende da ferramenta `run_workflow`, que existe no Antigravity e não no Claude Code. Use quando uma tarefa se divide em muitos pedaços independentes de trabalho de agente.

## Limites neste projeto

- Não muda o fluxo da ADR-0031: cada pedaço de trabalho continua preso a uma issue, a uma branch `parte-a/A{n}` ou `parte-b/B{n}` e à cadeia dev → QA → revisor → merge.
- Só o CTO delega. Um workflow disparado por um trabalhador (dev, QA, fixer) é delegação e não vale.
- Se o Antigravity recriar `skills/system/` na raiz, ela fica fora do Git (`.gitignore`); a cópia que vale é esta.
