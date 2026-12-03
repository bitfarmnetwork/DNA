# Tray 3 Readiness & End-to-End Pipeline Verification Report

**Book Factory — Tray 3: Automation & Quality Control (AGENT_05 Orchestrator, AGENT_06 QA)**

| | |
|---|---|
| Report date | 2026-12-01 |
| Pipeline release | `bookfactory-pipeline@1.0.0` |
| Packages | `@book-factory/tray3-orchestrator@1.0.0`, `@book-factory/tray3-qa@1.0.0`, `@book-factory/bus-protocol@1.0.0` |
| Drive root | [`1Ck60KiBphFIUYijXvnI5SdvVycKxDXlK`](https://drive.google.com/drive/folders/1Ck60KiBphFIUYijXvnI5SdvVycKxDXlK) |
| Workspace root | `/book-factory/` (byte-identical mirror of the Drive root) |
| Schema mode | `compat[S-02]` (see §7.1) |

---

## 1. Executive verdict

**Tray 3 is ready for integration.**
- AGENT_05 (orchestrator) and AGENT_06 (QA gate) are fully implemented against the ratified governance.
- All **71 / 71** automated tests pass on the exact code that is now on Drive.
- Two curriculum uploads placed in `01_INBOX_RAW` on Drive both reached `07_OUTBOX_PUBLISHED`. One went straight through. The other failed QA, was remediated automatically within bounds, and passed on the second attempt.

**The end-to-end pipeline is not yet production-ready.** The blockers sit outside Tray 3:

| # | Go-live condition | Owner | Severity |
|---|---|---|---|
| 1 | Ratify a schema amendment for **S-02**: `validated-book` `$defs/block` cannot be satisfied by any real book. Until then the pipeline runs in the declared, audited compatibility mode `compat[S-02]`. | Governance | **P0** |
| 2 | Replace the reference Tray 1/2 test doubles with the real AGENT_01–04 runtimes (Phase 1/2 Master Prompts). | Tray 1/2 | **P0** |
| 3 | Provision a Drive service account so `watch-inbox --drive` runs unattended. This session reached Drive through the Drive connector (§9). | Ops | P1 |
| 4 | Make the shipped template theme renderable. `theme-template-neutral` has no font files, so it fails with E702. Fold template fixes T-01…T-10 into it. | Theme / Tray 2 | P1 |
| 5 | Exclude or re-label the two verification releases before any R2/D1 sync. They carry `release_channel: "production"` (§9). | Ops | P1 |
| 6 | Ratify S-01 and governance gaps G-01…G-11 (proposed amendment v1.0.1, §8). | Governance | P2 |

### Headline evidence

| Measure | Result |
|---|---|
| Automated tests (fresh run on the code now on Drive) | **71 / 71 pass**: QA unit 26/26, QA stress 2/2, orchestrator unit 29/29, end-to-end 11/11, full-pipeline stress 3/3 |
| Official Drive-originated jobs | **2 / 2 PUBLISHED**: `job-20261201-kby9tm` (golden path, 17 transitions, 6 s) and `job-20261201-2pb2ej` (QA FAIL_RETRYABLE → bounded remediation → PASS, 26 transitions, 11 s) |
| State-machine conformance | 43 / 43 transitions legal; 0 × E803 in the official runs; histories continuous |
| Integrity | Every stage sentinel sha256-verified; manifests and QA reports valid against the ratified schemas; 0 orphaned `.partial` files |
| QA gate (both books, both editions) | PASS: 11 checks PASS + 1 WARN (QAC-009: no approved visual baseline existed yet) |
| Drive sync | **224 / 224** files md5-identical to local; 61 folders created; sentinels written last, in stage order |
| Stress | A5 booklet, 12 pp: 4.4 s · US Letter textbook, 108 pp (70 TOC links verified): 20.5 s · A4 survey, 324 pp: 52.9 s · all PUBLISHED |

---

## 2. Bootstrap and governance binding

All of the following were read and bound before any code was written:

| Source | Facts bound into the implementation |
|---|---|
| `00_GOVERNANCE/ARCHITECTURE.md` | IO bus stage folders and ownership; atomic `.partial` → rename writes; stage sentinels `{job_id}.{stage}.complete.json` written last; leases (15 min lease, 5 min heartbeat, steal after expiry + 2 min, E402 on contention); error taxonomy E1xx–E9xx with severities; ratified schemas are never edited in place |
| `00_GOVERNANCE/STATE_MACHINE.json` | 27 states; 44 explicit + 2 wildcard transitions; only AGENT_05 transitions; E803 on illegal requests. Loaded at runtime and never re-typed in code, so an amendment takes effect without a code change |
| `directives/AGENT_05_DIRECTIVE.md` | Registry and field ownership; retry policy (count = retries performed, backoff 5/15/45 min, max 3, then MANUAL_REVIEW); hand-off verification; release delivery |
| `directives/AGENT_06_DIRECTIVE.md` | QAC-001…012 battery; gate rules; reroute targets; stress profiles; upstream artifacts are read-only |
| `job-manifest.schema.json`, `qa-report.schema.json` | Enforced on every write (Ajv 2020-12) |
| `raw-extracted`, `validated-book`, `theme-pack` (+ `source-manifest`, `character-manifest`) schemas | Enforced at every hand-off. Defects S-01 and S-02 were found here |

---

## 3. Master Prompt vs. governance: how differences were resolved

Where the Master Prompt and the ratified governance differ, I followed governance and met the prompt's intent within it.

| Master Prompt | Ratified governance | Implemented |
|---|---|---|
| `{job_id}.manifest.json` | `{job_id}.job-manifest.json` registry in `tray3-orchestrator/jobs/` | Governance naming; one schema-valid manifest per job |
| QUEUED → EXTRACTING → … → PUBLISHED / QUARANTINED | 27-state canonical machine | The full machine; the prompt's states map onto `QUEUED_*`, `*ING`, `*ED`, `QA_RUNNING`, `QA_PASSED`, `PUBLISHING`, `PUBLISHED`, `QUARANTINED`, `MANUAL_REVIEW`, `CANCELLED` |
| On FAIL_RETRYABLE, adjust spacing/font scale and re-trigger Tray 2 | `QA_FAILED_RETRYABLE → QUEUED_COMPOSE / QUEUED_RENDER` | A bounded remediation plan, routed to AGENT_03 (compose) or AGENT_04 (render). Content defects that need AGENT_02 go to MANUAL_REVIEW with a recommended `revalidate` decision, because no `→ QUEUED_VALIDATE` edge exists (G-02) |
| Fingerprint `SHA-256(raw_dataset + theme_pack + css_overrides + template_version)` | `dataset_hash` and `theme_hash` definitions | Canonical-JSON fingerprint over exactly those four components (see below). Remediation overrides fold into a separate **build** fingerprint, so a remediated build never masquerades as the original request |
| Exponential-backoff retries | 5 / 15 / 45 min, max 3 | Exactly that, tested against a virtual clock |
| Promote full-colour, ink-saving, `sample.pdf` and `book-metadata.json` | Outbox holds exactly 9 governed artifacts | Bundle profile `governance-v1+storefront`: 9 governed artifacts + 2 storefront derivatives, counted separately in `release.json` and the publish sentinel. The 9-only `governance-v1-strict` profile is one config switch away (G-09) |
| Watch `01_INBOX_RAW` on Drive | Inbox is read-only to agents; job IDs are minted by AGENT_05 | `watch-inbox` polls the inbox. Folders are never renamed; an intake registry maps each folder to its job ID (G-08) |
| Image DPI ≥ 150 screen / ≥ 300 print | Print editions are governed | Print editions are gated at 300 DPI; `sample.pdf` is audited with screen intent at 150 DPI |

**Fingerprint components:**
- **Raw dataset:** the `dataset_hash`.
- **Theme pack:** id, version, `theme_hash`, tree hash.
- **CSS overrides:** hash of the override file, or `null`.
- **Template version:** theme version, layout hash, pipeline release.

---

## 4. Deliverables

All code is in `03_PIPELINE_PACKAGES/` on Drive and in the mirror. Requirements: Node ≥ 20, ESM, no build step.

### 4.1 AGENT_06: `tray3-qa` (pdf-lib + pdfjs-dist + Playwright + pixelmatch)

**Independent PDF model.** QA never trusts AGENT_04's own probe.
- pdf-lib reads page boxes, the Info dictionary and fonts.
- A pdfjs-dist v6 operator-list walker tracks the current transformation matrix (CTM), clip, colour and alpha.
- The result is every text run, vector path and image placement in page space, with each image's effective DPI.

**Playwright visual inspection.**
- pdf.js renders inside headless Chromium from a private route origin with no network access, so pixel output is deterministic.
- pixelmatch compares at 150 DPI with a 0.995 similarity threshold.
- Colour-mode chroma is sampled over 20 pages.

**Ground truth comes from three sources:**
- the validated book (TOC, headings, metadata, trim);
- `theme.json` (margins × margin profile, bleed, crop marks, duplex, `embed:true` fonts);
- the composed bundle.

**The QAC battery:**

| Check | QAC | What is measured | Default reroute |
|---|---|---|---|
| pagination | 001 | Page count vs render manifest; cross-edition parity; bounds 4–2000; long-book chapter spot checks | AGENT_04 / AGENT_03 |
| fonts | 002 | Every font program embedded; `embed:true` families present; fallback substitution detected | AGENT_04 / AGENT_03 / manual |
| images | 003 | Effective DPI of each image placement, from the CTM (≥ 300 print, ≥ 150 screen) | AGENT_03 |
| overflow | 004 | Content beyond the duplex-aware content box or the trim; **uniform-scale detector** for silent print shrink-to-fit | AGENT_03 |
| orphan_headings | 005 | Heading stranded at the foot of a page | AGENT_04 |
| blank_pages | 006 | No body ink in the content box, confirmed in pixels at 50 DPI; declared blanks exempt | AGENT_04 |
| hyperlinks | 007 | Every link resolves; links in the composed HTML survive as live PDF annotations | AGENT_04 / AGENT_03 |
| metadata | 008 | Title and Author present | AGENT_04 / AGENT_02 |
| visual_diff | 009 | pixelmatch against the golden or lineage baseline; a missing baseline is WARN, never FAIL | AGENT_03 |
| color_mode | 010 | Ink-saving chroma ≤ 2/255; full-colour keeps RGB | AGENT_03 / AGENT_04 |
| bleed_crop | 011 | TrimBox = A4/A5/Letter preset ± 1 pt; bleed = theme `bleed_mm`; crop marks present only when configured | AGENT_04 / AGENT_03 |
| toc_accuracy | 012 | Printed TOC numbers vs the folios where headings actually land; TOC links land on their heading; anchor drift routed to AGENT_03 | AGENT_04 / AGENT_03 |

**Gate:**
- **PASS:** zero FAILs on both editions and ≤ 3 warnings.
- **FAIL_RETRYABLE:** every blocker has a reroute target.
- **FAIL_MANUAL:** anything else.

The gate writes `{job_id}.qa-report.json` (schema-valid) and `{job_id}.visual-diffs/` to `06_STAGE_QA_REPORTS`, then writes the sentinel last.

**Stress profiles:**

| Profile | Book length | Visual sampling |
|---|---|---|
| `short_book` | < 16 pp | Every page |
| `standard` | 16–300 pp | Every 5th page + key pages |
| `long_book` | > 300 pp | Every 10th page + last page, plus first/last/10 seeded-random chapter spot checks |

### 4.2 AGENT_05: `tray3-orchestrator`

| Concern | Behaviour |
|---|---|
| Engine | `advance(job)` performs at most one legal transition, derived purely from what is on the bus: sha256-verified sentinels, leases, retry ledgers and QA verdicts. A manifest is therefore always a replayable projection of the bus |
| Intake | A folder is sealed once it holds ≥ 1 accepted source, identified by magic-byte MIME sniffing. `ingest-hints.json` is validated, a `job-YYYYMMDD-xxxxxx` ID is minted, and the intake registry records the dedup decision |
| Field ownership | Enforced on every write, serialised by a mutex, schema-validated. Workers may touch only `lock`, their own `retries` and `versions` fields, and the append-only `artifacts` and `history` |
| Leases | 15 min lease / 5 min heartbeat / steal 2 min after expiry. A crashed worker's lease is stolen (E804) and the stage retried |
| Retries | Workers record `last_error_*`. AGENT_05 schedules retries at 5 / 15 / 45 min, max 3, then MANUAL_REVIEW. Integrity errors (E301, E303, E701, E802, E901) send the job to QUARANTINED with frozen evidence hashes |
| Idempotency | The request fingerprint deduplicates identical published or in-flight builds. `--force` creates a superseding job with `supersedes_job_id` set |
| QA feedback loop | One bounded step per defect class (bounds below). A plan identical to the previous one is non-actionable and goes to MANUAL_REVIEW |
| Release | `07_OUTBOX_PUBLISHED/{job_id}/` receives the 9 governed artifacts, `sample.pdf` and `book-metadata.json` (details below). Every file is re-verified, and the publish sentinel is written last |
| Drive I/O | `GoogleDriveAdapter` and `LocalFsAdapter` (details below) |
| Shared library | `lib/bus-protocol`: hashing, sentinels, manifest store and leases, schema registry with audited compatibility patches, theme resolution, storage adapters. Reusable by Tray 1/2 |

**Remediation bounds:**
- font scale 0.88–1.00, in 0.04 steps;
- line height −0.10 to 0;
- paragraph spacing ×0.75–1;
- table font ×0.8–1;
- figure width derived from the DPI evidence (minimum 20 mm);
- `overflow-wrap`, TOC and anchor fixes, and render directives.

**Storefront derivatives:**
- `sample.pdf`: a page subset with named destinations rebuilt and dead links dropped, audited by AGENT_06 with screen intent.
- `book-metadata.json`: Cloudflare R2 object keys plus a D1 `books` row.

**Drive adapters:**
- `GoogleDriveAdapter` uses Drive API v3:
  - paths resolve to folders, seeded with the known folder IDs;
  - each write uploads `.partial`, verifies md5, then renames over the old file;
  - `createExclusive` arbitrates manifest mutexes (oldest wins);
  - 429, 5xx and rate-limit 403 responses get exponential backoff with jitter.
- `LocalFsAdapter` mirrors the Drive root locally. A `.drive-ids.json` map maps mirrored inbox files to their real Drive IDs.

### 4.3 CLI

```
bookfactory run-job <inbox-folder|job_id> [--force] [--simulate-upstream] [--priority p] [--css-overrides f.json]
bookfactory watch-inbox [--interval 30] [--once] [--simulate-upstream]
bookfactory retry-job <job_id> [--decision reextract|revalidate|recompose|rerender|reqa|cancel] [--now]
bookfactory audit-pdf <file.pdf> [--trim A4|A5|Letter|WxHmm] [--bleed mm] [--intent print|screen] [--expect-color rgb-full|grayscale]
bookfactory status [job_id]
bookfactory fingerprint <inbox-folder>
  global: --bus-root DIR (default /book-factory) | --drive [--credentials key.json]
          --theme-root DIR (repeatable) | --config FILE
tray3-qa audit <pdf> | gate <job_id> | watch | baseline capture <job_id>
```

---

## 5. Test results

These figures come from a fresh run on 2026-12-01 against the exact code now on Drive.
- Every test ran on an isolated sandbox copy of the bus.
- Snapshots of the official tree taken before and after the run are identical (302 files, same sizes and mtimes).

| Suite | Result | Wall time |
|---|---|---|
| `tray3-qa` unit: one targeted defect PDF per QAC code, a clean specimen, gate logic, sampling | **26 / 26** | 36.0 s |
| `tray3-qa` stress: 8–15 pp booklet → `short_book`, every page rendered and diffed | **1 / 1** | 4.7 s |
| `tray3-qa` stress: ≥ 100 pp textbook → `standard`, every 5th page + 20-page colour sample | **1 / 1** | 10.4 s |
| Orchestrator unit: state machine, ownership/leases/mutex, fingerprints vs the governance Python reference, intake, remediation bounds, backoff, Drive adapter vs an in-memory Drive v3 double with injected 429/503 | **29 / 29** | 1.2 s |
| Orchestrator end-to-end (scenarios below) | **11 / 11** | 47.7 s |
| Full-pipeline stress (below) | **3 / 3** | 77.8 s |
| **Total** | **71 / 71** | |

**End-to-end scenarios.** Each is a complete Tray 1 → Tray 2 → Tray 3 run through the bus.

| # | Scenario | Result | Time |
|---|---|---|---|
| S1 | Golden path: DOCX curriculum upload → QA PASS → PUBLISHED with the full release bundle | ✅ | 6.5 s |
| S2 | Identical re-upload deduplicated by build fingerprint; `--force` spawns a superseding job | ✅ | 10.6 s |
| S3 | QA FAIL_RETRYABLE (QAC-003 DPI + QAC-004 overflow) → bounded layout overrides → Tray 2 re-run → PASS → PUBLISHED | ✅ | 9.7 s |
| S4 | Template theme pack, `embed:true` fonts absent → AGENT_04 E702 (FATAL_INPUT) → MANUAL_REVIEW → operator cancel | ✅ | 0.3 s |
| S5 | Rendered PDF tampered with after its sentinel → AGENT_06 E901 → QUARANTINED with frozen evidence | ✅ | 1.7 s |
| S6 | Transient engine failures E706 × 2 → backoff 5 min, then 15 min → recovered → PUBLISHED | ✅ | 5.7 s |
| S6b | E706 × 4 → 3 retries (5 / 15 / 45 min) → MANUAL_REVIEW | ✅ | 0.2 s |
| S7 | Worker crashes holding the lease → lease stolen 2 min after expiry (E804) → retried → PUBLISHED | ✅ | 5.5 s |
| S8 | Illegal transitions rejected with E803, logged, manifest untouched | ✅ | 0.1 s |
| S9 | Strict schema mode (no compat patch): the validated-book contract cannot be satisfied → AGENT_02 E501 → MANUAL_REVIEW. **This is the reproduction of S-02** | ✅ | 0.2 s |
| S10 | Unpatched Phase 0 template: QA catches blank page 1 (QAC-006) and a TOC without page numbers (QAC-012); the feedback loop remediates both | ✅ | 7.2 s |

**Full-pipeline stress:**

| Book | Trim | Pages | QA profile | Result | End-to-end time |
|---|---|---|---|---|---|
| Activity booklet | A5 | 12 | `short_book`: every page visually inspected (QA 2.1 s) | PUBLISHED | 4.4 s |
| Multi-chapter textbook | US Letter | 108 | `standard`: 70 TOC entries verified | PUBLISHED | 20.5 s |
| Survey | A4 | 324 | `long_book`: 12 pagination spot checks | PUBLISHED | 52.9 s |

---

## 6. Official end-to-end run (Drive-originated)

### 6.1 Flow

```
Drive 01_INBOX_RAW/upload-grade3-fractions-2026-12-01/   DOCX + answers.csv + ingest-hints.json (real Drive file IDs)
 └─ AGENT_05 intake → job-20261201-kby9tm (priority high), request fingerprint d0bf5c9a…
     ├─ Tray 1  AGENT_01 extract   → 02_STAGE_EXTRACTED   raw-extracted, source-manifest, assets           sentinel ✔
     ├─ Tray 1  AGENT_02 validate  → 03_STAGE_VALIDATED   validated-book (compat[S-02])                    sentinel ✔
     ├─ Tray 2  AGENT_03 compose   → 04_STAGE_COMPOSED    book.html, paged.css, editions, fonts, art       sentinel ✔
     ├─ Tray 2  AGENT_04 render    → 05_STAGE_RENDERED    full-colour.pdf, ink-saving.pdf, render-manifest  sentinel ✔
     ├─ Tray 3  AGENT_06 QA gate   → 06_STAGE_QA_REPORTS  qa-report (PASS), visual-diffs                   sentinel ✔
     └─ Tray 3  AGENT_05 release   → 07_OUTBOX_PUBLISHED/job-20261201-kby9tm/ (11 files)                   publish sentinel ✔ (last)
```

### 6.2 The two official jobs

**Job A (golden path):**
- Book: *Fractions Around Us — Grade 3 Workbook*, A4, 5 chapters, 6 exercises.
- Inbox folder: `upload-grade3-fractions-2026-12-01`, minted as `job-20261201-kby9tm` (priority high).
- 17 transitions, straight through; QA PASS on the first attempt.
- Elapsed per manifest timestamps: 22:22:00 → 22:22:06Z (**6 s**).

**Job B (QA feedback loop):**
- Book: Draft 2 of the same title, with an oversized figure and an unbreakable 60-character token.
- Inbox folder: `upload-grade3-fractions-draft2-2026-12-01`, minted as `job-20261201-2pb2ej` (priority normal).
- 26 transitions: … → QA_FAILED_RETRYABLE → QUEUED_COMPOSE → … → QA_PASSED → PUBLISHED.
- First QA verdict: **FAIL_RETRYABLE** on two checks:
  - QAC-003, p.6: a 1200 × 450 px image drawn at 174.9 mm wide gives **174.2 DPI** (< 300).
  - QAC-004, p.7: a token extends **54.3 pt beyond the trim**.
- Remediation: `figure_max_width_mm 101`, `overflow_wrap anywhere`, `table_font_scale 0.9`, `figure_max_width_pct 100`, routed to AGENT_03 (compose retry 1 of 3).
- Elapsed per manifest timestamps: 22:22:07 → 22:22:18Z (**11 s**).

**Final QA:**
- Both jobs: 16 pp × 2 editions; 11 PASS + 1 WARN (QAC-009) per edition; 14 / 14 TOC entries and 14 / 14 links verified.
- Minimum image DPI:

  | Job | Full-colour | Ink-saving |
  |---|---|---|
  | A | 348.4 | 300.0 |
  | B | 302.1 (lifted from 174.2 by the remediation) | 300.0 |

**Fingerprints:**

| Job | Request fingerprint | Build fingerprint |
|---|---|---|
| A | `d0bf5c9aa6ac8268fed5373aa7e6191d1d74ef78bce1ba0e3c678b1bcd316706` | identical to request |
| B | `e6e98b882fe69e5d2516da472fb56259ca666ba76ca700da80e3adcc98b33afc` | `94bd5a7965cc2d7c849548b237be36bdaeaf840e4e0eadec645361085987e403` (remediation folded in) |

**Outbox (each job):** 11 files: 9 governed artifacts, `sample.pdf` (7 pp) and `book-metadata.json`.

**Cloudflare hand-off (job A, from `book-metadata.json`):**
- R2 object keys: `books/SKU-20261201-2M1D7A/job-20261201-kby9tm/{full-colour.pdf, ink-saving.pdf, sample.pdf, book-metadata.json}`.
- D1 row for table `books`: sku, job_id, title, author, language, grade_group, trim, page_count, the three object keys, `sha256_full_colour`, `published_at`.
- Nothing was pushed to R2 or D1; that is out of scope (§9).

### 6.3 Integrity verification

- **Sentinels:** every one re-verified by sha256. Artifacts covered per job: extract 3, validate 1, compose 13, render 3, qa 14, publish 11.
- **Manifests:** both valid against `job-manifest.schema.json`; every transition legal; histories continuous.
- **QA reports:** both valid against `qa-report.schema.json`.
- **Upstream artifacts:** `raw-extracted` and `source-manifest` are strictly valid. `validated-book` is valid under `compat[S-02]`; strict validity is impossible because of S-02.
- **Inbox IDs:** the inbox `file_id`s in the source manifests are the real Drive IDs.
- **Leftovers:** 0 `.partial` files anywhere on the bus.
- **Drive copies:** 90 / 90 bus artifacts, 12 / 12 sentinels and 122 / 122 package files are md5-identical to local. Details in `reports/drive-sync-manifest-2026-12-01.json`.

### 6.4 Operator CLI checks

The full transcript is in `reports/cli-transcript-2026-12-01.txt`.

| Command | Result |
|---|---|
| `run-job upload-grade3-fractions-2026-12-01` (replay) | Reports the terminal PUBLISHED state; no rebuild |
| `audit-pdf …sample.pdf --intent screen` | PASS: 7 pages, A4, DPI floor 150 |
| `audit-pdf …ink-saving.pdf --intent print --bleed 3` | PASS: 16 pages, A4, DPI floor 300 |
| `retry-job job-20261201-kby9tm` | Refused: published releases are immutable; a correction spawns a new job |
| `tray3-qa baseline capture job-20261201-kby9tm` | Lineage baseline `theme-e2e-specimen@1.0.0-lineage-1d7a161500a6` captured: 12 page images at 150 DPI. QAC-009 on this lineage is now a real regression test rather than a WARN |
| `fingerprint upload-grade3-fractions-2026-12-01` | Reproduces `d0bf5c9a…` from the inbox bytes alone |

---

## 7. Findings

### 7.1 Defects in the ratified schemas

#### S-02 (P0): `validated-book.schema.json` `$defs/block` cannot be satisfied

- **Cause:** `additionalProperties: false` sees only the 4 base properties, so every typed field declared inside the `oneOf` branches (`text`, `level`, `variant`, …) is rejected. No non-trivial validated book can pass.
- **Proof:** scenario S9. In strict mode the pipeline halts at AGENT_02 with E501 and goes to MANUAL_REVIEW.
- **Mitigation now in place:** an opt-in compatibility patch that replaces `additionalProperties` with `unevaluatedProperties: false`.
  - It is applied in memory only and never written back to the ratified file.
  - It is enabled through `schema_compat: ["S-02"]`.
  - Every run under it is stamped `compat[S-02]` in manifests, `release.json` and history.
- **Fix:** amend the schema to v1.0.1 with exactly this change.

#### S-01 (P2): seven fields declared nullable reject `null`

- **Cause:** each field declares `type: [X, "null"]` beside a `$ref` whose target excludes null. Both constraints must hold, so null always fails.
- **Fix:** use `oneOf: [{ $ref }, { type: "null" }]`.

Two of the fields force a workaround; the other five are avoided:

| Schema | Field | Handling |
|---|---|---|
| job-manifest | `retry_state.last_error_at` (required) | Workaround: records the ledger epoch, with `last_error_code: null` as the "no error" signal |
| qa-report | `signoff.approved_at` (required) | Workaround: on a FAIL verdict it records the decision time, with `release_approved: false` |
| job-manifest | `retry_state.next_retry_at` | Avoided: field omitted |
| job-manifest | `qa.checked_at` | Avoided: field omitted |
| job-manifest | `history[].from_state` | Avoided: field omitted |
| job-manifest | `history[].to_state` | Avoided: field omitted |
| job-manifest | `lock.owner_agent` | Avoided: the whole `lock` object is set to null |

### 7.2 Phase 0 template theme pack and rendering engine

These affect Tray 2; the QA battery catches them. The reference AGENT_03 records the patches it applies in `composed-manifest.template_patches` for every build.

| ID | Defect | Effect under Paged.js 0.4.3 | Reference fix |
|---|---|---|---|
| T-01 / T-05 | `var()` inside `@page` (size, margins, duplex) | Not resolved, so Paged.js falls back to default size and margins. A wrong trim is caught by QAC-011 unless the renderer restates `size` (E-01); wrong margins are a coverage gap (§7.4) | Resolve to literal values at compose time |
| T-02 | `.running-book-title` placed before `section.cover` | Blank page 1 (QAC-006) | Move it inside the cover |
| T-03 | `@page chapter-start` applies to every chapter page | Running heads lost on continuation pages | `:first` variant |
| T-04 | TOC numbers use `target-counter()` with `leader()` | `leader()` is unsupported, so the whole declaration is dropped and the TOC has no numbers (QAC-012) | Flex dotted leader + `target-counter()` |
| T-06 | Cover has no safe area and a fixed title size | Text sits on the trim edge; an A5 cover overflows onto page 2 (QAC-004/006) | Proportional cover with padding |
| T-07 | Raster figures keep their colour in ink-saving | Chroma > 2/255 (QAC-010) | Grayscale raster figures |
| T-08 | CSS filter on outline SVG art in ink-saving | Vector art gets rasterised | No filter on outline art |
| T-09 | No sizing rule for figure images | Overflow or low DPI (QAC-003/004) | `max-width` bound to the content box |
| T-10 | Literal `{{token}}` placeholders in template comments | The book is duplicated inside a comment and the unresolved-token check fails (E602) | Strip template comments |
| **E-01** (engine) | Paged.js honours `bleed` only in an `@page` rule that also declares `size` | A separate bleed rule is ignored, misplacing the TrimBox by 8.5 pt | AGENT_04's marks layer restates `size` + `bleed`; the TrimBox is centred from the known trim |
| Fonts | `theme-template-neutral` declares `embed:true` families but ships no font files | AGENT_04 raises E702 (FATAL_INPUT), as reproduced in S4 | Add WOFF2 files (the e2e specimen theme uses OFL fonts) |

### 7.3 Governance gaps (G-01 – G-11)

| ID | Gap | Interim behaviour |
|---|---|---|
| G-01 | No error edge out of `QA_RUNNING` (e.g. E902/E903 → MANUAL_REVIEW) | AGENT_05 retries per policy, then raises an operator alert; the job waits for a cancel or re-render decision |
| G-02 | No `QA_FAILED_RETRYABLE → QUEUED_VALIDATE` edge | Defects routed to AGENT_02 go to MANUAL_REVIEW with a recommended `revalidate` decision |
| G-03 | No recompose path when the theme drifts after COMPOSED | Drift is flagged and publication held (`publish_held`) |
| G-04 | `toc[].display_page` lives in the immutable validated book, but page numbers are only known after rendering | Left null. Printed numbers come from `target-counter()` and are verified by QAC-012 |
| G-05 | The `02_STAGE_EXTRACTED` contract names no location for extracted media | `02_STAGE_EXTRACTED/{job_id}.assets/`, covered by the extract sentinel |
| G-06 | Image blocks in the raw-extracted and validated-book schemas have no asset field | Asset locator carried in `content` |
| G-07 | The theme-pack schema has no font-file path | Convention `fonts/{Family}-{weight}.woff2` |
| G-08 | Inbox folders may not be renamed, yet intake is expected to be job-keyed | Intake registry `intake/{folder}.intake.json` maps folder → job ID |
| G-09 | The outbox must hold "exactly 9" artifacts, but the Master Prompt requires `sample.pdf` + `book-metadata.json` | `governance-v1+storefront` profile (9 + 2, both counts recorded); the strict profile is available |
| G-10 | `character-manifest.json` integrity rules conflict with the AGENT_03 directive (§3.6) on character assets (see below) | The reference AGENT_03 follows the directive. The e2e specimen's cues are all READY, so neither path was exercised |
| G-11 | AGENT_03 §3.7 lets fonts fall back to the declared stack with a warning, but AGENT_04 must raise E702 whenever `embed:true` files are missing | Strict E702 with no silent fallback. A theme without font files can therefore never publish |

**G-10 in detail:**
- `character-manifest.json` requires every referenced cue to be READY before composition.
- The same file also defines a four-step fallback chain that includes "ink_saving_variant omitted".
- The AGENT_03 directive (§3.6) defines a three-step chain: SVG → PNG → skip.

### 7.4 QA coverage limits observed

1. **Silently dropped margins can pass.** If the `@page` margins are dropped and Paged.js's default margins are wider than the theme's, all content still sits inside the expected content box, so QAC-004 passes. Only QAC-009 with an approved baseline would catch it. **Recommendation:** add a margin-fidelity check comparing text-block extents and fill ratio against the expected box.
2. **Ink-saving figures sit exactly at the DPI floor.** Chromium re-rasterises CSS-filtered (grayscale) figures at exactly 300 DPI, so they pass with no margin. **Recommendation:** convert raster art to grayscale at compose time instead of using CSS filters.
3. **Each new theme lineage starts WARN-only.** The first build of a lineage has no baseline, so QAC-009 is only a warning. Baselines are captured only from PASS reports; a human approval step before capture is recommended.

---

## 8. Recommended governance amendment (v1.0.1)

1. **`validated-book.schema.json`:** in `$defs/block`, replace `additionalProperties: false` with `unevaluatedProperties: false` (S-02, P0).
2. **Nullable fields:** rewrite the 7 affected fields as `oneOf: [{$ref}, {type: "null"}]` (S-01).
3. **`STATE_MACHINE.json` additions:**
   - `QA_RUNNING → MANUAL_REVIEW` (QA environment failure, FATAL_INPUT);
   - `QA_FAILED_RETRYABLE → QUEUED_VALIDATE` (content reroute to AGENT_02);
   - `COMPOSED|RENDERED|QA_PASSED → QUEUED_COMPOSE` on theme drift.
4. **Extraction contract:** name `02_STAGE_EXTRACTED/{job_id}.assets/` as the media location, and add `asset_ref` to image and figure blocks in `raw-extracted` and `validated-book`.
5. **`theme-pack.schema.json`:** add `fonts[].files[]` (path, weight, style, sha256). Require files whenever `embed: true`, and reconcile AGENT_03 §3.7 with AGENT_04's E702 rule.
6. **TOC page numbers:** move `display_page` out of the immutable validated book into the render manifest, as `toc_folios`.
7. **Outbox:** formalise "9 governed + optional storefront derivatives" in the `07_OUTBOX_PUBLISHED` contract.
8. **Character fallback:** align the fallback chain in `character-manifest.json` with AGENT_03 §3.6.
9. **Release channels:** add a `release_channel` vocabulary (`production` | `verification`). Force `verification` whenever upstream test doubles are used.

---

## 9. Limitations and caveats

- **Tray 1/2 are reference test doubles.** AGENT_01–04 are implemented in `test/harness/reference-workers/` and load only with `--simulate-upstream`. They follow the bus protocol and contracts faithfully so Tray 3 could be exercised end to end, but they are not the Phase 1/2 production agents. Tray 3 depends on them only through the bus contracts.
- **Live Drive I/O went through the connector, not the adapter.** The sandbox had no service-account credentials. In the official run:
  - inbox files were fetched from Drive, and their real file IDs recorded;
  - the pipeline executed on the `/book-factory` mirror through `LocalFsAdapter`;
  - outputs were synced to Drive via the Drive connector, artifacts first and sentinels last, then md5-verified.

  The unattended `GoogleDriveAdapter` is implemented and tested only against an in-memory Drive v3 double with fault injection. **It has not yet run against the live Drive API.**
- **Output file IDs are local.** The manifests record `localfs:`-scoped IDs for output artifacts; inbox IDs are real Drive IDs. The Drive ID of every output is listed in `drive-sync-manifest-2026-12-01.json`.
- **The two published releases are mislabelled.** Both carry `release_channel: "production"`, but they are verification books built with reference doubles. Published releases are immutable by governance, so they were not altered. Exclude them from any R2/D1 sync. Nothing was pushed to Cloudflare.
- **All runs used the compatibility patch.** Every validated book in this report validated only under `compat[S-02]`.
- **No approved visual baseline existed** for the official runs, so QAC-009 was a WARN. A lineage baseline has since been captured from the golden PASS.
- **Versions are pinned:**

  | Component | Version |
  |---|---|
  | Paged.js | 0.4.3 |
  | Chromium (via Playwright 1.65.2) | 159.0.8154.6 |
  | pdfjs-dist | 6.5.438 |
  | pdf-lib | 1.17.1 |
  | pixelmatch | 8.0.0 |

  Pixel and pagination determinism is guaranteed only for these versions.
- **One Drive upload was rate-limited.** During the sync the connector's rate limiter rejected one upload. It was retried successfully after a pause; nothing was lost.

---

## 10. How to run

```bash
# Install (Linux also needs: sudo npx playwright install-deps chromium)
cd /book-factory/03_PIPELINE_PACKAGES/tray3-qa && npm install && npx playwright install chromium
cd ../tray3-orchestrator && npm install

# Tests
(cd ../tray3-qa && npm test && npm run test:stress)   # 26 unit + 2 stress
npm test                                              # 29 unit
npm run test:e2e                                      # 11 end-to-end + 3 full-pipeline stress

# End-to-end on the local mirror, with the reference Tray 1/2 doubles
node bin/bookfactory.mjs run-job <inbox-folder> --simulate-upstream \
  --theme-root 02_THEME_PACKS --theme-root 03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/theme-packs
node bin/bookfactory.mjs status

# Standalone preflight of any PDF
node bin/bookfactory.mjs audit-pdf book.pdf --trim A5 --bleed 3 --intent print

# Unattended production mode (needs a service account with access to the Drive root,
# and the real Tray 1/2 agents consuming the bus; omit --simulate-upstream)
node bin/bookfactory.mjs watch-inbox --drive --credentials service-account.json --interval 30
```

---

## Appendix A: Drive locations

| What | Drive |
|---|---|
| Inbox upload: golden | [`01_INBOX_RAW/upload-grade3-fractions-2026-12-01`](https://drive.google.com/drive/folders/17mz7OmjoQI24lr7qrWbudfivVW8urEwp) |
| Inbox upload: Draft 2 | [`01_INBOX_RAW/upload-grade3-fractions-draft2-2026-12-01`](https://drive.google.com/drive/folders/1ouJKhEYrPAEAJkzLTMxZPjmxfk9EDZAN) |
| Outbox: job A | [`07_OUTBOX_PUBLISHED/job-20261201-kby9tm/`](https://drive.google.com/drive/folders/1M89tptC90V4tpCbDSl8zakEHrWKkUB6j) |
| Job A full-colour.pdf | [`10pRLRcOS3r0Gpp28eaBuOrxqY2kERo9y`](https://drive.google.com/file/d/10pRLRcOS3r0Gpp28eaBuOrxqY2kERo9y/view) |
| Job A ink-saving.pdf | [`1-4P44inb40CNBKdhuNWjhhpa8Mz9n9ik`](https://drive.google.com/file/d/1-4P44inb40CNBKdhuNWjhhpa8Mz9n9ik/view) |
| Job A sample.pdf | [`1J6Fcr8mVkhBK10CWnEegNQfgnopBvyZE`](https://drive.google.com/file/d/1J6Fcr8mVkhBK10CWnEegNQfgnopBvyZE/view) |
| Job A release.json / book-metadata.json | [`1fjK0foZ0Y0QFH7Khb1OkdFovBB0xyqiV`](https://drive.google.com/file/d/1fjK0foZ0Y0QFH7Khb1OkdFovBB0xyqiV/view) / [`1weMJOeguxisM_B7Siez8uHFEmU69EYjq`](https://drive.google.com/file/d/1weMJOeguxisM_B7Siez8uHFEmU69EYjq/view) |
| Job A QA report (bus) | [`1v5SirKQl4dHQG7Aaff_h1ni3B6SYFCVq`](https://drive.google.com/file/d/1v5SirKQl4dHQG7Aaff_h1ni3B6SYFCVq/view) |
| Outbox: job B | [`07_OUTBOX_PUBLISHED/job-20261201-2pb2ej/`](https://drive.google.com/drive/folders/1cA7yxdrfmRFe8JLoFL5Y-F67QIGKbvoM) |
| Job B full-colour.pdf / ink-saving.pdf / sample.pdf | [`14IKHEeJV3Vi6woX3foL5uxayG464HTi5`](https://drive.google.com/file/d/14IKHEeJV3Vi6woX3foL5uxayG464HTi5/view) / [`1J_PY7cJI6DSiFq2RwgUVTGZUx3jyh1F9`](https://drive.google.com/file/d/1J_PY7cJI6DSiFq2RwgUVTGZUx3jyh1F9/view) / [`1idq_a9JghAhNvmp4pyTlNS79Wnrg4c8I`](https://drive.google.com/file/d/1idq_a9JghAhNvmp4pyTlNS79Wnrg4c8I/view) |
| Job B QA report (bus) / remediation plan | [`1mwYvbJ_VnkJ3uKiWnqZLeaUITzbsAUU5`](https://drive.google.com/file/d/1mwYvbJ_VnkJ3uKiWnqZLeaUITzbsAUU5/view) / [`1NUTy3Nj9UeJNvuA2ZXP7bnqvoXegs_u6`](https://drive.google.com/file/d/1NUTy3Nj9UeJNvuA2ZXP7bnqvoXegs_u6/view) |
| Job manifests A / B | [`1Iu9MDcpflItyecKJxX3BmA_4ljDCf92h`](https://drive.google.com/file/d/1Iu9MDcpflItyecKJxX3BmA_4ljDCf92h/view) / [`19qpeq6TObEG_gdI0CAcJIYZweEqHlRGB`](https://drive.google.com/file/d/19qpeq6TObEG_gdI0CAcJIYZweEqHlRGB/view) |
| Publish sentinels A / B | [`1FOzRzsQFEACrmvuW44I1x9PyLZU8cz84`](https://drive.google.com/file/d/1FOzRzsQFEACrmvuW44I1x9PyLZU8cz84/view) / [`1u65g0gIXrEh-dXgJ2IjVwOVsayhuDSGw`](https://drive.google.com/file/d/1u65g0gIXrEh-dXgJ2IjVwOVsayhuDSGw/view) |
| Package `tray3-qa` | [`03_PIPELINE_PACKAGES/tray3-qa`](https://drive.google.com/drive/folders/1L8QLwNpxEs_mxv5q9qn0FR9vPt8hlUU4) |
| Package `tray3-orchestrator` | [`03_PIPELINE_PACKAGES/tray3-orchestrator`](https://drive.google.com/drive/folders/16E1r1q_c8ZhtVyeDahgNagfPSLS7U7bM) |
| Reports | [`tray3-orchestrator/reports`](https://drive.google.com/drive/folders/1XkfHtA3Ve3zlDv8j6XelNphePDYfcQj0) |

## Appendix B: Evidence files (`tray3-orchestrator/reports/`)

| File | Content |
|---|---|
| `TRAY3_READINESS_REPORT_2026-12-01.md` | This report |
| `e2e-verification-2026-12-01.json` | Machine-checked verification of both official jobs: states, transitions, sentinels, schema validity, QA, outbox, fingerprints, remediation, inbox Drive IDs |
| `cli-transcript-2026-12-01.txt` | Operator CLI session (§6.4) |
| `drive-sync-manifest-2026-12-01.json` | 224 files: local path → Drive file ID, parent, bytes, md5, sha256, md5 match; plus the 69-entry folder map |
| `../logs/*.log` | Append-only JSONL audit logs (orchestrator and per job) |
| `../../tray3-qa/work/{job}/battery-evidence.json` | Per-check QA evidence and timings |
