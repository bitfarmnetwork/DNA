# 01_INBOX_RAW — Raw Upload Intake (Bus Stage)

| Field | Value |
|---|---|
| Producer | Human operators / external automation (no agent writes here) |
| Consumer | AGENT_01 (EXTRACTOR) |
| Completion signal | AGENT_05 detects a sealed job folder and mints `QUEUED_EXTRACT` |

## Contract
- **Job folder pattern**: `{job_id}/` containing ≥ 1 accepted source file.
- **Accepted formats**: DOCX, PDF, CSV, XLSX, JSON, MD (MIME validated by magic bytes at ingestion).
- **Optional**: `ingest-hints.json` — `{title_hint, language, target_group, trim_hint, theme_pack_hint, priority}`.
- **Sealed folder = immutable**: once AGENT_01 starts a job, inputs are read-only for every agent, forever.

## Naming
Source files keep their original names inside the job folder. The job_id is minted by AGENT_05 as `job-YYYYMMDD-xxxxxx` (the uploader may pre-create the folder with any provisional name; AGENT_05 canonicalizes it).
