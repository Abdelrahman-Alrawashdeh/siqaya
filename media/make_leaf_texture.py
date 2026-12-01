"""Procedural leaf vein map (2048², UV: u across the blade, v base→tip). White = vein. Needs numpy, scipy, Pillow."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree

S = 2048
rng = np.random.default_rng(7)
img = Image.new("L", (S, S), 0)
d = ImageDraw.Draw(img)

def poly(points, w0, w1):
    n = len(points)
    for i in range(n - 1):
        w = w0 + (w1 - w0) * i / max(n - 2, 1)
        d.line([points[i], points[i + 1]], fill=255, width=max(1, int(round(w))))

# midrib (tapers toward the tip). v runs bottom→top in the image, so image y = S*(1-v).
poly([(S / 2 + 3 * np.sin(t * 2.2), S * (1 - t)) for t in np.linspace(0, 1, 120)], 15, 2)
# lateral veins: curve out and up toward the margin, both sides
for side in (-1, 1):
    for k, v0 in enumerate(np.linspace(0.08, 0.92, 15)):
        reach = 0.46 * np.sin(np.pi * min(v0 ** 0.8, 1)) ** 0.9 * 0.97 + 0.04
        pts = []
        for t in np.linspace(0, 1, 40):
            x = S / 2 + side * t * reach * S
            v = v0 + 0.11 * t ** 1.4 + 0.02 * np.sin(t * 3 + k)
            pts.append((x, S * (1 - v)))
        poly(pts, 7 * (1 - v0 * 0.5), 1.4)
        # secondary veins branching off each lateral
        for t0 in np.linspace(0.2, 0.85, 4):
            i = int(t0 * 39)
            x0, y0 = pts[i]
            for sgn in (-1, 1):
                end = (x0 + side * 55 * rng.uniform(.6, 1.2), y0 + sgn * 70 * rng.uniform(.7, 1.3))
                poly([(x0, y0), ((x0 + end[0]) / 2 + rng.uniform(-6, 6), (y0 + end[1]) / 2), end], 3, 1)

veins = np.asarray(img.filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32) / 255
# fine reticulation: edges of a Voronoi diagram
pts = rng.uniform(0, S, (5200, 2))
tree = cKDTree(pts)
gy, gx = np.mgrid[0:S:2, 0:S:2]
dist, _ = tree.query(np.c_[gx.ravel(), gy.ravel()], k=2)
edge = np.clip(1 - (dist[:, 1] - dist[:, 0]) / 5.0, 0, 1).reshape(gx.shape)
edge = np.asarray(Image.fromarray((edge * 255).astype("uint8")).resize((S, S), Image.BICUBIC), dtype=np.float32) / 255
height = np.clip(veins + 0.22 * edge * (1 - veins), 0, 1)
Image.fromarray((height * 255).astype("uint8")).save(sys.argv[1] if len(sys.argv) > 1 else "assets/leaf_veins.png")
print("leaf texture written")
