# 07_OUTBOX_PUBLISHED — Release Delivery (Bus Stage)

| Field | Value |
|---|---|
| Producer | AGENT_05 (ORCHESTRATOR) — sole writer |
| Consumer | Storefront deployment (external) |
| Completion signal | `{job_id}.publish.complete.json` sentinel (written last) |

## Contract
- **Release bundle**: `07_OUTBOX_PUBLISHED/{job_id}/` containing exactly:
  1. `{job_id}.full-colour.pdf`
  2. `{job_id}.ink-saving.pdf`
  3. `{job_id}.qa-report.json`
  4. `{job_id}.validated-book.json`
  5. `{job_id}.raw-extracted.json`
  6. `{job_id}.source-manifest.json`
  7. `{job_id}.composed-manifest.json`
  8. `{job_id}.render-manifest.json`
  9. `{job_id}.release.json` (release record: metadata, edition hashes, QA gate reference, approval)
- **Gate rule**: assembled only after `gate_status = PASS` and `QA_PASSED → PUBLISHING`.
- **Immutability**: published bundles are permanent; corrections spawn a new job referencing the same `dataset_hash`.
