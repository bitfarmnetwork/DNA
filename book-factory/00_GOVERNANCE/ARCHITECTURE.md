# BOOK FACTORY — SYSTEM ARCHITECTURE

| Field | Value |
|---|---|
| Document ID | GOV-ARCH-001 |
| Version | 1.0.0 |
| Status | ACTIVE — Phase 0 ratified |
| Issued by | Master Systems Architect & Lead Orchestrator |
| Governs | All 6 agents, all 3 trays, the full `04_DRIVE_IO_BUS` |
| Companion contracts | `STATE_MACHINE.json`, `01_SCHEMA_CONTRACTS/*`, `directives/AGENT_0x_DIRECTIVE.md` |

---

## 1. PURPOSE & SCOPE

Book Factory is an automated publishing pipeline that converts raw uploaded manuscripts (DOCX, PDF, CSV, XLSX, JSON, MD) into storefront-ready, print-compliant PDF editions (full-colour and ink-saving) through a fixed chain of 6 specialist agents. This document defines the topology, the Google Drive synchronization and atomic-handoff rules, the locking regime, and the version-control determinism guarantees. It is the supreme governance document: where an agent directive and this document disagree, this document wins and the conflict must be reported to the orchestrator (AGENT_05).

## 2. SYSTEM TOPOLOGY

```text
                       ┌──────────────────────────────────────────────────────────┐
                       │                    /book-factory/ (Google Drive root)     │
                       └──────────────────────────────────────────────────────────┘
  RAW UPLOADS
  (human / external)         TRAY 1                     TRAY 2                    TRAY 3
 ┌───────────────┐   ┌─────────────────────┐   ┌──────────────────────┐   ┌──────────────────────┐
 │ 01_INBOX_RAW  │──▶│ AGENT_01 EXTRACTOR  │──▶│ 02_STAGE_EXTRACTED   │   │ 03_PIPELINE_PACKAGES │
 │  DOCX PDF CSV │   │ Data Architect &    │   │      │               │   │ tray3-orchestrator   │
 │  XLSX JSON MD │   │ Extraction Engineer │   │      ▼               │   │ (AGENT_05 ORCHESTRA- │
 └───────────────┘   └─────────────────────┘   │ AGENT_02 EDITORIAL   │   │  TOR — job queue,    │
                                               │ Content Architect    │   │  state, retries,     │
                                               └──────────┬───────────┘   │  delivery)           │
                                                          │ 03_STAGE_     └──────────▲───────────┘
                                                          │ VALIDATED                │
                                                          ▼                          │
                                               ┌──────────────────────┐              │
                                               │ AGENT_03 DESIGNER    │              │
                                               │ Book Designer &      │              │
                                               │ HTML/CSS Architect   │              │
                                               └──────────┬───────────┘              │
                                                          │ 04_STAGE_COMPOSED        │
                                                          ▼                          │
                                               ┌──────────────────────┐              │
                                               │ AGENT_04 RENDERER    │              │
                                               │ PDF Print Engine     │              │
                                               │ Specialist           │              │
                                               └──────────┬───────────┘              │
                                                          │ 05_STAGE_RENDERED        │
                                                          ▼                          │
                                               ┌──────────────────────┐   ┌──────────┴───────────┐
                                               │ AGENT_06 QA ENGINEER │──▶│ 06_STAGE_QA_REPORTS  │
                                               │ QA, Validation &     │   └──────────────────────┘
                                               │ Print Compliance     │              │ gate verdict
                                               └──────────────────────┘              ▼
                                                                             ┌──────────────────────┐
                                                                             │ 07_OUTBOX_PUBLISHED  │
                                                                             │ (storefront-ready)   │
                                                                             └──────────────────────┘
```

## 3. TRAY & AGENT MATRIX

| Agent | Codename | Tray | Role | Consumes | Produces |
|---|---|---|---|---|---|
| AGENT_01 | EXTRACTOR | 1 | Data Architect & Extraction Engineer | `01_INBOX_RAW/{job_id}/` | `02_STAGE_EXTRACTED/{job_id}.raw-extracted.json` + `.source-manifest.json` |
| AGENT_02 | EDITORIAL | 1 | Editorial Intelligence & Content Architect | `02_STAGE_EXTRACTED` | `03_STAGE_VALIDATED/{job_id}.validated-book.json` |
| AGENT_03 | DESIGNER | 2 | Book Designer & HTML/CSS Architect | `03_STAGE_VALIDATED` + Theme Pack | `04_STAGE_COMPOSED/{job_id}/` bundle + composed manifest |
| AGENT_04 | RENDERER | 2 | PDF Print Engine Specialist | `04_STAGE_COMPOSED` | `05_STAGE_RENDERED/{job_id}.full-colour.pdf` + `.ink-saving.pdf` + render manifest |
| AGENT_05 | ORCHESTRATOR | 3 | Automation & Pipeline Orchestrator | Entire bus + `jobs/` registry | Job manifests, state transitions, `07_OUTBOX_PUBLISHED` releases |
| AGENT_06 | QA | 3 | QA, Validation & Print Compliance Engineer | `05_STAGE_RENDERED` + `04_STAGE_COMPOSED` | `06_STAGE_QA_REPORTS/{job_id}.qa-report.json` + visual diffs |

## 4. GOOGLE DRIVE SYNC RULES

### 4.1 Canonical root
The single source of truth is the Drive folder `/book-factory/`. Every agent operates exclusively inside this root. Paths in all contracts are root-relative POSIX paths using the numbered prefixes defined in Phase 0. Agents MUST NOT create new top-level directories; new categories require a governance amendment.

### 4.2 Atomic write protocol (MANDATORY for every artifact)
Google Drive sync can expose partially-written files to polling readers. Therefore:

1. **Stage**: write the artifact to its final destination folder with the suffix `.partial` (e.g. `job-20260202-k3x9qz.raw-extracted.json.partial`).
2. **Flush**: ensure the byte stream is complete and durable before proceeding.
3. **Promote**: atomically rename `.partial` → final name. The rename is the atomicity boundary; readers never observe a half-written final-named file.
4. **Sentinel**: after ALL artifacts of the stage are promoted, write the stage completion sentinel using the same `.partial` → rename protocol. The sentinel is written LAST, always.
5. **Immutability**: promoted artifacts are immutable. Corrections are made by the owning agent only, via the idempotent re-run protocol (§4.4), never by in-place edits.

### 4.3 Completion sentinels
A sentinel is a small JSON document `{job_id, stage, artifacts[], sha256{}, written_at, producer}`. Consumers MUST act only when the sentinel for the stage is present; absence means "stage not ready". Polling interval: ≥ 30 seconds; poll for the sentinel, never for modification times.

| Stage | Sentinel name | Written by | Read by |
|---|---|---|---|
| extract | `{job_id}.extract.complete.json` | AGENT_01 | AGENT_02, AGENT_05 |
| validate | `{job_id}.validate.complete.json` | AGENT_02 | AGENT_03, AGENT_05 |
| compose | `{job_id}.compose.complete.json` | AGENT_03 | AGENT_04, AGENT_06, AGENT_05 |
| render | `{job_id}.render.complete.json` | AGENT_04 | AGENT_06, AGENT_05 |
| qa | `{job_id}.qa.complete.json` | AGENT_06 | AGENT_05 |
| publish | `{job_id}.publish.complete.json` | AGENT_05 | Storefront deployment |

### 4.4 Idempotent replacement
The only permitted way to replace an artifact is: (a) hold the stage lock (§5), (b) delete ONLY artifacts whose `{job_id}` prefix and artifact class the agent owns, (c) regenerate deterministically, (d) re-promote via §4.2. Because block IDs and file names are deterministic (see §7), downstream agents can diff old vs. new outputs safely.

### 4.5 Forbidden operations
- Never read `.partial` files.
- Never write into a stage folder you do not own (ownership matrix in §3).
- Never delete or rename upstream inputs (`01_INBOX_RAW` is read-only for all agents).
- Never bypass the sentinel: a consumer that acts on non-sentinel presence is in violation.

## 5. LOCKING & CONCURRENCY

- **Registry**: job manifests live at `03_PIPELINE_PACKAGES/tray3-orchestrator/jobs/{job_id}.job-manifest.json` and conform to `job-manifest.schema.json`. AGENT_05 owns creation; stage agents mutate only their own scoped fields (`lock`, `retries`, `artifacts`, `history` append).
- **Single writer**: at most one agent holds the lease for a job at any time. Lease default 15 minutes, heartbeat every 5 minutes, steal-allowed only after lease expiry + 2 minutes.
- **Concurrency cap**: one active job per agent by default (AGENT_05 may raise it via governance amendment).
- **Contention**: a failed lock acquisition is error `E402 LOCK_CONTENTION` — back off ≥ 60 s and retry; never force a lock.

## 6. STATE MANAGEMENT

The canonical lifecycle is `00_GOVERNANCE/STATE_MACHINE.json`. Summary:

`CREATED → QUEUED_EXTRACT → EXTRACTING → EXTRACTED → QUEUED_VALIDATE → VALIDATING → VALIDATED → QUEUED_COMPOSE → COMPOSING → COMPOSED → QUEUED_RENDER → RENDERING → RENDERED → QUEUED_QA → QA_RUNNING → QA_PASSED → PUBLISHING → PUBLISHED`, with failure branches `*_FAILED` (retryable), `QA_FAILED_RETRYABLE/MANUAL`, `MANUAL_REVIEW`, `QUARANTINED`, `CANCELLED`.

Rules:
1. Only AGENT_05 mutates `state` and performs transitions; workers signal completion via sentinels and manifest `artifacts` entries.
2. Every transition appends a `history` entry (timestamp, actor, from, to, note) — append-only, never rewritten.
3. Illegal transitions are rejected with error `E403 ILLEGAL_TRANSITION` and logged.

## 7. VERSION CONTROL & DETERMINISM

Deterministic hashing makes re-runs safe and diffs meaningful:

| Hash | Formula | Computed by | Purpose |
|---|---|---|---|
| `dataset_hash` | sha256 of `"\n".join(sorted(f"{file_name}:{sha256}" for each source file))` | AGENT_01 | Identity of the input dataset |
| `theme_hash` | sha256 of canonical JSON of `theme.json` + sha256 of `character-manifest.json` | AGENT_03 (recorded by AGENT_02/05) | Identity of the Theme Pack |
| `composed_hash` | sha256 of sorted `(path:sha256)` of all files in the composed bundle | AGENT_03 | Identity of the HTML/CSS bundle |
| `rendered_hash` | sha256 of the PDF byte stream per edition | AGENT_04 | Identity of each PDF |

- A change in `theme_hash` between validate and compose invalidates all stages ≥ compose (re-compose required).
- Published artifacts are immutable; a correction is a NEW job referencing the same `dataset_hash` with an incremented `revision` note in the release document.

## 8. SCHEMA CONTRACTS REGISTRY

| File | `$id` namespace | Version | Producer → Consumer |
|---|---|---|---|
| `raw-extracted.schema.json` | `https://book-factory.local/schemas/raw-extracted.schema.json` | 1.0.0 | AGENT_01 → AGENT_02 |
| `validated-book.schema.json` | `https://book-factory.local/schemas/validated-book.schema.json` | 1.0.0 | AGENT_02 → AGENT_03, AGENT_04 |
| `theme-pack.schema.json` | `https://book-factory.local/schemas/theme-pack.schema.json` | 1.0.0 | Theme authors → AGENT_03 (root = `theme.json`; `$defs/character_manifest_sheet` = `character-manifest.json`) |
| `job-manifest.schema.json` | `https://book-factory.local/schemas/job-manifest.schema.json` | 1.0.0 | AGENT_05 ↔ all agents |
| `qa-report.schema.json` | `https://book-factory.local/schemas/qa-report.schema.json` | 1.0.0 | AGENT_06 → AGENT_05 |

All contracts are JSON Schema Draft 2020-12, `additionalProperties: false` (or `unevaluatedProperties: false` over `oneOf` unions) at every object level unless explicitly opened, and carry `"schema_version"` version guards in instance documents. Schema evolution = archived prior version + governance amendment (`00_GOVERNANCE/amendments/`).

### 8.1 Ratified Amendments
- **GOV-AMEND-001 (v1.0.1, 2026-12-02)** — `00_GOVERNANCE/amendments/GOV-AMEND-001_v1.0.1.md`: ratifies S-02 (`validated-book.schema.json` `$defs.block` `unevaluatedProperties: false`, strict mode `schema_compat: []`), S-01 (7 nullable `$ref` fields via `oneOf` in `job-manifest` & `qa-report`), `_template-theme-pack` OFL WOFF2 fonts + T-01…T-10 Paged.js compliance, and automatic `"verification"` `release_channel` enforcement when upstream test doubles are active. Superseded v1.0.0 schemas archived in `00_GOVERNANCE/amendments/archive/`.

## 9. ERROR TAXONOMY & QUARANTINE

Error codes are namespaced per agent: AGENT_01 `E1xx–E4xx`, AGENT_02 `E5xx`, AGENT_03 `E6xx`, AGENT_04 `E7xx`, AGENT_05 `E8xx`, AGENT_06 `E9xx` (QA check codes `QAC-xxx`). Severity classes: `RETRYABLE` (transient/environmental), `FATAL_INPUT` (malformed/quarantine), `FATAL_SYSTEM` (escalate to MANUAL_REVIEW).

Quarantine procedure (every agent): copy the offending input(s) + a `quarantine-report.json` (job_id, agent, code, evidence, timestamp) into the agent's own package folder `03_PIPELINE_PACKAGES/{tray-x-...}/quarantine/{job_id}/`. Upstream bus artifacts are never modified or moved by the quarantining agent. AGENT_05 converts quarantine events into `*_FAILED` states and drives retry or MANUAL_REVIEW.

## 10. SECURITY & INTEGRITY

1. Verify sha256 of every consumed artifact before use; mismatch ⇒ `E3xx` and halt (never render from suspect data).
2. No external network fetches during compose or render; all fonts, images, and character assets must exist inside the Theme Pack or composed bundle.
3. Font and artwork licenses must be recorded in the Theme Pack (`license` fields); unlicensed assets block publication (QA metadata check).
4. No PII in logs; logs are JSONL, append-only, one file per job per agent.

## 11. PHASE ROADMAP

| Phase | Status | Scope |
|---|---|---|
| Phase 0 — Architecture, Contracts & Directives | ✅ COMPLETE (this document) | Directory tree, 5 schemas, Theme Pack template, 6 directives, state machine |
| FORAGING STATE | ✅ ENTERED | Monitor `00_GOVERNANCE/`, `01_SCHEMA_CONTRACTS/`, `02_THEME_PACKS/`, `04_DRIVE_IO_BUS/01_INBOX_RAW/`; standby for Tray Execution Master Prompts |
| Phase 1 — Tray 1 Execution | ⏳ awaiting Master Prompt | AGENT_01 + AGENT_02 runtime engines |
| Phase 2 — Tray 2 Execution | ⏳ awaiting Master Prompt | AGENT_03 + AGENT_04 runtime engines |
| Phase 3 — Tray 3 Execution | ⏳ awaiting Master Prompt | AGENT_05 + AGENT_06 runtime engines, end-to-end publication |

## 12. GLOSSARY

- **Job**: one book production run, identified by `job_id` (`job-YYYYMMDD-xxxxxx`).
- **Tray**: a grouping of agents by pipeline altitude (1 = ingest/edit, 2 = design/render, 3 = orchestrate/QA).
- **IO Bus**: the numbered `04_DRIVE_IO_BUS` stage folders through which all artifacts flow.
- **Sentinel**: the atomic "stage complete" marker file (§4.3).
- **Theme Pack**: the self-contained design system (typography, colour tokens, print presets, character library) consumed by AGENT_03/04.
- **Edition**: one print variant of a book — `full-colour` or `ink-saving`.
- **Gate**: AGENT_06's pass/fail verdict controlling publication.
- **Foraging state**: post-Phase-0 standby; no code generation; monitor the four indexed directories for incoming assets.
