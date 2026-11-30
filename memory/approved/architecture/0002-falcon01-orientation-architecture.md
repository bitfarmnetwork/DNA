---
id: 0002-falcon01-orientation-architecture
title: Isolate missions, roles, and two-stage memory instead of singleton root Markdown files
domain: architecture
status: approved
source_mission: FALCON-M001-status-console
date: 2026-11-30
approved_by: L4-Human-Principal
evidence_path: scripts/falcon.mjs
evidence_command: node scripts/falcon.mjs status
---

# FALCON-01 Modular Orientation, Mission Isolation & Quarantined Memory

## Rule / Pattern

Keep `AGENTS.md` (`L0`, <120 lines) and `DNA.md` (`L1`) at the repository root, and isolate mutable operational state into:
1. `protocol/roles/<role>.md` for specialist identities (instead of one root `IDENTITY.md`),
2. `missions/<MISSION-ID>/MISSION.md` + `HANDOVER.md` indexed by `missions/REGISTRY.json` (instead of singleton root `MISSION.md` / `HANDOVER.md`), and
3. `memory/inbox/` -> `falcon.mjs harvest:promote` -> `memory/approved/<domain>/` + `memory/INDEX.md` (instead of an unverified monolithic `MEMORY.md`).

## Why

Singleton root `MISSION.md`, `HANDOVER.md`, and `MEMORY.md` files cause guaranteed Git merge conflicts whenever two agents collaborate on parallel branches, burn ~15k tokens in cold-start reads, and allow unvalidated hallucinations to enter permanent institutional memory.

## Verification Evidence

Enforced and tested end-to-end by `scripts/falcon.mjs` and `scripts/falcon.test.mjs`.
