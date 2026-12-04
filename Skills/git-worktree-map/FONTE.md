# Origem da skill `git-worktree-map`

- Fonte: https://github.com/athoskolling/Athenaeum/tree/main/05-Skills/engineering-qa/git-worktree-map (antes em `40-Skills/`)
- Commit de origem: `46dca79cbac3390b64c577b260694cae99470d69` (baixado em 01/12/2026); reconferida em 04/12/2026 contra `26632dc8539d1ccccd356c133deb603fd5aedfc8`: os 7 arquivos são idênticos (mesmo hash Git)
- Arquivos copiados sem alteração (todos os da pasta de origem, exceto este `FONTE.md`).
- Licença: não declarada no repositório de origem (skill própria do dono, metadata.origin: custom).
- Fica em `Skills/git-worktree-map/`, a pasta única das duas equipes: `.claude/skills` (Claude Code) e `.agents/skills` (Antigravity) são links para `Skills/`. O teste `tests/ci/skills-compartilhadas.test.ts` reprova se alguém voltar a fazer cópias.

## Limites neste projeto

- Instalada a pedido do dono em 01/12/2026 (ADR-0031). Ela não muda o fluxo: branches, áreas e cadeia de revisão seguem a ADR-0031.
- Nenhum script da skill roda contra dados reais, `.env*` ou `private/`. Push, deploy e publicação só com aprovação do dono.
