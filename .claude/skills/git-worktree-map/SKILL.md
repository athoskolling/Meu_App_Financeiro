---
name: git-worktree-map
description: >-
  Visualize and diagnose Git branches and worktrees with structured Markdown tables,
  ASCII/Unicode topology trees, interactive HTML/SVG diagrams, and inline terminal visual
  previews. Activate when invoked via /git-worktree-map or /wt-map, OR whenever the user
  mentions viewing, listing, mapping, checking, or auditing git worktrees or branches in
  conversation — in Portuguese or English (e.g., "ver a git worktree", "ver as worktrees",
  "me mostra a branch", "visualizar branches e worktrees", "como estão as worktrees",
  "mapa de worktrees", "show my worktrees", "check git worktree", "branch topology",
  detached HEAD, dirty/prunable/locked worktrees, ahead/behind, or merged branches).
  Strictly read-only: never runs destructive git commands automatically.
compatibility: Requires git and python3 (standard library only). Compatible with Claude Code, Gemini CLI, Google Antigravity, and Claude.ai.
metadata:
  origin: custom
  platforms: claude-code, gemini-cli, antigravity
  commands: /git-worktree-map, /wt-map
---

# Git Worktree & Branch Map

Inspect any Git repository's branches and worktrees in a single read-only pass and present the topology clearly across both terminal CLIs (Claude Code, Gemini CLI) and rich UIs (Google Antigravity, Claude.ai).

## Activation & Arguments

This skill supports **both** explicit slash-command invocation and automatic conversational activation:

- **Slash command:** `/git-worktree-map [repo-path] [--graph] [--no-remotes] [--terminal-preview]` (or short alias `/wt-map`)
- **Natural conversation:** automatically activates whenever the user mentions seeing, listing, checking, or mapping git worktrees or branches (e.g. *"quero ver a git worktree"*, *"me mostra as branches e worktrees"*, *"show git worktrees"*).

If the user passes optional arguments after the slash command (such as a repository path, `--graph`, `--no-remotes`, or `--terminal-preview`), forward them directly to the bundled script.

## Read-Only Guarantee

This skill is strictly observational. Run only read-only inspection commands (or the bundled script). Never run mutating or destructive Git commands (`worktree remove`, `worktree prune`, `branch -d/-D`, `checkout`, `switch`, `reset`, `clean`) automatically—surface any cleanup opportunities as suggested commands for the user to copy or confirm.

## Workflow

### 1. Run the Bundled Inspector Script

Locate `scripts/git_worktree_map.py` inside this skill's directory and run it against the target repository (defaults to the current directory if the user didn't name a path). Using the bundled script avoids missing subtle Git states—such as prunable/missing worktrees, locked worktrees, detached HEADs, in-progress rebases/merges, `[gone]` upstreams, or divergence relative to both upstream and the default branch—and produces consistent tables, ASCII trees, and valid SVG/HTML diagrams.

```bash
# Default: Markdown report (ASCII/Unicode tree + Worktrees & Branches tables + Diagnostics)
python3 <skill-dir>/scripts/git_worktree_map.py --repo <repo-path>

# Also export standalone SVG and interactive HTML dashboard
python3 <skill-dir>/scripts/git_worktree_map.py --repo <repo-path> \
  --svg-out <out-dir>/git-topology.svg \
  --html-out <out-dir>/git-topology.html

# Render an inline visual preview in the terminal (auto-detects Kitty icat, iTerm2 OSC 1337,
# or chafa; automatically falls back to a clean ANSI Unicode box-art card on standard terminals)
python3 <skill-dir>/scripts/git_worktree_map.py --repo <repo-path> --terminal-preview
```

Useful optional flags:
- `--graph`: include a compact recent commit graph (`git log --graph --oneline --all`) in the ASCII/Markdown/HTML outputs.
- `--no-remotes`: omit remote-only branches when focusing strictly on local workspaces.
- `--format json|markdown|text|svg|html`: emit a specific format directly to stdout.
- `--json-out <path>`: save structured JSON for downstream analysis or scripting.

**Fallback (only if `python3` is unavailable):** gather the same facts read-only using `git worktree list --porcelain`, `git for-each-ref --sort=-committerdate refs/heads`, `git branch --merged <default>`, and `git -C <wt-path> status --porcelain=v1` for each existing worktree, then format the response using the template below.

### 2. Choose the Visual Outputs for the Host Environment

Always include the **ASCII/Unicode topology tree**, **structured Markdown tables**, and **Diagnostics & Suggested Commands** in your response—that baseline works everywhere. Then add the visual layer that fits where the user is running:

- **In UI / artifact-capable hosts** (Google Antigravity, Claude.ai Artifacts, desktop clients): generate the interactive HTML dashboard (`--html-out`, which embeds the crisp SVG diagram, search/filter controls, ASCII tab, and copy-to-clipboard buttons for suggested commands). Save it as a user-facing HTML artifact when the host supports artifacts, or provide the file path cleanly.
- **In terminal CLIs** (Claude Code, Gemini CLI, local shell): when the user asks for an SVG/HTML visual or terminal graphic, generate `--svg-out` and `--html-out` to a clean non-polluting path (e.g. `/tmp/git-worktree-map-<repo>.html` and `.svg`, never inside the tracked repo working tree unless asked!) and run `--terminal-preview` so Kitty/iTerm2/`chafa` terminals display the graphic inline while standard terminals get the formatted Unicode box card. Share the saved `.svg` / `.html` paths so the user can open them in a browser if desired.

Keeping generated `.svg`/`.html` files outside the inspected repository (such as `/tmp/` or an artifact directory) prevents accidentally making a clean repository dirty just by inspecting it.

### 3. Present the Report Clearly

Match the user's language (Portuguese or English) for explanatory prose and section headings while keeping branch names, paths, SHAs, and Git commands verbatim.

Include these sections:

1. **Summary line**: repo name, default branch, worktree counts (total, dirty, detached, prunable, locked), local/remote-only branch counts, stashes, and diagnostic count.
2. **ASCII/Unicode Topology Tree**: inside a fenced `text` block showing `[MAIN]` and `[LINKED]` worktrees (with `← HERE` on the active worktree), unassigned local branches, and remote-only branches. Include the commit graph when `--graph` was requested or helpful.
3. **Structured Tables**:
   - **Worktrees**: Role, Path, Branch / HEAD, Working Tree Status (`clean`, `dirty +staged ~mod ?untracked`, `PRUNABLE`, `locked`, `REBASE`/`MERGE`), Upstream sync (`↑`/`↓`/`[gone]`), divergence vs default branch, and last commit.
   - **Local Branches**: Branch, Worktree (if checked out), HEAD SHA, Upstream sync, vs Default, Merged status, relative date, and commit subject.
   - **Remote-Only Branches** (when present and not excluded): Remote branch, HEAD, relative date, subject.
4. **Diagnostics & Safe Suggested Commands**: prioritize `ERROR` (conflicts / active rebase or merge), then `WARN` (prunable/missing worktrees, detached HEAD, `[gone]` upstreams), then `INFO` (dirty worktrees, locked worktrees, already-merged branches, branches behind upstream, stashes). Clearly label every command as a suggestion that was not executed.
5. **Visual Artifacts / Files**: list any generated `.html` or `.svg` files (and note whether inline terminal preview rendered via graphics protocol or Unicode box-card fallback).

## Edge Cases Handled

- **Inside a linked worktree**: marks the active linked worktree with `← HERE` while still anchoring the tree at the `[MAIN]` worktree.
- **Bare repository with linked worktrees**: marks the main entry as `(bare)` and inspects all linked worktrees normally.
- **Prunable / deleted worktree folder**: detects missing directories without crashing on `git -C`, flags `PRUNABLE`, and suggests `git worktree prune --dry-run && git worktree prune`.
- **Detached HEAD or unborn/empty repo**: labels `DETACHED @ <sha>` or `(unborn)` cleanly without failing `rev-list` or `log`.
- **Submodules**: notes submodule context so linked paths aren't confused with top-level worktrees.
- **Non-Git directory**: reports a clear error instead of guessing or mutating anything.

## Installing Slash Commands (Claude Code & Gemini CLI)

Run the bundled installer once on your machine to enable both conversational auto-triggering and slash commands (`/git-worktree-map` and `/wt-map`):

```bash
bash <skill-dir>/scripts/install.sh --all
# Or target one client: --claude | --gemini
```
