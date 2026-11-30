# BOOTSTRAP.md — Deterministic Cold-Start Orientation Procedure

Follow this exact 5-step procedure whenever you enter this repository with no prior session context. It works both **with Node CLI tooling** (1 command, `<100ms`) and in **pure file-reading environments** (zero code execution required).

---

## Fast Path (CLI Available — Recommended)

Run from the repository root:

```bash
node scripts/falcon.mjs orient
# Or target a specific mission / role explicitly:
node scripts/falcon.mjs orient --mission <MISSION-ID> --role <role-slug>
```

`falcon.mjs orient` compiles a compact, token-budgeted **Orientation Brief** covering all 10 required dimensions:
1. **Identity & Role** (`protocol/roles/<role>.md`)
2. **Hierarchy & Approval Chain** (`protocol/ORG.md`)
3. **Inherited DNA & Approved Memory Matches** (`DNA.md`, `memory/INDEX.md`)
4. **Recommended Skills & Exact `SKILL.md` Paths** (`.agents/skills/`)
5. **Active Mission Contract & Deliverables** (`missions/<id>/MISSION.md`)
6. **Governance Tier, Allowed Paths & Protected Paths** (`protocol/GOVERNANCE.md`)
7. **Workspace Locations** (`projects/`, `missions/`, `memory/inbox/`)
8. **Validation Commands** (`validation_commands` in `MISSION.md`)
9. **Knowledge Harvesting Target** (`memory/inbox/`)
10. **Latest Continuity Checkpoint** (`missions/<id>/HANDOVER.md`)

---

## Pure-Markdown Fallback (No Shell / Read-Only Boot)

If shell execution is unavailable during orientation, read files in strict progressive order (**stop reading once you have what your task needs**):

1. **Step 1 — Mission & Continuity (`~400 tokens`)**:
   - Read `missions/REGISTRY.json` to locate the active mission (or match the mission named by the operator).
   - Read `missions/<MISSION-ID>/MISSION.md` and `missions/<MISSION-ID>/HANDOVER.md`.
   - *If the human operator gave an ad-hoc prompt with no existing mission folder, treat the operator's prompt as the active mission under `T2 Scoped Builder` governance (or create a mission packet via `node scripts/falcon.mjs mission:new` for multi-session work).*
2. **Step 2 — Identity, Hierarchy & Governance (`~600 tokens`)**:
   - Read `DNA.md`.
   - Read your assigned role profile in `protocol/roles/<assigned_role>.md` (default: `fullstack-builder`, or `ui-design-engineer` for frontend/UI work).
   - Skim `protocol/ORG.md` and `protocol/GOVERNANCE.md` to confirm `allowed_paths`, `protected_paths`, and your supervisor/approver.
3. **Step 3 — Inherited Standards & Institutional Memory (`~500 tokens`)**:
   - Read `memory/INDEX.md` and open **only** the `memory/approved/<domain>/*.md` entries matching your task's domain tags.
   - If the task touches product UI, read `PRODUCT.md` and `DESIGN.md` (plus `design-system/<project>/MASTER.md` if present).
4. **Step 4 — Skill Selection & Progressive Loading (`on demand`)**:
   - Open `skills/<skill-name>/SKILL.md` for each skill listed in `MISSION.md` (or matched via `AGENTS.md` / `skills/CATALOG.md`).
   - Load sub-references (`references/*.md`) or run helper scripts (`scripts/*`) only when `SKILL.md` directs you to.
5. **Step 5 — Execute, Validate, Harvest & Handover**:
   - Build deliverables inside `projects/<project-slug>/`.
   - Run `node scripts/falcon.mjs validate --mission <MISSION-ID>` (see `protocol/VALIDATION.md`).
   - Record any reusable discoveries in `memory/inbox/` (`protocol/HARVEST.md`).
   - Update `missions/<MISSION-ID>/HANDOVER.md` so the next agent can resume with zero chat history.
