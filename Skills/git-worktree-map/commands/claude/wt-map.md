---
description: Atalho curto para /git-worktree-map — visualiza e diagnostica branches e worktrees Git (somente leitura)
argument-hint: "[repo-path] [--graph] [--no-remotes] [--terminal-preview]"
---

Use the `git-worktree-map` skill to inspect the target Git repository in strictly read-only mode (never execute destructive git commands).

Forward any arguments provided by the user to `scripts/git_worktree_map.py`:
`$ARGUMENTS`

Return the ASCII/Unicode topology tree, structured Markdown tables, prioritized read-only diagnostics with safe suggested commands, and visual SVG/HTML or terminal preview as appropriate.
