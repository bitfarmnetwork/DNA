#!/usr/bin/env python3
"""Deterministic generator for AGENT_03 design-v1.1 / cover-layer-v1.2 ink-saving edition CSS.

Byte-reproduces Drive `_template-theme-pack/editions/ink-saving.css` (MD5 eb62c9a8...)
when called with header=None, and is reused by Phase 3 mascot packs (header carries
the theme id + source palette; the token map is palette-independent because the
ink-saving edition flattens every colour to black/grey/white).
"""
import sys

CORNER_BODY = (
    "%3Cpolygon points='-1.55,4.15 16.26,13.22 21.06,19.26 -3.00,7.00' fill='%23FFFFFF'/%3E%3Cpolygon points='-3.00,7.00 21.06,19.26 13.35,18.92 -4.45,9.85' fill='%23FFFFFF'/%3E%3Cpolygon points='-1.55,4.15 16.26,13.22 21.06,19.26 13.35,18.92 -4.45,9.85' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1' stroke-linejoin='round'/%3E%3Cpolyline points='-3.00,7.00 21.06,19.26' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1'/%3E"
    "%3Cpolygon points='5.47,-4.31 13.81,11.37 14.27,18.19 3.00,-3.00' fill='%23FFFFFF'/%3E%3Cpolygon points='3.00,-3.00 14.27,18.19 8.87,14.00 0.53,-1.69' fill='%23FFFFFF'/%3E%3Cpolygon points='5.47,-4.31 13.81,11.37 14.27,18.19 8.87,14.00 0.53,-1.69' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1' stroke-linejoin='round'/%3E%3Cpolyline points='3.00,-3.00 14.27,18.19' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1'/%3E"
    "%3Cpolygon points='-2.58,14.84 8.32,16.96 11.72,19.86 -3.00,17.00' fill='%23FFFFFF'/%3E%3Cpolygon points='-3.00,17.00 11.72,19.86 7.48,21.28 -3.42,19.16' fill='%23FFFFFF'/%3E%3Cpolygon points='-2.58,14.84 8.32,16.96 11.72,19.86 7.48,21.28 -3.42,19.16' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1' stroke-linejoin='round'/%3E%3Cpolyline points='-3.00,17.00 11.72,19.86' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1'/%3E"
    "%3Cpolygon points='13.97,-3.35 15.77,6.86 14.43,10.79 12.00,-3.00' fill='%23FFFFFF'/%3E%3Cpolygon points='12.00,-3.00 14.43,10.79 11.83,7.55 10.03,-2.65' fill='%23FFFFFF'/%3E%3Cpolygon points='13.97,-3.35 15.77,6.86 14.43,10.79 11.83,7.55 10.03,-2.65' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1' stroke-linejoin='round'/%3E%3Cpolyline points='12.00,-3.00 14.43,10.79' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1'/%3E"
    "%3Cpolygon points='4.55,-0.55 21.81,16.72 25.33,25.33 2.00,2.00' fill='%23FFFFFF'/%3E%3Cpolygon points='2.00,2.00 25.33,25.33 16.72,21.81 -0.55,4.55' fill='%23FFFFFF'/%3E%3Cpolygon points='4.55,-0.55 21.81,16.72 25.33,25.33 16.72,21.81 -0.55,4.55' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1' stroke-linejoin='round'/%3E%3Cpolyline points='2.00,2.00 25.33,25.33' fill='none' stroke='%23000000' stroke-width='0.32' stroke-opacity='1'/%3E"
    "%3Cpath d='M31.00,6.80 Q31.40,8.60 33.20,9.00 Q31.40,9.40 31.00,11.20 Q30.60,9.40 28.80,9.00 Q30.60,8.60 31.00,6.80Z' fill='%23FFFFFF' stroke='%23000000' stroke-width='0.32'/%3E"
    "%3Cpath d='M12.00,27.40 Q12.29,28.71 13.60,29.00 Q12.29,29.29 12.00,30.60 Q11.71,29.29 10.40,29.00 Q11.71,28.71 12.00,27.40Z' fill='%23FFFFFF' stroke='%23000000' stroke-width='0.32'/%3E"
    "%3Cpath d='M38.00,20.80 Q38.22,21.78 39.20,22.00 Q38.22,22.22 38.00,23.20 Q37.78,22.22 36.80,22.00 Q37.78,21.78 38.00,20.80Z' fill='%23FFFFFF' stroke='%23000000' stroke-width='0.32'/%3E"
)

def corner(t):
    return ("url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48' width='48mm' height='48mm'%3E%3Cg transform='"
            + t + "'%3E" + CORNER_BODY + "%3C/g%3E%3C/svg%3E\")")

TEMPLATE_HEADER = """/*
  BOOK FACTORY \u2014 Edition override: INK-SAVING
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

BODY_A = """
:root {
  --color-primary: #000000;
  --color-secondary: #3D3D3D;
  --color-accent: #000000;
  --color-surface: #FFFFFF;
  --color-ink: #000000;
%HIGHLIGHT%
  --paragraph-spacing: 0.8em;
  --table-stripe: transparent;

  /* Character art renders as outline variants per character-manifest.json. */
  --character-render-mode: outline;
}

/* Solid fills become 0.75pt outlines to preserve shape without toner. */
.callout {
  background: transparent;
  border: 0.75pt solid var(--color-secondary);
}
.callout--warning { border: 0.75pt dashed var(--color-secondary); }

.exercise-grid {
  background: transparent;
  border: 0.75pt solid var(--color-secondary);
}

table th { background: transparent; color: var(--color-ink); font-weight: 700; }
table th, table td { border: 0.5pt solid var(--color-ink); }

/* Accent anchors (badges, cue anchors) outline instead of fill. */
.cover-emblem,
.toc .toc-level-1 a::marker,
.character-figure .cue-anchor {
  color: var(--color-ink);
  outline: 0.75pt solid var(--color-ink);
  outline-offset: 1pt;
}

/* Raster fallbacks (if used) are forced to grayscale outlines of tone. */
.character-figure img {
  filter: grayscale(1) contrast(1.05);
}

/* Guard: no chroma may survive in this edition. */
.page.cover,
.callout,
.exercise-grid,
table,
.character-figure {
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}

/* ===================== AGENT_03 DESIGN STANDARDS v1.1 \u2014 ink-saving token map =====================
   Tints -> white, gradients -> none with a 0.75pt black outline, layered shadows -> none,
   gold discs/stars -> white with black stroke. No chroma survives; structure stays legible. */
:root {
  --dz-tint: #FFFFFF;
  --dz-card: #FFFFFF;
  --dz-line: #000000;
  --dz-layer: transparent;
  --dz-pill: none;
  --dz-pill-ink: #000000;
  --dz-pill-edge: #000000;
  --dz-deep: #000000;
  --dz-star-fill: #FFFFFF;
  --dz-star-line: #000000;
  --dz-dot: #3D3D3D;
  --dz-disc: #FFFFFF;
  --dz-disc-ink: #000000;
  --dz-cover-glow: none;
  --dz-emblem: none;
  --dz-border: 0.75pt solid #000000;
  --dz-shadow: none;
}
.callout, .exercise-grid { border: var(--dz-border); background: var(--dz-card); }
.callout--warning { border: 0.75pt dashed #000000; }
.title-portrait, .toc-disc, .chapter-disc, .strip-disc, .cell-no, .guide-no, .path-disc { border-color: #000000; }
.answer-box { background-image: none; }
.answer-box-label, .answer-label, .lesson-next-k, .guide-intro .ms, .guide-feature-body, .path-sections, .footnote-note { color: #3D3D3D; }
table th { background: transparent; color: #000000; border: 0.5pt solid #000000; }
table td, table tbody tr:nth-child(even) td { background: transparent; border: 0.5pt solid #000000; }

/* ===================== AGENT_03 COVER LAYER v1.2 \u2014 ink-saving token map =====================
   Same typography and layout grid as full-colour. Every fill becomes white, and the frame,
   bezel, crystal accents and badges become crisp black line-art (#000000 on #FFFFFF).
   No halo, no shadows, no heavy black fills. */
:root {
  --dz-cover-base-color: #FFFFFF;
  --dz-cover-base: none;
  --dz-cover-halo: none;
  --dz-cover-ink: #000000;
  --dz-cover-accent-ink: #000000;
  --dz-cover-shadow: none;
  --dz-eyebrow-bg: #FFFFFF;
  --dz-eyebrow-border: 0.75pt solid #000000;
  --dz-eyebrow-ink: #000000;
  --dz-ribbon-bg: #FFFFFF;
  --dz-ribbon-border: 1pt solid #000000;
  --dz-ribbon-ink: #000000;
  --dz-ribbon-shadow: none;
  --dz-ribbon-gem-a: #FFFFFF;
  --dz-ribbon-gem-b: #FFFFFF;
  --dz-ribbon-gem-edge: #000000;
  --dz-bar-bg: #FFFFFF;
  --dz-bar-border: 0.75pt solid #000000;
  --dz-bar-ink: #000000;
  --dz-bar-dot: #000000;
  --dz-halo-display: none;
  --dz-bezel-a: #FFFFFF;
  --dz-bezel-b: #FFFFFF;
  --dz-bezel-edge: #000000;
  --dz-bezel-edge-w: 0.45;
  --dz-rim: #000000;
  --dz-disc-fill: #FFFFFF;
  --dz-disc-ring: #000000;
  --dz-ground: none;
  --dz-gem-t1: #FFFFFF; --dz-gem-t2: #FFFFFF;
  --dz-gem-g1: #FFFFFF; --dz-gem-g2: #FFFFFF;
  --dz-gem-y1: #FFFFFF; --dz-gem-y2: #FFFFFF;
  --dz-gem-edge: #000000;
  --dz-gem-edge-w: 0.55;
  --dz-spark-w: #FFFFFF; --dz-spark-y: #FFFFFF; --dz-spark-g: #FFFFFF;
  --dz-spark-edge: #000000;
  --dz-mini-a: #FFFFFF;
  --dz-mini-b: #FFFFFF;
  --dz-mini-edge: #000000;
"""

TAIL = """}

/* Remediation 3 (QAC-004): body type is locked at 12pt in this edition too \u2014 no shrink-to-fit,
   no 10.5pt fallback. Editions only remap colour; they never rescale type. */
html body { font-size: 12pt !important; line-height: 1.45; }
"""

def build(header=None, highlight=False):
    s = header or TEMPLATE_HEADER
    s += BODY_A.replace("%HIGHLIGHT%\n", "  --color-highlight: #000000;\n\n" if highlight else "\n")
    for name, t in (("tl", ""), ("tr", "translate(48 0) scale(-1 1)"),
                    ("bl", "translate(0 48) scale(1 -1)"), ("br", "translate(48 48) scale(-1 -1)")):
        s += "  --dz-cover-corner-%s: %s;\n" % (name, corner(t))
    s += TAIL
    return s

if __name__ == "__main__":
    sys.stdout.write(build())
