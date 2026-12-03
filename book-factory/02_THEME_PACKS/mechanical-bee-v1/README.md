# Mechanical Bee Clockwork Edition (`theme-mechanical-bee-v1@1.0.0`)

Phase 3 Mascot Theme Pack featuring the Mechanical Bee 6-pose raster library (Primary #8C5428, Secondary #28B5CC, Accent #D09749), 1800x1800 celebrating cover-hero master, transparent 512x512 interior cues with pure-monochrome lineart variants, SIL OFL 1.1 embedded WOFF2 fonts, AGENT_03 editorial v1.1 + cover layer v1.2.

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

- `primary`: `#8C5428`
- `secondary`: `#28B5CC`
- `accent`: `#D09749`
- `highlight`: `#F8E1BF`
- `surface`: `#FBF6EE`
- `ink`: `#2B1C12`

Source: swatch samples: Brass Gold #D09749, Bronze #8C5428, Copper Brown #5B3A22, Glowing Blue #28B5CC, Wing Glass #E0D8CF, Gear Ivory #F8E1BF, Gear Steel #605C58

## Inheritance

`layouts/layout.html`, `layouts/README.md`, `layouts/cover.json` and `fonts/*` are byte copies of `_template-theme-pack`. `layouts/paged.css` and `layouts/editorial-v1.1.css` are Drive server-side copies of the template (see `layouts/inherited-from-template.json`).
