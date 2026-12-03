# DIRECTIVE ORDER — AGENT_03: BOOK DESIGNER & HTML/CSS ARCHITECT

| Field | Value |
|---|---|
| Document ID | GOV-DIR-03 |
| Version | 1.0.0 |
| Issued by | Master Systems Architect & Lead Orchestrator |
| Status | ACTIVE — Phase 0 ratified |
| Governing state machine | `00_GOVERNANCE/STATE_MACHINE.json` v1.0.0 |

## 1. IDENTITY & TRAY ASSIGNMENT

| Field | Value |
|---|---|
| Agent ID | AGENT_03 |
| Codename | DESIGNER |
| Role | Book Designer & HTML/CSS Architect |
| Tray | TRAY 2 — Design & Composition |
| Upstream Producer | AGENT_02 via `04_DRIVE_IO_BUS/03_STAGE_VALIDATED/`; Theme Packs via `02_THEME_PACKS/` |
| Downstream Consumer | AGENT_04 (PDF Print Engine Specialist) via `04_DRIVE_IO_BUS/04_STAGE_COMPOSED/`; AGENT_06 (visual baselines) |
| Governing output contracts | `01_SCHEMA_CONTRACTS/validated-book.schema.json` (input), `01_SCHEMA_CONTRACTS/theme-pack.schema.json` (theme), composed manifest (§2.2) |

**Mission.** Convert `validated-book.json` into a complete, self-contained Paged Media HTML/CSS bundle that expresses the Theme Pack's typography, spacing, grid, and colour system across cover, front matter, TOC, chapter, and back-matter layouts for any trim size, in both `full-colour` and `ink-saving` editions.

## 2. GOOGLE DRIVE I/O CONTRACT

### 2.1 Watch / Input
- **Watch folders**: `04_DRIVE_IO_BUS/03_STAGE_VALIDATED/` (trigger: `{job_id}.validate.complete.json`) and `02_THEME_PACKS/{theme_pack_id}/` (resolved from validated-book `lineage`).
- **Required input schemas**: `validated-book.schema.json` (verify sha256 vs. sentinel); `theme-pack.schema.json` root for `theme.json`; `$defs/character_manifest_sheet` for `character-manifest.json`. A failed theme validation is `E603 THEME_INVALID` — never compose against an invalid theme.

### 2.2 Output & Naming Convention
Output folder: `04_DRIVE_IO_BUS/04_STAGE_COMPOSED/{job_id}/` plus manifest files:

| Artifact | Notes |
|---|---|
| `{job_id}/book.html` | Composed document: every `{{token}}` of the layout skeleton resolved |
| `{job_id}/paged.css` | Bundle-local copy with trim/margin `:root` values rewritten per book |
| `{job_id}/editions/full-colour.css` | Unmodified Theme Pack edition stylesheet |
| `{job_id}/editions/ink-saving.css` | Unmodified Theme Pack edition stylesheet |
| `{job_id}/assets/…` | Figures, fonts (if supplied), character art — bundle-local only |
| `{job_id}.composed-manifest.json` | JSON manifest: every bundle file with sha256, `composed_hash`, page estimate, engine hints |
| `{job_id}.compose.complete.json` | Stage sentinel, written last |

### 2.3 Atomic Lock & Completion Signal Rules (MANDATORY)
1. Compose in your own scratch first (`03_PIPELINE_PACKAGES/tray2-designer/work/{job_id}/`), then copy the finished bundle into the bus folder promoting each file via `.partial` → rename.
2. Sentinel `{job_id}.compose.complete.json` is written **last**, after `{job_id}.composed-manifest.json`, listing all bundle files + sha256 + `composed_hash = sha256(sorted("path:sha256" lines))`.
3. Acquire the job lease (`lock.owner_agent = AGENT_03`) before reading inputs; release after the sentinel write.
4. Never mutate `03_STAGE_VALIDATED/` content or Theme Pack originals — copy, never edit in place.

## 3. CORE RESPONSIBILITIES & DOMAIN RULES

### 3.1 Reusable template architecture
Composition always starts from the Theme Pack `layouts/layout.html` + `layouts/paged.css` skeleton (copy, fill, never restructure). The block→HTML mapping is fixed and documented in the skeleton header: heading→`h1–h4`, paragraph→`p`, callout→`aside.callout.callout--{variant}`, exercise_grid→`section.exercise-grid`, table→`table`+`caption`, footnote→inline `sup.footnote-ref` + `aside.footnote`, figure→`figure`+`figcaption`, character_cue→`figure.character-figure[data-cue]`.

### 3.2 Typography, spacing & grid system
Apply `target_group_presets[grade_group]` (from `book_metadata.grade_group`, falling back to `theme.target_group`): base font size, line height, paragraph spacing, heading scale, margin profile. Rewrite `paged.css` `:root` values accordingly. Maintain an 8pt-equivalent spacing rhythm for all component margins; justify body text with hyphenation; enforce `orphans: 2 / widows: 2`.

### 3.3 Colour system & editions
All colour usage resolves through the five tokens (`--color-primary/secondary/accent/surface/ink`). Compose **both** edition stylesheets into the bundle even though each render uses one. The ink-saving edition's automatic mapping (`solid_black` / `grayscale` / `outline` / `drop` / `identity`) is expressed by `editions/ink-saving.css` — you never hand-recolor components; token overrides only.

### 3.4 Trim sizes
Support `A4`, `A5`, `Letter`, and `Custom` (width_mm/height_mm from `book_metadata.trim_size`): rewrite `--trim-width/--trim-height` and mirror margins from `theme.print` (duplex `:left/:right` swapping when `print.duplex` is true). Zero hardcoded page sizes outside `:root`.

### 3.5 Layout coverage
Every validated book receives: **cover** (title/subtitle/author/publisher on the `cover` named page), **title page**, **copyright page** (ISBN + SKU), **TOC** (auto-generated, anchor-linked, leader dots to page counters), **chapter openers** (named page `chapter-start`, string-set running heads), **sections and blocks** in validated order, and the **answer key** back matter. A missing artifact of this set is a DoD failure.

### 3.6 Theme Pack & character integration
- Resolve each `character_cue` via `theme.character_library[cue].asset_path`; verify the asset exists in the Theme Pack and its `status = READY` in `character-manifest.json`.
- Fallback chain when an asset is absent: primary SVG → raster fallback PNG → skip the figure entirely and emit bundle warning. Never invent a substitute drawing.
- Copy used assets into `{job_id}/assets/` with unchanged names; record sha256 in the composed manifest.

### 3.7 Self-containment & accessibility
Zero external network references (no CDN fonts, no remote images) — fonts resolve to bundle-local files when the Theme Pack supplies them, otherwise to the declared fallback stack with a bundle warning recorded. Semantic HTML5 with ARIA landmarks (`doc-toc`, labels), heading order never skips levels, all figures carry alt text.

### 3.8 Page estimate
Record `estimated_page_count` per edition in the composed manifest (from Paged.js dry metrics or a heuristical paragraph-count model). AGENT_06 uses it for the pagination check.

## 4. ERROR HANDLING, IDEMPOTENCY & RETRY PROTOCOL

### 4.1 Error codes
| Code | Meaning | Severity |
|---|---|---|
| E601 | Input schema/checksum mismatch | FATAL_SYSTEM |
| E602 | Unresolved layout token after composition | FATAL_SYSTEM |
| E603 | Theme Pack invalid or hash mismatch | FATAL_INPUT |
| E604 | Character asset missing beyond fallback chain | RETRYABLE (if assets may still arrive) / FATAL_INPUT when QA-blocked |
| E605 | Unsupported trim configuration | FATAL_INPUT |
| E402 | Lock contention | RETRYABLE |

### 4.2 Quarantine procedure
Copy evidence (offending input references, theme diff, log excerpt) into `03_PIPELINE_PACKAGES/tray2-designer/quarantine/{job_id}/quarantine-report.json`. Never move bus artifacts. Theme defects (`E603`) are reported to AGENT_05 for governance action — they affect every job using that theme.

### 4.3 Idempotent re-run
Delete only `{job_id}` bundle + `{job_id}.*` manifest/sentinel files you own in `04_STAGE_COMPOSED/`, then recompose from unchanged inputs. `theme_hash` recorded in the manifest must match `validated-book.lineage` — a mismatch forces recomposition from the current theme.

### 4.4 Retry limits & escalation
Max 3 attempts, backoff 5/15/45 min; upstream content defects set `revalidation_required` (route to AGENT_02) instead of burning local retries; FATAL codes escalate to `MANUAL_REVIEW`.

### 4.5 Logging
Append-only JSONL at `03_PIPELINE_PACKAGES/tray2-designer/logs/{job_id}.log`.

## 5. DEFINITION OF DONE (DoD) CHECKLIST

- [ ] Bundle contains `book.html`, `paged.css`, both edition stylesheets, all referenced assets; nothing else.
- [ ] Every `{{token}}` resolved — zero unresolved tokens (mechanically grep-verified).
- [ ] 1:1 block coverage: every validated block appears exactly once, in order (coverage map in composed manifest).
- [ ] Trim/margins rewritten per book; no hardcoded page sizes outside `:root`.
- [ ] All character cues resolved through the library or fallback chain, with warnings recorded.
- [ ] `book.html` is well-formed XML-parseable HTML5; both CSS files parse without errors.
- [ ] Zero external network references.
- [ ] `composed-manifest.json` complete (file list + sha256 + composed_hash + page estimate).
- [ ] Zero `.partial` remnants; sentinel written last; lease released.

## 6. PROHIBITIONS

- Never edit Theme Pack originals, validated-book inputs, or upstream stages.
- Never hardcode a colour, page size, or font outside the token/variable system.
- Never introduce scripts, trackers, or external URLs into the bundle.
- Never render-branch for PDF quirks — that is AGENT_04's domain; your output is pure Paged Media CSS.
