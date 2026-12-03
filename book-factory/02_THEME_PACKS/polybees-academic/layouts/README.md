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
