# Squirrel Aviator Sky Edition (`theme-squirrel-aviator-v1@1.0.0`)

Phase 3 Mascot Theme Pack featuring the Squirrel Aviator 6-pose raster library (Primary #7A4326, Secondary #5FC2A9, Accent #D4A443), 1800x1800 celebrating cover-hero master, transparent 512x512 interior cues with pure-monochrome lineart variants, SIL OFL 1.1 embedded WOFF2 fonts, AGENT_03 editorial v1.1 + cover layer v1.2.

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

- `primary`: `#7A4326`
- `secondary`: `#5FC2A9`
- `accent`: `#D4A443`
- `highlight`: `#7CC8E6`
- `surface`: `#F8F4EB`
- `ink`: `#4B2C1D`

Source: printed: Fur Orange Brown #C7793D, Fur Dark Brown #7A4326, Fur Cream #F7E4CF, Ear Inner #F5A9A1, Leather Brown #7B4A32, Leather Dark Brown #4B2C1D, Metal Brass #D4A443, Shearling #F8F4EB, Lens Blue Glass #7CC8E6, Accent Gem Teal #5FC2A9

## Inheritance

`layouts/layout.html`, `layouts/README.md`, `layouts/cover.json` and `fonts/*` are byte copies of `_template-theme-pack`. `layouts/paged.css` and `layouts/editorial-v1.1.css` are Drive server-side copies of the template (see `layouts/inherited-from-template.json`).
