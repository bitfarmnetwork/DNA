# tray1-extractor — AGENT_01 Runtime (`@book-factory/tray1-extractor` v1.0.0)

**Owner**: AGENT_01 — Data Architect & Extraction Engineer (`00_GOVERNANCE/directives/AGENT_01_DIRECTIVE.md`).
**Tray**: 1. **Bus stage ownership**: writes exclusively to `04_DRIVE_IO_BUS/02_STAGE_EXTRACTED/`.

## Capabilities
- Lossless multi-format ingestion across **DOCX**, **PDF** (`pdfjs-dist` text layer + 1-based `provenance.page` + `needs_ocr`/`E202`), **XLSX** (multi-sheet + Excel date serial normalization), **CSV**, **JSON** (block arrays, `{blocks}`, `{chapters}`), and **Markdown** (CommonMark + GFM tables, preserved code indentation, footnotes).
- Magic-byte MIME verification (`E101` corrupt container, `E102` malformed OOXML XML, `E103` password/encrypted container, `E205` unsupported JSON shape, `E303` pre/post/inbox SHA-256 breach).
- Deterministic `block_id`s, 8,000-char sentence-boundary splitting (`continuation`), exact (`merged`) + near-duplicate (`flagged`) adjudication, and canonical `dataset_hash`.

## CLI & Programmatic API
- `bin/tray1-extractor.mjs extract <job_id> [--bus-root DIR] [--no-lease]`
- `bin/tray1-extractor.mjs watch [--bus-root DIR] [--interval 30] [--once]`
- Exports `runExtractorJob` (lease-holding worker) and `runExtraction`.
