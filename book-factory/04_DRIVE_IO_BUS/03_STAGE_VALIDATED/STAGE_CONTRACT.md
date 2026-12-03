# 03_STAGE_VALIDATED — Editorial Output (Bus Stage)

| Field | Value |
|---|---|
| Producer | AGENT_02 (EDITORIAL) — sole writer |
| Consumer | AGENT_03 (DESIGNER); referenced by AGENT_04/06 as structural ground truth |
| Completion signal | `{job_id}.validate.complete.json` sentinel (written last) |

## Contract
- **Artifact**: `{job_id}.validated-book.json`
- **Schema**: `01_SCHEMA_CONTRACTS/validated-book.schema.json`
- **Atomicity**: `.partial` → rename → sentinel; downstream consumers act only on sentinel presence.
- **Immutability**: this is the single structural authority for the pipeline; corrections require a re-run by AGENT_02 (delete-own + regenerate under lease).
