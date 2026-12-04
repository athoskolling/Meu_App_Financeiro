#!/usr/bin/env bash
set -euo pipefail

# Install git-worktree-map skill + slash commands for Claude Code and/or Gemini CLI.
# Usage:
#   bash scripts/install.sh --all
#   bash scripts/install.sh --claude
#   bash scripts/install.sh --gemini
#   bash scripts/install.sh --all --project /path/to/repo

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SKILL_NAME="git-worktree-map"

DO_CLAUDE=false
DO_GEMINI=false
PROJECT_DIR=""

if [[ $# -eq 0 ]]; then
  DO_CLAUDE=true
  DO_GEMINI=true
fi

while [[ $# -gt 0 ]]; do
  case "$1" in
    --all)
      DO_CLAUDE=true
      DO_GEMINI=true
      shift
      ;;
    --claude)
      DO_CLAUDE=true
      shift
      ;;
    --gemini)
      DO_GEMINI=true
      shift
      ;;
    --project)
      PROJECT_DIR="${2:?--project requires a directory path}"
      shift 2
      ;;
    -h|--help)
      echo "Usage: bash scripts/install.sh [--all|--claude|--gemini] [--project <repo-dir>]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

BASE_CLAUDE="${PROJECT_DIR:+$PROJECT_DIR/.claude}"
BASE_CLAUDE="${BASE_CLAUDE:-$HOME/.claude}"

BASE_GEMINI="${PROJECT_DIR:+$PROJECT_DIR/.gemini}"
BASE_GEMINI="${BASE_GEMINI:-$HOME/.gemini}"

link_item() {
  local src="$1"
  local dst="$2"
  mkdir -p "$(dirname "$dst")"
  if [[ -L "$dst" || -e "$dst" ]]; then
    rm -rf "$dst"
  fi
  ln -s "$src" "$dst"
  echo "  linked: $dst -> $src"
}

if [[ "$DO_CLAUDE" == true ]]; then
  echo "Installing for Claude Code ($BASE_CLAUDE)..."
  # Skill folder automatically enables BOTH /git-worktree-map and conversational auto-triggering
  link_item "$SKILL_DIR" "$BASE_CLAUDE/skills/$SKILL_NAME"
  # Short alias slash command /wt-map
  link_item "$SKILL_DIR/commands/claude/wt-map.md" "$BASE_CLAUDE/commands/wt-map.md"
fi

if [[ "$DO_GEMINI" == true ]]; then
  echo "Installing for Gemini CLI / Antigravity ($BASE_GEMINI)..."
  # Skill folder enables conversational auto-triggering (and /git-worktree-map in Antigravity)
  link_item "$SKILL_DIR" "$BASE_GEMINI/skills/$SKILL_NAME"
  # Custom TOML slash commands for Gemini CLI (/git-worktree-map and /wt-map)
  link_item "$SKILL_DIR/commands/gemini/git-worktree-map.toml" "$BASE_GEMINI/commands/git-worktree-map.toml"
  link_item "$SKILL_DIR/commands/gemini/wt-map.toml" "$BASE_GEMINI/commands/wt-map.toml"
fi

echo "Done! Available slash commands: /git-worktree-map and /wt-map (plus automatic conversational trigger)."
