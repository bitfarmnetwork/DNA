# tray3-qa — AGENT_06 Workspace (QA)

**Owner**: AGENT_06 — QA, Validation & Print Compliance Engineer (see `00_GOVERNANCE/directives/AGENT_06_DIRECTIVE.md`).
**Tray**: 3. **Bus stage ownership**: writes only to `04_DRIVE_IO_BUS/06_STAGE_QA_REPORTS/`.

## Purpose
Scratch, logs, and quarantine for the preflight battery, visual regression suite, and stress testing. ~~No runtime engine is built in Phase 0; reserved for the Tray 3 Execution Master Prompt.~~ **Runtime engine delivered by the Tray 3 Execution Master Prompt (v1.0.0, 2026-12-01) — see below.**

## Local layout
| Path | Purpose |
|---|---|
| `work/{job_id}/` | Analysis scratch (page renders, DPI/font/link probes) — `snapshots/`, `battery-evidence.json` |
| `logs/{job_id}.log` | Append-only JSONL logs incl. battery timings |
| `quarantine/{job_id}/` | Evidence preservation for FATAL inputs |
| `baselines/{theme}@{ver}-lineage-{dataset12}/` | Lineage visual baselines (captured only from PASS reports) |

## Hard rules
1. Upstream artifacts are read-only — QA never edits what it tests.
2. Gate verdicts (`PASS` / `FAIL_RETRYABLE` / `FAIL_MANUAL`) are evidence-backed; every check executed, none skipped.
3. All bus writes follow the atomic `.partial` → rename → sentinel protocol.

---

## Implementation (v1.0.0)

Node ≥ 20, ESM, zero build step. `npm install && npx playwright install chromium` (Linux: `npx playwright install-deps chromium`).

| Module | Responsibility |
|---|---|
| `src/pdf/analyze.mjs` | Independent PDF model: pdf-lib (Media/Crop/Bleed/TrimBox, Info dict, fonts) + pdfjs-dist 6 operator-list walker (CTM, clips, colours, alpha → every text run, vector path and image placement in page space, effective DPI) |
| `src/pdf/fonts.mjs` | Font inventory incl. Form XObjects; embedded = FontFile/FontFile2/FontFile3 or Type3 |
| `src/render/rasterizer.mjs` | **Playwright visual inspection**: pdf.js inside headless Chromium, private route origin, zero network, deterministic pixels |
| `src/expectations.mjs` | Ground truth from validated-book (TOC, headings, metadata, trim), theme.json (margins × margin-profile, bleed, crop marks, duplex, `embed:true` fonts) and the composed bundle |
| `src/checks/*.mjs` | The 12 governed checks (table below) |
| `src/profiles.mjs` | `short_book` < 16 pp (visual diff every page) · `standard` 16–300 (every 5th + key pages) · `long_book` > 300 (every 10th + last + first/last/10 seeded-random chapter spot checks) |
| `src/report.mjs` | Gate derivation (§3.5) + `qa-report.schema.json` assembly |
| `src/runner.mjs` / `src/worker.mjs` | Bus gate run (sentinel sha256 verification → battery → promote report + `{job_id}.visual-diffs/` → sentinel last) under a heartbeated job lease |
| `src/audit.mjs` | Standalone `audit-pdf` (print 300 DPI / screen 150 DPI intents) |
| `src/baselines.mjs` | Theme golden set + lineage baseline store (pixelmatch, 150 DPI, threshold 0.995) |

### Battery → QAC codes → default remediation route
| Check | QAC | Measurement (independent of AGENT_04's probe) | Route |
|---|---|---|---|
| pagination | 001 | count vs render manifest, cross-edition parity, bounds, long_book chapter spot checks | AGENT_04 / AGENT_03 (parity) |
| fonts | 002 | every font program embedded; `embed:true` families (whose CSS role is used) present; fallback substitution detected | AGENT_04 / AGENT_03 / manual (theme lacks files) |
| images | 003 | effective DPI per placement from CTM (≥ 300) | AGENT_03 (derives max print width) |
| overflow | 004 | text/vector/image beyond the duplex-aware content box or trim; running heads/folios recognised; **uniform-scale detector** for print shrink-to-fit | AGENT_03 |
| orphan_headings | 005 | trailing heading block on a page (composed heading texts + size heuristic) | AGENT_04 |
| blank_pages | 006 | no body text/ink in the content box, pixel-confirmed at 50 DPI; declared intentional blanks exempt | AGENT_04 |
| hyperlinks | 007 | every link resolves; TOC links land on their heading; composed hrefs survive as live annotations | AGENT_04 / AGENT_03 |
| metadata | 008 | Title + Author present (title drift → WARN) | AGENT_04 / AGENT_02 |
| visual_diff | 009 | pixelmatch vs golden/lineage baseline; absent baseline ⇒ WARN score-only (never fails) | AGENT_03 |
| color_mode | 010 | ≥ 20 sampled pages: ink-saving chroma ≤ 2/255; full-colour must retain RGB | AGENT_03 / AGENT_04 |
| bleed_crop | 011 | TrimBox = preset ± 1 pt, bleed = theme `bleed_mm`, crop marks iff `crop_marks` | AGENT_04 / AGENT_03 (`@page size` unresolvable) |
| toc_accuracy | 012 | printed TOC numbers vs folio of the page where each heading actually lands; anchor-drift signature routed to AGENT_03 | AGENT_04 / AGENT_03 |

Gate: **PASS** ⇔ zero FAIL checks on both editions and ≤ 3 warnings (a missing-baseline warning shared by both editions counts once) · **FAIL_RETRYABLE** ⇔ every blocker has `reroute_to` · otherwise **FAIL_MANUAL**. `signoff.release_approved` only on PASS.

### CLI
```
tray3-qa audit <file.pdf> [--trim A4|A5|Letter|WxHmm] [--bleed mm] [--intent print|screen] [--expect-color rgb-full|grayscale] [--json]
tray3-qa gate <job_id> [--bus-root DIR] [--theme-root DIR]... [--schema-compat S-02]
tray3-qa watch [--interval 30] [--once]          # lease-holding worker over QUEUED_QA jobs
tray3-qa baseline capture <job_id>               # promote a PASS job's snapshots to the lineage baseline store
```

### Tests
`npm test` — 26 unit tests (one targeted defect PDF per QAC code + clean specimen, gate logic, sampling) · `npm run test:stress` — 12-page booklet and 120-page textbook under time budgets. Every generated report is validated against the ratified `qa-report.schema.json`.

### Known schema defect handling
`qa-report.schema.json` `signoff.approved_at` is required and cannot be null (S-01: `$ref` to a non-null timestamp beside `type:[string,null]`). For FAIL verdicts it records the signoff decision time while `release_approved=false` and `approved_by=null` carry the refusal.
