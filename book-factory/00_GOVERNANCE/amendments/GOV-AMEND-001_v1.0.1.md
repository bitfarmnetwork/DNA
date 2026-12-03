# GOVERNANCE AMENDMENT — GOV-AMEND-001 (v1.0.1)

| Field | Value |
|---|---|
| Amendment ID | GOV-AMEND-001 |
| Version | 1.0.1 |
| Date | 2026-12-02 |
| Issued by | Master Systems Architect & Lead Orchestrator |
| Amends | `00_GOVERNANCE/ARCHITECTURE.md` §8, `01_SCHEMA_CONTRACTS/{validated-book,job-manifest,qa-report}.schema.json`, `02_THEME_PACKS/_template-theme-pack/` |
| Superseded archives | `00_GOVERNANCE/amendments/archive/{validated-book,job-manifest,qa-report}.v1.0.0.json` |
| Status | RATIFIED — ACTIVE |

---

## 1. Summary & Rationale

Following Phase 3 Tray 3 completion and readiness verification (`03_PIPELINE_PACKAGES/tray3-orchestrator/reports/TRAY3_READINESS_REPORT_2026-12-01.md`), this governance amendment ratifies the P0/P1/P2 contract, template, and release-channel fixes required prior to full production Tray 1 + Tray 2 + Tray 3 end-to-end execution:

1. **S-02 (P0 — `validated-book.schema.json` v1.0.1)**:
   - *Defect*: `$defs.block` combined `"additionalProperties": false` with an 8-branch `"oneOf"` over typed block shapes (`heading`, `paragraph`, `callout`, `exercise_grid`, `table`, `footnote`, `figure`, `character_cue`). Under JSON Schema Draft 2020-12, `additionalProperties` evaluates only sibling `properties` (`block_id`, `block_type`, `source_block_ids`, `editorial_note`) and rejects every branch-specific field (`text`, `level`, `variant`, `items`, etc.), making the v1.0.0 block contract unsatisfiable in strict mode.
   - *Amendment*: Replaced `"additionalProperties": false` on `$defs.block` with `"unevaluatedProperties": false`, allowing `"schema_version"` `"1.0.0"` or `"1.0.1"`. Removed `"S-02"` from `orchestrator.config.json` (`"schema_compat": []`), restoring **100% strict schema validation** across all agents.

2. **S-01 (P2 — `job-manifest.schema.json` & `qa-report.schema.json` v1.0.1)**:
   - *Defect*: Seven nullable fields combined `"type": ["string", "null"]` directly alongside `"$ref"` (`job-manifest`: `qa.checked_at`, `history[].from_state`, `history[].to_state`, `$defs.lock.owner_agent`, `$defs.retry_state.last_error_at`, `$defs.retry_state.next_retry_at`; `qa-report`: `signoff.approved_at`). Because `$ref` target schemas carry `"type": "string"`, `null` values failed Draft 2020-12 intersection evaluation.
   - *Amendment*: Wrapped all 7 fields in `"oneOf": [{ "$ref": "..." }, { "type": "null" }]`, allowing both `null` and valid string references cleanly in strict mode.

3. **Template Theme Pack Readiness (`02_THEME_PACKS/_template-theme-pack/` v1.0.1 — P1 #4)**:
   - Supplied the 5 SIL Open Font License 1.1 WOFF2 font binaries (`Inter-400.woff2`, `Inter-700.woff2`, `SourceSerif4-400.woff2`, `SourceSerif4-700.woff2`, `JetBrainsMono-400.woff2`) in `fonts/` with `LICENSES.md` so `theme-template-neutral` satisfies `embed: true` without raising `E702`.
   - Folded Paged.js 0.4.3 / print compliance patches **T-01…T-11** directly into `layouts/layout.html`, `layouts/paged.css`, and `editions/ink-saving.css` (`.running-book-title` inside `.cover-inner`, literal `@page` geometry rewritten per book by AGENT_03, `@page chapter-start:first`, flex dotted TOC leader + `target-counter(attr(href), page)`, cover safe-area padding, vector-preserving outline art without CSS filter rasterization, bounded figure widths, and routing `<a>` / `sup.footnote-ref a` through `--color-primary` rather than User-Agent `#0000EE` royal blue so `ink-saving` remains 100% zero-chroma).

4. **Verification Release Channel Safeguard (P1 #5)**:
   - Re-labelled the two Tray 3 harness verification releases (`job-20261201-kby9tm` and `job-20261201-2pb2ej`) from `"release_channel": "production"` to `"release_channel": "verification"` with cryptographically updated SHA-256 digests across `publish.complete.json`, `builds/*.build.json`, and `jobs/*.job-manifest.json`.
   - Updated `AGENT_05` (`release.mjs`) so any build executed with `--simulate-upstream` or upstream `TEST DOUBLE` artifacts automatically stamps `"release_channel": "verification"`, reserving `"production"` exclusively for real AGENT_01–06 builds.

5. **Bus Stage Naming & Orphan Hygiene**:
   - Reaffirmed canonical bus stage contracts (`STAGE_CONTRACT.md` across `01_INBOX_RAW`..`07_OUTBOX_PUBLISHED`): `04_STAGE_COMPOSED/{job_id}/` uncompressed self-contained directory bundle + `{job_id}.composed-manifest.json` + `{job_id}.compose.complete.json`; `05_STAGE_RENDERED/{job_id}.{full-colour,ink-saving}.pdf` + `{job_id}.render-manifest.json` + `{job_id}.render.complete.json` (`sample.pdf` lives exclusively in `07_OUTBOX_PUBLISHED/{job_id}/`).
   - Un-orchestrated smoke-test orphan `job-20261202-t2slf1` (missing `job-manifest.json`, synthetic `ccc...` dataset hash, non-contract `.composed-bundle.zip`) slated for quarantine/trash removal on Drive sync.
