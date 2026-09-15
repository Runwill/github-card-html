"""Recover source lighting on the rigid ring; bake the same RGBA for GPU and fallback."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tmp/arc-asset-deps'))
import numpy as np
from PIL import Image

assets = Path(__file__).resolve().parents[1] / 'public'
texture = Image.open(assets / 'arc-texture-uv.png').convert('RGBA')

def smoothstep(a, b, value):
    t = np.clip((value - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

# Lighting is object-local and never changes with animation progress. Keep the
# lower front visible: it becomes the reading arc when the whole ring moves up.
v, u = np.mgrid[:texture.height, :texture.width].astype(np.float32)
v /= texture.height - 1
theta = ((-90 + u / (texture.width - 1) * 360 + 180) % 360) - 180
t = (theta + 145) / 205
source_u = 1 - np.abs(1 - t % 2)
tex = np.array(texture)
rgba = tex[np.arange(texture.height)[:, None], (source_u * (texture.width - 1)).astype(int)].copy()
fade = smoothstep(-157.3, -79.4 + (-112.2 + 79.4) * v, theta)
fade *= 1 - smoothstep(110, 165, theta)
rgba[:, :, 3] = np.rint(rgba[:, :, 3] * fade).astype(np.uint8)
Image.fromarray(rgba).save(assets / 'jade-ring-uv.png')

size = 2048
y, x = np.mgrid[:size, :size].astype(np.float32)
x = (x + .5) * 2 / size - 1
y = (y + .5) * 2 / size - 1
# Invert the fixed two-circle profile used by ringLocalPoint (not a deformation).
cx, cy, inner, width = -12 / 469, -6 / 469, .69, .31
qx, qy = x - cx, y - cy
a = cx * cx + cy * cy - width * width
b = 2 * (qx * cx + qy * cy - inner * width)
c = qx * qx + qy * qy - inner * inner
v = np.clip(2 * c / (-b + np.sqrt(np.maximum(b * b - 4 * a * c, 0))), 0, 1)
u = ((np.arctan2(y - cy * (1 - v), x - cx * (1 - v)) + np.pi / 2) / (2 * np.pi)) % 1
result = rgba[(v * (texture.height - 1)).astype(int), (u * (texture.width - 1)).astype(int)].copy()
coverage = np.clip(np.minimum(np.hypot(qx, qy) - inner, 1 - np.hypot(x, y)) * size / 2 + .5, 0, 1)
result[:, :, 3] = (result[:, :, 3] * coverage).astype(np.uint8)
Image.fromarray(result).save(assets / 'jade-ring.png')
