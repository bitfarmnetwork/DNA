# tray1-editorial — AGENT_02 Runtime (`@book-factory/tray1-editorial` v1.0.0)

**Owner**: AGENT_02 — Editorial Intelligence & Content Architect (`00_GOVERNANCE/directives/AGENT_02_DIRECTIVE.md`).
**Tray**: 1. **Bus stage ownership**: writes exclusively to `04_DRIVE_IO_BUS/03_STAGE_VALIDATED/`.

## Capabilities
- Consumes `02_STAGE_EXTRACTED` only after sentinel + SHA-256 + schema verification (`E501`).
- Builds consecutive chapter/section hierarchy (`ch-NNN` / `sec-NNN-NNN`), promoting topmost heading tiers or explicit page breaks when H1 is absent (`W003`), renumbering missing sections (`W001`), merging duplicate sections (`W002`) or escalating conflicting duplicates (`E504`).
- Pairs inline footnote anchors with `footnote` blocks (`E503`), synthesizes missing table captions (`W006`), enforces BCP-47 spelling variants (`W007`) and language script consistency (`E505`), resolves exercise answer keys from CSV/XLSX (`RESOLVED` vs `PENDING_SOURCE` `W004`), and inserts sanctioned `character_cue`s (`<= 1 per 400 words`, `W005`).
- Validates `{job_id}.validated-book.json` against `validated-book.schema.json` v1.0.1 in strict mode (`unevaluatedProperties: false`).

## CLI & Programmatic API
- `bin/tray1-editorial.mjs validate <job_id> [--bus-root DIR] [--theme-root DIR]`
- `bin/tray1-editorial.mjs watch [--bus-root DIR] [--interval 30] [--once]`
- Exports `runEditorialJob` (lease-holding worker) and `runEditorial`.
