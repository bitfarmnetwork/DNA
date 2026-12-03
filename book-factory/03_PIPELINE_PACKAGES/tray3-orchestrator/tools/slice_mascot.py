#!/usr/bin/env python3
"""Phase 3 mascot sheet slicer (GOV-AMEND-002 / AGENT_03 §7.9 Remediation 3).

For each mascot master sheet, cuts the 6 action poses, removes the sheet
background (plane-fitted background model + border-connected flood region,
feathered alpha), and emits per cue:

  characters/colour/{cue}.png   512x512 RGBA (celebrating: 1800x1800 cover hero,
                                Lanczos on premultiplied alpha + unsharp r1.6/55%)
  characters/lineart/{cue}.png  same canvas, pure monochrome (R=G=B=0) line-art,
                                alpha = edge strength (DoG luminance edges +
                                silhouette contour)

Pose -> cue mapping follows the ratified baby-dragon-v1 precedent (schema
`character_library` requires exactly happy/thinking/celebrating/explaining/
warning/badge_star):
  waving->happy, reading->explaining, thinking->thinking, writing->warning,
  celebrating->celebrating, exploring->badge_star

Usage: slice_mascot.py <sheet.png> <slug> <out_pack_dir> [--json result.json]
Deterministic: same inputs -> same bytes (PIL optimize, no timestamps).
"""
import argparse, json, hashlib, os, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

POSES = ["waving", "reading", "thinking", "writing", "celebrating", "exploring"]
CUE = {"waving": "happy", "reading": "explaining", "thinking": "thinking",
       "writing": "warning", "celebrating": "celebrating", "exploring": "badge_star"}

# Pose cells in sheet pixel coords (x0, y0, x1, y1), in POSES order.
def row6(x0, x1, y0, y1):
    w = (x1 - x0) / 6.0
    return [(int(x0 + i * w), y0, int(x0 + (i + 1) * w), y1) for i in range(6)]

LAYOUTS = {
    "mechanical-bee-v1":   {"cells": row6(0, 1055, 818, 1038), "lo": 14, "hi": 34},
    "windup-monkey-v1":    {"cells": [(20, 858, 189, 1092), (189, 858, 358, 1092), (345, 858, 500, 1092),
                                      (500, 885, 680, 1092), (680, 858, 866, 1092), (866, 858, 1035, 1092)], "lo": 14, "hi": 34},
    "sheep-inventor-v1":   {"cells": [(22, 688, 252, 896), (252, 688, 478, 896), (478, 688, 708, 896),
                                      (22, 945, 252, 1160), (252, 945, 478, 1160), (478, 945, 708, 1160)],
                            "lo": 9, "hi": 22},
    "shroom-scholar-v1":   {"cells": [(30, 634, 262, 810)] + row6(30, 1425, 622, 810)[1:], "lo": 12, "hi": 30},
    "squirrel-aviator-v1": {"cells": row6(18, 1040, 760, 1000), "lo": 14, "hi": 34},
}

def plane_bg(a):
    """Fit per-channel plane c = p0 + p1*x + p2*y to a 3px border ring."""
    h, w, _ = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    ring = np.zeros((h, w), bool); ring[:3] = ring[-3:] = True; ring[:, :3] = ring[:, -3:] = True
    X = np.stack([np.ones(ring.sum()), xx[ring], yy[ring]], 1)
    out = np.empty_like(a)
    V = np.stack([a[..., c][ring] for c in range(3)], 1)
    med = np.median(V, 0)
    keep = np.sqrt(((V - med) ** 2).sum(1)) < 14          # robust init: ring pixels near the modal bg
    if keep.sum() < 0.2 * len(V):
        keep = np.sqrt(((V - med) ** 2).sum(1)) < 30
    P = np.zeros((3, 3))
    for _ in range(3):                                       # iterative inlier refit
        for c in range(3):
            P[c], *_ = np.linalg.lstsq(X[keep], V[keep, c], rcond=None)
        r = np.sqrt(((X @ P.T - V) ** 2).sum(1))
        keep = r < 10
    for c in range(3):
        out[..., c] = P[c, 0] + P[c, 1] * xx + P[c, 2] * yy
    return out

def cut(sheet, box, lo, hi, fill_holes=True):
    a = np.asarray(sheet.crop(box).convert("RGB")).astype(np.float64)
    bg = plane_bg(a)
    d = np.sqrt(((a - bg) ** 2).sum(-1))
    d = ndi.gaussian_filter(d, 0.6)
    # background = low-distance region connected to the crop border
    low = d < hi * 0.6
    lab, n = ndi.label(low)
    border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bgreg = np.isin(lab, border[border > 0]) if fill_holes else low   # open frames: enclosed bg is bg too
    fg = ~bgreg
    fg = ndi.binary_opening(fg, iterations=1)
    lab, n = ndi.label(fg)
    if n == 0:
        raise SystemExit("no foreground in %r" % (box,))
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    big = sizes.max()
    main = int(np.argmax(sizes)) + 1
    side = set(np.unique(np.concatenate([lab[:, :2].ravel(), lab[:, -2:].ravel()]))) - {0, main}
    keep = [i + 1 for i, s in enumerate(sizes) if s >= max(60, 0.004 * big) and (i + 1) not in side]
    objs = ndi.find_objects(lab)
    keep = [i for i in keep if not ((objs[i - 1][0].stop - objs[i - 1][0].start) < 10
                                    and (objs[i - 1][1].stop - objs[i - 1][1].start) > 40)]  # panel rules
    fg = np.isin(lab, keep)
    fg = (ndi.binary_fill_holes(fg) if fill_holes else fg) | (fg & (d > lo))
    # feathered alpha on the silhouette edge only
    soft = np.clip((d - lo) / float(hi - lo), 0, 1)
    edge = fg & ~ndi.binary_erosion(fg, iterations=2)
    alpha = np.where(fg, 1.0, 0.0)
    alpha[edge] = np.maximum(soft[edge], 0.35)
    alpha = ndi.gaussian_filter(alpha, 0.5) * fg
    # de-matte edge pixels against the fitted background
    al = np.clip(alpha, 1e-3, 1)[..., None]
    rgb = np.where(alpha[..., None] < 0.999, (a - bg * (1 - al)) / al, a)
    rgba = np.concatenate([np.clip(rgb, 0, 255), alpha[..., None] * 255], -1)
    im = Image.fromarray((rgba + 0.5).astype(np.uint8), "RGBA")
    bb = im.getbbox()
    return im.crop(bb)

def premul_resize(im, size, sharpen=False):
    a = np.asarray(im).astype(np.float64) / 255
    pm = a.copy(); pm[..., :3] *= pm[..., 3:4]
    P = Image.fromarray((pm * 255 + .5).astype(np.uint8), "RGBA").resize(size, Image.LANCZOS)
    if sharpen:
        P = P.filter(ImageFilter.UnsharpMask(radius=1.6, percent=55, threshold=0))
    u = np.asarray(P).astype(np.float64) / 255
    al = u[..., 3:4]
    rgb = np.where(al > 0, u[..., :3] / np.maximum(al, 1e-9), 0)
    return Image.fromarray((np.concatenate([np.clip(rgb, 0, 1), al], -1) * 255 + .5).astype(np.uint8), "RGBA")

def place(art, canvas, pad, sharpen=False):
    w, h = art.size
    s = (canvas - 2 * pad) / float(max(w, h))
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    art = premul_resize(art, (nw, nh), sharpen)
    out = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    out.alpha_composite(art, ((canvas - nw) // 2, (canvas - nh) // 2))
    return out

def lineart(colour):
    a = np.asarray(colour).astype(np.float64)
    alpha = a[..., 3] / 255
    lum = (0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]) * alpha + 255 * (1 - alpha)
    k = max(1.0, colour.size[0] / 512.0)
    dog = ndi.gaussian_filter(lum, 1.0 * k) - ndi.gaussian_filter(lum, 2.2 * k)
    ink = np.clip(-dog / 10.0, 0, 1)                         # dark-side edges
    sil = ndi.gaussian_gradient_magnitude(alpha, 1.0 * k)
    sil = np.clip(sil / (sil.max() + 1e-9) * 2.2, 0, 1)
    line = np.maximum(ink * (alpha > 0.05), sil)
    line = np.where(line < 0.12, 0, line)
    out = np.zeros(a.shape, np.uint8)                        # R=G=B=0 (pure monochrome)
    out[..., 3] = (np.clip(line, 0, 1) * 255 + .5).astype(np.uint8)
    return Image.fromarray(out, "RGBA")

def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, optimize=True)
    return hashlib.sha256(open(path, "rb").read()).hexdigest()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sheet"); ap.add_argument("slug"); ap.add_argument("out")
    ap.add_argument("--json")
    o = ap.parse_args()
    L = LAYOUTS[o.slug]
    sheet = Image.open(o.sheet)
    res = {}
    for pose, box in zip(POSES, L["cells"]):
        cue = CUE[pose]
        art = cut(sheet, box, L["lo"], L["hi"])
        if cue == "celebrating":
            col = place(art, 1800, 112, sharpen=True)
        else:
            col = place(art, 512, 32)
        la = lineart(col)
        sc = save(col, os.path.join(o.out, "characters/colour/%s.png" % cue))
        sl = save(la, os.path.join(o.out, "characters/lineart/%s.png" % cue))
        bb = col.getbbox()
        res[cue] = {"pose": pose, "sheet_box": list(box), "width_px": col.size[0], "height_px": col.size[1],
                    "sha256": sc, "ink_saving_sha256": sl,
                    "bounding_box": {"x": bb[0], "y": bb[1], "width": bb[2] - bb[0], "height": bb[3] - bb[1]}}
    if o.json:
        json.dump(res, open(o.json, "w"), indent=2)
    print(json.dumps({k: (v["pose"], v["bounding_box"]) for k, v in res.items()}))

if __name__ == "__main__":
    main()
