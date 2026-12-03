# Glowing Mushroom Sprite Edition (`theme-shroom-scholar-v1@1.0.0`)

Phase 3 Mascot Theme Pack featuring the Glowing Mushroom Sprite 6-pose raster library (Primary #7A5DF9, Secondary #66D97A, Accent #8FFFEC), 1800x1800 celebrating cover-hero master, transparent 512x512 interior cues with pure-monochrome lineart variants, SIL OFL 1.1 embedded WOFF2 fonts, AGENT_03 editorial v1.1 + cover layer v1.2.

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

- `primary`: `#7A5DF9`
- `secondary`: `#66D97A`
- `accent`: `#8FFFEC`
- `highlight`: `#B88BFF`
- `surface`: `#FFF9E6`
- `ink`: `#241A4A`

Source: printed: Mint Green #C8FFDB, Leaf Green #66D97A, Glowing Aqua #8FFFEC, Lavender Purple #B88BFF, Mushroom Purple #7A5DF9, Glow Highlight #FFF9E6, Blush Pink #FFB6D6

## Inheritance

`layouts/layout.html`, `layouts/README.md`, `layouts/cover.json` and `fonts/*` are byte copies of `_template-theme-pack`. `layouts/paged.css` and `layouts/editorial-v1.1.css` are Drive server-side copies of the template (see `layouts/inherited-from-template.json`).
