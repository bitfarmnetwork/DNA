# GOVERNANCE.md — Permissions, Protected Boundaries & Operational Rules

Governance ensures agents move fast inside safe, explicit boundaries without asking humans for trivial permission — while strictly preventing unauthorized mutation of core protocols, unverified institutional memory, or git history.

---

## 1. Permission Tiers

| Tier | Assigned Roles | Read Access | Write Access | Execution Authority |
|---|---|---|---|---|
| **`T1` Audit / Validator** | `qa-validator` | Entire repository | `missions/<id>/HANDOVER.md`, `memory/inbox/` | Read-only checks, test suites, `falcon.mjs validate`, `impeccable detect` |
| **`T2` Scoped Builder** *(default)* | `fullstack-builder`, `ui-design-engineer` | Entire repository | Mission `allowed_paths` (`projects/<slug>/`, `design-system/<slug>/`, `missions/<id>/HANDOVER.md`, `memory/inbox/`) | Build, test, local dev servers, skill scripts, `falcon.mjs orient/validate/harvest:new` |
| **`T3` Architect / Curator** | `architect`, `knowledge-curator` | Entire repository | `T2` paths + `missions/`, `memory/approved/`, `memory/INDEX.md`, `DESIGN.md`, `PRODUCT.md`, `.agents/skills/`, `skills/` | `T2` commands + `falcon.mjs mission:new`, `falcon.mjs harvest:promote`, `npm run skills:sync` |
| **`L4` Human Principal** | Human Operator | Unrestricted | Unrestricted (including `DNA.md`, `protocol/GOVERNANCE.md`, `main` branch merges) | Unrestricted |

> **Operator Override**: When the L4 Human Principal directly instructs an agent in chat to design, initialize, or update `DNA.md`, `protocol/*`, or repo-wide skills, that explicit prompt grants temporary `L4`-delegated authority for the scope of that turn.

---

## 2. Protected Paths & Hard Prohibitions

1. **Constitutional & Governance Files (`DNA.md`, `protocol/GOVERNANCE.md`, `protocol/ORG.md`, `protocol/VALIDATION.md`)**:
   - Protected from silent modification during ordinary feature missions (`T1`/`T2`). An execution agent must **never** weaken validation gates or expand its own `allowed_paths` to make a failing check pass.
2. **Quarantine Enforcement (`memory/approved/`)**:
   - `T2` execution agents write new discoveries **only** to `memory/inbox/`. Files enter `memory/approved/` exclusively via `node scripts/falcon.mjs harvest:promote <id>` (which enforces schema + executable/file evidence checks) under `T3`/`L4` authority.
3. **Secrets & Credentials**:
   - Never commit `.env` files, API keys, tokens, private keys, or credentials anywhere in the repository, `missions/`, or `memory/`.
4. **Git & Branch Discipline**:
   - Work only on the assigned feature/session branch. Never force-push (`git push --force`) to shared branches, never delete `.git`, and never merge into `main` without explicit L4 Human Principal authorization.
5. **Skill Integrity**:
   - `.agents/skills/` is the single canonical store locked by `skills-lock.json`. Never edit one harness's symlinked folder in isolation; update `.agents/skills/` and run `npm run skills:sync && npm run skills:verify`.
