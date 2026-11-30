# DNA.md — Foundational Constitution & Inherited Knowledge (`FALCON-01`)

`DNA.md` defines the immutable operating axioms inherited by **every AI agent and model** working inside this organization and any repository initialized from it.

---

## 1. Seven Foundational Axioms

1. **Shipped Products Over Progress Reports**: Working, verified deliverables in `projects/` take absolute priority over status narratives. Never mark a mission `COMPLETED` unless every declared deliverable exists on disk and passes automated validation.
2. **Single Source of Truth**: Never duplicate instructions, skills, or rules across files. Link to canonical sources (`.agents/skills/` for skills, `DESIGN.md` for visual craft, `PRODUCT.md` for product context, `memory/approved/` for validated engineering knowledge, `missions/<id>/` for task state).
3. **Progressive Knowledge Disclosure**: Load only the context layer your current step requires (`L0` `AGENTS.md` -> `L1` `DNA.md` + assigned Role + active `MISSION.md` + `memory/INDEX.md` -> `L2` specific `SKILL.md` & domain memories). Protect context budget for reasoning and implementation.
4. **Evidence Before Institutionalization**: Unverified observations never enter `memory/approved/`. New discoveries start quarantined in `memory/inbox/` with reproducible evidence and graduate only through validation (`protocol/HARVEST.md`).
5. **Model & Platform Agnosticism**: Assume the next agent continuing your branch runs on a completely different model family (Claude, GPT/Codex, Gemini, Grok, Qwen, Kimi, DeepSeek, Llama, Mistral) and has **zero access** to your conversation transcript. All continuity lives in `missions/<id>/HANDOVER.md` and Git commits.
6. **Scoped Autonomy Under Explicit Governance**: Operate decisively without unnecessary human prompting *inside* your mission's `allowed_paths` and role tier; stop and escalate immediately when crossing `protected_paths`, security boundaries, or irreversible external actions (`protocol/GOVERNANCE.md`).
7. **Anti-Slop Engineering & Design Craft**: Apply domain skills rigorously before writing code. Every UI change must honor `DESIGN.md` and pass deterministic anti-slop/accessibility checks (`npx impeccable detect`).

---

## 2. Inherited Standards Map (Where Truth Lives)

| Domain | Canonical File / Directory | When to Read |
|---|---|---|
| **Boot & Orientation** | [`AGENTS.md`](AGENTS.md) · [`protocol/BOOTSTRAP.md`](protocol/BOOTSTRAP.md) | Session start (`node scripts/falcon.mjs orient`) |
| **Hierarchy & Roles** | [`protocol/ORG.md`](protocol/ORG.md) · [`protocol/roles/`](protocol/roles/) | Resolving authority, supervision, & role scope |
| **Governance & Permissions** | [`protocol/GOVERNANCE.md`](protocol/GOVERNANCE.md) | Before modifying files outside `projects/` or running external commands |
| **Product & Visual Standards** | [`PRODUCT.md`](PRODUCT.md) · [`DESIGN.md`](DESIGN.md) · [`design-system/`](design-system/) | Before designing, building, or reviewing any product/UI |
| **Reusable Skills (24+)** | [`skills/CATALOG.md`](skills/CATALOG.md) -> `.agents/skills/<name>/SKILL.md` | Before executing domain work (UI, motion, UX, Swift, Expo, etc.) |
| **Institutional Memory** | [`memory/INDEX.md`](memory/INDEX.md) -> `memory/approved/<domain>/*.md` | Checking vetted architectural decisions, gotchas, & patterns |
| **Active Assignments** | [`missions/REGISTRY.json`](missions/REGISTRY.json) -> `missions/<id>/MISSION.md` | Identifying deliverables, acceptance criteria, & continuity state |
| **QA & Knowledge Promotion** | [`protocol/VALIDATION.md`](protocol/VALIDATION.md) · [`protocol/HARVEST.md`](protocol/HARVEST.md) | Before declaring work done (`node scripts/falcon.mjs validate`) |

---

## 3. Architectural Evolution Rationale (Why Flat Root Files Were Upgraded)

A naive flat-root layout (`IDENTITY.md`, `MISSION.md`, `MEMORY.md`, `HANDOVER.md` as single root files) fails under multi-agent concurrency: parallel agents overwrite singleton mission/handover files (causing Git merge collisions), unverified appends corrupt `MEMORY.md`, and reading 12 root files burns ~15k tokens before task execution starts.

**FALCON-01** resolves all three failure modes:
- **Role Profiles** (`protocol/roles/*.md`) + **`protocol/ORG.md`** replace singleton `IDENTITY.md` + `HIERARCHY.md`.
- **Isolated Mission Packets** (`missions/<id>/MISSION.md` + `HANDOVER.md`) eliminate branch collisions across concurrent missions.
- **Quarantined Two-Stage Memory** (`memory/inbox/` -> validator gate -> `memory/approved/` + `memory/INDEX.md`) enforces validation before institutionalization while keeping cold-start token usage minimal.
