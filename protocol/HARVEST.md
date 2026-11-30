# HARVEST.md — Knowledge Extraction, Quarantine & Promotion Protocol

Every mission teaches something that future agents should not have to rediscover from scratch — a subtle platform quirk, a verified architectural pattern, a zero-slop UI technique, or a reusable workflow. At the same time, **unverified claims poison future agents**.

FALCON-01 uses a **Two-Stage Quarantined Pipeline** (`memory/inbox/` -> Validation Gate -> `memory/approved/`).

---

## 1. What Qualifies for Harvesting?

| Discovery Type | Where It Goes | Promotion Mechanism |
|---|---|---|
| **Domain Engineering / Architecture / Tooling Insight** | `memory/inbox/<YYYY-MM-DD>-<slug>.md` | `node scripts/falcon.mjs harvest:promote <file>` -> `memory/approved/<domain>/` + `memory/INDEX.md` |
| **User Visual / UI Correction** | [`DESIGN.md`](../DESIGN.md) (via `skills/learn-taste/SKILL.md`) | User approval in session (`/learn-taste`) |
| **Multi-Step Reusable Agent Capability** | `.agents/skills/<skill-name>/SKILL.md` (from `skills/_template/SKILL.template.md`) | `npm run skills:sync && npm run skills:verify` |
| **Task-Local Detail** (only affects one file/mission) | `missions/<MISSION-ID>/HANDOVER.md` | Stays in mission packet (do **not** clutter global memory) |

---

## 2. Stage 1: Filing a Quarantined Candidate (`memory/inbox/`)

Create a candidate note via CLI or from `memory/inbox/_template.md`:

```bash
node scripts/falcon.mjs harvest:new \
  --slug "short-kebab-topic" \
  --domain "architecture|ui|motion|tooling|testing|security" \
  --title "Concise statement of the rule or technique" \
  --mission "FALCON-M001-status-console" \
  --evidence-path "projects/falcon-console/index.html" \
  --evidence-cmd "node projects/falcon-console/console.test.mjs"
```

Required YAML frontmatter on every candidate file:
- `id`: Unique slug
- `title`: Actionable title
- `domain`: `architecture` | `ui` | `motion` | `tooling` | `testing` | `security`
- `status`: `candidate` (in `inbox/`) or `approved` (in `approved/`)
- `source_mission`: Mission ID where discovered
- `date`: `YYYY-MM-DD`
- `evidence_path`: Existing repo file demonstrating the discovery
- `evidence_command`: Executable command exiting `0` that verifies the claim (optional only for pure architectural ADRs, where `evidence_path` is mandatory)

Required body sections:
- `## Rule / Pattern` — Concrete, unambiguous instruction (values, paths, commands).
- `## Why` — Root cause or trade-off so future models know when it applies and when it does not.
- `## Verification Evidence` — Exact output, benchmark, or file reference proving the claim.

---

## 3. Stage 2: Validation & Promotion (`memory/approved/`)

A `knowledge-curator` agent (or L4 Human Principal) audits candidates:

```bash
# 1. Validate all candidate files in memory/inbox/ without promoting:
node scripts/falcon.mjs harvest:validate

# 2. Promote a verified candidate into memory/approved/<domain>/ and rebuild memory/INDEX.md:
node scripts/falcon.mjs harvest:promote <filename-or-id> --reviewer "knowledge-curator"
```

`harvest:promote` refuses promotion if:
- Any required frontmatter field or body section is missing,
- `evidence_path` does not exist on disk, or
- `evidence_command` fails (non-zero exit code).

Once promoted, the entry is moved out of `memory/inbox/` into `memory/approved/<domain>/`, stamped `status: approved` + `approved_by`, and indexed in `memory/INDEX.md` so every future agent running `falcon.mjs orient` inherits it automatically.
