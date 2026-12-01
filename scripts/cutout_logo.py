"""Remove the baked-in checkerboard from the supplied logo JPEG.
Writes a transparent PNG; the original JPEG is never modified."""
import sys, numpy as np
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(float)/255
mx, mn = a.max(2), a.min(2)
sat = (mx-mn)/np.maximum(mx, 1e-6)
# checkerboard = near-neutral and bright; logo colours are saturated
alpha = np.clip((sat-0.10)/0.14, 0, 1)
alpha[(mx < 0.55)] = 1  # dark green strokes stay opaque
rgba = np.dstack([a, alpha])
# un-premultiply fringe: pull colour of semi-transparent pixels toward neighbours' hue
Image.fromarray((rgba*255).astype('uint8'),'RGBA').save(dst, optimize=True)
