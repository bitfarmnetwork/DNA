#!/usr/bin/env python3
"""Phase 3 — assemble the six remaining mascot Theme Packs from the template.

Inputs : 02_THEME_PACKS/_template-theme-pack/ (fonts, layouts/{layout.html,README.md,cover.json})
         slice results written by slice_mascot.py (--json), one per sliced pack
Outputs: 02_THEME_PACKS/{slug}/ theme.json, character-manifest.json (v1.0.2),
         editions/{full-colour,ink-saving}.css, layouts/*, fonts/*, LICENSES.md, README.md,
         layouts/inherited-from-template.json (Drive-side server copies of the
         editorial-v1.1 layer that cannot be byte-synced through the connector)

Usage: build_theme_packs.py <book-factory-root> <slice-json-dir>
"""
import json, os, shutil, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ink_saving_css

CUES = ["happy", "thinking", "celebrating", "explaining", "warning", "badge_star"]
POSE_OF = {"happy": "waving", "thinking": "thinking", "celebrating": "celebrating",
           "explaining": "reading", "warning": "writing", "badge_star": "exploring"}
CUE_DEF = {
    "happy": ("Friendly waving greeting expression.", "Positive reinforcement, section openers, welcoming study prompts."),
    "thinking": ("Pondering pose with thought bubble.", "Concept introductions, reasoning challenges, reflection prompts."),
    "celebrating": ("Joyful leaping cheer with sparkles.", "Chapter completion, milestone celebrations, mastery checkpoints."),
    "explaining": ("Attentive open-book reading and guiding pose.", "Worked examples, guided explanations, study tips."),
    "warning": ("Focused writing and careful study-note pose.", "Common-mistake alerts, precision reminders, key exam cautions."),
    "badge_star": ("Discovery and exploration emblem pose.", "Achievement badges, bonus discovery challenges, answer-key closers."),
}

# Palettes: hexes printed on the sheet's COLOR PALETTE panel where present
# (sheep / shroom / squirrel); otherwise 13px-median swatch samples (bee / monkey)
# or k-means(10) clusters of the cover (otter). "derived" = computed tint/shade.
PACKS = {
    "mechanical-bee-v1": {
        "name": "Mechanical Bee Clockwork Edition", "mascot": "Mechanical Bee", "sheet": "beemaster.png",
        "sheet_note": "Mascot 3 Master Character Library Sheet (1055x1491 RGBA)",
        "palette_src": "swatch samples: Brass Gold #D09749, Bronze #8C5428, Copper Brown #5B3A22, Glowing Blue #28B5CC, Wing Glass #E0D8CF, Gear Ivory #F8E1BF, Gear Steel #605C58",
        "primary": ("#8C5428", "Bronze (Secondary Metal) — chapter openers, display headings, structural rules, TOC leaders"),
        "secondary": ("#28B5CC", "Glowing Blue (Eye / Light) — callout frames, exercise headers"),
        "accent": ("#D09749", "Brass Gold (Primary Metal) — achievement badges, highlights, character cue anchors"),
        "highlight": "#F8E1BF",
        "surface": ("#FBF6EE", "Gear Ivory tint (derived) — callout and exercise surface tint, table stripe fills"),
        "ink": ("#2B1C12", "Copper Brown shade (derived from #5B3A22) body text ink"),
    },
    "windup-monkey-v1": {
        "name": "Wind-up Monkey Engineer Edition", "mascot": "Wind-up Monkey", "sheet": "monkeymaster.png",
        "sheet_note": "Mascot 4 Character Library Sheet — The Wind-up Monkey Engineer (1055x1491 RGBA)",
        "palette_src": "swatch samples: Bronze #B4865D, Copper #D98D62, Brass #E5BC6C, Light Gold #F6D598, Peach #ECBC98, Pink #EFAAA2, Brown #9A5932, Dark Brown #6D402B",
        "primary": ("#9A5932", "Brown (Belt/Leather) — chapter openers, display headings, structural rules, TOC leaders"),
        "secondary": ("#D98D62", "Copper (Secondary) — callout frames, exercise headers"),
        "accent": ("#E5BC6C", "Brass (Accent) — achievement badges, highlights, character cue anchors"),
        "highlight": "#F6D598",
        "surface": ("#FDF7EE", "Light Gold tint (derived) — callout and exercise surface tint, table stripe fills"),
        "ink": ("#2E1D14", "Dark Brown shade (derived from #6D402B) body text ink"),
    },
    "diving-otter-v1": {
        "name": "Diving Otter Ocean Quest Edition", "mascot": "Diving Otter", "sheet": None,
        "sheet_note": "PENDING — uploaded otterexplorer.jpg is the 'OCEAN QUEST — Decimals & Measurement' Year 3 cover, not a 6-pose library sheet",
        "palette_src": "k-means(10) of cover: #287591, #234C60, #339BB4, #7B715D, #B2986E, #749D99, #55483E, #6ACBD7, #DBC593, #B9E9E8",
        "primary": ("#234C60", "Deep Ocean Teal — chapter openers, display headings, structural rules, TOC leaders"),
        "secondary": ("#339BB4", "Lagoon Blue — callout frames, exercise headers"),
        "accent": ("#DBC593", "Sand Gold — achievement badges, highlights, character cue anchors"),
        "highlight": "#6ACBD7",
        "surface": ("#F1F9F9", "Sea-Foam tint (derived from #B9E9E8) — callout and exercise surface tint, table stripe fills"),
        "ink": ("#12303D", "Abyss Navy (derived from #234C60) body text ink"),
    },
    "sheep-inventor-v1": {
        "name": "Sheep Inventor Workshop Edition", "mascot": "Sheep Inventor", "sheet": "sheepmaster.png",
        "sheet_note": "Mascot 2 Character Library — The Sheep Inventor (1055x1491 RGBA)",
        "palette_src": "printed: Wool #F8F6F4, Face #FFD6C9, Blush #FF9FB0, Hooves #6B4A3B, Metal (Brass) #D6B15C, Leather #8B5A3C, Lens #7FB9A5, Ribbon (Blue) #6D97E6, Ribbon (Orange) #FF9B5C; Ribbon (Purple) sampled #A56BB8",
        "primary": ("#6B4A3B", "Hooves Brown — chapter openers, display headings, structural rules, TOC leaders"),
        "secondary": ("#6D97E6", "Ribbon Blue — callout frames, exercise headers (paired with Lens #7FB9A5)"),
        "accent": ("#D6B15C", "Metal Brass — achievement badges, highlights, character cue anchors"),
        "highlight": "#FF9FB0",
        "surface": ("#F8F6F4", "Wool — callout and exercise surface tint, table stripe fills"),
        "ink": ("#2F211B", "Hooves shade (derived from #6B4A3B) body text ink"),
    },
    "shroom-scholar-v1": {
        "name": "Glowing Mushroom Sprite Edition", "mascot": "Glowing Mushroom Sprite", "sheet": "shroommaster.png",
        "sheet_note": "Mascot 4 Glowing Mushroom Sprite Master Character Library Sheet (1448x1086 RGBA)",
        "palette_src": "printed: Mint Green #C8FFDB, Leaf Green #66D97A, Glowing Aqua #8FFFEC, Lavender Purple #B88BFF, Mushroom Purple #7A5DF9, Glow Highlight #FFF9E6, Blush Pink #FFB6D6",
        "primary": ("#7A5DF9", "Mushroom Purple — chapter openers, display headings, structural rules, TOC leaders"),
        "secondary": ("#66D97A", "Leaf Green — callout frames, exercise headers (paired with Mint #C8FFDB)"),
        "accent": ("#8FFFEC", "Glowing Aqua — achievement badges, highlights, character cue anchors"),
        "highlight": "#B88BFF",
        "surface": ("#FFF9E6", "Glow Highlight — callout and exercise surface tint, table stripe fills"),
        "ink": ("#241A4A", "Night Violet (derived from #7A5DF9) body text ink"),
    },
    "squirrel-aviator-v1": {
        "name": "Squirrel Aviator Sky Edition", "mascot": "Squirrel Aviator", "sheet": "squirrelmaster.png",
        "sheet_note": "Mascot 1 Squirrel Aviator Identity & Style Master (1055x1491 RGBA; uploaded as squirelmaster.png)",
        "palette_src": "printed: Fur Orange Brown #C7793D, Fur Dark Brown #7A4326, Fur Cream #F7E4CF, Ear Inner #F5A9A1, Leather Brown #7B4A32, Leather Dark Brown #4B2C1D, Metal Brass #D4A443, Shearling #F8F4EB, Lens Blue Glass #7CC8E6, Accent Gem Teal #5FC2A9",
        "primary": ("#7A4326", "Fur Dark Brown — chapter openers, display headings, structural rules, TOC leaders"),
        "secondary": ("#5FC2A9", "Accent Gem Teal — callout frames, exercise headers (paired with Lens #7CC8E6)"),
        "accent": ("#D4A443", "Metal Brass — achievement badges, highlights, character cue anchors"),
        "highlight": "#7CC8E6",
        "surface": ("#F8F4EB", "Shearling Off-White — callout and exercise surface tint, table stripe fills"),
        "ink": ("#4B2C1D", "Leather Dark Brown body text ink"),
    },
}

LICENSE = "Book Factory Proprietary Mascot Pack (GOV-AMEND-002)"

def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def hexc(t): return "#%02X%02X%02X" % tuple(max(0, min(255, round(v))) for v in t)
def mix(a, b, t): return hexc([x * (1 - t) + y * t for x, y in zip(rgb(a), rgb(b))])

def dump(obj, path):
    s = json.dumps(obj, indent=2, ensure_ascii=False) + "\n"
    open(path, "w").write(s)

def full_colour_css(slug, P):
    pr, se, ac, hl, su, ink = P["primary"][0], P["secondary"][0], P["accent"][0], P["highlight"], P["surface"][0], P["ink"][0]
    r, g, b = rgb(pr)
    return f"""/*
  BOOK FACTORY \u2014 Edition override: FULL-COLOUR (theme-{slug}@1.0.0)
  Palette: Primary {pr} | Secondary {se} | Accent {ac} | Highlight {hl}
  Source: {P['palette_src']}
*/

:root {{
  --color-primary: {pr};
  --color-secondary: {se};
  --color-accent: {ac};
  --color-highlight: {hl};
  --color-surface: {su};
  --color-ink: {ink};

  --paragraph-spacing: 0.8em;
  --table-stripe: rgba({r}, {g}, {b}, 0.06);
  --character-render-mode: full;
}}

.page.cover,
.callout,
.exercise-grid,
table th {{
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}}

table tbody tr:nth-child(even) td {{ background: var(--table-stripe); }}

.character-figure img,
.character-figure svg {{
  filter: none;
}}

/* ===================== AGENT_03 DESIGN STANDARDS v1.1 \u2014 full-colour =====================
   Tokens live in paged.css (editorial-v1.1 layer); per layouts/README.md this theme retunes
   ONLY --dz-* tokens in the second :root block below (no component rules are edited). */
.pagedjs_page, .sheet, .chapter-banner, .activity-strip, .exercise-card, .exercise-cell, .speech-card,
.star-tracker, .toc-chapter, .guide-feature, .quest-complete, .cover-medallion, .cover-eyebrow,
.cover-ribbon, .cover-metabar, .title-portrait {{
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}}

/* Mascot retune ({P['mascot']}) \u2014 editorial v1.1 + cover layer v1.2 colour tokens. */
:root {{
  --dz-tint: {mix(su, pr, 0.04)};
  --dz-card: {mix(se, '#FFFFFF', 0.70)};
  --dz-line: {mix(pr, '#FFFFFF', 0.55)};
  --dz-pill: linear-gradient(90deg, {pr}, {mix(pr, se, 0.55)});
  --dz-pill-ink: #FFFFFF;
  --dz-pill-edge: {mix(pr, '#000000', 0.20)};
  --dz-deep: {pr};
  --dz-star-fill: {ac};
  --dz-star-line: {mix(ac, '#000000', 0.35)};
  --dz-dot: {se};
  --dz-disc: {ac};
  --dz-disc-ink: {ink};
  --dz-cover-base-color: {mix(su, pr, 0.06)};
  --dz-cover-ink: {ink};
  --dz-cover-accent-ink: {pr};
  --dz-eyebrow-bg: {pr};
  --dz-eyebrow-ink: #FFFFFF;
  --dz-ribbon-bg: {pr};
  --dz-ribbon-ink: #FFFFFF;
  --dz-ribbon-gem-a: {se};
  --dz-ribbon-gem-b: {ac};
  --dz-ribbon-gem-edge: {mix(pr, '#000000', 0.30)};
  --dz-bar-bg: {mix(su, '#FFFFFF', 0.50)};
  --dz-bar-ink: {ink};
  --dz-bar-dot: {ac};
  --dz-bezel-a: {ac};
  --dz-bezel-b: {mix(ac, pr, 0.55)};
  --dz-bezel-edge: {mix(pr, '#000000', 0.30)};
  --dz-rim: {mix(ac, '#FFFFFF', 0.35)};
  --dz-disc-fill: {mix(su, se, 0.10)};
  --dz-disc-ring: {se};
  --dz-gem-t1: {se}; --dz-gem-t2: {mix(se, '#000000', 0.25)};
  --dz-gem-g1: {hl}; --dz-gem-g2: {mix(hl, '#000000', 0.25)};
  --dz-gem-y1: {ac}; --dz-gem-y2: {mix(ac, '#000000', 0.25)};
  --dz-gem-edge: {mix(pr, '#000000', 0.30)};
  --dz-spark-w: #FFFFFF; --dz-spark-y: {ac}; --dz-spark-g: {hl};
  --dz-spark-edge: {mix(pr, '#000000', 0.30)};
  --dz-mini-a: {se};
  --dz-mini-b: {ac};
  --dz-mini-edge: {mix(pr, '#000000', 0.30)};
}}

/* Remediation 3 (QAC-004): body type is locked at 12pt in this edition too \u2014 no shrink-to-fit,
   no 10.5pt fallback. Editions only remap colour; they never rescale type. */
html body {{ font-size: 12pt !important; line-height: 1.45; }}
"""

INK_HEADER = """/*
  BOOK FACTORY \u2014 Edition override: INK-SAVING (theme-%s@1.0.0, AGENT_03 design v1.1 / cover layer v1.2)
  Loaded AFTER paged.css in the composed bundle. Implements the automatic
  mapping declared in theme.json colors.ink_saving_mapping:
    primary   -> solid_black   (structure flattens to pure black)
    secondary -> grayscale     (mid-grey #3D3D3D)
    accent    -> outline       (0.75pt strokes instead of fills)
    surface   -> drop          (background fills removed)
    ink       -> identity      (near-black normalised to pure black)
  Structure belongs to paged.css; this file only overrides tokens and
  colour-mode rendering behaviour.
*/
"""

def main():
    root, slices = sys.argv[1], sys.argv[2]
    tp = os.path.join(root, "02_THEME_PACKS")
    tpl = os.path.join(tp, "_template-theme-pack")
    base = json.load(open(os.path.join(tp, "baby-dragon-v1", "theme.json")))
    bman = json.load(open(os.path.join(tp, "baby-dragon-v1", "character-manifest.json")))
    inherited = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "template-inheritance.json")))
    for slug, P in PACKS.items():
        d = os.path.join(tp, slug)
        for sub in ("editions", "layouts", "fonts"):
            os.makedirs(os.path.join(d, sub), exist_ok=True)
        for f in sorted(os.listdir(os.path.join(tpl, "fonts"))):
            shutil.copyfile(os.path.join(tpl, "fonts", f), os.path.join(d, "fonts", f))
        for f in ("layout.html", "README.md", "cover.json"):
            shutil.copyfile(os.path.join(tpl, "layouts", f), os.path.join(d, "layouts", f))
        dump(inherited, os.path.join(d, "layouts", "inherited-from-template.json"))
        sl = None
        if P["sheet"]:
            sl = json.load(open(os.path.join(slices, slug + ".json")))
        # ---- theme.json
        t = json.loads(json.dumps(base))
        t["theme_id"] = "theme-" + slug
        t["theme_name"] = P["name"]
        t["description"] = ("Phase 3 Mascot Theme Pack featuring the %s 6-pose raster library (%s), "
                            "1800x1800 celebrating cover-hero master, transparent 512x512 interior cues with pure-monochrome "
                            "lineart variants, SIL OFL 1.1 embedded WOFF2 fonts, AGENT_03 editorial v1.1 + cover layer v1.2."
                            % (P["mascot"], ", ".join("%s %s" % (k.title(), P[k][0]) for k in ("primary", "secondary", "accent"))))
        if not P["sheet"]:
            t["description"] = t["description"].replace("6-pose raster library", "theme palette (character library AWAITING_ASSET)")
        for k in ("primary", "secondary", "accent", "surface", "ink"):
            t["colors"][k] = {"hex": P[k][0], "usage": P[k][1]}
        lib = {}
        for cue in CUES:
            e = {"asset_path": "characters/colour/%s.png" % cue,
                 "ink_saving_asset_path": "characters/lineart/%s.png" % cue, "format": "png"}
            if sl:
                r = sl[cue]
                e.update({"width_px": r["width_px"], "height_px": r["height_px"], "sha256": r["sha256"],
                          "ink_saving_sha256": r["ink_saving_sha256"], "bounding_box": r["bounding_box"]})
            else:
                e.update({"width_px": 1800 if cue == "celebrating" else 512,
                          "height_px": 1800 if cue == "celebrating" else 512,
                          "sha256": None, "ink_saving_sha256": None, "bounding_box": None})
            e["description"] = "%s (%s pose): %s" % (P["name"], POSE_OF[cue], CUE_DEF[cue][0])
            lib[cue] = e
        t["character_library"] = lib
        dump(t, os.path.join(d, "theme.json"))
        # ---- character-manifest.json v1.0.2
        m = json.loads(json.dumps(bman))
        m["theme_id"] = "theme-" + slug
        m["cue_definitions"] = [{"cue": c, "meaning": CUE_DEF[c][0], "usage": CUE_DEF[c][1], "mandatory": True} for c in CUES]
        ca = {}
        for cue in CUES:
            e = {"primary": "characters/colour/%s.png" % cue, "ink_saving_variant": "characters/lineart/%s.png" % cue,
                 "raster_fallback": "characters/colour/%s.png" % cue}
            if sl:
                r = sl[cue]
                src = "%s \u2014 pose '%s' -> cue '%s' (sheet box %s)" % (P["sheet_note"], POSE_OF[cue], cue, r["sheet_box"])
                if cue == "celebrating":
                    src += " \u2014 hero master Lanczos 1800 px (premultiplied alpha, unsharp r1.6/55%) for the p1 cover medallion, Remediation 3 QAC-003"
                e.update({"width_px": r["width_px"], "height_px": r["height_px"], "bounding_box": r["bounding_box"],
                          "sha256": r["sha256"], "ink_saving_sha256": r["ink_saving_sha256"], "status": "READY",
                          "license": LICENSE, "source": src})
            else:
                e.update({"width_px": 1800 if cue == "celebrating" else 512,
                          "height_px": 1800 if cue == "celebrating" else 512, "bounding_box": None,
                          "sha256": None, "ink_saving_sha256": None, "status": "AWAITING_ASSET",
                          "license": None, "source": None})
            ca[cue] = e
        m["cue_assets"] = ca
        dump(m, os.path.join(d, "character-manifest.json"))
        # ---- editions
        open(os.path.join(d, "editions", "full-colour.css"), "w").write(full_colour_css(slug, P))
        open(os.path.join(d, "editions", "ink-saving.css"), "w").write(ink_saving_css.build(INK_HEADER % slug, highlight=True))
        # ---- LICENSES / README
        chars = ("| characters/colour/*.png, characters/lineart/*.png | %s | %s |\n" % (LICENSE, P["sheet_note"])) if sl else \
                "| characters/* | \u2014 | AWAITING_ASSET (%s) |\n" % P["sheet_note"]
        open(os.path.join(d, "LICENSES.md"), "w").write(
            "# theme-%s@1.0.0 Asset Licences\n\n| Asset | Licence | Source |\n|---|---|---|\n"
            "| fonts/Inter-*.woff2 | SIL Open Font License 1.1 | Inter via @fontsource/inter 5.3.0 |\n"
            "| fonts/SourceSerif4-*.woff2 | SIL Open Font License 1.1 | Source Serif 4 via @fontsource/source-serif-4 5.3.1 |\n"
            "| fonts/JetBrainsMono-400.woff2 | SIL Open Font License 1.1 | JetBrains Mono via @fontsource/jetbrains-mono |\n"
            "%s| layouts/*, editions/* | Book Factory Governance v1.0.1 | Inherited from _template-theme-pack (AGENT_03 design v1.1 / cover layer v1.2) |\n"
            % (slug, chars))
        rows = "".join("| %s | `%s` | `characters/colour/%s.png` | `characters/lineart/%s.png` |\n"
                       % (POSE_OF[c].title(), c, c, c) for c in ["happy", "explaining", "thinking", "warning", "celebrating", "badge_star"])
        status = "" if sl else "\n> **Status: AWAITING_ASSET.** %s. Composition is blocked until a 6-pose sheet is supplied and sliced with `tools/slice_mascot.py`.\n" % P["sheet_note"]
        open(os.path.join(d, "README.md"), "w").write(
            "# %s (`theme-%s@1.0.0`)\n\n%s\n%s\n## Pose-to-Cue Mapping\n\n"
            "| Sheet Pose | Cue | Full-Colour Asset | Ink-Saving Lineart |\n|---|---|---|---|\n%s\n"
            "`celebrating` is the 1800\u00d71800 cover-hero master (Remediation 3); all other cues are 512\u00d7512.\n\n"
            "## Palette\n\n- `primary`: `%s`\n- `secondary`: `%s`\n- `accent`: `%s`\n- `highlight`: `%s`\n- `surface`: `%s`\n- `ink`: `%s`\n\n"
            "Source: %s\n\n## Inheritance\n\n`layouts/layout.html`, `layouts/README.md`, `layouts/cover.json` and `fonts/*` are byte copies of "
            "`_template-theme-pack`. `layouts/paged.css` and `layouts/editorial-v1.1.css` are Drive server-side copies of the "
            "template (see `layouts/inherited-from-template.json`).\n"
            % (P["name"], slug, t["description"], status, rows, P["primary"][0], P["secondary"][0], P["accent"][0],
               P["highlight"], P["surface"][0], P["ink"][0], P["palette_src"]))
        print("built", slug)

if __name__ == "__main__":
    main()
