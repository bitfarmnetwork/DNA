# BOOK FACTORY — FULL 6-AGENT PRODUCTION INTEGRATION REPORT

| Field | Value |
|---|---|
| Report Date | 2026-12-02 |
| Workspace Root | `/book-factory/` (Google Drive ID `1Ck60KiBphFIUYijXvnI5SdvVycKxDXlK`) |
| Pipeline Release | `bookfactory-pipeline@1.0.0` |
| Governance Baseline | `ARCHITECTURE.md` v1.0.0 + `GOV-AMEND-001` v1.0.1 (`schema_compat: []` — **STRICT**) |
| Active Agents | `AGENT_01`, `AGENT_02`, `AGENT_03`, `AGENT_04`, `AGENT_05`, `AGENT_06` (all 6 production-operational) |
| Test Verification | **86 / 86** automated unit, integration, E2E, and stress tests passing across all 6 packages |
| Production E2E Build | `job-20261202-real01` → **`PUBLISHED`** (`release_channel: "production"`, `gate_status: "PASS"`, `schema_mode: "strict"`) |

---

## 1. Executive Summary

The Book Factory multi-agent publishing pipeline has completed full production integration across **Tray 1 (Ingestion & Editorial)**, **Tray 2 (Design & Print Rendering)**, and **Tray 3 (Orchestration & Automated Print QA)**:

1. **Step 0 — Baseline Verification**: Hydrated all 224 baseline workspace files + 6 `01_INBOX_RAW` source files from Google Drive, verified every SHA-256 digest (0 mismatches), and verified all 71 baseline Tray 3 tests.
2. **Step 1 — Governance & Contract Hygiene (`GOV-AMEND-001` v1.0.1)**:
   - Archived superseded v1.0.0 schemas in `00_GOVERNANCE/amendments/archive/*.v1.0.0.json` and ratified **S-02** (`validated-book.schema.json` `$defs.block` `unevaluatedProperties: false`) and **S-01** (7 nullable `$ref` fields wrapped in `oneOf` across `job-manifest.schema.json` and `qa-report.schema.json`).
   - Removed `"S-02"` from `orchestrator.config.json` (`"schema_compat": []`), restoring strict JSON Schema Draft 2020-12 validation across every bus boundary.
   - Remediated `02_THEME_PACKS/_template-theme-pack/` (`theme-template-neutral` v1.0.1) with 5 SIL OFL 1.1 `.woff2` fonts (`LICENSES.md`) and print-compliance layout/edition fixes `T-01…T-11`, and published production Theme Pack `02_THEME_PACKS/polybees-academic/` (`theme-polybees-academic` v1.0.0) with full CC0-1.0 primary & outline vector character cues.
   - Relabelled simulated Tray 3 harness releases (`job-20261201-kby9tm`, `job-20261201-2pb2ej`) to `"release_channel": "verification"`, enforced automatic `"verification"` channel tagging whenever `TEST DOUBLE` upstream workers run, and trashed the 8 un-orchestrated orphan `job-20261202-t2slf1` artifacts on Google Drive.
3. **Step 2 — Production Tray 1 & Tray 2 Agent Runtimes**:
   - **`@book-factory/tray1-extractor` (`AGENT_01`)**: Lossless DOCX, PDF (`pdfjs-dist` 1-based `provenance.page` + scanned-page `E202`), XLSX (multi-sheet + date serials), CSV, JSON, and Markdown ingestion; magic-byte MIME verification (`E101`/`E102`/`E103`/`E205`/`E303`); 8,000-char sentence-boundary splitting; exact/near-duplicate adjudication; media extraction; lease + `.partial`→rename + sentinel-last + quarantine protocol.
   - **`@book-factory/tray1-editorial` (`AGENT_02`)**: Sentinel/schema gate (`E501`), strict consecutive `ch-NNN` / `sec-NNN-NNN` hierarchy (`W001`/`W002`/`W003`/`E504`), 8 typed block shapes, paired footnotes (`E503`), synthesized table captions (`W006`), BCP-47 variant normalization (`W007`) + script guard (`E505`), CSV/XLSX answer-key resolution (`RESOLVED` / `PENDING_SOURCE` `W004`), sanctioned character cue insertion (`<= 1 per 400 words`, `W005`), and strict `validated-book.schema.json` v1.0.1 verification.
   - **`@book-factory/tray2-designer` (`AGENT_03`)**: Self-contained HTML/CSS Paged Media bundle composer (`E601`/`E602`/`E603`/`E605`), literal `@page` trim/margin/duplex rule synthesis, lossless native-resolution ITU-R BT.709 grayscale figure generation (`*.gray.png`) for zero-chroma `>=300 DPI` `ink-saving` parity, `css-tree` CSS AST validation, zero unresolved `{{tokens}}`, zero external URLs, 1:1 block coverage, scratch `work/{job_id}/` staging, and `remediation.json` `layout_overrides` consumption.
   - **`@book-factory/tray2-renderer` (`AGENT_04`)**: Compose-sentinel + `composed_hash` check (`E701`), `embed: true` font verification (`E702`), zero-network Playwright Chromium + Paged.js `0.4.3` isolated edition rendering (`http://bundle.local/*`), `<=3`-iteration post-pagination DOM probe/fix loop (`E703`/`E706`), edition page-count parity gate (`E704` routing upstream to `AGENT_03`), `pdf-lib` centred `TrimBox`/`BleedBox` + frozen metadata + canonical PDF `StructElem` node IDs for byte-identical SHA-256 determinism.
   - **`@book-factory/tray3-orchestrator` (`AGENT_05`)**: Wired `productionWorkers` by default (no `--simulate-upstream`), added `--external-upstream` daemon mode, and passed resolved `ThemePack` geometry into `assembleRelease()`'s `sample.pdf` screen-intent `AGENT_06` audit so non-zero-bleed Theme Packs validate running footers accurately.
4. **Step 3 — Non-Simulated Production E2E Build & Google Drive Sync**:
   - Executed `bookfactory run-job job-20261202-real01` (multi-file DOCX + Markdown + XLSX curriculum with `>=300 DPI` embedded PNG diagram, OOXML footnote, tables, callouts, character cue, and 3 resolved exercises against `theme-polybees-academic@1.0.0`) with **zero simulation** and **`schema_compat: []`**.
   - Reached **`PUBLISHED`** in 23 state transitions (~9.3 s) with `gate_status = PASS` across all 12 QAC checks on both `full-colour` (10 pp) and `ink-saving` (10 pp), delivering 11 verified outbox artifacts (9 governed + `sample.pdf` + `book-metadata.json`).

---

## 2. Production Build Lineage & Checksums (`job-20261202-real01`)

| Stage / Artifact | Producer | SHA-256 | Notes |
|---|---|---|---|
| Inbox Dataset (`01_INBOX_RAW/job-20261202-real01/`) | Intake (`AGENT_05`) | `b405a194f9e740c2bd4ba5d65096a3688377ef6110e07c39f8c2896dd6ac6fe9` | `01-curriculum.docx`, `02-supplement.md`, `03-answers.xlsx`, `ingest-hints.json` |
| Theme Pack (`02_THEME_PACKS/polybees-academic/`) | Governance | `ad282185add8b15dbe8e174a8e92d997b58c3fd5a3c5247108e551b60f5f0a4b` | `theme-polybees-academic@1.0.0` (`tree_hash` `d904e3d9b819…`) |
| `job-20261202-real01.raw-extracted.json` | `AGENT_01` | `57d0c90bc33ab2708e51bc2633955146f19e947d968f54d2d207eb565edea214` | `@book-factory/tray1-extractor@1.0.0` |
| `job-20261202-real01.source-manifest.json` | `AGENT_01` | `7e1c72545c8881e0842426e5e1921154598965d603fa7ca0627bfd23ecd3997e` | Strict `raw-extracted.schema.json` PASS |
| `job-20261202-real01.validated-book.json` | `AGENT_02` | `0ba4ba0deae95d8eabd1fd6b923ccbb73977e4898010137156bbe7a01730e72b` | Strict `validated-book.schema.json` v1.0.1 PASS; 3/3 exercises `RESOLVED` |
| `04_STAGE_COMPOSED/job-20261202-real01/` (`treeHash`) | `AGENT_03` | `64880e113cc6f9ee8c638af5113e673d77639918e2a5376c4a1ad2870749fae6` | 13 self-contained bundle files + lossless `.gray.png` |
| `job-20261202-real01.full-colour.pdf` | `AGENT_04` | `14ccd9494b459a9c611c31f568df1dc2bf4548f7e1081bf4f8987e5089560f4c` | 10 pp, A4 + 3mm bleed, RGB full-colour, 348.6 DPI min image |
| `job-20261202-real01.ink-saving.pdf` | `AGENT_04` | `347205bc4eae458d3dfe9ba28c7ca7cb80464773337a7e1419bfe7f48f5e4e7b` | 10 pp, A4 + 3mm bleed, 0/255 chroma across all 10 pages |
| `job-20261202-real01.qa-report.json` | `AGENT_06` | `b0983a02ba75750bba18a2e9d2f50d304a925400b73f49c1873d3891b0310cd1` | `gate_status: "PASS"`, 0 blockers, 1 warning (`QAC-009` first-run candidate baseline) |
| `07_OUTBOX_PUBLISHED/job-20261202-real01/` | `AGENT_05` | Build `07de7e05e20a725b0ac7163a39d0ab68702e739bc5c01fb371525a222fde603e` | 9 governed + `sample.pdf` + `book-metadata.json`, `release_channel: "production"` |

---

## 3. Automated Test Suite Summary (86 / 86 Passing)

| Package | Agent | Suite | Result |
|---|---|---|---|
| `@book-factory/tray1-extractor` | `AGENT_01` | `npm test` (DOCX/CSV/PDF/XLSX/MD/JSON, `E202`, `E101/E102/E103/E205`, splitting, dedup) | **4 / 4 PASS** |
| `@book-factory/tray1-editorial` | `AGENT_02` | `npm test` (hierarchy, answer keys, `W001/W002/W003/W007`, footnotes, `E504/E505`) | **3 / 3 PASS** |
| `@book-factory/tray2-designer` | `AGENT_03` | `npm test` (self-contained bundle, BT.709 grayscale PNG, cues, `E602`, `E603`) | **2 / 2 PASS** |
| `@book-factory/tray2-renderer` | `AGENT_04` | `npm test` (real AGENT_01→02→03→04→06 chain + byte-identical SHA-256 determinism, `E701`, `E702`) | **2 / 2 PASS** |
| `@book-factory/tray3-qa` | `AGENT_06` | `npm test` + `npm run test:stress` (`QAC-001..012`, `short_book`, 120-pp `standard`) | **28 / 28 PASS** |
| `@book-factory/tray3-orchestrator` | `AGENT_05` | `npm test` + `npm run test:e2e` (29 unit + `S1..S10` + `R1..R2` real pipeline + 12/108/324-pp stress) | **47 / 47 PASS** |
