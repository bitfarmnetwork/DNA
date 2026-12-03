# Diving Otter Ocean Quest Edition (`theme-diving-otter-v1@1.0.0`)

Phase 3 Mascot Theme Pack featuring the Diving Otter theme palette (character library AWAITING_ASSET) (Primary #234C60, Secondary #339BB4, Accent #DBC593), 1800x1800 celebrating cover-hero master, transparent 512x512 interior cues with pure-monochrome lineart variants, SIL OFL 1.1 embedded WOFF2 fonts, AGENT_03 editorial v1.1 + cover layer v1.2.

> **Status: AWAITING_ASSET.** PENDING — uploaded otterexplorer.jpg is the 'OCEAN QUEST — Decimals & Measurement' Year 3 cover, not a 6-pose library sheet. Composition is blocked until a 6-pose sheet is supplied and sliced with `tools/slice_mascot.py`.

## Pose-to-Cue Mapping

| Sheet Pose | Cue | Full-Colour Asset | Ink-Saving Lineart |
|---|---|---|---|
| Waving | `happy` | `characters/colour/happy.png` | `characters/lineart/happy.png` |
| Reading | `explaining` | `characters/colour/explaining.png` | `characters/lineart/explaining.png` |
| Thinking | `thinking` | `characters/colour/thinking.png` | `characters/lineart/thinking.png` |
| Writing | `warning` | `characters/colour/warning.png` | `characters/lineart/warning.png` |
| Celebrating | `celebrating` | `characters/colour/celebrating.png` | `characters/lineart/celebrating.png` |
| Exploring | `badge_star` | `characters/colour/badge_star.png` | `characters/lineart/badge_star.png` |

`celebrating` is the 1800×1800 cover-hero master (Remediation 3); all other cues are 512×512.

## Palette

- `primary`: `#234C60`
- `secondary`: `#339BB4`
- `accent`: `#DBC593`
- `highlight`: `#6ACBD7`
- `surface`: `#F1F9F9`
- `ink`: `#12303D`

Source: k-means(10) of cover: #287591, #234C60, #339BB4, #7B715D, #B2986E, #749D99, #55483E, #6ACBD7, #DBC593, #B9E9E8

## Inheritance

`layouts/layout.html`, `layouts/README.md`, `layouts/cover.json` and `fonts/*` are byte copies of `_template-theme-pack`. `layouts/paged.css` and `layouts/editorial-v1.1.css` are Drive server-side copies of the template (see `layouts/inherited-from-template.json`).
