#!/usr/bin/env python3
"""
git_worktree_map.py - Read-only Git branch & worktree topology visualizer and diagnostics tool.

Zero external dependencies (Python 3.8+ stdlib + git CLI).
Supports:
  - Structured Markdown report (ASCII/Unicode tree + tables + diagnostics)
  - Plain/ANSI terminal text card (--format text / --terminal-preview)
  - Self-contained dark-mode SVG diagram (--format svg / --svg-out)
  - Self-contained interactive HTML + SVG dashboard (--format html / --html-out)
  - Machine-readable JSON (--format json)
  - Inline terminal image preview via Kitty icat / iTerm2 / chafa with universal ANSI fallback

Strictly read-only: NEVER runs mutating or destructive git commands.
"""

from __future__ import annotations

import argparse
import base64
import html
import json
import os
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


# ---------------------------------------------------------------------------
# Git read-only execution helpers
# ---------------------------------------------------------------------------

def run_git(args: List[str], cwd: str) -> Tuple[int, str, str]:
    """Run a read-only git command safely without invoking a shell."""
    try:
        proc = subprocess.run(
            ["git", *args],
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
        )
        return proc.returncode, proc.stdout, proc.stderr
    except FileNotFoundError:
        return 127, "", "git executable not found in PATH"
    except subprocess.TimeoutExpired:
        return 124, "", f"git {' '.join(args)} timed out"
    except OSError as exc:
        return 1, "", str(exc)


def short_path(path: str, home: Optional[str] = None) -> str:
    """Shorten a filesystem path using ~ when under the user's home directory."""
    home_dir = home or os.path.expanduser("~")
    try:
        real_p = os.path.realpath(path)
        real_h = os.path.realpath(home_dir)
        if real_p == real_h:
            return "~"
        if real_p.startswith(real_h + os.sep):
            return "~" + real_p[len(real_h):]
    except OSError:
        pass
    return path


def rel_or_short_path(path: str, base_parent: str) -> str:
    """Return a concise display path relative to the main repo parent or ~."""
    try:
        real_p = os.path.realpath(path)
        real_b = os.path.realpath(base_parent)
        rel = os.path.relpath(real_p, real_b)
        if not rel.startswith(".." + os.sep + ".."):
            return rel
    except (OSError, ValueError):
        pass
    return short_path(path)


# ---------------------------------------------------------------------------
# Data models
# ---------------------------------------------------------------------------

@dataclass
class WorktreeInfo:
    path: str
    display_path: str
    head: str = ""
    short_head: str = ""
    branch: Optional[str] = None
    is_main: bool = False
    is_current: bool = False
    is_bare: bool = False
    is_detached: bool = False
    is_unborn: bool = False
    is_locked: bool = False
    lock_reason: str = ""
    is_prunable: bool = False
    prune_reason: str = ""
    path_exists: bool = True
    staged: int = 0
    modified: int = 0
    untracked: int = 0
    conflicted: int = 0
    is_dirty: bool = False
    active_operation: Optional[str] = None
    commit_subject: str = ""
    commit_date: str = ""
    commit_author: str = ""
    upstream: str = ""
    upstream_ahead: int = 0
    upstream_behind: int = 0
    upstream_gone: bool = False
    default_ahead: int = 0
    default_behind: int = 0


@dataclass
class BranchInfo:
    name: str
    short_head: str
    upstream: str = ""
    upstream_ahead: int = 0
    upstream_behind: int = 0
    upstream_gone: bool = False
    default_ahead: int = 0
    default_behind: int = 0
    is_default: bool = False
    is_current: bool = False
    is_merged: bool = False
    worktree_path: Optional[str] = None
    worktree_display: Optional[str] = None
    commit_date: str = ""
    commit_unix: int = 0
    commit_author: str = ""
    commit_subject: str = ""


@dataclass
class RemoteBranchInfo:
    name: str
    remote: str
    short_name: str
    short_head: str
    commit_date: str = ""
    commit_subject: str = ""
    has_local: bool = False


@dataclass
class DiagnosticItem:
    severity: str  # "error" | "warn" | "info"
    code: str
    target: str
    message: str
    suggested_command: str = ""


# ---------------------------------------------------------------------------
# Repository inspection (read-only)
# ---------------------------------------------------------------------------

def detect_default_branch(repo_cwd: str, local_branches: List[str]) -> Optional[str]:
    rc, out, _ = run_git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], repo_cwd)
    if rc == 0 and out.strip():
        candidate = out.strip()
        if "/" in candidate:
            candidate = candidate.split("/", 1)[1]
        if candidate in local_branches:
            return candidate

    for preferred in ("main", "master", "develop", "trunk"):
        if preferred in local_branches:
            return preferred

    rc, cur, _ = run_git(["branch", "--show-current"], repo_cwd)
    if rc == 0 and cur.strip() in local_branches:
        return cur.strip()

    return local_branches[0] if local_branches else None


def detect_active_operation(worktree_path: str) -> Optional[str]:
    """Detect in-progress merge, rebase, cherry-pick, revert, or bisect in a worktree."""
    rc, git_dir_out, _ = run_git(["rev-parse", "--git-dir"], worktree_path)
    if rc != 0 or not git_dir_out.strip():
        return None
    git_dir = git_dir_out.strip()
    if not os.path.isabs(git_dir):
        git_dir = os.path.join(worktree_path, git_dir)

    checks = [
        ("rebase-merge", "REBASE"),
        ("rebase-apply", "REBASE"),
        ("MERGE_HEAD", "MERGE"),
        ("CHERRY_PICK_HEAD", "CHERRY-PICK"),
        ("REVERT_HEAD", "REVERT"),
        ("BISECT_LOG", "BISECT"),
    ]
    for marker, label in checks:
        if os.path.exists(os.path.join(git_dir, marker)):
            return label
    return None


def parse_upstream_track(track: str) -> Tuple[int, int, bool]:
    """Parse git %(upstream:track) string such as '[ahead 2, behind 1]' or '[gone]'."""
    ahead = 0
    behind = 0
    gone = False
    if not track:
        return ahead, behind, gone
    inner = track.strip().strip("[]")
    if not inner:
        return ahead, behind, gone
    for part in inner.split(","):
        part = part.strip()
        if part == "gone":
            gone = True
        elif part.startswith("ahead "):
            try:
                ahead = int(part.split()[1])
            except (IndexError, ValueError):
                pass
        elif part.startswith("behind "):
            try:
                behind = int(part.split()[1])
            except (IndexError, ValueError):
                pass
    return ahead, behind, gone


def parse_porcelain_status(worktree_path: str) -> Tuple[int, int, int, int]:
    """Return (staged, modified, untracked, conflicted) counts for a worktree."""
    rc, out, _ = run_git(["status", "--porcelain=v1", "-unormal"], worktree_path)
    if rc != 0:
        return 0, 0, 0, 0

    staged = 0
    modified = 0
    untracked = 0
    conflicted = 0
    conflict_pairs = {"UU", "AA", "DD", "AU", "UA", "DU", "UD"}

    for line in out.splitlines():
        if len(line) < 2:
            continue
        xy = line[:2]
        x, y = xy[0], xy[1]
        if xy == "??":
            untracked += 1
        elif xy in conflict_pairs:
            conflicted += 1
        else:
            if x not in (" ", "?"):
                staged += 1
            if y not in (" ", "?"):
                modified += 1
    return staged, modified, untracked, conflicted


def rev_list_ahead_behind(cwd: str, base_ref: str, target_ref: str) -> Tuple[int, int]:
    """Return (ahead, behind) of target_ref relative to base_ref."""
    if not base_ref or not target_ref or base_ref == target_ref:
        return 0, 0
    rc, out, _ = run_git(["rev-list", "--left-right", "--count", f"{base_ref}...{target_ref}"], cwd)
    if rc != 0 or not out.strip():
        return 0, 0
    parts = out.strip().split()
    if len(parts) != 2:
        return 0, 0
    try:
        behind = int(parts[0])
        ahead = int(parts[1])
        return ahead, behind
    except ValueError:
        return 0, 0


def collect_repo_data(repo_path: str, include_remotes: bool = True, graph_limit: int = 12) -> Dict[str, Any]:
    target_cwd = os.path.abspath(repo_path)
    if not os.path.isdir(target_cwd):
        raise RuntimeError(f"Path does not exist or is not a directory: {target_cwd}")

    # Verify git repository
    rc, git_dir_raw, err = run_git(["rev-parse", "--git-dir"], target_cwd)
    if rc != 0:
        raise RuntimeError(f"Not a git repository: {target_cwd} ({err.strip()})")

    rc_common, common_dir_raw, _ = run_git(["rev-parse", "--git-common-dir"], target_cwd)
    rc_bare, bare_raw, _ = run_git(["rev-parse", "--is-bare-repository"], target_cwd)
    rc_top, toplevel_raw, _ = run_git(["rev-parse", "--show-toplevel"], target_cwd)
    rc_sub, superproject_raw, _ = run_git(["rev-parse", "--show-superproject-working-tree"], target_cwd)

    is_bare_cwd = bare_raw.strip().lower() == "true"
    is_submodule = bool(superproject_raw.strip())
    current_toplevel = os.path.realpath(toplevel_raw.strip()) if rc_top == 0 and toplevel_raw.strip() else os.path.realpath(target_cwd)

    # Parse worktrees
    rc_wt, wt_out, _ = run_git(["worktree", "list", "--porcelain"], target_cwd)
    raw_worktrees: List[Dict[str, Any]] = []
    current_block: Dict[str, Any] = {}
    for line in wt_out.splitlines():
        if not line.strip():
            if current_block:
                raw_worktrees.append(current_block)
                current_block = {}
            continue
        if line.startswith("worktree "):
            if current_block:
                raw_worktrees.append(current_block)
            current_block = {"path": line[len("worktree "):]}
        elif line.startswith("HEAD "):
            current_block["head"] = line[len("HEAD "):]
        elif line.startswith("branch "):
            ref = line[len("branch "):]
            current_block["branch"] = ref[len("refs/heads/"):] if ref.startswith("refs/heads/") else ref
        elif line == "bare":
            current_block["bare"] = True
        elif line == "detached":
            current_block["detached"] = True
        elif line == "locked":
            current_block["locked"] = True
            current_block["lock_reason"] = ""
        elif line.startswith("locked "):
            current_block["locked"] = True
            current_block["lock_reason"] = line[len("locked "):]
        elif line == "prunable":
            current_block["prunable"] = True
            current_block["prune_reason"] = ""
        elif line.startswith("prunable "):
            current_block["prunable"] = True
            current_block["prune_reason"] = line[len("prunable "):]
    if current_block:
        raw_worktrees.append(current_block)

    # Fallback if worktree list returned nothing (older git or weird bare repo)
    if not raw_worktrees:
        raw_worktrees.append({"path": current_toplevel, "bare": is_bare_cwd})

    main_wt_path = raw_worktrees[0]["path"]
    main_parent = os.path.dirname(os.path.realpath(main_wt_path)) if os.path.exists(main_wt_path) else os.path.dirname(main_wt_path)
    repo_name = os.path.basename(os.path.normpath(main_wt_path))
    if repo_name.endswith(".git"):
        repo_name = repo_name[:-4]

    # Collect local branches via for-each-ref
    fmt = "%(refname:short)%1f%(objectname:short)%1f%(upstream:short)%1f%(upstream:track)%1f%(committerdate:relative)%1f%(committerdate:unix)%1f%(authorname)%1f%(subject)%1f%(HEAD)"
    rc_br, br_out, _ = run_git(["for-each-ref", "--sort=-committerdate", f"--format={fmt}", "refs/heads"], target_cwd)
    local_branch_names: List[str] = []
    branch_rows: List[Dict[str, Any]] = []
    if rc_br == 0:
        for line in br_out.splitlines():
            if not line.strip():
                continue
            parts = line.split("\x1f")
            while len(parts) < 9:
                parts.append("")
            name, short_sha, upstream, track, rel_date, unix_ts, author, subject, head_mark = parts[:9]
            local_branch_names.append(name)
            ahead, behind, gone = parse_upstream_track(track)
            try:
                ts_int = int(unix_ts)
            except ValueError:
                ts_int = 0
            branch_rows.append({
                "name": name,
                "short_head": short_sha,
                "upstream": upstream,
                "upstream_ahead": ahead,
                "upstream_behind": behind,
                "upstream_gone": gone,
                "commit_date": rel_date,
                "commit_unix": ts_int,
                "commit_author": author,
                "commit_subject": subject,
                "is_current_ref": head_mark.strip() == "*",
            })

    default_branch = detect_default_branch(target_cwd, local_branch_names)

    # Merged branches relative to default branch
    merged_set = set()
    if default_branch:
        rc_m, m_out, _ = run_git(["branch", "--merged", default_branch, "--format=%(refname:short)"], target_cwd)
        if rc_m == 0:
            for line in m_out.splitlines():
                b = line.strip()
                if b and b != default_branch:
                    merged_set.add(b)

    # Map branch -> metadata for quick enrichment
    branch_by_name: Dict[str, Dict[str, Any]] = {b["name"]: b for b in branch_rows}

    # Build WorktreeInfo list
    worktrees: List[WorktreeInfo] = []
    branch_to_wt: Dict[str, WorktreeInfo] = {}

    for idx, raw in enumerate(raw_worktrees):
        wt_path = raw["path"]
        exists = os.path.isdir(wt_path)
        real_wt = os.path.realpath(wt_path) if exists else wt_path
        is_current = exists and (real_wt == current_toplevel)
        is_bare = bool(raw.get("bare", False))
        is_detached = bool(raw.get("detached", False))
        head_sha = raw.get("head", "")
        is_unborn = head_sha == ("0" * 40) or (not head_sha and not is_bare)
        branch_name = raw.get("branch")

        # For unborn branch in main repo, git worktree list --porcelain might omit branch line
        if not branch_name and not is_detached and not is_bare and exists:
            rc_sb, sb_out, _ = run_git(["symbolic-ref", "--short", "HEAD"], wt_path)
            if rc_sb == 0 and sb_out.strip():
                branch_name = sb_out.strip()

        wt = WorktreeInfo(
            path=wt_path,
            display_path=rel_or_short_path(wt_path, main_parent),
            head=head_sha,
            short_head=head_sha[:7] if head_sha and not is_unborn else "(unborn)",
            branch=branch_name,
            is_main=(idx == 0),
            is_current=is_current,
            is_bare=is_bare,
            is_detached=is_detached,
            is_unborn=is_unborn,
            is_locked=bool(raw.get("locked", False)),
            lock_reason=raw.get("lock_reason", ""),
            is_prunable=bool(raw.get("prunable", False)) or (not exists),
            prune_reason=raw.get("prune_reason", "") or ("directory missing" if not exists else ""),
            path_exists=exists,
        )

        if exists and not is_bare:
            s, m, u, c = parse_porcelain_status(wt_path)
            wt.staged = s
            wt.modified = m
            wt.untracked = u
            wt.conflicted = c
            wt.is_dirty = (s + m + u + c) > 0
            wt.active_operation = detect_active_operation(wt_path)

            if not is_unborn:
                rc_log, log_out, _ = run_git(["log", "-1", "--format=%h%x1f%cr%x1f%an%x1f%s"], wt_path)
                if rc_log == 0 and log_out.strip():
                    lparts = log_out.strip().split("\x1f")
                    if len(lparts) >= 4:
                        wt.short_head = lparts[0]
                        wt.commit_date = lparts[1]
                        wt.commit_author = lparts[2]
                        wt.commit_subject = lparts[3]

            if branch_name and branch_name in branch_by_name:
                bmeta = branch_by_name[branch_name]
                wt.upstream = bmeta["upstream"]
                wt.upstream_ahead = bmeta["upstream_ahead"]
                wt.upstream_behind = bmeta["upstream_behind"]
                wt.upstream_gone = bmeta["upstream_gone"]
                if not wt.commit_subject:
                    wt.commit_subject = bmeta["commit_subject"]
                    wt.commit_date = bmeta["commit_date"]
                    wt.commit_author = bmeta["commit_author"]

            if default_branch and not is_unborn:
                ref_for_wt = branch_name if branch_name else head_sha
                if ref_for_wt and ref_for_wt != default_branch:
                    a_def, b_def = rev_list_ahead_behind(target_cwd, default_branch, ref_for_wt)
                    wt.default_ahead = a_def
                    wt.default_behind = b_def

        worktrees.append(wt)
        if branch_name:
            branch_to_wt[branch_name] = wt

    # Build BranchInfo list
    branches: List[BranchInfo] = []
    for row in branch_rows:
        name = row["name"]
        a_def, b_def = (0, 0)
        if default_branch and name != default_branch:
            a_def, b_def = rev_list_ahead_behind(target_cwd, default_branch, name)
        wt = branch_to_wt.get(name)
        is_merged = name in merged_set
        branches.append(BranchInfo(
            name=name,
            short_head=row["short_head"],
            upstream=row["upstream"],
            upstream_ahead=row["upstream_ahead"],
            upstream_behind=row["upstream_behind"],
            upstream_gone=row["upstream_gone"],
            default_ahead=a_def,
            default_behind=b_def,
            is_default=(name == default_branch),
            is_current=bool(wt and wt.is_current),
            is_merged=is_merged,
            worktree_path=wt.path if wt else None,
            worktree_display=wt.display_path if wt else None,
            commit_date=row["commit_date"],
            commit_unix=row["commit_unix"],
            commit_author=row["commit_author"],
            commit_subject=row["commit_subject"],
        ))

    # Sort branches: default first, then checked-out in worktrees, then most recent
    branches.sort(key=lambda b: (
        0 if b.is_default else (1 if b.worktree_path else 2),
        -b.commit_unix,
        b.name,
    ))

    # Collect remote branches
    remote_branches: List[RemoteBranchInfo] = []
    if include_remotes:
        local_names_set = set(local_branch_names)
        tracked_upstreams = {b.upstream for b in branches if b.upstream}
        rfmt = "%(refname:short)%1f%(objectname:short)%1f%(committerdate:relative)%1f%(subject)"
        rc_r, r_out, _ = run_git(["for-each-ref", "--sort=-committerdate", f"--format={rfmt}", "refs/remotes"], target_cwd)
        if rc_r == 0:
            for line in r_out.splitlines():
                if not line.strip():
                    continue
                parts = line.split("\x1f")
                while len(parts) < 4:
                    parts.append("")
                rname, rsha, rdate, rsubj = parts[:4]
                if rname.endswith("/HEAD") or "/" not in rname:
                    continue
                remote, short_n = rname.split("/", 1)
                has_local = (rname in tracked_upstreams) or (short_n in local_names_set)
                remote_branches.append(RemoteBranchInfo(
                    name=rname,
                    remote=remote,
                    short_name=short_n,
                    short_head=rsha,
                    commit_date=rdate,
                    commit_subject=rsubj,
                    has_local=has_local,
                ))

    # Stashes
    rc_st, st_out, _ = run_git(["stash", "list", "--format=%gd%x1f%cr%x1f%gs"], target_cwd)
    stashes: List[Dict[str, str]] = []
    if rc_st == 0 and st_out.strip():
        for line in st_out.splitlines():
            parts = line.split("\x1f")
            if len(parts) >= 3:
                stashes.append({"ref": parts[0], "date": parts[1], "message": parts[2]})

    # Compact commit topology graph
    commit_graph_lines: List[str] = []
    if graph_limit > 0:
        rc_g, g_out, _ = run_git(
            ["log", "--graph", "--decorate=short", "--oneline", "--all", f"-n{graph_limit}"],
            target_cwd,
        )
        if rc_g == 0 and g_out.strip():
            commit_graph_lines = g_out.splitlines()

    # Diagnostics (strictly read-only suggestions)
    diagnostics = build_diagnostics(worktrees, branches, stashes, default_branch)

    # Summary stats
    remote_only_count = sum(1 for r in remote_branches if not r.has_local)
    dirty_wt_count = sum(1 for w in worktrees if w.is_dirty)
    prunable_wt_count = sum(1 for w in worktrees if w.is_prunable)
    detached_wt_count = sum(1 for w in worktrees if w.is_detached)
    locked_wt_count = sum(1 for w in worktrees if w.is_locked)
    merged_br_count = sum(1 for b in branches if b.is_merged)

    return {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "repo_name": repo_name,
        "repo_root": main_wt_path,
        "repo_root_display": short_path(main_wt_path),
        "current_cwd": current_toplevel,
        "current_cwd_display": short_path(current_toplevel),
        "is_submodule": is_submodule,
        "default_branch": default_branch,
        "summary": {
            "worktrees_total": len(worktrees),
            "worktrees_linked": max(0, len(worktrees) - 1),
            "worktrees_dirty": dirty_wt_count,
            "worktrees_prunable": prunable_wt_count,
            "worktrees_detached": detached_wt_count,
            "worktrees_locked": locked_wt_count,
            "branches_local": len(branches),
            "branches_merged": merged_br_count,
            "branches_remote_total": len(remote_branches),
            "branches_remote_only": remote_only_count,
            "stashes": len(stashes),
            "diagnostics_total": len(diagnostics),
            "diagnostics_errors": sum(1 for d in diagnostics if d.severity == "error"),
            "diagnostics_warnings": sum(1 for d in diagnostics if d.severity == "warn"),
        },
        "worktrees": [asdict(w) for w in worktrees],
        "branches": [asdict(b) for b in branches],
        "remote_branches": [asdict(r) for r in remote_branches],
        "stashes": stashes,
        "commit_graph": commit_graph_lines,
        "diagnostics": [asdict(d) for d in diagnostics],
    }


def build_diagnostics(
    worktrees: List[WorktreeInfo],
    branches: List[BranchInfo],
    stashes: List[Dict[str, str]],
    default_branch: Optional[str],
) -> List[DiagnosticItem]:
    items: List[DiagnosticItem] = []

    for wt in worktrees:
        if wt.conflicted > 0 or wt.active_operation:
            op_text = f"active {wt.active_operation}" if wt.active_operation else f"{wt.conflicted} conflicted file(s)"
            items.append(DiagnosticItem(
                severity="error",
                code="WORKTREE_IN_PROGRESS_OP",
                target=wt.display_path,
                message=f"Worktree '{wt.display_path}' has {op_text} ({wt.conflicted} conflict(s)).",
                suggested_command=f"git -C {shell_quote(wt.path)} status",
            ))

        if wt.is_prunable:
            reason = f" ({wt.prune_reason})" if wt.prune_reason else ""
            items.append(DiagnosticItem(
                severity="warn",
                code="WORKTREE_PRUNABLE",
                target=wt.display_path,
                message=f"Worktree '{wt.display_path}' is prunable / missing{reason}.",
                suggested_command="git worktree prune --dry-run && git worktree prune",
            ))

        if wt.is_detached:
            items.append(DiagnosticItem(
                severity="warn",
                code="WORKTREE_DETACHED_HEAD",
                target=wt.display_path,
                message=f"Worktree '{wt.display_path}' is in detached HEAD state at {wt.short_head}.",
                suggested_command=f"git -C {shell_quote(wt.path)} switch -c <new-branch-name>",
            ))

        if wt.is_dirty and wt.conflicted == 0:
            counts = []
            if wt.staged:
                counts.append(f"+{wt.staged} staged")
            if wt.modified:
                counts.append(f"~{wt.modified} modified")
            if wt.untracked:
                counts.append(f"?{wt.untracked} untracked")
            items.append(DiagnosticItem(
                severity="info",
                code="WORKTREE_DIRTY",
                target=wt.display_path,
                message=f"Worktree '{wt.display_path}' ({wt.branch or 'detached'}) has uncommitted changes: {', '.join(counts)}.",
                suggested_command=f"git -C {shell_quote(wt.path)} status -sb",
            ))

        if wt.is_locked:
            reason = f" (reason: {wt.lock_reason})" if wt.lock_reason else ""
            items.append(DiagnosticItem(
                severity="info",
                code="WORKTREE_LOCKED",
                target=wt.display_path,
                message=f"Worktree '{wt.display_path}' is locked{reason}.",
                suggested_command=f"git worktree unlock {shell_quote(wt.path)}",
            ))

    wt_by_branch = {wt.branch: wt for wt in worktrees if wt.branch}

    for br in branches:
        if br.upstream_gone:
            items.append(DiagnosticItem(
                severity="warn",
                code="BRANCH_UPSTREAM_GONE",
                target=br.name,
                message=f"Branch '{br.name}' tracks '{br.upstream}' which no longer exists on remote ([gone]).",
                suggested_command=f"git fetch --prune  # then verify before: git branch -d {shell_quote(br.name)}",
            ))

        if br.is_merged and not br.is_default:
            wt = wt_by_branch.get(br.name)
            if wt and not wt.is_main:
                if wt.is_dirty:
                    cmd = f"git -C {shell_quote(wt.path)} status  # worktree is dirty; inspect before removing"
                elif wt.is_prunable:
                    cmd = f"git worktree prune && git branch -d {shell_quote(br.name)}"
                else:
                    cmd = f"git worktree remove {shell_quote(wt.path)} && git branch -d {shell_quote(br.name)}"
                items.append(DiagnosticItem(
                    severity="info",
                    code="BRANCH_MERGED_IN_WORKTREE",
                    target=br.name,
                    message=f"Branch '{br.name}' is already merged into '{default_branch}' and checked out in linked worktree '{wt.display_path}'.",
                    suggested_command=cmd,
                ))
            elif not wt:
                items.append(DiagnosticItem(
                    severity="info",
                    code="BRANCH_MERGED",
                    target=br.name,
                    message=f"Branch '{br.name}' is already merged into '{default_branch}' (safe cleanup candidate).",
                    suggested_command=f"git branch -d {shell_quote(br.name)}",
                ))

        if br.upstream_behind > 0 and not br.upstream_gone:
            wt = wt_by_branch.get(br.name)
            prefix = f"git -C {shell_quote(wt.path)} " if wt else "git "
            items.append(DiagnosticItem(
                severity="info",
                code="BRANCH_BEHIND_UPSTREAM",
                target=br.name,
                message=f"Branch '{br.name}' is behind '{br.upstream}' by {br.upstream_behind} commit(s) (ahead {br.upstream_ahead}).",
                suggested_command=f"{prefix}pull --ff-only" if br.upstream_ahead == 0 else f"{prefix}pull --rebase",
            ))

    if stashes:
        items.append(DiagnosticItem(
            severity="info",
            code="STASHES_PRESENT",
            target="repo",
            message=f"Repository has {len(stashes)} stashed entry/entries (latest: {stashes[0]['message']}).",
            suggested_command="git stash list",
        ))

    severity_rank = {"error": 0, "warn": 1, "info": 2}
    items.sort(key=lambda d: (severity_rank.get(d.severity, 3), d.code, d.target))
    return items


def shell_quote(s: str) -> str:
    if not s:
        return "''"
    safe_chars = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_./:-@+")
    if all(c in safe_chars for c in s):
        return s
    return "'" + s.replace("'", "'\"'\"'") + "'"


# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------

def format_wt_state_plain(wt: Dict[str, Any]) -> str:
    flags: List[str] = []
    if wt["is_bare"]:
        return "bare"
    if wt["is_prunable"]:
        flags.append("PRUNABLE")
    if wt["active_operation"]:
        flags.append(wt["active_operation"])
    if wt["conflicted"]:
        flags.append(f"!{wt['conflicted']} conflict")
    if wt["is_dirty"]:
        parts = []
        if wt["staged"]:
            parts.append(f"+{wt['staged']}")
        if wt["modified"]:
            parts.append(f"~{wt['modified']}")
        if wt["untracked"]:
            parts.append(f"?{wt['untracked']}")
        if parts:
            flags.append("dirty " + " ".join(parts))
    elif not wt["is_prunable"]:
        flags.append("clean")
    if wt["is_locked"]:
        flags.append("locked")
    return ", ".join(flags)


def format_sync_badge(ahead: int, behind: int, gone: bool = False, prefix: str = "") -> str:
    if gone:
        return "[gone]"
    if ahead == 0 and behind == 0:
        return "=" if not prefix else f"{prefix}="
    parts = []
    if ahead:
        parts.append(f"↑{ahead}")
    if behind:
        parts.append(f"↓{behind}")
    joined = " ".join(parts)
    return f"{prefix}{joined}" if prefix else joined


def escape_md(text: str, max_len: int = 60) -> str:
    clean = text.replace("|", "\\|").replace("\n", " ").strip()
    if len(clean) > max_len:
        clean = clean[: max_len - 1] + "…"
    return clean


# ---------------------------------------------------------------------------
# Render: ASCII / Unicode Tree
# ---------------------------------------------------------------------------

def render_ascii_tree(data: Dict[str, Any], include_graph: bool = False) -> str:
    lines: List[str] = []
    repo_name = data["repo_name"]
    default_br = data["default_branch"] or "none"
    s = data["summary"]

    lines.append(
        f"{repo_name} (default: {default_br} | {s['worktrees_total']} worktree(s), "
        f"{s['branches_local']} local branch(es), {s['branches_remote_only']} remote-only)"
    )

    worktrees = data["worktrees"]
    unassigned_branches = [b for b in data["branches"] if not b["worktree_path"]]
    remote_only = [r for r in data["remote_branches"] if not r["has_local"]]

    sections: List[Tuple[str, List[str]]] = []

    # 1. Worktrees section
    wt_lines: List[str] = []
    for i, wt in enumerate(worktrees):
        is_last = i == len(worktrees) - 1
        conn = "└── " if is_last else "├── "
        role = "[MAIN]" if wt["is_main"] else "[LINKED]"
        here = " ← HERE" if wt["is_current"] else ""
        if wt["is_bare"]:
            ref_str = "(bare)"
        elif wt["is_detached"]:
            ref_str = f"(DETACHED @ {wt['short_head']})"
        else:
            ref_str = f"[{wt['branch'] or 'unborn'}]"

        state = format_wt_state_plain(wt)
        sync_parts = []
        if wt["upstream"] or wt["upstream_gone"]:
            sync_parts.append(f"origin:{format_sync_badge(wt['upstream_ahead'], wt['upstream_behind'], wt['upstream_gone'])}")
        if default_br != "none" and wt["branch"] != default_br and not wt["is_bare"] and not wt["is_unborn"]:
            if wt["default_ahead"] or wt["default_behind"]:
                sync_parts.append(f"vs {default_br}:{format_sync_badge(wt['default_ahead'], wt['default_behind'])}")
        sync_str = f" | {' · '.join(sync_parts)}" if sync_parts else ""
        wt_lines.append(f"{conn}{role} {wt['display_path']}  {ref_str}  ({state}{sync_str}){here}")
    sections.append(("Worktrees", wt_lines))

    # 2. Local branches without worktree
    if unassigned_branches:
        br_lines: List[str] = []
        for i, br in enumerate(unassigned_branches):
            is_last = i == len(unassigned_branches) - 1
            conn = "└── " if is_last else "├── "
            tags = []
            if br["is_default"]:
                tags.append("default")
            if br["is_merged"]:
                tags.append("merged")
            if br["upstream_gone"]:
                tags.append("upstream:gone")
            elif br["upstream"]:
                tags.append(f"origin:{format_sync_badge(br['upstream_ahead'], br['upstream_behind'])}")
            if default_br != "none" and not br["is_default"] and (br["default_ahead"] or br["default_behind"]):
                tags.append(f"vs {default_br}:{format_sync_badge(br['default_ahead'], br['default_behind'])}")
            tag_str = f" ({', '.join(tags)})" if tags else ""
            br_lines.append(f"{conn}{br['name']} @ {br['short_head']}{tag_str} — {br['commit_date']}")
        sections.append(("Local Branches (not checked out)", br_lines))

    # 3. Remote-only branches (capped to 10 in tree view)
    if remote_only:
        rem_lines: List[str] = []
        display_rem = remote_only[:10]
        for i, rb in enumerate(display_rem):
            is_last = (i == len(display_rem) - 1) and (len(remote_only) <= 10)
            conn = "└── " if is_last else "├── "
            rem_lines.append(f"{conn}{rb['name']} @ {rb['short_head']} — {rb['commit_date']}")
        if len(remote_only) > 10:
            rem_lines.append(f"└── … +{len(remote_only) - 10} more remote-only branch(es)")
        sections.append(("Remote-Only Branches", rem_lines))

    for s_idx, (title, items) in enumerate(sections):
        sec_last = s_idx == len(sections) - 1
        sec_conn = "└── " if sec_last else "├── "
        child_prefix = "    " if sec_last else "│   "
        lines.append(f"{sec_conn}{title}")
        for item in items:
            lines.append(f"{child_prefix}{item}")

    if include_graph and data.get("commit_graph"):
        lines.append("")
        lines.append("Recent Commit Graph:")
        for gl in data["commit_graph"]:
            lines.append(f"  {gl}")

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Render: Markdown Report (Tables + ASCII Tree + Diagnostics)
# ---------------------------------------------------------------------------

def render_markdown(data: Dict[str, Any], include_graph: bool = False) -> str:
    s = data["summary"]
    default_br = data["default_branch"] or "—"
    out: List[str] = []

    out.append(f"# Git Worktree & Branch Map — `{data['repo_name']}`")
    out.append("")
    out.append(
        f"- **Repository root:** `{data['repo_root_display']}` | **Default branch:** `{default_br}`"
        + (" | **Submodule:** yes" if data["is_submodule"] else "")
    )
    out.append(
        f"- **Summary:** {s['worktrees_total']} worktree(s) ({s['worktrees_dirty']} dirty, "
        f"{s['worktrees_detached']} detached, {s['worktrees_prunable']} prunable, {s['worktrees_locked']} locked) · "
        f"{s['branches_local']} local branch(es) ({s['branches_merged']} merged) · "
        f"{s['branches_remote_only']} remote-only · {s['stashes']} stash(es) · "
        f"{s['diagnostics_total']} diagnostic(s)"
    )
    out.append("")

    # ASCII / Unicode Tree
    out.append("## Topology Tree")
    out.append("")
    out.append("```text")
    out.append(render_ascii_tree(data, include_graph=include_graph))
    out.append("```")
    out.append("")

    # Worktrees table
    out.append("## Worktrees")
    out.append("")
    out.append("| Role | Path | Branch / HEAD | Status | Upstream | vs Default | Last Commit |")
    out.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
    for wt in data["worktrees"]:
        role = "**MAIN**" if wt["is_main"] else "LINKED"
        if wt["is_current"]:
            role += " *(here)*"
        path_col = f"`{wt['display_path']}`"
        if wt["is_bare"]:
            ref_col = "*(bare)*"
        elif wt["is_detached"]:
            ref_col = f"**DETACHED** `{wt['short_head']}`"
        else:
            ref_col = f"`{wt['branch'] or '(unborn)'}`"
        status_col = format_wt_state_plain(wt)
        if wt["upstream"] or wt["upstream_gone"]:
            up_col = f"`{wt['upstream']}` {format_sync_badge(wt['upstream_ahead'], wt['upstream_behind'], wt['upstream_gone'])}"
        else:
            up_col = "—"
        if default_br != "—" and wt["branch"] != default_br and not wt["is_bare"] and not wt["is_unborn"]:
            def_col = format_sync_badge(wt["default_ahead"], wt["default_behind"])
        else:
            def_col = "base" if wt["branch"] == default_br else "—"
        commit_col = f"`{wt['short_head']}` {escape_md(wt['commit_subject'], 44)} ({wt['commit_date']})" if wt["commit_subject"] else f"`{wt['short_head']}`"
        out.append(f"| {role} | {path_col} | {ref_col} | {status_col} | {up_col} | {def_col} | {commit_col} |")
    out.append("")

    # Local Branches table
    out.append("## Local Branches")
    out.append("")
    if data["branches"]:
        out.append("| Branch | Worktree | HEAD | Upstream | vs Default | Merged | Updated | Subject |")
        out.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
        for br in data["branches"]:
            bname = f"`{br['name']}`"
            if br["is_default"]:
                bname += " *(default)*"
            if br["is_current"]:
                bname += " ★"
            wt_col = f"`{br['worktree_display']}`" if br["worktree_display"] else "—"
            if br["upstream"] or br["upstream_gone"]:
                up_col = f"`{br['upstream']}` {format_sync_badge(br['upstream_ahead'], br['upstream_behind'], br['upstream_gone'])}"
            else:
                up_col = "—"
            def_col = "base" if br["is_default"] else format_sync_badge(br["default_ahead"], br["default_behind"])
            merged_col = "yes" if br["is_merged"] else ("—" if br["is_default"] else "no")
            out.append(
                f"| {bname} | {wt_col} | `{br['short_head']}` | {up_col} | {def_col} | "
                f"{merged_col} | {br['commit_date']} | {escape_md(br['commit_subject'], 46)} |"
            )
    else:
        out.append("_No local branches with commits yet._")
    out.append("")

    # Remote-only branches table (if any)
    remote_only = [r for r in data["remote_branches"] if not r["has_local"]]
    if remote_only:
        out.append(f"## Remote-Only Branches ({len(remote_only)})")
        out.append("")
        out.append("| Remote Branch | HEAD | Updated | Subject |")
        out.append("| :--- | :--- | :--- | :--- |")
        for rb in remote_only[:20]:
            out.append(f"| `{rb['name']}` | `{rb['short_head']}` | {rb['commit_date']} | {escape_md(rb['commit_subject'], 52)} |")
        if len(remote_only) > 20:
            out.append(f"\n_…and {len(remote_only) - 20} more remote-only branches._")
        out.append("")

    # Diagnostics & Safe Suggested Commands
    out.append("## Diagnostics & Suggested Commands (Read-Only)")
    out.append("")
    if data["diagnostics"]:
        sev_icon = {"error": "🔴 ERROR", "warn": "🟡 WARN", "info": "🔵 INFO"}
        out.append("| Severity | Target | Finding | Suggested Command (not executed) |")
        out.append("| :--- | :--- | :--- | :--- |")
        for d in data["diagnostics"]:
            cmd_col = f"`{d['suggested_command']}`" if d["suggested_command"] else "—"
            out.append(
                f"| {sev_icon.get(d['severity'], d['severity'])} | `{d['target']}` | "
                f"{escape_md(d['message'], 120)} | {cmd_col} |"
            )
    else:
        out.append("All worktrees and branches look clean — no warnings or cleanup actions needed.")
    out.append("")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Render: Rich ANSI Terminal Card (universal terminal fallback)
# ---------------------------------------------------------------------------

def render_ansi_card(data: Dict[str, Any], use_color: bool = True, include_graph: bool = False) -> str:
    def c(code: str, text: str) -> str:
        return f"\033[{code}m{text}\033[0m" if use_color else text

    BOLD = "1"
    DIM = "2"
    CYAN = "36"
    GREEN = "32"
    YELLOW = "33"
    RED = "31"
    MAGENTA = "35"
    BLUE = "34"

    s = data["summary"]
    default_br = data["default_branch"] or "none"
    width = 84
    top = "╭" + "─" * (width - 2) + "╮"
    mid = "├" + "─" * (width - 2) + "┤"
    bot = "╰" + "─" * (width - 2) + "╯"

    lines: List[str] = []
    lines.append(c(CYAN, top))
    header = f"  GIT WORKTREE & BRANCH MAP  ·  {data['repo_name']}  (default: {default_br})"
    lines.append(c(CYAN, "│") + c(BOLD, header[: width - 2].ljust(width - 2)) + c(CYAN, "│"))
    stats = (
        f"  Worktrees: {s['worktrees_total']} (dirty:{s['worktrees_dirty']} detached:{s['worktrees_detached']} "
        f"prunable:{s['worktrees_prunable']})  ·  Branches: {s['branches_local']} local / {s['branches_remote_only']} remote-only"
    )
    lines.append(c(CYAN, "│") + c(DIM, stats[: width - 2].ljust(width - 2)) + c(CYAN, "│"))
    lines.append(c(CYAN, bot))
    lines.append("")

    # Colored worktree tree
    lines.append(c(BOLD, "WORKTREES"))
    for i, wt in enumerate(data["worktrees"]):
        conn = "└── " if i == len(data["worktrees"]) - 1 else "├── "
        role = c(CYAN, "[MAIN]") if wt["is_main"] else c(BLUE, "[LINK]")
        here = c(GREEN, " ◀ HERE") if wt["is_current"] else ""
        if wt["is_bare"]:
            ref = c(DIM, "(bare)")
        elif wt["is_detached"]:
            ref = c(MAGENTA, f"DETACHED@{wt['short_head']}")
        else:
            ref = c(BOLD, wt["branch"] or "(unborn)")

        state_txt = format_wt_state_plain(wt)
        if wt["conflicted"] or wt["active_operation"] or wt["is_prunable"]:
            state = c(RED, f"[{state_txt}]")
        elif wt["is_dirty"]:
            state = c(YELLOW, f"[{state_txt}]")
        else:
            state = c(GREEN, f"[{state_txt}]")

        lines.append(f"{conn}{role} {wt['display_path']}  {ref}  {state}{here}")
        if wt["commit_subject"]:
            pad = "    " if i == len(data["worktrees"]) - 1 else "│   "
            lines.append(c(DIM, f"{pad}└ {wt['short_head']} · {wt['commit_date']} · {wt['commit_subject'][:62]}"))

    unassigned = [b for b in data["branches"] if not b["worktree_path"]]
    if unassigned:
        lines.append("")
        lines.append(c(BOLD, "UNASSIGNED LOCAL BRANCHES"))
        for i, br in enumerate(unassigned):
            conn = "└── " if i == len(unassigned) - 1 else "├── "
            badges = []
            if br["is_merged"]:
                badges.append(c(GREEN, "merged"))
            if br["upstream_gone"]:
                badges.append(c(YELLOW, "upstream:gone"))
            elif br["upstream"]:
                badges.append(c(CYAN, format_sync_badge(br["upstream_ahead"], br["upstream_behind"])))
            if default_br != "none" and not br["is_default"] and (br["default_ahead"] or br["default_behind"]):
                badges.append(c(DIM, f"vs {default_br}:{format_sync_badge(br['default_ahead'], br['default_behind'])}"))
            bstr = f"  ({' · '.join(badges)})" if badges else ""
            lines.append(f"{conn}{br['name']} {c(DIM, br['short_head'])}{bstr}  {c(DIM, br['commit_date'])}")

    if data["diagnostics"]:
        lines.append("")
        lines.append(c(BOLD, "DIAGNOSTICS (READ-ONLY SUGGESTIONS)"))
        for d in data["diagnostics"]:
            col = RED if d["severity"] == "error" else (YELLOW if d["severity"] == "warn" else CYAN)
            tag = c(col, f"[{d['severity'].upper()}]")
            lines.append(f"  {tag} {d['message']}")
            if d["suggested_command"]:
                lines.append(c(DIM, f"         → {d['suggested_command']}"))

    if include_graph and data.get("commit_graph"):
        lines.append("")
        lines.append(c(BOLD, "COMMIT GRAPH"))
        for gl in data["commit_graph"]:
            lines.append("  " + gl)

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Render: Self-Contained Dark-Mode SVG Diagram
# ---------------------------------------------------------------------------

def svg_esc(s: str) -> str:
    return html.escape(str(s), quote=True)


def trunc(s: str, n: int) -> str:
    return s if len(s) <= n else s[: n - 1] + "…"


def render_svg(data: Dict[str, Any]) -> str:
    W = 980
    pad_x = 28
    y = 24
    s = data["summary"]
    default_br = data["default_branch"] or "none"

    elems: List[str] = []

    # Header card
    header_h = 84
    elems.append(
        f'<rect x="{pad_x}" y="{y}" width="{W - 2*pad_x}" height="{header_h}" rx="12" '
        f'fill="#161b22" stroke="#30363d" stroke-width="1.2"/>'
    )
    elems.append(
        f'<text x="{pad_x + 20}" y="{y + 32}" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" '
        f'font-size="20" font-weight="700" fill="#f0f6fc">{svg_esc(data["repo_name"])}</text>'
    )
    elems.append(
        f'<text x="{pad_x + 20}" y="{y + 56}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" '
        f'font-size="12" fill="#8b949e">{svg_esc(trunc(data["repo_root_display"], 68))}  ·  default: {svg_esc(default_br)}</text>'
    )

    # Metric pills on top-right
    pills = [
        (f"{s['worktrees_total']} worktrees", "#1f6feb", "#dbeafe"),
        (f"{s['branches_local']} local", "#238636", "#dcfce7"),
        (f"{s['worktrees_dirty']} dirty", "#9e6a03" if s["worktrees_dirty"] else "#30363d", "#fef3c7" if s["worktrees_dirty"] else "#8b949e"),
        (f"{s['diagnostics_total']} diag", "#da3633" if s["diagnostics_errors"] else ("#9e6a03" if s["diagnostics_warnings"] else "#30363d"), "#f0f6fc"),
    ]
    px = W - pad_x - 16
    for label, bg, fg in reversed(pills):
        pw = max(78, len(label) * 7.6 + 20)
        px -= pw
        elems.append(f'<rect x="{px:.1f}" y="{y + 24}" width="{pw:.1f}" height="28" rx="14" fill="{bg}"/>')
        elems.append(
            f'<text x="{px + pw/2:.1f}" y="{y + 42}" text-anchor="middle" '
            f'font-family="ui-sans-serif, system-ui, sans-serif" font-size="12" font-weight="600" fill="{fg}">{svg_esc(label)}</text>'
        )
        px -= 8

    y += header_h + 24

    # Section: Worktree Topology
    elems.append(
        f'<text x="{pad_x}" y="{y}" font-family="ui-sans-serif, system-ui, sans-serif" '
        f'font-size="13" font-weight="700" letter-spacing="0.06em" fill="#8b949e">WORKTREE TOPOLOGY</text>'
    )
    y += 14

    wt_card_h = 74
    wt_gap = 12
    main_center_x = pad_x + 22
    main_bottom_y = y + wt_card_h

    for idx, wt in enumerate(data["worktrees"]):
        is_main = wt["is_main"]
        card_x = pad_x if is_main else pad_x + 48
        card_w = W - pad_x - card_x

        # Connector curve from main worktree to linked worktrees
        if not is_main:
            target_y = y + wt_card_h / 2
            elems.append(
                f'<path d="M {main_center_x} {main_bottom_y} L {main_center_x} {target_y - 10:.1f} '
                f'Q {main_center_x} {target_y:.1f} {main_center_x + 10} {target_y:.1f} L {card_x} {target_y:.1f}" '
                f'fill="none" stroke="#30363d" stroke-width="1.8"/>'
            )
            elems.append(f'<circle cx="{card_x}" cy="{target_y:.1f}" r="3.5" fill="#58a6ff"/>')

        # Status accent color
        if wt["conflicted"] or wt["active_operation"] or wt["is_prunable"]:
            accent = "#f85149"
        elif wt["is_detached"]:
            accent = "#bc8cff"
        elif wt["is_dirty"]:
            accent = "#d29922"
        elif wt["is_locked"]:
            accent = "#58a6ff"
        else:
            accent = "#3fb950"

        stroke = "#58a6ff" if wt["is_current"] else "#30363d"
        stroke_w = "1.8" if wt["is_current"] else "1.1"
        elems.append(
            f'<rect x="{card_x}" y="{y}" width="{card_w}" height="{wt_card_h}" rx="10" '
            f'fill="#161b22" stroke="{stroke}" stroke-width="{stroke_w}"/>'
        )
        elems.append(f'<rect x="{card_x}" y="{y}" width="5" height="{wt_card_h}" rx="3" fill="{accent}"/>')

        # Row 1: role badge + branch + path
        role_txt = "MAIN" if is_main else "LINKED"
        role_bg = "#1f6feb" if is_main else "#21262d"
        role_fg = "#ffffff" if is_main else "#c9d1d9"
        elems.append(f'<rect x="{card_x + 16}" y="{y + 12}" width="54" height="20" rx="5" fill="{role_bg}"/>')
        elems.append(
            f'<text x="{card_x + 43}" y="{y + 26}" text-anchor="middle" '
            f'font-family="ui-monospace, Menlo, monospace" font-size="10.5" font-weight="700" fill="{role_fg}">{role_txt}</text>'
        )

        ref_x = card_x + 78
        if wt["is_bare"]:
            ref_label = "(bare)"
        elif wt["is_detached"]:
            ref_label = f"DETACHED @ {wt['short_head']}"
        else:
            ref_label = wt["branch"] or "(unborn)"

        elems.append(
            f'<text x="{ref_x}" y="{y + 27}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" '
            f'font-size="14" font-weight="700" fill="#f0f6fc">{svg_esc(trunc(ref_label, 34))}</text>'
        )

        if wt["is_current"]:
            here_x = ref_x + min(len(ref_label), 34) * 8.6 + 14
            elems.append(f'<rect x="{here_x:.1f}" y="{y + 13}" width="50" height="19" rx="9" fill="#238636"/>')
            elems.append(
                f'<text x="{here_x + 25:.1f}" y="{y + 26}" text-anchor="middle" '
                f'font-family="ui-sans-serif, system-ui, sans-serif" font-size="10" font-weight="700" fill="#ffffff">HERE</text>'
            )

        # Right side status pill
        state_str = trunc(format_wt_state_plain(wt), 30)
        st_w = max(72, len(state_str) * 7.0 + 18)
        st_x = card_x + card_w - st_w - 14
        elems.append(f'<rect x="{st_x:.1f}" y="{y + 12}" width="{st_w:.1f}" height="22" rx="11" fill="#21262d" stroke="{accent}" stroke-width="1"/>')
        elems.append(
            f'<text x="{st_x + st_w/2:.1f}" y="{y + 27}" text-anchor="middle" '
            f'font-family="ui-monospace, Menlo, monospace" font-size="11" font-weight="600" fill="{accent}">{svg_esc(state_str)}</text>'
        )

        # Row 2: path + commit + sync
        meta_left = f"{trunc(wt['display_path'], 44)}"
        if wt["commit_subject"]:
            meta_left += f"   ·   {wt['short_head']} {trunc(wt['commit_subject'], 38)} ({wt['commit_date']})"
        elems.append(
            f'<text x="{card_x + 16}" y="{y + 54}" font-family="ui-monospace, Menlo, monospace" '
            f'font-size="11.5" fill="#8b949e">{svg_esc(meta_left)}</text>'
        )

        sync_bits = []
        if wt["upstream"] or wt["upstream_gone"]:
            sync_bits.append(f"up:{format_sync_badge(wt['upstream_ahead'], wt['upstream_behind'], wt['upstream_gone'])}")
        if default_br != "none" and wt["branch"] != default_br and (wt["default_ahead"] or wt["default_behind"]):
            sync_bits.append(f"{default_br}:{format_sync_badge(wt['default_ahead'], wt['default_behind'])}")
        if sync_bits:
            sync_txt = " · ".join(sync_bits)
            elems.append(
                f'<text x="{card_x + card_w - 14}" y="{y + 54}" text-anchor="end" '
                f'font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#58a6ff">{svg_esc(sync_txt)}</text>'
            )

        y += wt_card_h + wt_gap

    # Section: Unassigned Local Branches
    unassigned = [b for b in data["branches"] if not b["worktree_path"]]
    if unassigned:
        y += 12
        elems.append(
            f'<text x="{pad_x}" y="{y}" font-family="ui-sans-serif, system-ui, sans-serif" '
            f'font-size="13" font-weight="700" letter-spacing="0.06em" fill="#8b949e">LOCAL BRANCHES (NO WORKTREE) — {len(unassigned)}</text>'
        )
        y += 12
        row_h = 34
        shown = unassigned[:14]
        box_h = len(shown) * row_h + (28 if len(unassigned) > 14 else 8)
        elems.append(
            f'<rect x="{pad_x}" y="{y}" width="{W - 2*pad_x}" height="{box_h}" rx="10" '
            f'fill="#161b22" stroke="#30363d" stroke-width="1"/>'
        )
        ry = y + 24
        for idx, br in enumerate(shown):
            if idx > 0:
                elems.append(f'<line x1="{pad_x + 12}" y1="{ry - 20}" x2="{W - pad_x - 12}" y2="{ry - 20}" stroke="#21262d" stroke-width="1"/>')
            elems.append(
                f'<text x="{pad_x + 16}" y="{ry}" font-family="ui-monospace, Menlo, monospace" '
                f'font-size="12.5" font-weight="600" fill="#e6edf3">{svg_esc(trunc(br["name"], 30))}</text>'
            )
            elems.append(
                f'<text x="{pad_x + 280}" y="{ry}" font-family="ui-monospace, Menlo, monospace" '
                f'font-size="11.5" fill="#79c0ff">{svg_esc(br["short_head"])}</text>'
            )
            tags = []
            if br["is_merged"]:
                tags.append("MERGED")
            if br["upstream_gone"]:
                tags.append("[gone]")
            elif br["upstream"]:
                tags.append(format_sync_badge(br["upstream_ahead"], br["upstream_behind"]))
            if default_br != "none" and not br["is_default"] and (br["default_ahead"] or br["default_behind"]):
                tags.append(f"vs {default_br} {format_sync_badge(br['default_ahead'], br['default_behind'])}")
            tag_color = "#3fb950" if br["is_merged"] else ("#d29922" if br["upstream_gone"] else "#8b949e")
            elems.append(
                f'<text x="{pad_x + 360}" y="{ry}" font-family="ui-monospace, Menlo, monospace" '
                f'font-size="11.5" fill="{tag_color}">{svg_esc(" · ".join(tags) or "—")}</text>'
            )
            elems.append(
                f'<text x="{W - pad_x - 16}" y="{ry}" text-anchor="end" font-family="ui-sans-serif, system-ui, sans-serif" '
                f'font-size="11.5" fill="#8b949e">{svg_esc(trunc(br["commit_subject"], 36))} · {svg_esc(br["commit_date"])}</text>'
            )
            ry += row_h
        if len(unassigned) > 14:
            elems.append(
                f'<text x="{pad_x + 16}" y="{ry - 4}" font-family="ui-sans-serif, system-ui, sans-serif" '
                f'font-size="11.5" fill="#8b949e">… +{len(unassigned) - 14} more local branches</text>'
            )
        y += box_h + 16

    # Section: Diagnostics
    if data["diagnostics"]:
        y += 8
        elems.append(
            f'<text x="{pad_x}" y="{y}" font-family="ui-sans-serif, system-ui, sans-serif" '
            f'font-size="13" font-weight="700" letter-spacing="0.06em" fill="#8b949e">DIAGNOSTICS &amp; SAFE SUGGESTIONS ({len(data["diagnostics"])})</text>'
        )
        y += 12
        sev_colors = {"error": ("#f85149", "#2c1619"), "warn": ("#d29922", "#2b2111"), "info": ("#58a6ff", "#132030")}
        for d in data["diagnostics"][:8]:
            fg, bg = sev_colors.get(d["severity"], ("#8b949e", "#161b22"))
            dh = 48 if d["suggested_command"] else 32
            elems.append(
                f'<rect x="{pad_x}" y="{y}" width="{W - 2*pad_x}" height="{dh}" rx="8" '
                f'fill="{bg}" stroke="{fg}" stroke-opacity="0.45" stroke-width="1"/>'
            )
            elems.append(
                f'<text x="{pad_x + 14}" y="{y + 20}" font-family="ui-sans-serif, system-ui, sans-serif" '
                f'font-size="12" font-weight="600" fill="{fg}">[{svg_esc(d["severity"].upper())}] '
                f'<tspan fill="#e6edf3" font-weight="500">{svg_esc(trunc(d["message"], 98))}</tspan></text>'
            )
            if d["suggested_command"]:
                elems.append(
                    f'<text x="{pad_x + 14}" y="{y + 38}" font-family="ui-monospace, Menlo, monospace" '
                    f'font-size="11" fill="#8b949e">$ {svg_esc(trunc(d["suggested_command"], 108))}</text>'
                )
            y += dh + 8

    # Footer
    y += 12
    elems.append(
        f'<text x="{W - pad_x}" y="{y}" text-anchor="end" font-family="ui-sans-serif, system-ui, sans-serif" '
        f'font-size="10.5" fill="#484f58">git-worktree-map · read-only snapshot · {svg_esc(data["generated_at"])}</text>'
    )
    total_h = y + 20

    svg_parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {total_h}" width="{W}" height="{total_h}">',
        f'<rect width="100%" height="100%" fill="#0d1117"/>',
        *elems,
        "</svg>",
    ]
    return "\n".join(svg_parts)


# ---------------------------------------------------------------------------
# Render: Self-Contained Interactive HTML Dashboard (with embedded SVG)
# ---------------------------------------------------------------------------

def render_html(data: Dict[str, Any], include_graph: bool = False) -> str:
    svg_markup = render_svg(data)
    ascii_tree = render_ascii_tree(data, include_graph=include_graph)
    # Prevent </script> injection inside embedded JSON
    safe_json = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    safe_ascii = html.escape(ascii_tree)
    title = html.escape(f"Git Worktree & Branch Map — {data['repo_name']}")

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>{title}</title>
<style>
  :root {{
    --bg: #0d1117;
    --surface: #161b22;
    --surface-2: #1c2128;
    --border: #30363d;
    --text: #e6edf3;
    --muted: #8b949e;
    --blue: #58a6ff;
    --green: #3fb950;
    --yellow: #d29922;
    --red: #f85149;
    --purple: #bc8cff;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    padding: 24px;
    background: var(--bg);
    color: var(--text);
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    line-height: 1.5;
  }}
  .container {{ max-width: 1120px; margin: 0 auto; }}
  header {{
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 12px; margin-bottom: 18px; padding-bottom: 14px; border-bottom: 1px solid var(--border);
  }}
  h1 {{ margin: 0; font-size: 1.35rem; font-weight: 700; display: flex; align-items: center; gap: 10px; }}
  .subtitle {{ color: var(--muted); font-size: 0.85rem; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }}
  .tabs {{ display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }}
  .tab {{
    background: var(--surface); color: var(--muted); border: 1px solid var(--border);
    border-radius: 8px; padding: 7px 14px; cursor: pointer; font-size: 0.85rem; font-weight: 600;
  }}
  .tab.active {{ background: #1f6feb; color: #fff; border-color: #388bfd; }}
  .toolbar {{
    display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
    margin-bottom: 14px;
  }}
  .search {{
    background: var(--surface); border: 1px solid var(--border); color: var(--text);
    border-radius: 8px; padding: 7px 12px; width: 280px; font-size: 0.85rem;
  }}
  .btn {{
    background: var(--surface-2); color: var(--text); border: 1px solid var(--border);
    border-radius: 7px; padding: 6px 12px; cursor: pointer; font-size: 0.8rem; font-weight: 600;
  }}
  .btn:hover {{ border-color: var(--blue); color: var(--blue); }}
  .panel {{ display: none; }}
  .panel.active {{ display: block; }}
  .card {{
    background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
    padding: 16px; margin-bottom: 16px; overflow-x: auto;
  }}
  .svg-wrap svg {{ width: 100%; height: auto; display: block; border-radius: 8px; }}
  pre.ascii {{
    margin: 0; padding: 14px; background: #0b0f14; border: 1px solid var(--border);
    border-radius: 8px; overflow-x: auto; font-size: 0.82rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #c9d1d9;
  }}
  table {{ width: 100%; border-collapse: collapse; font-size: 0.84rem; }}
  th, td {{ text-align: left; padding: 9px 10px; border-bottom: 1px solid #21262d; vertical-align: top; }}
  th {{ color: var(--muted); font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.05em; }}
  code {{
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.82em;
    background: #21262d; padding: 2px 6px; border-radius: 5px;
  }}
  .pill {{
    display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.73rem;
    font-weight: 600; border: 1px solid transparent; white-space: nowrap;
  }}
  .pill.clean {{ color: var(--green); border-color: rgba(63,185,80,0.4); background: rgba(63,185,80,0.1); }}
  .pill.dirty {{ color: var(--yellow); border-color: rgba(210,153,34,0.45); background: rgba(210,153,34,0.12); }}
  .pill.error {{ color: var(--red); border-color: rgba(248,81,73,0.5); background: rgba(248,81,73,0.12); }}
  .pill.detached {{ color: var(--purple); border-color: rgba(188,140,255,0.45); background: rgba(188,140,255,0.12); }}
  .pill.info {{ color: var(--blue); border-color: rgba(88,166,255,0.4); background: rgba(88,166,255,0.1); }}
  .diag-item {{
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 10px; padding: 11px 14px; border-radius: 9px; border: 1px solid var(--border);
    background: var(--surface-2); margin-bottom: 8px;
  }}
  .diag-cmd {{
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px;
  }}
  .filter-chips {{ display: flex; gap: 6px; flex-wrap: wrap; }}
  .chip {{
    background: var(--surface); border: 1px solid var(--border); color: var(--muted);
    border-radius: 999px; padding: 4px 11px; font-size: 0.78rem; cursor: pointer;
  }}
  .chip.active {{ color: #fff; border-color: var(--blue); background: rgba(88,166,255,0.16); }}
  .empty {{ color: var(--muted); font-style: italic; padding: 12px 0; }}
</style>
</head>
<body>
<div class="container">
  <header>
    <div>
      <h1>Git Worktree &amp; Branch Map <span class="pill info">{html.escape(data['repo_name'])}</span></h1>
      <div class="subtitle">{html.escape(data['repo_root_display'])} · default: {html.escape(str(data['default_branch'] or 'none'))} · read-only snapshot ({html.escape(data['generated_at'])})</div>
    </div>
    <div>
      <button class="btn" onclick="downloadSvg()">Download SVG</button>
      <button class="btn" onclick="copyAscii()">Copy ASCII Tree</button>
    </div>
  </header>

  <div class="tabs">
    <button class="tab active" data-tab="svg">Visual SVG Diagram</button>
    <button class="tab" data-tab="tables">Worktrees &amp; Branches</button>
    <button class="tab" data-tab="diagnostics">Diagnostics ({data['summary']['diagnostics_total']})</button>
    <button class="tab" data-tab="ascii">ASCII Tree</button>
  </div>

  <section id="panel-svg" class="panel active">
    <div class="card svg-wrap" id="svg-container">
      {svg_markup}
    </div>
  </section>

  <section id="panel-tables" class="panel">
    <div class="toolbar">
      <input class="search" id="search-input" type="search" placeholder="Filter branches, paths, commits..." oninput="renderTables()" />
      <div class="filter-chips">
        <button class="chip active" data-filter="all" onclick="setFilter(this, 'all')">All</button>
        <button class="chip" data-filter="dirty" onclick="setFilter(this, 'dirty')">Dirty / Attention</button>
        <button class="chip" data-filter="merged" onclick="setFilter(this, 'merged')">Merged</button>
        <button class="chip" data-filter="remote" onclick="setFilter(this, 'remote')">Remote-Only</button>
      </div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">Worktrees</h3>
      <div id="wt-table"></div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">Local Branches</h3>
      <div id="br-table"></div>
    </div>
    <div class="card" id="rem-card" style="display:none">
      <h3 style="margin-top:0">Remote-Only Branches</h3>
      <div id="rem-table"></div>
    </div>
  </section>

  <section id="panel-diagnostics" class="panel">
    <div class="card" id="diag-list"></div>
  </section>

  <section id="panel-ascii" class="panel">
    <div class="card">
      <pre class="ascii" id="ascii-pre">{safe_ascii}</pre>
    </div>
  </section>
</div>

<script>
const DATA = {safe_json};
let activeFilter = 'all';

document.querySelectorAll('.tab').forEach(btn => {{
  btn.addEventListener('click', () => {{
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('panel-' + btn.dataset.tab).classList.add('active');
  }});
}});

function esc(s) {{
  return String(s ?? '').replace(/[&<>"']/g, c => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}}[c]));
}}

function syncBadge(a, b, gone) {{
  if (gone) return '<span class="pill dirty">[gone]</span>';
  if (!a && !b) return '=';
  return `${{a ? '↑' + a : ''}} ${{b ? '↓' + b : ''}}`.trim();
}}

function setFilter(el, name) {{
  activeFilter = name;
  document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  renderTables();
}}

function renderTables() {{
  const q = (document.getElementById('search-input').value || '').toLowerCase();
  const match = obj => !q || JSON.stringify(obj).toLowerCase().includes(q);

  const wts = DATA.worktrees.filter(w => {{
    if (!match(w)) return false;
    if (activeFilter === 'dirty') return w.is_dirty || w.is_prunable || w.is_detached || w.conflicted > 0;
    return true;
  }});

  if (!wts.length) {{
    document.getElementById('wt-table').innerHTML = '<div class="empty">No matching worktrees.</div>';
  }} else {{
    document.getElementById('wt-table').innerHTML = `
      <table><thead><tr><th>Role</th><th>Path</th><th>Branch / HEAD</th><th>State</th><th>Sync</th><th>Last Commit</th></tr></thead>
      <tbody>${{wts.map(w => {{
        const role = (w.is_main ? 'MAIN' : 'LINKED') + (w.is_current ? ' ★' : '');
        const ref = w.is_bare ? '(bare)' : (w.is_detached ? '<span class="pill detached">DETACHED ' + esc(w.short_head) + '</span>' : '<code>' + esc(w.branch || '(unborn)') + '</code>');
        let stClass = 'clean', stText = 'clean';
        if (w.conflicted || w.active_operation || w.is_prunable) {{ stClass = 'error'; stText = w.is_prunable ? 'PRUNABLE' : (w.active_operation || 'CONFLICT'); }}
        else if (w.is_dirty) {{ stClass = 'dirty'; stText = `dirty +${{w.staged}} ~${{w.modified}} ?${{w.untracked}}`; }}
        const sync = (w.upstream || w.upstream_gone) ? `${{esc(w.upstream)}} ${{syncBadge(w.upstream_ahead, w.upstream_behind, w.upstream_gone)}}` : '—';
        return `<tr><td><strong>${{role}}</strong></td><td><code>${{esc(w.display_path)}}</code></td><td>${{ref}}</td><td><span class="pill ${{stClass}}">${{esc(stText)}}</span></td><td>${{sync}}</td><td><code>${{esc(w.short_head)}}</code> ${{esc(w.commit_subject)}} <span style="color:var(--muted)">(${{esc(w.commit_date)}})</span></td></tr>`;
      }}).join('')}}</tbody></table>`;
  }}

  const brs = DATA.branches.filter(b => {{
    if (!match(b)) return false;
    if (activeFilter === 'merged') return b.is_merged;
    if (activeFilter === 'dirty') return b.upstream_gone || b.upstream_behind > 0;
    return activeFilter !== 'remote';
  }});

  if (!brs.length) {{
    document.getElementById('br-table').innerHTML = '<div class="empty">No matching local branches.</div>';
  }} else {{
    document.getElementById('br-table').innerHTML = `
      <table><thead><tr><th>Branch</th><th>Worktree</th><th>HEAD</th><th>Upstream</th><th>vs Default</th><th>Merged</th><th>Updated</th></tr></thead>
      <tbody>${{brs.map(b => `
        <tr>
          <td><code>${{esc(b.name)}}</code> ${{b.is_default ? '<span class="pill info">default</span>' : ''}}</td>
          <td>${{b.worktree_display ? '<code>' + esc(b.worktree_display) + '</code>' : '—'}}</td>
          <td><code>${{esc(b.short_head)}}</code></td>
          <td>${{(b.upstream || b.upstream_gone) ? esc(b.upstream) + ' ' + syncBadge(b.upstream_ahead, b.upstream_behind, b.upstream_gone) : '—'}}</td>
          <td>${{b.is_default ? 'base' : syncBadge(b.default_ahead, b.default_behind, false)}}</td>
          <td>${{b.is_merged ? '<span class="pill clean">yes</span>' : '—'}}</td>
          <td style="color:var(--muted)">${{esc(b.commit_date)}}</td>
        </tr>`).join('')}}</tbody></table>`;
  }}

  const remOnly = DATA.remote_branches.filter(r => !r.has_local && match(r));
  const remCard = document.getElementById('rem-card');
  if (remOnly.length && (activeFilter === 'all' || activeFilter === 'remote')) {{
    remCard.style.display = 'block';
    document.getElementById('rem-table').innerHTML = `
      <table><thead><tr><th>Remote Branch</th><th>HEAD</th><th>Updated</th><th>Subject</th></tr></thead>
      <tbody>${{remOnly.map(r => `<tr><td><code>${{esc(r.name)}}</code></td><td><code>${{esc(r.short_head)}}</code></td><td style="color:var(--muted)">${{esc(r.commit_date)}}</td><td>${{esc(r.commit_subject)}}</td></tr>`).join('')}}</tbody></table>`;
  }} else {{
    remCard.style.display = 'none';
  }}
}}

function renderDiagnostics() {{
  const el = document.getElementById('diag-list');
  if (!DATA.diagnostics.length) {{
    el.innerHTML = '<div class="empty">All worktrees and branches look clean — no warnings or cleanup suggestions.</div>';
    return;
  }}
  el.innerHTML = DATA.diagnostics.map((d, idx) => {{
    const cls = d.severity === 'error' ? 'error' : (d.severity === 'warn' ? 'dirty' : 'info');
    return `<div class="diag-item">
      <div style="flex:1">
        <div><span class="pill ${{cls}}">${{esc(d.severity.toUpperCase())}}</span> <strong>${{esc(d.target)}}</strong> — ${{esc(d.message)}}</div>
        ${{d.suggested_command ? `<div class="diag-cmd"><code>${{esc(d.suggested_command)}}</code><button class="btn" onclick="copyText(${{idx}}, this)">Copy</button></div>` : ''}}
      </div>
    </div>`;
  }}).join('');
}}

function copyText(idx, btn) {{
  const cmd = DATA.diagnostics[idx]?.suggested_command || '';
  navigator.clipboard?.writeText(cmd).then(() => {{
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => btn.textContent = orig, 1200);
  }});
}}

function copyAscii() {{
  const text = document.getElementById('ascii-pre').textContent;
  navigator.clipboard?.writeText(text);
}}

function downloadSvg() {{
  const svg = document.querySelector('#svg-container svg').outerHTML;
  const blob = new Blob([svg], {{type: 'image/svg+xml;charset=utf-8'}});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (DATA.repo_name || 'git-topology') + '-worktrees.svg';
  a.click();
  URL.revokeObjectURL(url);
}}

renderTables();
renderDiagnostics();
</script>
</body>
</html>
"""


# ---------------------------------------------------------------------------
# Terminal Inline Image / Visual Preview (Kitty / iTerm2 / Chafa / ANSI)
# ---------------------------------------------------------------------------

def render_svg_to_png_temp(svg_path: str) -> Optional[str]:
    """Best-effort rasterization of SVG to PNG using commonly installed CLI tools."""
    tmp_png = tempfile.NamedTemporaryFile(suffix=".png", delete=False)
    tmp_png.close()
    converters = [
        (["rsvg-convert", "-o", tmp_png.name, svg_path], "rsvg-convert"),
        (["resvg", svg_path, tmp_png.name], "resvg"),
        (["magick", svg_path, tmp_png.name], "magick"),
        (["inkscape", svg_path, "--export-type=png", f"--export-filename={tmp_png.name}"], "inkscape"),
    ]
    for cmd, bin_name in converters:
        if shutil.which(bin_name):
            try:
                proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
                if proc.returncode == 0 and os.path.getsize(tmp_png.name) > 0:
                    return tmp_png.name
            except Exception:
                pass
    try:
        os.unlink(tmp_png.name)
    except OSError:
        pass
    return None


def try_terminal_graphic_preview(svg_path: str) -> Optional[str]:
    """
    Attempt to render the SVG inline in the terminal if supported:
      1. Kitty graphics protocol (`kitten icat`)
      2. iTerm2 / WezTerm inline image protocol (OSC 1337)
      3. `chafa` (Sixel or truecolor Unicode block graphics)
    Returns the renderer name on success, or None to trigger ANSI card fallback.
    """
    term = os.environ.get("TERM", "")
    term_prog = os.environ.get("TERM_PROGRAM", "")
    is_tty = sys.stdout.isatty()

    # 1. Kitty / Ghostty / WezTerm with `kitten icat`
    if is_tty and shutil.which("kitten") and ("kitty" in term.lower() or term_prog in ("ghostty", "WezTerm")):
        png_path = render_svg_to_png_temp(svg_path)
        target = png_path or svg_path
        try:
            proc = subprocess.run(["kitten", "icat", "--align", "left", target], timeout=10)
            if proc.returncode == 0:
                return "kitten-icat"
        finally:
            if png_path and os.path.exists(png_path):
                os.unlink(png_path)

    # 2. iTerm2 / WezTerm inline image (OSC 1337)
    if is_tty and term_prog in ("iTerm.app", "WezTerm"):
        png_path = render_svg_to_png_temp(svg_path)
        if png_path:
            try:
                raw = Path(png_path).read_bytes()
                b64 = base64.b64encode(raw).decode("ascii")
                sys.stdout.write(f"\033]1337;File=inline=1;width=auto;preserveAspectRatio=1:{b64}\a\n")
                sys.stdout.flush()
                return "iterm2-osc1337"
            finally:
                if os.path.exists(png_path):
                    os.unlink(png_path)

    # 3. chafa (works on almost any ANSI terminal, supports SVG or PNG)
    if shutil.which("chafa"):
        png_path = render_svg_to_png_temp(svg_path)
        target = png_path or svg_path
        try:
            proc = subprocess.run(["chafa", "--size=96x34", target], timeout=10)
            if proc.returncode == 0:
                return "chafa"
        finally:
            if png_path and os.path.exists(png_path):
                os.unlink(png_path)

    return None


# ---------------------------------------------------------------------------
# CLI entrypoint
# ---------------------------------------------------------------------------

def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read-only Git branch & worktree topology visualizer and diagnostics tool."
    )
    parser.add_argument("--repo", default=".", help="Path to git repository or worktree (default: current directory)")
    parser.add_argument(
        "--format",
        choices=["markdown", "text", "json", "svg", "html"],
        default="markdown",
        help="Primary stdout format (default: markdown)",
    )
    parser.add_argument("--svg-out", default=None, help="Optional file path to write the SVG topology diagram")
    parser.add_argument("--html-out", default=None, help="Optional file path to write the interactive HTML dashboard")
    parser.add_argument("--json-out", default=None, help="Optional file path to write raw JSON topology data")
    parser.add_argument("--no-remotes", action="store_true", help="Exclude remote-only branches from the report")
    parser.add_argument("--graph", action="store_true", help="Include compact commit graph in ASCII/Markdown/HTML views")
    parser.add_argument("--graph-limit", type=int, default=12, help="Max commits to show when --graph is enabled (default: 12)")
    parser.add_argument(
        "--terminal-preview",
        action="store_true",
        help="Attempt inline terminal graphic preview (Kitty/iTerm2/chafa) with ANSI box-card fallback",
    )
    parser.add_argument(
        "--color",
        choices=["auto", "always", "never"],
        default="auto",
        help="ANSI color mode for --format text / --terminal-preview (default: auto)",
    )

    args = parser.parse_args(argv)

    try:
        data = collect_repo_data(
            repo_path=args.repo,
            include_remotes=not args.no_remotes,
            graph_limit=args.graph_limit if args.graph else 0,
        )
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    # Write requested file outputs
    svg_content: Optional[str] = None
    if args.svg_out or args.format == "svg" or args.terminal_preview:
        svg_content = render_svg(data)

    if args.svg_out and svg_content is not None:
        out_p = Path(args.svg_out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(svg_content, encoding="utf-8")

    if args.html_out:
        out_p = Path(args.html_out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(render_html(data, include_graph=args.graph), encoding="utf-8")

    if args.json_out:
        out_p = Path(args.json_out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    # Terminal inline preview mode
    if args.terminal_preview:
        use_color = (args.color == "always") or (args.color == "auto" and sys.stdout.isatty())
        temp_svg: Optional[str] = None
        svg_target = args.svg_out
        if not svg_target and svg_content is not None:
            tmp = tempfile.NamedTemporaryFile(suffix=".svg", mode="w", encoding="utf-8", delete=False)
            tmp.write(svg_content)
            tmp.close()
            temp_svg = tmp.name
            svg_target = temp_svg
        try:
            renderer = try_terminal_graphic_preview(svg_target) if svg_target else None
            if renderer:
                print(f"[Rendered SVG inline via {renderer}]", file=sys.stderr)
            else:
                print(render_ansi_card(data, use_color=use_color, include_graph=args.graph))
        finally:
            if temp_svg and os.path.exists(temp_svg):
                os.unlink(temp_svg)
        return 0

    # Primary stdout output
    if args.format == "markdown":
        print(render_markdown(data, include_graph=args.graph))
    elif args.format == "text":
        use_color = (args.color == "always") or (args.color == "auto" and sys.stdout.isatty())
        print(render_ansi_card(data, use_color=use_color, include_graph=args.graph))
    elif args.format == "json":
        print(json.dumps(data, indent=2, ensure_ascii=False))
    elif args.format == "svg":
        print(svg_content or render_svg(data))
    elif args.format == "html":
        print(render_html(data, include_graph=args.graph))

    return 0


if __name__ == "__main__":
    sys.exit(main())
