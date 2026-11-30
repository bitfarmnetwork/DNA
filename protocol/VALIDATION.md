# VALIDATION.md — Acceptance Gates & Quality Assurance Protocol

**Core Rule**: *A progress summary is not a deliverable.* No mission may transition to `READY_FOR_REVIEW` or `COMPLETED` until all five deterministic gates pass.

---

## 1. The Five Mandatory Acceptance Gates

Run all automated checks in one command:

```bash
node scripts/falcon.mjs validate --mission <MISSION-ID>
```

### Gate 1: Deliverable Existence & Non-Triviality ("Products Over Reports")
- Every path listed under `deliverables:` in `missions/<MISSION-ID>/MISSION.md` must exist on disk, be non-empty, and contain real functional implementation (no `TODO` stubs or placeholder-only files).

### Gate 2: Functional & Automated Test Execution
- Every command listed under `validation_commands:` in `missions/<MISSION-ID>/MISSION.md` is executed from the repository root and must exit with code `0`.

### Gate 3: Governance & Secret Hygiene Check
- Inspects workspace state to verify:
  - No secret files (`.env`, `*.pem`, `id_rsa`) or raw credential patterns (`sk-...`, `ghp_...`, `AKIA...`) exist in tracked/untracked mission files.
  - Modified files stay within `allowed_paths` when running under restricted mission scope (`--enforce-paths`).

### Gate 4: Domain Craft & Anti-Slop Gate (UI Deliverables)
- Whenever deliverables include `.html`, `.jsx`, `.tsx`, `.vue`, `.svelte`, or `.css` files, run:
  ```bash
  npx impeccable detect <deliverable-path>
  ```
  Exit code `0` (zero primary anti-slop / WCAG / layout findings) is required before completion.

### Gate 5: Continuity & Repository Integrity Gate
- `missions/<MISSION-ID>/HANDOVER.md` must exist with required sections (`## Current State`, `## Verified Deliverables`, `## Decisions & Trade-offs`, `## Next Agent Instructions`) and zero unfilled `<placeholder>` tokens.
- `node scripts/verify-dna.mjs` confirms all 24+ skills, symlinks, memory indices, and entrypoints remain intact.

---

## 2. Failure Protocol

If **any** gate fails:
1. Fix the underlying product or test defect — **never** delete a test, weaken a `validation_commands` entry, or add broad lint ignores without documented justification.
2. Re-run `node scripts/falcon.mjs validate --mission <MISSION-ID>` until exit code `0`.
3. If blocked by an external constraint, keep mission status as `IN_PROGRESS` or `BLOCKED` and record the exact failing command and stderr in `HANDOVER.md`.
