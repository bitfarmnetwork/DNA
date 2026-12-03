# tray2-renderer — AGENT_04 Runtime (`@book-factory/tray2-renderer` v1.0.0)

**Owner**: AGENT_04 — PDF Print Engine Specialist (`00_GOVERNANCE/directives/AGENT_04_DIRECTIVE.md`).
**Tray**: 2. **Bus stage ownership**: writes exclusively to `04_DRIVE_IO_BUS/05_STAGE_RENDERED/`.

## Capabilities
- Verifies `04_STAGE_COMPOSED` sentinel + `composed_hash` (`E701`) and enforces `embed: true` font file presence (`E702` — zero silent fallback).
- Renders `full-colour` and `ink-saving` editions in fresh zero-network Playwright Chromium contexts driving Paged.js `0.4.3`, with a 3-iteration post-pagination DOM probe & fix loop (orphan headings -> `break-before: page`, leading blank suppression, TOC anchor resolution, duplex margin verification; `E703` on persistent orphans, `E706` on engine timeout).
- Enforces edition page-count parity (`E704` with `recompose_required`), stamps centred `TrimBox` + `BleedBox` and deterministic PDF metadata via `pdf-lib`, stages in `work/{job_id}/`, and promotes `{job_id}.{edition}.pdf` + `{job_id}.render-manifest.json` + sentinel atomically.

## CLI & Programmatic API
- `bin/tray2-renderer.mjs render <job_id> [--bus-root DIR] [--theme-root DIR]`
- `bin/tray2-renderer.mjs watch [--bus-root DIR] [--interval 30] [--once]`
- Exports `runRendererJob` (lease-holding worker) and `runRender`.
