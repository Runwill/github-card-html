"""Read-only material gates: python -B prototype/arc/tests/material.test.py."""
from pathlib import Path
import json
import math
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tmp/arc-asset-deps'))
import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / 'public'
METRICS = {}


def smoothstep(lo, hi, value):
    t = np.clip((value - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def sample(array, u, v):
    x, y = u * (array.shape[1] - 1), v * (array.shape[0] - 1)
    ix, iy = int(x), int(y)
    nx, ny = min(ix + 1, array.shape[1] - 1), min(iy + 1, array.shape[0] - 1)
    return (array[iy, ix] * (1 - x + ix) + array[iy, nx] * (x - ix)) * (1 - y + iy) + (array[ny, ix] * (1 - x + ix) + array[ny, nx] * (x - ix)) * (y - iy)


class MaterialTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        atlas = Image.open(ASSETS / 'jade-ring-uv.png')
        fallback = Image.open(ASSETS / 'jade-ring.png')
        if atlas.mode != 'RGBA' or atlas.size != (2048, 320) or fallback.mode != 'RGBA':
            raise AssertionError('Expected a 2048x320 RGBA atlas and an RGBA fallback')
        cls.atlas = np.array(atlas, dtype=np.float64)
        cls.fallback = np.array(fallback, dtype=np.float64)
        cls.source = np.array(Image.open(ASSETS / 'arc-texture-uv.png').convert('RGB'), dtype=np.float64)

    def test_full_alpha_field_and_seams(self):
        theta = (np.linspace(-90, 270, self.atlas.shape[1]) + 180) % 360 - 180
        v = np.linspace(0, 1, self.atlas.shape[0])[:, None]
        expected = smoothstep(-157.3, -79.4 + (-112.2 + 79.4) * v, theta) * (1 - smoothstep(110, 165, theta)) * 255
        error = np.abs(self.atlas[:, :, 3] - expected)
        METRICS['maximumAtlasAlphaError255'] = float(error.max())
        self.assertLessEqual(error.max(), 2, 'Material alpha must follow one fixed local-angle field')
        self.assertLessEqual(np.abs(self.atlas[:, 0] - self.atlas[:, -1]).max(), 2, 'U=0/1 material seam must be continuous in RGBA')
        self.assertLessEqual(np.abs(np.diff(self.atlas[:, :, 3], axis=1)).max(), 3, 'Angular alpha must not have a hard cut')

    def test_visible_arc_and_both_radial_edges_fade_together(self):
        column = lambda angle: round(((angle + 90) % 360) / 360 * (self.atlas.shape[1] - 1))
        for angle in [-180, 180, -170, 170]:
            self.assertEqual(self.atlas[:, column(angle), 3].max(), 0, 'Left-side material, including both rims, must disappear')
        for angle in [-90, 0, 90]:
            self.assertGreaterEqual(self.atlas[:, column(angle), 3].min(), 230, 'Top/right/bottom reading arc must remain visible')
        upper = self.atlas[[0, 160, 319], column(-130), 3]
        self.assertTrue(np.all((upper > 0) & (upper < 255)), 'Both rims and the material between them must participate in the fade')
        self.assertTrue(np.all(np.diff(upper) > 0), 'The fixed upper fade varies continuously across the ring thickness')
        lower = self.atlas[:, column(140), 3]
        self.assertTrue(np.all((lower > 0) & (lower < 255)))
        self.assertLessEqual(np.ptp(lower), 1, 'Lower fade must not leave an independent opaque rim')

    def test_visible_rgb_uses_original_angle_mapping(self):
        checked = 0
        for row in [16, 80, 160, 240, 303]:
            for col in range(0, self.atlas.shape[1], 29):
                if self.atlas[row, col, 3] < 8:
                    continue
                theta = (-90 + 360 * col / (self.atlas.shape[1] - 1) + 180) % 360 - 180
                u = 1 - abs(1 - (((theta + 145) / 205) % 2))
                x = int(u * (self.source.shape[1] - 1))
                y = round(row / (self.atlas.shape[0] - 1) * (self.source.shape[0] - 1))
                patch = self.source[max(0, y - 1):y + 2, max(0, x - 1):x + 3]
                color = self.atlas[row, col, :3]
                self.assertTrue(np.all(color >= patch.min(axis=(0, 1)) - 1) and np.all(color <= patch.max(axis=(0, 1)) + 1), f'RGB mapping differs from supplied material at ({col},{row})')
                checked += 1
        self.assertGreater(checked, 100)
        METRICS['visibleSourceColorSamples'] = checked

    def test_fallback_alpha_matches_shared_rgba_material(self):
        height, width = self.fallback.shape[:2]
        self.assertEqual(width, height)
        cx, cy = -12 / 469, -6 / 469
        maximum, checked = 0, 0
        for angle in np.linspace(-180, 180, 181, endpoint=False):
            for v in [0, .02, .1, .5, .9, .98, 1]:
                radius, radians = .69 + .31 * v, math.radians(angle)
                x = round((1 + cx * (1 - v) + radius * math.cos(radians)) * width / 2 - .5)
                y = round((1 + cy * (1 - v) + radius * math.sin(radians)) * height / 2 - .5)
                if not (0 <= x < width and 0 <= y < height):
                    continue
                px, py = (x + .5) * 2 / width - 1, (y + .5) * 2 / height - 1
                # Independent monotone inverse, not the generator's quadratic.
                lo, hi = 0.0, 1.0
                for _ in range(40):
                    mid = (lo + hi) / 2
                    if math.hypot(px - cx * (1 - mid), py - cy * (1 - mid)) > .69 + .31 * mid:
                        lo = mid
                    else:
                        hi = mid
                actual_v = (lo + hi) / 2
                u = ((math.atan2(py - cy * (1 - actual_v), px - cx * (1 - actual_v)) + math.pi / 2) / (2 * math.pi)) % 1
                coverage = np.clip(min(math.hypot(px - cx, py - cy) - .69, 1 - math.hypot(px, py)) * width / 2 + .5, 0, 1)
                expected = sample(self.atlas[:, :, 3], u, actual_v) * coverage
                maximum = max(maximum, abs(self.fallback[y, x, 3] - expected))
                checked += 1
        METRICS.update(fallbackAlphaSamples=checked, maximumFallbackAlphaError255=float(maximum))
        self.assertLessEqual(maximum, 3, 'Fallback must sample the same angle alpha, allowing filtering and 8-bit quantization')
        self.assertEqual(self.fallback[height // 2, width // 2, 3], 0, 'The ring aperture must remain transparent')


if __name__ == '__main__':
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(MaterialTests))
    print(json.dumps({'scope': 'Asset pixels only; no GPU, browser, theme compositing or visual-composition verification', **METRICS}))
    raise SystemExit(not result.wasSuccessful())
