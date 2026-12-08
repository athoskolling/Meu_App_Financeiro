# Origem da skill `harness2`

- Fonte: https://github.com/athoskolling/Athenaeum/tree/main/40-Skills/agent-orchestration/harness2
- Commit de origem: `46dca79cbac3390b64c577b260694cae99470d69` (baixado em 01/12/2026)
- Arquivos copiados sem alteração (todos os da pasta de origem, exceto este `FONTE.md`).
- Licença: Apache-2.0 (declarada no SKILL.md; upstream google-research/harness2).
- Fica em `Skills/harness2/`, a pasta única das duas equipes: `.claude/skills` (Claude Code) e `.agents/skills` (Antigravity) são links para `Skills/`. O teste `tests/ci/skills-compartilhadas.test.ts` reprova se alguém voltar a fazer cópias.

## Limites neste projeto

- Instalada a pedido do dono em 01/12/2026 (ADR-0031). Ela não muda o fluxo: branches, áreas e cadeia de revisão seguem a ADR-0031.
- Nenhum script da skill roda contra dados reais, `.env*` ou `private/`. Push, deploy e publicação só com aprovação do dono.
