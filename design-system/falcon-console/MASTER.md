# Design System: FALCON-01 Telemetry Console (`MASTER.md`)

- **Project**: `projects/falcon-console/`
- **Mission**: `FALCON-M001-status-console`
- **Mode**: Operate / Read — Mission-Control Editorial Precision

## 1. Aesthetic Direction

Inspired by aerospace flight-ops telemetry manuals and Swiss railway schedules: cool mineral-slate ground (`#eef2f5`), crisp instrument sheet (`#ffffff`), hairline structural dividers, high-contrast navy-slate ink (`#10202e`), and zero decorative chrome or neon gradients.

## 2. Typography

- **Primary UI & Headings**: `'Archivo'`, `'Segoe UI'`, sans-serif
- **Telemetry, IDs, Paths & Commands**: `'IBM Plex Mono'`, `'SFMono-Regular'`, monospace (`font-variant-numeric: tabular-nums`)
- **Scale**:
  - `--text-xs`: `0.75rem` (`12px`, metadata/badges only, never body prose)
  - `--text-sm`: `0.875rem` (`14px`, compact table cells & code paths)
  - `--text-base`: `1rem` (`16px`, `1.55` line-height, `<= 72ch` measure)
  - `--text-lg`: `1.25rem` (`20px`, `1.3` line-height, section subheads)
  - `--text-xl`: `1.625rem` (`26px`, `-0.02em` tracking, panel titles)
  - `--text-2xl`: `2.125rem` (`34px`, `-0.025em` tracking, masthead title)

## 3. Semantic Color Tokens (WCAG AA Verified)

| Token | Value | Usage & Contrast |
|---|---|---|
| `--color-bg` | `#eef2f5` | Cool aerospace mineral-slate ground |
| `--color-surface` | `#ffffff` | Primary workspace sheet |
| `--color-surface-subtle` | `#e2e8ee` | Table headers, code pills, inactive controls |
| `--color-border` | `#cbd5df` | Hairline structural dividers |
| `--color-ink` | `#10202e` | Primary copy (`16.1:1` on `--color-surface`) |
| `--color-ink-muted` | `#435668` | Secondary labels (`7.5:1` on `--color-surface`) |
| `--color-accent` | `#134e4a` | Primary active control & focus ring (`9.4:1`) |
| `--color-on-accent` | `#f4fbf9` | Text on active controls |
| `--color-ok-bg` / `--color-ok-ink` | `#e3f5ec` / `#14532d` | `COMPLETED` / `APPROVED` status (`8.1:1`) |
| `--color-warn-bg` / `--color-warn-ink` | `#fef3c7` / `#78350f` | `IN_PROGRESS` / `CANDIDATE` quarantine (`7.9:1`) |

## 4. Motion & Interaction Rules

- **Composite-only properties**: `transform` and `opacity` at `160ms cubic-bezier(0.23, 1, 0.32, 1)`.
- **Touch & Keyboard**: Interactive controls `min-height: 44px`, explicit `:focus-visible` outline (`2px solid var(--color-accent)`), `:hover` guarded by `@media (hover: hover) and (pointer: fine)`, and full `@media (prefers-reduced-motion: reduce)` support.
- **Anti-Patterns Banned**: No nested bordered cards, no side-tab `border-left` accents, no gradient headings, no `Inter`/`Roboto` defaults, no horizontal overflow at `390px`.
