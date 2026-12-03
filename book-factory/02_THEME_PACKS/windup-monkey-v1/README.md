# Wind-up Monkey Engineer Edition (`theme-windup-monkey-v1@1.0.0`)

Phase 3 Mascot Theme Pack featuring the Wind-up Monkey 6-pose raster library (Primary #9A5932, Secondary #D98D62, Accent #E5BC6C), 1800x1800 celebrating cover-hero master, transparent 512x512 interior cues with pure-monochrome lineart variants, SIL OFL 1.1 embedded WOFF2 fonts, AGENT_03 editorial v1.1 + cover layer v1.2.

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

- `primary`: `#9A5932`
- `secondary`: `#D98D62`
- `accent`: `#E5BC6C`
- `highlight`: `#F6D598`
- `surface`: `#FDF7EE`
- `ink`: `#2E1D14`

Source: swatch samples: Bronze #B4865D, Copper #D98D62, Brass #E5BC6C, Light Gold #F6D598, Peach #ECBC98, Pink #EFAAA2, Brown #9A5932, Dark Brown #6D402B

## Inheritance

`layouts/layout.html`, `layouts/README.md`, `layouts/cover.json` and `fonts/*` are byte copies of `_template-theme-pack`. `layouts/paged.css` and `layouts/editorial-v1.1.css` are Drive server-side copies of the template (see `layouts/inherited-from-template.json`).
