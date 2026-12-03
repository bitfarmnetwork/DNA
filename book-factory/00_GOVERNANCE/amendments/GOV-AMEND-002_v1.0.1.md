# GOVERNANCE AMENDMENT — GOV-AMEND-002 (v1.0.1)

| Field | Value |
|---|---|
| Amendment ID | GOV-AMEND-002 |
| Version | 1.0.1 |
| Date | 2026-12-02 |
| Issued by | Master Systems Architect & Lead Orchestrator |
| Amends | `01_SCHEMA_CONTRACTS/theme-pack.schema.json`, `03_PIPELINE_PACKAGES/tray3-orchestrator/src/{publish,release}.mjs` |
| Superseded archives | `00_GOVERNANCE/amendments/archive/theme-pack.v1.0.0.json` |
| Status | RATIFIED — ACTIVE |

---

## 1. Summary & Rationale

To close Blocking Finding **F-01** permanently across all future production releases and authorize Phase 2 Custom Mascot Theme Pack ingestion (`crystal-fox-v1` and `baby-dragon-v1`) under 100% strict Draft 2020-12 schema enforcement (`schema_compat: []`), this governance amendment ratifies two non-breaking extensions:

1. **Atomic Outbox Release Seal (`tray3-orchestrator/src/publish.mjs` — F-01 / S-01)**:
   - Extracted and hardened `verifyOutboxRelease` and `sealOutboxRelease` in `src/publish.mjs` (invoked by `release.mjs` / `pipeline.mjs`).
   - Every artifact in `{job_id}.release.json` (plus `{job_id}.release.json` itself) is re-read from `07_OUTBOX_PUBLISHED/{job_id}/` and cryptographically verified against its expected SHA-256 digest with zero `.partial` remnants permitted before any sentinel is written.
   - `{job_id}.publish.complete.json` is written atomically inside `07_OUTBOX_PUBLISHED/{job_id}/{job_id}.publish.complete.json` (per `S-01` per-job bundle convention) and **strictly last** at `07_OUTBOX_PUBLISHED/{job_id}.publish.complete.json`, with ordered remote sync hook support (`bundlePaths` → `innerSentinelPath` → `rootSentinelPath`).

2. **Raster Mascot Subfolders & Cryptographic Digest Registration (`theme-pack.schema.json` v1.0.1)**:
   - Permits `"schema_version"` `"1.0.0"` or `"1.0.1"` so all existing Theme Packs (`_template-theme-pack`, `polybees-academic`, `theme-e2e-specimen`) remain 100% valid unchanged.
   - Widens `character_asset.asset_path` and `character_manifest_sheet.cue_assets.*.{primary,ink_saving_variant,raster_fallback}` from flat `characters/*.{svg,png}` / SVG-only `ink_saving_variant` to permit edition-separated mascot directories `characters/colour/{cue}.png` and `characters/lineart/{cue}.png` (including pure-grayscale `512x512` transparent PNG line-art variants for `ink-saving` editions).
   - Adds optional `sha256`, `ink_saving_asset_path`, and `ink_saving_sha256` fields on `$defs.character_asset` (`theme.json`) and optional `ink_saving_sha256` on `cue_assets.*` (`character-manifest.json`) so SHA-256 digests of both full-colour and line-art assets are cryptographically registered in both files.
