---
id: 0001-universal-skill-sharing
title: Store canonical skills in .agents/skills/ and bridge 23 harnesses via relative symlinks
domain: architecture
status: approved
source_mission: BOOTSTRAP-0001
date: 2026-11-30
approved_by: L4-Human-Principal
evidence_path: scripts/sync-skills.mjs
evidence_command: node scripts/verify-dna.mjs
---

# Canonical `.agents/skills/` Store with Zero-Duplication Harness Bridges

## Rule / Pattern

Install and author all shared skills inside `.agents/skills/<skill-name>/SKILL.md` (locked by `skills-lock.json` SHA-256 content hashes and `.gitattributes` LF normalization). Expose them to `skills/<name>/` and all 22+ harness-specific directories (`.claude/skills/`, `.cursor/skills/`, `.gemini/skills/`, `.github/skills/`, `.windsurf/skills/`, `.roo/skills/`, `.grok/skills/`, `.qwen/skills/`, `.minimax/skills/`, `.dsh/skills/`, `.vibe/skills/`, `.opencode/skills/`, `.kiro/skills/`, `.trae/skills/`, `.openhands/skills/`, `.devin/skills/`, `.goose/skills/`, `.continue/skills/`, `.hermes/skills/`, `.agent/skills/`, `.aider-desk/skills/`) using `npm run skills:sync`.

## Why

Rich skills such as `design-taste-frontend` (~40 MB of licensed photography) and `ui-ux-pro-max` (~3.8 MB of local CSV datasets) would bloat the repository past 800 MB if copied into every harness folder. Relative symlinks keep total repo weight ~60 MB while giving every CLI, IDE, and model native discovery.

## Verification Evidence

Verified across 24 skills and 23 harness directories (`522` symlinks, `0` broken links) by `node scripts/verify-dna.mjs`.
