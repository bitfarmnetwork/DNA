# Sheep Inventor Workshop Edition (`theme-sheep-inventor-v1@1.0.0`)

Phase 3 Mascot Theme Pack featuring the Sheep Inventor 6-pose raster library (Primary #6B4A3B, Secondary #6D97E6, Accent #D6B15C), 1800x1800 celebrating cover-hero master, transparent 512x512 interior cues with pure-monochrome lineart variants, SIL OFL 1.1 embedded WOFF2 fonts, AGENT_03 editorial v1.1 + cover layer v1.2.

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

- `primary`: `#6B4A3B`
- `secondary`: `#6D97E6`
- `accent`: `#D6B15C`
- `highlight`: `#FF9FB0`
- `surface`: `#F8F6F4`
- `ink`: `#2F211B`

Source: printed: Wool #F8F6F4, Face #FFD6C9, Blush #FF9FB0, Hooves #6B4A3B, Metal (Brass) #D6B15C, Leather #8B5A3C, Lens #7FB9A5, Ribbon (Blue) #6D97E6, Ribbon (Orange) #FF9B5C; Ribbon (Purple) sampled #A56BB8

## Inheritance

`layouts/layout.html`, `layouts/README.md`, `layouts/cover.json` and `fonts/*` are byte copies of `_template-theme-pack`. `layouts/paged.css` and `layouts/editorial-v1.1.css` are Drive server-side copies of the template (see `layouts/inherited-from-template.json`).
