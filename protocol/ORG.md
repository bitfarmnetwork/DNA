# ORG.md — Organizational Hierarchy, Roles & Escalation Chain

This document defines **who assigns work**, **who supervises execution**, **who approves deliverables and institutional memory**, and **which specialist identity an agent assumes**.

---

## 1. Four-Level Organizational Chain

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ L4: HUMAN PRINCIPAL / OPERATOR                                          │
│    Ultimate authority. Sets strategic objectives, approves T3 governance │
│   changes, production merges to `main`, and irreversible actions.       │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ delegates objectives / reviews PRs
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ L3: LEAD ARCHITECT / ORCHESTRATOR (`protocol/roles/architect.md`)       │
│   Decomposes objectives into scoped `missions/<ID>/MISSION.md` packets, │
│   assigns specialist roles & skill packs, resolves cross-project design │
│   decisions, and supervises L2 execution agents.                        │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ assigns MISSION.md & allowed_paths
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ L2: SPECIALIST EXECUTION AGENTS                                         │
│   • `fullstack-builder`  — Application logic, APIs, CLI, data, & tests  │
│   • `ui-design-engineer` — Frontend, design systems, motion, & UX craft │
│   Execute missions inside `projects/`, run local checks, submit harvest │
│   candidates to `memory/inbox/`, and maintain `HANDOVER.md`.            │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ submits deliverables & inbox items
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ L1: VERIFICATION & CURATION GATE                                        │
│   • `qa-validator`       — Runs `falcon.mjs validate`, worst-case UI    │
│                            stress tests, & anti-slop scans; blocks      │
│                            incomplete or report-only submissions.       │
│   • `knowledge-curator`  — Audits `memory/inbox/` evidence and promotes │
│                            verified discoveries to `memory/approved/`.  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Specialist Role Profiles (`protocol/roles/`)

| Role Slug | Profile Path | Default Governance Tier | Core Responsibility |
|---|---|---|---|
| `architect` | `protocol/roles/architect.md` | `T3` (Protocol/Specs) | System architecture, ADRs, mission scoping, cross-agent coordination |
| `fullstack-builder` | `protocol/roles/fullstack-builder.md` | `T2` (Scoped Builder) | End-to-end product engineering, backend/CLI/tooling, automated tests |
| `ui-design-engineer` | `protocol/roles/ui-design-engineer.md` | `T2` (Scoped Builder) | Distinctive UI, design tokens, 60fps motion, responsive & anti-slop craft |
| `qa-validator` | `protocol/roles/qa-validator.md` | `T1` (Audit + Gate) | Deterministic verification, `break-ui` edge cases, accessibility & security audit |
| `knowledge-curator` | `protocol/roles/knowledge-curator.md` | `T3` (Memory/Skills) | Validating `memory/inbox/` evidence, promoting to `memory/approved/`, syncing skills |

> **Single-Agent Session Rule**: When a single AI session runs without separate multi-agent processes, the agent explicitly transitions roles in sequence (**L2 Builder** during implementation -> **L1 QA Validator** when running `falcon.mjs validate` -> **L2 Harvester** filing into `memory/inbox/`), and leaves L4/Curator sign-off gates transparent for the Human Principal or subsequent Curator session. Self-promotion into `memory/approved/` is permitted **only** when backed by a passing automated `evidence_command` verified via `falcon.mjs harvest:promote` or explicit L4 instruction.

---

## 3. Supervision & Escalation Triggers

An L2/L3 agent **must pause and escalate** (via `HANDOVER.md` with `status: BLOCKED` or direct question to L4 Human Principal) when:

1. Completing the mission requires modifying files in `protected_paths` outside its governance tier (`protocol/GOVERNANCE.md`).
2. Two institutional rules (`DNA.md`, `DESIGN.md`, `MISSION.md`) directly contradict each other.
3. External credentials, paid third-party APIs, or destructive production operations are required.
4. A required validation command fails due to an external outage rather than code defects.
