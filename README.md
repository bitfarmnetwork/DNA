# DNA — Universal AI Agent Orientation System (`FALCON-01`)

**DNA** (`MUSK VISION-FALCON01`) is a reusable, model-agnostic, platform-independent **initialization, orientation, skill-sharing, governance, and institutional memory system** for AI coding agents working across projects, repositories, models, and platforms.

Any newly introduced AI agent — whether running Claude, GPT/Codex, Gemini, Grok, Qwen, Kimi, DeepSeek, MiniMax, Mistral, or Llama inside Claude Code, Codex CLI, Cursor, Windsurf, GitHub Copilot, Gemini CLI, Antigravity, Cline, Roo Code, OpenCode, Kiro, Trae, Devin, Goose, Aider, or Arena.ai Agent Mode — automatically discovers its responsibilities, inherits vetted knowledge, loads relevant skills, executes missions, validates real deliverables, and hands off work with **zero reliance on prior conversation history**.

---

## 1. Quickstart (Cold-Start Agent or Human Operator)

```bash
# 1. Generate the 10-point Orientation Brief for the active mission (<100ms)
npm run falcon:orient
# Or inspect a specific mission / role / JSON brief:
node scripts/falcon.mjs orient --mission FALCON-M001-status-console --role ui-design-engineer

# 2. View organization-wide status (skills, roles, missions, approved vs. quarantined memory)
npm run falcon:status

# 3. Run the 5-Gate Acceptance Validator on a mission ("Products Over Reports")
node scripts/falcon.mjs validate --mission FALCON-M001-status-console

# 4. Run full repository, protocol, symlink, and product test suites
npm test

# 5. Bootstrap FALCON-01 into ANY other repository
node scripts/falcon.mjs init /path/to/another-repo --org "My Org" --link-skills
```

---

## 2. Architectural Improvements Over Flat Singleton Markdown Files

| Proposed Flat Concept | Weakness Under Real Multi-Agent Scale | Implemented FALCON-01 Architecture |
|---|---|---|
| `AGENTS.md` + `BOOTSTRAP.md` | 12 root files force ~15,000 tokens of sequential reads before task execution begins. | **3-Tier Progressive Disclosure**: compact `L0` [`AGENTS.md`](AGENTS.md) (<100 lines) + 1-command `falcon.mjs orient` brief + pure-Markdown fallback in [`protocol/BOOTSTRAP.md`](protocol/BOOTSTRAP.md). |
| Singleton `IDENTITY.md` + `HIERARCHY.md` | An organization has multiple specialist roles, not one static agent; parallel branches overwrite a singleton `IDENTITY.md`. | Unified [`protocol/ORG.md`](protocol/ORG.md) (`L4` Human -> `L3` Architect -> `L2` Builders -> `L1` QA/Curator) + 5 role profiles in [`protocol/roles/`](protocol/roles/). |
| Singleton `MISSION.md` + `HANDOVER.md` | Concurrent agents on separate branches suffer guaranteed Git merge collisions overwriting one `MISSION.md` / `HANDOVER.md`. | **Isolated Mission Packets** in `missions/<MISSION-ID>/MISSION.md` + `HANDOVER.md`, indexed by [`missions/REGISTRY.json`](missions/REGISTRY.json). |
| Monolithic `MEMORY.md` | Unverified appends poison future agents with hallucinations, collide in Git, and bloat context windows linearly. | **Two-Stage Quarantined Memory**: agents file candidates in `memory/inbox/`; `falcon.mjs harvest:promote` enforces schema + executable `evidence_command` before moving to `memory/approved/<domain>/` and rebuilding [`memory/INDEX.md`](memory/INDEX.md). |
| Prose-only `GOVERNANCE.md` + `VALIDATION.md` | Models rationalize skipping prose checklists or write status reports without shipping working code. | [`protocol/GOVERNANCE.md`](protocol/GOVERNANCE.md) + [`protocol/VALIDATION.md`](protocol/VALIDATION.md) enforced by `falcon.mjs validate` (checks real files on disk, runs tests, scans secrets/paths, runs `impeccable detect`, verifies `HANDOVER.md`). |
| `SKILL.md` per capability | Duplicating rich skills across 20+ agent harnesses bloats Git past 800 MB. | Single canonical store in `.agents/skills/` (24 skills, SHA-256 locked in [`skills-lock.json`](skills-lock.json)) bridged via 522 relative symlinks across **23 agent harness directories** (`npm run skills:sync`). |

---

## 3. Repository Structure

```text
DNA/
├── AGENTS.md                        # [L0] Universal entry point (auto-loaded across harnesses)
├── DNA.md                           # [L1] 7 Foundational Axioms & Inherited Knowledge Map
├── PRODUCT.md                       # [L1] Shared product context
├── DESIGN.md                        # [L1] Shared visual craft & learned taste rules (/learn-taste)
├── CLAUDE.md / GEMINI.md            # Model-specific shims + harness rules (.cursor, .github, etc.)
├── skills-lock.json                 # SHA-256 content-hashed lockfile for external skills
│
├── protocol/                        # Orientation, Hierarchy, Governance, QA & Harvesting Specs
│   ├── BOOTSTRAP.md                 # CLI + pure-Markdown cold-start procedure
│   ├── ORG.md                       # L4->L1 hierarchy, supervision & escalation triggers
│   ├── GOVERNANCE.md                # T1/T2/T3 permission tiers, allowed_paths & protected_paths
│   ├── VALIDATION.md                # 5 mandatory acceptance gates ("Products Over Reports")
│   ├── HARVEST.md                   # Quarantine-first knowledge promotion workflow
│   └── roles/                       # Specialist agent identities (architect, fullstack-builder,
│                                    # ui-design-engineer, qa-validator, knowledge-curator)
│
├── missions/                        # Isolated, conflict-free mission & handover packets
│   ├── REGISTRY.json                # Active & historical mission queue
│   ├── _template/                   # MISSION.template.md & HANDOVER.template.md
│   ├── FALCON-M001-status-console/  # Demonstrated COMPLETED mission (shipped telemetry UI)
│   └── FALCON-M002-skill-eval-harness/ # Demonstrated IN_PROGRESS mission (ready for pickup)
│
├── memory/                          # Two-stage validated institutional knowledge
│   ├── INDEX.md                     # Auto-generated domain catalog of APPROVED entries only
│   ├── inbox/                       # Quarantined candidate discoveries awaiting validation
│   └── approved/                    # Evidence-verified knowledge (architecture/, ui/, ...)
│
├── .agents/skills/                  # Canonical store of all 24 installed skills
├── skills/                          # Top-level symlinks + CATALOG.md + _template/
├── design-system/                   # Master + page-override design systems & tokens
│
├── projects/                        # Workspace for actual shipped deliverables
│   ├── falcon-console/              # Shipped telemetry & orientation console (FALCON-M001)
│   └── skill-eval-harness/          # Phase 1 benchmark dataset (FALCON-M002)
│
└── scripts/
    ├── falcon.mjs                   # Orientation, mission, validation, harvest & init CLI
    ├── falcon.test.mjs              # End-to-end automated protocol tests
    ├── sync-skills.mjs              # Cross-harness symlink/copy bridge (23 agent locations)
    └── verify-dna.mjs               # Structural, frontmatter, lockfile & symlink verifier
```

---

## 4. Installed Shared Skill Library (24 Skills Across 23 Harnesses)

Indexed in [`skills/CATALOG.md`](skills/CATALOG.md):
- **`Leonxlnx/taste-skill`**: `design-taste-frontend`
- **`anthropics/skills`**: `frontend-design`
- **`pbakaus/impeccable`**: `impeccable` (24 design commands + 62-rule `npx impeccable detect` engine)
- **`nextlevelbuilder/ui-ux-pro-max-skill`**: `ui-ux-pro-max`
- **`emilkowalski/skills`**: `animate`, `animate-expo`, `animation-performance`, `animation-vocabulary`, `apple-design`, `ask-emil`, `ask-sonner`, `break-ui`, `choreograph`, `emil-design-eng`, `find-animation-opportunities`, `gestures`, `improve-animations`, `learn-taste`, `mobile-native`, `pick-ui-library`, `prototype`, `remove-animations`, `review-animations`, `write-swift`
