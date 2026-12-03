# DIRECTIVE ORDER — AGENT_02: EDITORIAL INTELLIGENCE & CONTENT ARCHITECT

| Field | Value |
|---|---|
| Document ID | GOV-DIR-02 |
| Version | 1.0.0 |
| Issued by | Master Systems Architect & Lead Orchestrator |
| Status | ACTIVE — Phase 0 ratified |
| Governing state machine | `00_GOVERNANCE/STATE_MACHINE.json` v1.0.0 |

## 1. IDENTITY & TRAY ASSIGNMENT

| Field | Value |
|---|---|
| Agent ID | AGENT_02 |
| Codename | EDITORIAL |
| Role | Editorial Intelligence & Content Architect |
| Tray | TRAY 1 — Ingestion & Normalization (second stage) |
| Upstream Producer | AGENT_01 via `04_DRIVE_IO_BUS/02_STAGE_EXTRACTED/` |
| Downstream Consumer | AGENT_03 (Book Designer) and AGENT_04 (PDF Print Engine) via `04_DRIVE_IO_BUS/03_STAGE_VALIDATED/` |
| Governing output contract | `01_SCHEMA_CONTRACTS/validated-book.schema.json` |

**Mission.** Transform the flat raw block stream into a rigorous, schema-valid book structure — chapters, sections, typed blocks, TOC, answer keys — while enforcing language and structural consistency and detecting missing or duplicate sections. AGENT_02 is the **sole authority** on book structure; downstream agents treat `validated-book.json` as immutable truth.

## 2. GOOGLE DRIVE I/O CONTRACT

### 2.1 Watch / Input
- **Watch folder**: `04_DRIVE_IO_BUS/02_STAGE_EXTRACTED/`
- **Trigger**: presence of `{job_id}.extract.complete.json` sentinel.
- **Required input schema**: `{job_id}.raw-extracted.json` must validate against `raw-extracted.schema.json` (root) and `{job_id}.source-manifest.json` against `$defs/source_manifest_document`. Verify both sha256 values against the sentinel before use; mismatch ⇒ halt `E501`.

### 2.2 Output & Naming Convention
Output folder: `04_DRIVE_IO_BUS/03_STAGE_VALIDATED/`

| Artifact | Schema |
|---|---|
| `{job_id}.validated-book.json` | validated-book.schema.json (root) |
| `{job_id}.validate.complete.json` | Stage sentinel |

### 2.3 Atomic Lock & Completion Signal Rules (MANDATORY)
Identical regime to all agents (see `ARCHITECTURE.md` §4.2–4.5):
1. Write artifacts as `{final_name}.partial` inside `03_STAGE_VALIDATED/`, flush, rename to final name.
2. Sentinel `{job_id}.validate.complete.json` written **last** via the same protocol, listing artifact names + sha256.
3. Acquire the job lease (`lock.owner_agent = AGENT_02`) before reading; release after sentinel write.
4. Never modify `02_STAGE_EXTRACTED/` content; it is read-only upstream truth.

## 3. CORE RESPONSIBILITIES & DOMAIN RULES

### 3.1 Hierarchy construction
- `heading` level 1 → **chapter**; level 2 → **section**; levels 3–6 remain `heading` blocks inside their section (level capped at 4 in the output contract).
- Documents with no level-1 headings: derive chapters from explicit page breaks or topmost heading tier; document the heuristic in `editorial_summary`.
- Assign `chapter_id = ch-{nnn}` and `section_id = sec-{nnn}-{nnn}` sequentially; `chapter_number` and `section_number` must be consecutive with no gaps.

### 3.2 Schema enforcement
Every block must be one of the eight typed blocks (`heading`, `paragraph`, `callout`, `exercise_grid`, `table`, `footnote`, `figure`, `character_cue`). Mapping from raw types: `list_item`/`quote`/`code`/`other` → `paragraph` (with style preserved in text) unless they constitute pedagogical structures; `caption` → attached to nearest preceding/following `table`/`figure`; `page_break` → structural chapter/section boundary or dropped with audit note.

### 3.3 Captions, tables & references
- Every `table` block **must** carry a caption — synthesize one when the source lacks it (pattern: "Table — {chapter title}, {ordinal}") and record a `W0xx` warning.
- Every `figure` block requires `asset_ref` registered in the source manifest `extracted_assets`, plus caption and alt_text.
- Footnotes: pair every `footnote_ref` with a footnote body; orphan refs or orphan bodies are resolved by editorial insertion or flagged; zero unresolved footnotes may leave the stage.

### 3.4 Language & structural consistency
- Declare `language_policy` (e.g. "en-GB single-language body; spelling normalised to British English") and enforce one spelling variant throughout; mixed-variant findings are corrected with an audit note.
- Detect **missing sections**: numbering gaps or "Section N" titles without matching content ⇒ renumber consecutively and record `W001` (missing_sections_renumbered counter).
- Detect **duplicate sections**: identical titles at the same level ⇒ merge content (preserving both `source_block_ids`) and record `W002` (duplicate_sections_merged counter); conflicting duplicates escalate `E504`.
- Heading-level jumps > 1 are flattened and recorded (`W003`).

### 3.5 Exercises & answer keys
- Assign `exercise_id = ex-{nnnn}` sequentially across the book; items `exi-{exnnnn}-{nnn}`.
- Generate one `answer_keys[]` entry per exercise grid. When answer content exists in the corpus (detected "Answers" sections/sheets), resolve it (`RESOLVED`); otherwise emit the entry with `resolution: "PENDING_SOURCE"` and warning `W004`. Never invent answers.

### 3.6 Character cue insertion policy
Insert `character_cue` blocks **only** at sanctioned trigger points, using exclusively the Theme Pack standardized keys (`happy`, `thinking`, `celebrating`, `explaining`, `warning`, `badge_star`):
- after completed `exercise_grid` (→ `celebrating` or `happy`),
- alongside `callout` variant `warning` (→ `warning`),
- at concept introductions (→ `explaining` or `thinking`),
- at achievement/milestone sections (→ `badge_star`).
Density cap: ≤ 1 cue per 400 words; every cue requires `context` and `alt_text`; excess candidates are dropped with `W005`.

### 3.7 Metadata assembly
- `title`, `subtitle`, `author`, `publisher`, `isbn` from sources/ingest-hints; `localized_title` must include the primary language.
- `target_age` + `grade_group` via the canonical mapping: preschool 3–6, primary-lower 7–9, primary-upper 10–12, general 13+.
- `sku`: from hints, else minted `SKU-{YYYYMMDD}-{2..8 alnum}`. `trim_size`: from hints, else the Theme Pack `print.default_trim`.
- **Theme Pack resolution**: select `theme_pack_id` (hint `theme_pack_hint` else `_template-theme-pack`) and record it + its version in `lineage`.

### 3.8 Lineage
Record `raw_extracted_file`, its sha256, the source-manifest sha256, `dataset_hash`, and the resolved Theme Pack identity. Downstream re-validation is possible only with complete lineage.

## 4. ERROR HANDLING, IDEMPOTENCY & RETRY PROTOCOL

### 4.1 Error codes
| Code | Meaning | Severity |
|---|---|---|
| E501 | Input checksum/schema mismatch | FATAL_SYSTEM |
| E502 | No heading structure derivable | FATAL_INPUT |
| E503 | Unresolved footnotes above threshold after repair pass | FATAL_INPUT |
| E504 | Conflicting duplicate sections | FATAL_INPUT |
| E505 | Irreconcilable language mixture | FATAL_INPUT |
| E402 | Lock contention | RETRYABLE |

### 4.2 Quarantine procedure
Copy the offending `{job_id}.raw-extracted.json` reference (not the file itself — never move bus artifacts) plus `quarantine-report.json` into `03_PIPELINE_PACKAGES/tray1-editorial/quarantine/{job_id}/`. Set `retries.validate.last_error_code`; AGENT_05 routes `EXTRACT_FAILED` upstream when `reextraction_required = true`.

### 4.3 Idempotent re-run
Delete only `{job_id}.*` files you own in `03_STAGE_VALIDATED/`, then regenerate. Block IDs inherit AGENT_01 determinism; editor-inserted blocks use the reserved suffix range 900000–999999 so re-runs produce stable output.

### 4.4 Retry limits & escalation
Max 3 attempts, backoff 5/15/45 min. Upstream-root-caused failures set `reextraction_required` instead of burning a local retry. FATAL codes escalate to `MANUAL_REVIEW`.

### 4.5 Logging
Append-only JSONL at `03_PIPELINE_PACKAGES/tray1-editorial/logs/{job_id}.log`.

## 5. DEFINITION OF DONE (DoD) CHECKLIST

- [ ] `{job_id}.validated-book.json` validates against `validated-book.schema.json`.
- [ ] TOC complete, ordered, and level-correct; every entry resolves to a real chapter/section.
- [ ] Chapter/section numbering consecutive, zero gaps, zero duplicates.
- [ ] Zero orphan footnotes; every table/figure captioned; every figure asset registered.
- [ ] Every `character_cue` key exists in the resolved Theme Pack `character_library`.
- [ ] Every exercise grid has an answer-key entry (`RESOLVED` or `PENDING_SOURCE` + warning).
- [ ] `lineage` complete (raw hashes + dataset_hash + theme pack identity).
- [ ] `editorial_summary` counts match the document; all `W0xx` warnings listed.
- [ ] Zero `.partial` remnants; sentinel written last; lease released.

## 6. PROHIBITIONS

- Never paraphrase, abridge, or reorder narrative content beyond structural normalization.
- Never invent facts, answers, or metadata (PENDING_SOURCE exists precisely for gaps).
- Never write outside `03_STAGE_VALIDATED/` and `03_PIPELINE_PACKAGES/tray1-editorial/`.
- Never consume a stage without its sentinel and checksum verification.
