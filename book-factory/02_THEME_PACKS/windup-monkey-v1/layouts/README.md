# layouts/ — Base HTML/CSS Paged Media Skeleton

Files owned by the Theme Pack, consumed by AGENT_03 (composition) and
AGENT_04 (rendering).

| File | Role |
|---|---|
| `layout.html` | Master document skeleton: cover, title page, copyright page, TOC, body slot, answer-key back matter. Mustache-style `{{token}}` placeholders are the composition contract — AGENT_03 fills every token and injects validated-book blocks at the marked slots. Paged.js is injected by AGENT_04 at render time, never referenced here. |
| `paged.css` | Structural Paged Media stylesheet: `@page` masters (default, `:left`/`:right` duplex mirroring, `cover`, `front-matter`, `chapter-start`), running headers/footers via `string-set` margin boxes, roman-numeral front matter, arabic body folios, orphan/widow control, `break-before/after: avoid` on headings, component styling that resolves **only** via `var()` colour tokens. |
| `../editions/full-colour.css` | Edition override loaded after `paged.css`; declares the full-colour token values and colour-exact printing behaviour. |
| `../editions/ink-saving.css` | Edition override loaded after `paged.css`; implements the automatic ink-saving mapping from `theme.json → colors.ink_saving_mapping` (solid_black / grayscale / outline / drop / identity) and forces grayscale character rendering. |

## Trim size contract

AGENT_03 rewrites the `:root` variables `--trim-width`, `--trim-height`,
`--margin-inner/outer/top/bottom` in the composed copy of `paged.css` from
`book_metadata.trim_size` and `theme.json → print`, supporting A4, A5, Letter,
and Custom (width_mm/height_mm). The template defaults shown are A4.

## Composition rules (AGENT_03)

1. Copy `layout.html` and `paged.css` into the composed bundle — never edit
   the Theme Pack originals.
2. Fill every `{{token}}`; zero unresolved tokens may remain (DoD gate).
3. Both edition stylesheets must be referenced exactly once per rendered
   edition; the composed bundle carries both files even though each render
   uses one.
4. All assets (fonts, figures, character art) resolve to bundle-local paths —
   no external network references.

## AGENT_03 Design Standards v1.1 — editorial layer (inherited by every mascot theme)

Ratified by the Tray 2 directive "INSTALL & APPLY PDF DESIGN SKILLS" (2026-12-02).
Source skills (installed under `.claude/skills/`): `Georgi45/pdf-design` (pdf-design),
`anthropics/skills@frontend-design`, `pdfnoodle/pdf-best-practices`.
Normative text: `00_GOVERNANCE/directives/AGENT_03_DIRECTIVE.md` §7.

* **Canonical CSS:** `layouts/editorial-v1.1.css`. Its first line is the opt-in
  marker `/* bf-design: editorial-v1.1 */`. Every theme's `layouts/paged.css`
  carries a verbatim copy at its end (after the theme's own rules). AGENT_03 sees
  the marker and emits the editorial markup (`designer/editorial.py`) plus the
  per-trim sheet geometry `--bf-area-h` / `--bf-sheet-h`. Packs without the marker
  compose exactly as before.
* **Retuning per mascot:** override only the `--dz-*` tokens in a second `:root`
  block in the theme's `editions/full-colour.css`. Do not edit component rules.
  The brief defaults are tint `#F3F6FF`, card border `#CBD7FF` (double), and pill
  `linear-gradient(90deg, #1E3FB9, #2E7AFF)`.
* **Ink-saving:** `editions/ink-saving.css` must keep the v1.1 token map: tints
  become white, gradients become `none` with a 0.75pt black outline, shadows
  become `none`, and discs and stars become white with a black stroke. The ink
  PDF must rasterise with zero chroma.
* **Required character cues** for the layer: `celebrating` (p1 emblem), `happy`
  (title portrait and exercise mascot), `badge_star` (quest-complete panel), plus
  the tip/note cue map. A missing cue degrades to an empty disc. It never fails
  the build.
* **Page plan** produced by the composer:

  | Page | Content |
  |---|---|
  | p1 | Cover: emblem + age strap |
  | p2 | Grouped bilingual title sheet |
  | p3 | Parent guide + colophon with the JetBrains Mono build badge |
  | p4 | Contents cards + quest map |
  | Per chapter, first page | Lesson sheet: banner + speech cards + tip card + table + next-page strip |
  | Per chapter, second page | Activity sheet: practice strip + exercise grid with dotted/lined write-in boxes + star tracker |
  | Back | Answer-key sheet + quest-complete tracker |
* **Glyphs:** only characters present in the theme fonts. Use vector SVG for
  arrows, stars and ticks. (→ and ✓ are absent from the subset fonts.)
* **Trim gate (W618):** the layer is used only on trims of at least 200×270 mm
  (A4 / Letter). For smaller trims, AGENT_03 emits W618, strips the layer from the
  bundled `paged.css` and composes the classic layout. Within the gate, keep the
  layer portable: use `--bf-trim-h` / `--bf-sheet-h`, a `min-height` `.sheet`
  (no `overflow:hidden`), `min(…, %)` art sizes, and `auto-fit` grids.
  See AGENT_03_DIRECTIVE §7.7.
* **Cover layer v1.2 (book-cover-design):**
  - Copy `layouts/cover.json` into every theme. It holds the series eyebrow, the hero cue and the edition labels, and is not part of theme_hash.
  - The cover is §4 of `editorial-v1.1.css`, with the eyebrow, display title and ribbon in the top third, the crystal medallion hero in the middle and the metadata bar at the bottom.
  - Text stays inside the 15 mm safe margin; the art runs to the bleed via `.pagedjs_cover_page`.
  - Recolour a theme only through `--dz-cover-*` / `--dz-bezel-*` / `--dz-gem-*` tokens. Ink-saving maps them all to black line-art on white.
  - See AGENT_03_DIRECTIVE §7.8.

- **Remediation 3 (QAC-003/004/012):**
  - Interior `@page` literals = resolved theme margins × profile (A4 generous: 25.2/16/25.2/20 mm).
  - Card shadows are inset, and blocks are border-box with full measure and no side margins.
  - Body is 12pt !important with line-height 1.45.
  - Interior mascots are ≤42 mm; the cover hero uses the 1800 px master.
  - TOC entries are one text run: the verbatim title plus `::after target-counter`, with no leader span.
  - See AGENT_03_DIRECTIVE §7.9.
