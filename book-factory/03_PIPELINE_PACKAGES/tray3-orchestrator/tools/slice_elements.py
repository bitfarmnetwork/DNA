#!/usr/bin/env python3
"""Phase 3 — slice 02_ARTWORK_BANK/A_MASTER_ELEMENT_PACK master sheets into
transparent PNG elements (native resolution, no resampling), using the same
background-removal core as slice_mascot.py, and write elements-index.json.

Usage: slice_elements.py <A_MASTER_ELEMENT_PACK dir>
"""
import hashlib, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from slice_mascot import cut

R1, R2, R3, R4, R5 = (230, 385), (415, 565), (605, 730), (762, 965), (990, 1105)
OBJECTS = [  # objectelement.jpg -> 03_math_objects/
    ("solid-icosahedron", 45, 180, R1), ("solid-cube", 205, 340, R1), ("solid-tetrahedron", 362, 502, R1),
    ("solid-dodecahedron", 520, 665, R1), ("solid-hexagonal-prism", 685, 818, R1),
    ("fraction-circle-half", 45, 185, R2), ("fraction-circle-three-quarters", 205, 345, R2),
    ("fraction-blocks-two-thirds", 368, 498, R2), ("fraction-bar-quarters", 515, 675, R2),
    ("fraction-tile-one-third", 690, 818, R2),
    ("operator-plus", 45, 168, R3), ("operator-minus", 180, 292, R3), ("operator-multiply", 308, 418, R3),
    ("operator-divide", 432, 542, R3), ("operator-equals", 558, 668, R3), ("symbol-infinity", 683, 822, R3),
    ("tool-compass-divider", 50, 172, R4), ("tool-math-globe", 180, 356, R4), ("tool-ruler", 352, 520, R4),
    ("tool-protractor", 500, 674, R4), ("tool-astrolabe", 683, 822, R4),
    ("tool-abacus-rod", 40, 182, R5), ("numbers-pi-root", 203, 327, R5), ("gear-compass-rose", 350, 457, R5),
    ("solid-cone", 478, 572, R5), ("solid-sphere", 593, 702, R5), ("sparkles", 723, 817, R5),
]
FRAMES = [  # frameelement.jpg
    ("05_level_badges", "badge-year-1-ages-6-7", (30, 228, 160, 380)),
    ("05_level_badges", "badge-year-2-ages-7-8", (164, 228, 294, 380)),
    ("05_level_badges", "badge-year-3-ages-8-9", (298, 228, 430, 380)),
    ("05_level_badges", "badge-year-4-ages-9-10", (435, 228, 564, 380)),
    ("05_level_badges", "badge-year-5-ages-10-11", (568, 228, 702, 380)),
    ("05_level_badges", "badge-year-6-ages-11-12", (704, 228, 838, 380)),
    ("06_decorative_frames", "ribbon-crystal", (28, 412, 422, 566)),
    ("06_decorative_frames", "ribbon-parchment-scroll", (446, 422, 834, 566)),
    ("06_decorative_frames", "ribbon-steampunk-gear", (28, 602, 420, 752)),
    ("06_decorative_frames", "ribbon-neon-circuit", (441, 616, 838, 752)),
    ("06_decorative_frames", "corners-crystal", (28, 802, 224, 997)),
    ("06_decorative_frames", "corners-steampunk", (230, 802, 424, 997)),
    ("06_decorative_frames", "corners-gold-filigree", (438, 802, 634, 997)),
    ("06_decorative_frames", "corners-ocean-shell", (643, 802, 838, 997)),
    ("06_decorative_frames", "pill-full-colour-edition", (28, 1032, 228, 1110)),
    ("06_decorative_frames", "pill-ink-saving-edition", (236, 1032, 428, 1110)),
    ("06_decorative_frames", "pill-activity-workbook", (436, 1032, 630, 1110)),
    ("06_decorative_frames", "pill-answer-key-included", (636, 1032, 834, 1110)),
]

def emit(sheet, box, path, lo=10, hi=26):
    im = cut(sheet, box, lo, hi, fill_holes="corners-" not in path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, optimize=True)
    return {"file": None, "sheet_box": list(box), "width_px": im.size[0], "height_px": im.size[1],
            "sha256": hashlib.sha256(open(path, "rb").read()).hexdigest()}

def main():
    root = sys.argv[1]
    idx = {"pack": "A_MASTER_ELEMENT_PACK", "format": "png (RGBA, transparent background, native sheet resolution)",
           "license": "Book Factory Proprietary Artwork Bank (GOV-AMEND-002)", "sheets": {}, "elements": []}
    for sheet_name in ("objectelement.jpg", "frameelement.jpg"):
        p = os.path.join(root, sheet_name)
        idx["sheets"][sheet_name] = {"size": list(Image.open(p).size),
                                     "sha256": hashlib.sha256(open(p, "rb").read()).hexdigest()}
    obj = Image.open(os.path.join(root, "objectelement.jpg"))
    for name, x0, x1, (y0, y1) in OBJECTS:
        rel = "03_math_objects/%s.png" % name
        e = emit(obj, (x0, y0, x1, y1), os.path.join(root, rel)); e["file"] = rel; e["source"] = "objectelement.jpg"
        idx["elements"].append(e)
    fr = Image.open(os.path.join(root, "frameelement.jpg"))
    for folder, name, box in FRAMES:
        rel = "%s/%s.png" % (folder, name)
        e = emit(fr, box, os.path.join(root, rel)); e["file"] = rel; e["source"] = "frameelement.jpg"
        idx["elements"].append(e)
    with open(os.path.join(root, "elements-index.json"), "w") as f:
        f.write(json.dumps(idx, indent=2) + "\n")
    print(len(idx["elements"]), "elements")

if __name__ == "__main__":
    main()
