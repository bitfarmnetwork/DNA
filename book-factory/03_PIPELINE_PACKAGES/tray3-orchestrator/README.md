# tray3-orchestrator — AGENT_05 Workspace (ORCHESTRATOR)

**Owner**: AGENT_05 — Automation & Pipeline Orchestrator (see `00_GOVERNANCE/directives/AGENT_05_DIRECTIVE.md`).
**Tray**: 3. **Bus stage ownership**: writes to `04_DRIVE_IO_BUS/07_OUTBOX_PUBLISHED/` and owns the job registry.

## Purpose
Job registry, quarantine registry, and logs for end-to-end orchestration. ~~No runtime engine is built in Phase 0; reserved for the Tray 3 Execution Master Prompt.~~ **Runtime engine delivered by the Tray 3 Execution Master Prompt (v1.0.0, 2026-12-01) — see below.**

## Local layout
| Path | Purpose |
|---|---|
| `jobs/{job_id}.job-manifest.json` | The registry — one schema-valid manifest per job (job-manifest.schema.json) |
| `logs/{job_id}.log` + `orchestrator.log` | Append-only JSONL audit logs |
| `quarantine/{job_id}.registry.json` | Global quarantine registry entries |
| `intake/{folder}.intake.json` + `intake/index.json` | Inbox folder → job_id canonicalisation (folders are never renamed) + dedup decisions |
| `builds/{request_fingerprint}.build.json` | Build registry (idempotency / supersession) |
| `remediation/{job_id}.remediation.json` | Bounded QA feedback-loop plans read by AGENT_03 / AGENT_04 |
| `lib/bus-protocol/` | IO Bus protocol library (storage adapters, atomic writes, sentinels, manifest store + leases, schema registry) shared with AGENT_06 and future Tray 1/2 agents |
| `reports/` | `TRAY3_READINESS_REPORT_2026-12-01.md` (Tray 3 Readiness & End-to-End Pipeline Verification Report) + end-to-end verification evidence, CLI transcript, Drive sync manifest |

## Hard rules
1. Only AGENT_05 mutates manifest `state`, `priority`, `drive.*`, `review_decision`.
2. Every state transition validates against `00_GOVERNANCE/STATE_MACHINE.json` and appends to `history`.
3. Publication requires `gate_status = PASS` from AGENT_06 — no exceptions.
4. All bus writes follow the atomic `.partial` → rename → sentinel protocol.

---

## Implementation (v1.0.0)

Node ≥ 20, ESM, zero build step. `npm install` (pulls `../tray3-qa` and `./lib/bus-protocol` as file dependencies).

### Engine (`src/pipeline.mjs`)
`advance(job)` performs at most one legal transition derived purely from bus truth — sentinels (sha256-verified), leases, retry ledgers, QA verdicts — so a manifest is always a replayable projection of the bus. Every transition goes through `StateMachine.assert()` (loaded at runtime from `STATE_MACHINE.json`; E803 on violation, logged with evidence) and appends `{at, actor, from_state, to_state, note}`.

| Concern | Behaviour |
|---|---|
| Intake | Sealed folder = ≥ 1 accepted source (magic-byte MIME); `ingest-hints.json` validated; job_id `job-YYYYMMDD-xxxxxx` minted (valid provisional names adopted) |
| Leases | 15-min lease, 5-min heartbeat, steal after expiry + 2 min (crash recovery → `*_FAILED` E804 → retry) |
| Field ownership | Enforced on every write: workers touch only `lock`, own `retries`, own `versions` hash, append-only `artifacts`/`history`; mutex-serialised; schema-validated |
| Retries | Workers record `last_error_*`; AGENT_05 schedules `count < 3` retries with 5/15/45-min backoff; FATAL → MANUAL_REVIEW; checksum/tamper → QUARANTINED (+ registry with frozen hashes) |
| Handoff verification | dataset_hash vs intake, lineage hashes, composed_hash recomputation, rendered_hash, QA report audited the current PDF bytes |
| QA feedback loop | FAIL_RETRYABLE → `planRemediation()` → bounded overrides (font scale 0.88–1.0 in 0.04 steps, overflow-wrap, table scale, figure width from DPI evidence, TOC/anchor fixes, render directives) → `QUEUED_COMPOSE`/`QUEUED_RENDER`; non-actionable or exhausted → MANUAL_REVIEW |
| Idempotency | `request_fingerprint = SHA-256(canonical{raw_dataset, theme_pack{id, version, theme_hash, tree_hash}, css_overrides, template_version{theme_version, layout_hash, pipeline_release}})`; identical published/in-flight builds are skipped unless `--force` (new job, `supersedes_job_id` recorded); remediation overrides fold into the `build_fingerprint` |
| Delivery | `07_OUTBOX_PUBLISHED/{job_id}/`: 9 governed artifacts + `{job_id}.sample.pdf` (page subset, named destinations rebuilt, gated by AGENT_06 screen-intent audit) + `{job_id}.book-metadata.json` (Cloudflare R2 object keys + D1 row); every file re-verified; publish sentinel last |

### Google Drive I/O
`GoogleDriveAdapter` (Drive API v3 via `@googleapis/drive`, service-account or ADC credentials): path→folder resolution seeded with the bus folder IDs in `config/orchestrator.config.json`; atomic replacement = upload `{name}.partial` → verify size/md5 → rename previous to `.superseded-*` → rename partial → delete superseded; `createExclusive` arbitration (oldest wins) for manifest mutexes; exponential backoff with jitter on 429/5xx/rate-limit 403. `LocalFsAdapter` mirrors the Drive root for local runs (`.drive-ids.json` maps mirrored inbox files to their real Drive IDs).

### CLI (`bin/bookfactory.mjs`)
```
bookfactory run-job <inbox-folder|job_id> [--force] [--external-upstream] [--simulate-upstream] [--priority p] [--css-overrides f.json]
bookfactory watch-inbox [--interval 30] [--once] [--external-upstream]
bookfactory retry-job <job_id> [--decision reextract|revalidate|recompose|rerender|reqa|cancel] [--now]
bookfactory audit-pdf <file.pdf> [--trim A4|A5|Letter|WxHmm] [--bleed mm] [--intent print|screen] [--expect-color ...]
bookfactory status [job_id]          bookfactory fingerprint <inbox-folder>
global: --bus-root DIR | --drive [--credentials key.json]   --theme-root DIR (repeatable)   --config FILE
```

### Worker Modes & Tests
- **Default (`production`)**: dispatches `AGENT_01..AGENT_04` to the real production packages (`@book-factory/tray1-extractor`, `@book-factory/tray1-editorial`, `@book-factory/tray2-designer`, `@book-factory/tray2-renderer`) and `AGENT_06` to `@book-factory/tray3-qa`, under strict schema mode (`schema_compat: []`) and `release_channel: "production"`.
- **`--external-upstream`**: leaves `AGENT_01..AGENT_04` unregistered in-process so standalone `watch` daemons (`tray1-extractor watch`, `tray1-editorial watch`, `tray2-designer watch`, `tray2-renderer watch`) claim leases and emit sentinels over the shared Drive/local bus.
- **`--simulate-upstream`**: registers `test/harness/reference-workers/` fault-injection test doubles and forces `release_channel: "verification"`.

`npm test` — 29 unit tests · `npm run test:e2e` — 18 end-to-end & stress runs (including `real-pipeline.test.mjs` over the real non-simulated 6-agent runtime).
