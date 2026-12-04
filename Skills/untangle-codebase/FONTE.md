# Origem da skill `untangle-codebase`

- Fonte: https://github.com/athoskolling/Athenaeum/blob/main/05-Skills/engineering-qa/untangle-codebase/SKILL.md
- Commit de origem: `eb94e64437bbd345ea9f963ae03466dc6e2c1a65` (baixado em 03/12/2026)
- Origem original, segundo o `05-Skills/LICENSES.md` do Athenaeum: https://github.com/caldoai/skills
- Licença: MIT, segundo o mesmo `LICENSES.md`. A pasta de origem não traz o texto da licença. [VERIFICAR] no repositório `caldoai/skills`.
- Arquivo copiado sem alteração (`SKILL.md`, o único da pasta de origem).
- Fica em `Skills/untangle-codebase/`, a pasta única das duas equipes: `.claude/skills` (Claude Code) e `.agents/skills` (Antigravity) são links para `Skills/`. O teste `tests/ci/skills-compartilhadas.test.ts` reprova se alguém voltar a fazer cópias.

## Como usar

A skill tem `disable-model-invocation: true`: o agente não a chama sozinho. Digite `/untangle-codebase` (opcionalmente com uma área, por exemplo `/untangle-codebase src/domain`).

## Limites neste projeto

- Instalada a pedido do dono em 03/12/2026. Ela não muda o fluxo: branches, áreas e cadeia de revisão seguem a ADR-0031.
- A skill pede uma refatoração do codebase inteiro "até o fim". Aqui isso não vale como está: cada refatoração precisa de uma issue do GitHub e fica dentro da área de uma parte (Parte A ou Parte B), numa branch `parte-a/A{n}` ou `parte-b/B{n}`.
- O contrato (`src/contrato/`) e a composição (`src/composicao/`) não mudam sem ADR e branch `estrutura/{slug}`, mesmo que a skill aponte um problema neles.
- Mudança de regra financeira vira ADR antes do código, e o comportamento tem de ser o mesmo no fim (a própria skill exige isso).
- Uso recomendado: rodar só as etapas 1 a 3 (listar problemas e propor correções) e transformar o registro de decisões em issues, uma por correção.
