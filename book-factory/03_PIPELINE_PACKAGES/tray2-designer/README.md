# tray2-designer — AGENT_03 Runtime (`@book-factory/tray2-designer` v1.0.0)

**Owner**: AGENT_03 — Book Designer & HTML/CSS Architect (`00_GOVERNANCE/directives/AGENT_03_DIRECTIVE.md`).
**Tray**: 2. **Bus stage ownership**: writes exclusively to `04_DRIVE_IO_BUS/04_STAGE_COMPOSED/`.

## Capabilities
- Verifies `03_STAGE_VALIDATED` sentinel + strict `validated-book.schema.json` (`E601`) and resolves + validates the Theme Pack (`theme.json` + `character-manifest.json`, `E603` on invalid theme, `E605` on unsupported trim).
- Rewrites trim/margin/duplex `@page` literals and `target_group_presets` typography across A4, A5, Letter, and Custom trims; bundles `@font-face` WOFF2 binaries, READY character art (primary + outline SVG), and lossless native-resolution ITU-R BT.709 grayscale figure derivatives (`*.gray.png`) for `ink-saving`.
- Mechanically verifies zero unresolved `{{tokens}}` (`E602`), zero external network references (`E602`), `css-tree` CSS validity, and 1:1 block coverage; stages in `work/{job_id}/` before atomic promotion to `04_STAGE_COMPOSED/{job_id}/`.

## CLI & Programmatic API
- `bin/tray2-designer.mjs compose <job_id> [--bus-root DIR] [--theme-root DIR]`
- `bin/tray2-designer.mjs watch [--bus-root DIR] [--interval 30] [--once]`
- Exports `runDesignerJob` (lease-holding worker) and `runComposition`.
