# 05_STAGE_RENDERED — Rendered PDF Output (Bus Stage)

| Field | Value |
|---|---|
| Producer | AGENT_04 (RENDERER) — sole writer |
| Consumer | AGENT_06 (QA) |
| Completion signal | `{job_id}.render.complete.json` sentinel (written last) |

## Contract
- **Artifacts**: `{job_id}.full-colour.pdf`, `{job_id}.ink-saving.pdf`, `{job_id}.render-manifest.json`
- **Parity rule**: both editions must have identical page counts (colour treatment only may differ).
- **Integrity**: PDF sha256 recorded in render manifest + sentinel; AGENT_06 verifies before the battery.
- **Atomicity**: `.partial` → rename; sentinel last; poll ≥ 30 s.
