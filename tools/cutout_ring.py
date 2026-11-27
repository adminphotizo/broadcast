#!/usr/bin/env python3
"""Cuts the ring logo (brand/source/ring-logo.jpg) out of its dark background, keeping the glow.

Each pixel is c = a*f + (1-a)*bg. The background is a vertical gradient, so bg is measured per row at the
image edges. Alpha is the smallest value that explains the pixel; colour is recovered from it.
Writes, to brand/processed/:
  ring-logo-white.png   ring + white lettering (for dark backgrounds, OBS, video)
  ring-logo-violet.png  ring + deep-violet lettering (for white or light backgrounds, print, web)
  logo-white-hd.png / logo-violet-hd.png   the lettering and mark alone, no ring
"""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "brand/source/ring-logo.jpg", ROOT / "brand/processed"
VIOLET = np.array([43, 18, 99], float)  # #2b1263: 13.9:1 on white
CX, CY, R_LOGO = 995, 995, 470          # logo sits inside this radius (ring inner edge ~ 555)

c = np.asarray(Image.open(SRC).convert("RGB")).astype(float)
H, W, _ = c.shape
edges = np.concatenate([c[:, :120], c[:, -120:]], axis=1)
bg = np.median(edges, axis=1)[:, None, :].repeat(W, axis=1)
bg = np.minimum(bg, c)  # never brighter than the pixel itself

a = ((c - bg) / np.maximum(255 - bg, 1)).max(axis=2)
a = np.clip((a - 0.035) / 0.965, 0, 1)          # drop JPEG noise in the flat background
f = bg + (c - bg) / np.maximum(a, 1e-3)[..., None]
f = np.clip(f, 0, 255)

yy, xx = np.mgrid[:H, :W]
inner = (xx - CX) ** 2 + (yy - CY) ** 2 < R_LOGO ** 2

def save(rgb, alpha, name, box=None):
    img = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    ys, xs = np.where(alpha > 0.01)
    pad = 24 if box is None else 8
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, H)
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, W)
    Image.fromarray(img[y0:y1, x0:x1]).save(OUT / name, optimize=True)
    print(name, x1 - x0, "x", y1 - y0)

OUT.mkdir(parents=True, exist_ok=True)
save(f, a, "ring-logo-white.png")
violet = f.copy(); violet[inner] = VIOLET
save(violet, a, "ring-logo-violet.png")
la = np.where(inner, a, 0)
la = np.where(la > 0.12, la, 0)  # lettering only: drop the faint inner haze
save(np.where(inner[..., None], 255, f), la, "logo-white-hd.png", box=True)
save(np.where(inner[..., None], VIOLET, f), la, "logo-violet-hd.png", box=True)

# Web copy for the home page: ring + reflection, 700 px wide (ring centre 50% / 43.68%, inner radius 41.3% of width)
SITE = ROOT / "site/assets/ring-logo-violet.png"
ring = Image.open(OUT / "ring-logo-violet.png").crop((337, 337, 1657, 1848))
ring.resize((700, round(700 * ring.height / ring.width)), Image.LANCZOS).save(SITE, optimize=True)
print(SITE.name, Image.open(SITE).size)
