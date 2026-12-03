# 06_STAGE_QA_REPORTS — QA Gate Output (Bus Stage)

| Field | Value |
|---|---|
| Producer | AGENT_06 (QA) — sole writer |
| Consumer | AGENT_05 (ORCHESTRATOR) — publication gatekeeper |
| Completion signal | `{job_id}.qa.complete.json` sentinel (written last) |

## Contract
- **Artifacts**: `{job_id}.qa-report.json` + `{job_id}.visual-diffs/` (diff PNGs + comparison index)
- **Schema**: `01_SCHEMA_CONTRACTS/qa-report.schema.json`
- **Gate rule**: `gate_status = PASS` is the only verdict AGENT_05 may publish from; `FAIL_RETRYABLE` blockers carry `reroute_to` (AGENT_02/03/04); `FAIL_MANUAL` routes to `MANUAL_REVIEW`.
- **Atomicity**: `.partial` → rename; sentinel last; poll ≥ 30 s.
