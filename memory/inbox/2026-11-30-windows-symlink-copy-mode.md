---
id: 2026-11-30-windows-symlink-copy-mode
title: Use sync-skills.mjs --copy on Windows hosts without Developer Mode symlink privileges
domain: tooling
status: candidate
source_mission: FALCON-M001-status-console
date: 2026-11-30
evidence_path: scripts/sync-skills.mjs
evidence_command: node scripts/sync-skills.mjs --help
---

# Windows Non-Admin Checkout Fallback (`npm run skills:sync:copy`)

## Rule / Pattern

On Windows environments where `git config core.symlinks` is `false` or Developer Mode is disabled (`EPERM` on `fs.symlinkSync`), run `npm run skills:sync:copy` (`node scripts/sync-skills.mjs --copy`) after checkout to materialize canonical `.agents/skills/*` into active harness folders locally without committing duplicated skill trees.

## Why

POSIX relative symlinks keep Git repository size ~60 MB instead of >800 MB across 23 agent harnesses, but unprivileged Windows shells cannot resolve symlink stubs without `--copy` materialization.

## Verification Evidence

Implemented in `scripts/sync-skills.mjs` (`COPY_MODE` branch) and exercised by `scripts/falcon.test.mjs`. Quarantined in `memory/inbox/` pending Windows runner verification before Curator promotion.
