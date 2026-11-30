# DNA Baseline Design System (`MASTER.md`)

> Baseline fallback design tokens when building internal tools, shared documentation UIs, or prototypes before a project-specific `design-system/<project-slug>/MASTER.md` is created.

## Aesthetic Direction

- **Mode**: Precision editorial utility — high contrast, crisp typographic hierarchy, calm surfaces, zero decorative slop.
- **Typography**:
  - Sans / UI: `'Archivo'`, `'Atkinson Hyperlegible'`, or platform optical sans (`16px` base, `1.55` body line-height, `-0.02em` display tracking — avoid overused defaults `Inter`, `Roboto`, `Plus Jakarta Sans`, `Geist`, `Space Grotesk`, `Fraunces`).
  - Mono / Data: `'IBM Plex Mono'` with `font-variant-numeric: tabular-nums`.
- **Core Semantic Tokens**:
  - `--color-bg`: `#eef2f5` (light) / `#0c0c0e` (dark)
  - `--color-surface`: `#ffffff` (light) / `#141418` (dark)
  - `--color-border`: `rgba(15, 15, 20, 0.09)` (light) / `rgba(255, 255, 255, 0.09)` (dark)
  - `--color-text`: `#141417` (light) / `#f4f4f6` (dark)
  - `--color-text-muted`: `#52525b` (light) / `#a1a1aa` (dark)
  - `--color-accent`: `#18181b` (light) / `#f4f4f5` (dark)
- **Motion**:
  - Micro-interactions: `160ms cubic-bezier(0.23, 1, 0.32, 1)` (`transform`, `opacity` only).
  - Overlays / popovers: `scale(0.96 -> 1)` + `opacity(0 -> 1)` from trigger `transform-origin`.
