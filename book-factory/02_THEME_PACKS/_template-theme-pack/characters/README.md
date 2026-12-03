# characters/ — Character Asset Drop Folder

This folder holds the vector SVG / transparent PNG sheets for the Theme Pack's
character library. It ships **empty by design** in Phase 0: the six mandatory
cues are registered as `AWAITING_ASSET` in `../character-manifest.json`, and
AGENT_03 will refuse to compose any book whose cues are not `READY`.

## Drop procedure (Theme authors / character artists)

1. Produce one primary asset per cue, named exactly:
   `happy.svg`, `thinking.svg`, `celebrating.svg`, `explaining.svg`,
   `warning.svg`, `badge_star.svg`.
2. Produce the ink-saving outline variant for each: `{cue}-outline.svg`
   (same geometry, fills removed, 0.75 pt stroke).
3. Optionally produce a raster fallback per cue: `{cue}@512.png`
   (512 × 512, fully transparent background).
4. Update `../character-manifest.json`: set each `status` to `READY`, fill
   `sha256`, `license`, and `source`, and fill `bounding_box` (tight ink box).
5. Mirror the bounding boxes into `../theme.json` → `character_library`.
6. Asset drops must arrive via `04_DRIVE_IO_BUS/01_INBOX_RAW/` or directly
   into this folder by a Theme Pack maintainer — never through a stage bus
   folder.

## Acceptance requirements

| Rule | Value |
|---|---|
| Preferred format | SVG with explicit `viewBox`, no embedded raster images |
| Max SVG size | 150,000 bytes |
| PNG fallback | 512 × 512 px, transparent background, ≥ 300 DPI effective at 25 mm print |
| Outline variant | Required for ink-saving edition; geometry must match primary |
| Licensing | Must be recorded (`license` field) before `status = READY` |
| Integrity | sha256 of the primary asset recorded in `character-manifest.json` |

Assets referencing standardized cues from AGENT_02's `character_cue` blocks
(`happy`, `thinking`, `celebrating`, `explaining`, `warning`, `badge_star`)
resolve exclusively against this folder via `theme.json` → `character_library`.
