# 02_STAGE_EXTRACTED — Extraction Output (Bus Stage)

| Field | Value |
|---|---|
| Producer | AGENT_01 (EXTRACTOR) — sole writer |
| Consumer | AGENT_02 (EDITORIAL) |
| Completion signal | `{job_id}.extract.complete.json` sentinel (written last) |

## Contract
- **Artifacts**: `{job_id}.raw-extracted.json` + `{job_id}.source-manifest.json`
- **Schemas**: `01_SCHEMA_CONTRACTS/raw-extracted.schema.json` (root / `$defs/source_manifest_document`)
- **Atomicity**: artifacts written as `{name}.partial`, then renamed; consumers never read `.partial` files; consumers act only on sentinel presence (poll ≥ 30 s).
- **Idempotency**: AGENT_01 owns all `{job_id}.*` names in this folder and may delete-then-regenerate only its own artifacts under lease.
