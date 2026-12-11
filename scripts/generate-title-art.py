"""
Generate the title-screen art for Aces Over the Front.

Drawn entirely from code (no third-party images): a dusk sky over the Western
Front with cloud banks, a scarred landscape with smoke, and biplane silhouettes
in a dogfight. Also writes a tileable layer of thin clouds that the title screen
drifts across the sky.

    python scripts/generate-title-art.py

Writes apps/web/public/assets/ui/title-sky.jpg (1920x1080) and
apps/web/public/assets/ui/title-clouds.png (1920x540, tiles horizontally).
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from title_planes import ALBATROS, CAMEL, TRIPLANE, PlaneStyle, render

W, H = 1920, 1080
HORIZON = 790
OUT = Path(__file__).resolve().parent.parent / "apps" / "web" / "public" / "assets" / "ui"


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def mix(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (int(lerp(c1[0], c2[0], t)), int(lerp(c1[1], c2[1], t)), int(lerp(c1[2], c2[2], t)))


def sky() -> Image.Image:
    stops = [
        (0.0, (20, 28, 40)),
        (0.35, (46, 58, 70)),
        (0.62, (118, 104, 88)),
        (0.80, (214, 150, 86)),
        (1.0, (240, 190, 112)),
    ]
    column = np.zeros((HORIZON, 3), dtype=np.float32)
    for y in range(HORIZON):
        t = y / HORIZON
        for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
            if t0 <= t <= t1:
                column[y] = mix(c0, c1, (t - t0) / (t1 - t0))
                break
    image = np.repeat(column[:, None, :], W, axis=1)
    # Warm glow around the low sun.
    yy, xx = np.mgrid[0:HORIZON, 0:W]
    sun_x, sun_y = 1320, 720
    distance = np.sqrt(((xx - sun_x) / 1.6) ** 2 + (yy - sun_y) ** 2)
    glow = np.clip(1 - distance / 700, 0, 1) ** 2.2
    image += glow[..., None] * np.array([70, 45, 10], dtype=np.float32)
    full = np.zeros((H, W, 3), dtype=np.float32)
    full[:HORIZON] = image
    full[HORIZON:] = image[-1]
    result = Image.fromarray(np.clip(full, 0, 255).astype(np.uint8), "RGB")
    draw = ImageDraw.Draw(result)
    draw.ellipse((sun_x - 46, sun_y - 46, sun_x + 46, sun_y + 46), fill=(255, 226, 160))
    return result.filter(ImageFilter.GaussianBlur(1.2))


def cloud_bank(
    layer: Image.Image,
    rng: random.Random,
    cx: float,
    cy: float,
    width: float,
    height: float,
    lit: tuple[int, int, int],
    shade: tuple[int, int, int],
    alpha: int,
    wrap: bool = False,
) -> None:
    """A cumulus bank: soft puffs with shaded bellies and tops lit by the low sun."""
    puffs = []
    for _ in range(int(width / 12)):
        px = cx + rng.uniform(-width / 2, width / 2)
        edge = 1 - abs(px - cx) / (width / 2)
        py = cy - rng.uniform(0, height) * (0.3 + 0.7 * edge)
        radius = rng.uniform(0.16, 0.36) * height * (0.55 + 0.45 * edge)
        puffs.append((px, py, radius))
    offsets = (-layer.width, 0, layer.width) if wrap else (0,)
    # Transparent pixels carry the puff colour, so blurring does not pull in black.
    shadow = Image.new("RGBA", layer.size, (*shade, 0))
    light = Image.new("RGBA", layer.size, (*lit, 0))
    shadow_draw = ImageDraw.Draw(shadow)
    light_draw = ImageDraw.Draw(light)
    for px, py, radius in puffs:
        height_t = (cy - py) / height
        for offset in offsets:
            x = px + offset
            shadow_draw.ellipse(
                (x - radius * 0.95, py - radius * 0.25, x + radius * 0.95, py + radius * 0.8),
                fill=(*shade, alpha),
            )
            r2 = radius * 0.9
            light_draw.ellipse(
                (x - r2, py - radius * 0.9, x + r2, py + radius * 0.4),
                fill=(*mix(shade, lit, 0.55 + 0.45 * height_t), int(alpha * 0.9)),
            )
    layer.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(height * 0.09)))
    layer.alpha_composite(light.filter(ImageFilter.GaussianBlur(height * 0.06)))


def clouds() -> Image.Image:
    rng = random.Random(1917)
    layer = Image.new("RGBA", (W, H), (200, 170, 140, 0))
    banks = [
        (260, 520, 640, 190, 150),
        (900, 610, 760, 150, 165),
        (1640, 470, 620, 210, 150),
        (1250, 300, 520, 120, 90),
        (420, 230, 420, 90, 70),
        (1500, 680, 900, 120, 175),
    ]
    for cx, cy, width, height, alpha in banks:
        cloud_bank(layer, rng, cx, cy, width, height, (255, 224, 176), (150, 126, 116), alpha)
    return layer.filter(ImageFilter.GaussianBlur(2))


def drift_clouds() -> Image.Image:
    rng = random.Random(1918)
    layer = Image.new("RGBA", (W, 540), (220, 200, 180, 0))
    for _ in range(9):
        cloud_bank(
            layer,
            rng,
            rng.uniform(0, W),
            rng.uniform(140, 460),
            rng.uniform(220, 520),
            rng.uniform(40, 90),
            (246, 220, 180),
            (170, 156, 150),
            rng.randint(60, 100),
            wrap=True,
        )
    return layer.filter(ImageFilter.GaussianBlur(4))


def landscape(image: Image.Image) -> None:
    rng = random.Random(1916)
    draw = ImageDraw.Draw(image, "RGBA")
    # Distant ridge, then nearer fields in darker bands.
    for band, (colour, base, amplitude) in enumerate(
        [
            ((92, 84, 70), HORIZON - 8, 14),
            ((70, 68, 52), HORIZON + 24, 20),
            ((52, 54, 40), HORIZON + 70, 26),
            ((38, 40, 30), HORIZON + 140, 30),
        ]
    ):
        points = [(0, H)]
        phase = rng.uniform(0, 6)
        for x in range(0, W + 40, 40):
            y = base + math.sin(x / (260 + band * 60) + phase) * amplitude + rng.uniform(-4, 4)
            points.append((x, y))
        points.append((W, H))
        draw.polygon(points, fill=colour)
    # Field strips catching the light.
    for _ in range(26):
        x = rng.uniform(-200, W)
        y = rng.uniform(HORIZON + 30, H - 60)
        width = rng.uniform(120, 420)
        tone = rng.choice([(88, 84, 58, 70), (110, 96, 62, 60), (60, 66, 44, 80)])
        draw.polygon(
            [(x, y), (x + width, y - width * 0.06), (x + width + 30, y + 10), (x + 26, y + 16)],
            fill=tone,
        )
    # Trench lines zig-zagging across.
    for row, colour in ((HORIZON + 60, (30, 26, 22, 200)), (HORIZON + 110, (28, 24, 20, 220))):
        points = []
        x = -20.0
        y = float(row)
        while x < W + 20:
            points.append((x, y))
            x += rng.uniform(30, 70)
            y = row + rng.uniform(-8, 8)
        draw.line(points, fill=colour, width=4, joint="curve")
    # Poplars along a road.
    for _ in range(34):
        x = rng.uniform(0, W)
        base = HORIZON + rng.uniform(4, 40)
        height = rng.uniform(26, 58)
        draw.ellipse((x - 6, base - height, x + 6, base), fill=(34, 36, 28, 230))
    # Smoke columns from the guns.
    smoke = Image.new("RGBA", (W, H), (110, 106, 100, 0))
    smoke_draw = ImageDraw.Draw(smoke)
    for sx in (330, 760, 1480, 1760):
        base = HORIZON + rng.uniform(40, 110)
        for step in range(22):
            t = step / 21
            px = sx + t * 160 + math.sin(t * 5) * 18
            py = base - t * 320
            radius = 14 + t * 70
            grey = int(lerp(70, 150, t))
            smoke_draw.ellipse(
                (px - radius, py - radius, px + radius, py + radius),
                fill=(grey, grey - 4, grey - 10, int(lerp(90, 10, t))),
            )
    image.alpha_composite(smoke.filter(ImageFilter.GaussianBlur(18)))


def place_plane(
    image: Image.Image,
    style: PlaneStyle,
    centre: tuple[float, float],
    size: int,
    yaw: float,
    pitch: float,
    roll: float,
    haze: float = 0.0,
) -> None:
    """Render a cartoon plane, warm it with the dusk light, fade it into the haze, and place it."""
    plane = render(style, size, yaw, pitch, roll, tint=(255, 230, 196))
    if haze > 0:
        array = np.asarray(plane).astype(np.float32)
        array[..., :3] = array[..., :3] * (1 - haze) + np.array([150, 132, 118]) * haze
        plane = Image.fromarray(array.astype(np.uint8), "RGBA")
    image.alpha_composite(plane, (int(centre[0] - size / 2), int(centre[1] - size / 2)))


def tracers(image: Image.Image, start: tuple[float, float], end: tuple[float, float]) -> None:
    layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for index in range(7):
        t0 = 0.08 + index * 0.12
        t1 = t0 + 0.05
        a = (lerp(start[0], end[0], t0), lerp(start[1], end[1], t0) + math.sin(index) * 4)
        b = (lerp(start[0], end[0], t1), lerp(start[1], end[1], t1) + math.sin(index) * 4)
        draw.line([a, b], fill=(255, 224, 150, 230), width=3)
    glow = layer.filter(ImageFilter.GaussianBlur(4))
    image.alpha_composite(glow)
    image.alpha_composite(layer)


def grain_and_vignette(image: Image.Image) -> Image.Image:
    array = np.asarray(image.convert("RGB")).astype(np.float32)
    rng = np.random.default_rng(1914)
    array += rng.normal(0, 5, array.shape[:2])[..., None]
    yy, xx = np.mgrid[0:H, 0:W]
    distance = np.sqrt(((xx - W / 2) / (W * 0.62)) ** 2 + ((yy - H * 0.45) / (H * 0.7)) ** 2)
    array *= np.clip(1.12 - distance**2 * 0.55, 0.35, 1)[..., None]
    # A touch of sepia to sit with the paper-map palette.
    grey = array.mean(axis=2, keepdims=True)
    array = array * 0.86 + grey * np.array([1.06, 0.98, 0.86]) * 0.14
    return Image.fromarray(np.clip(array, 0, 255).astype(np.uint8), "RGB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    image = sky().convert("RGBA")
    image.alpha_composite(clouds())
    landscape(image)
    place_plane(image, ALBATROS, (1730, 190), 230, 205, 12, -14, haze=0.45)
    place_plane(image, TRIPLANE, (1560, 420), 470, 212, 14, -18, haze=0.08)
    tracers(image, (640, 560), (1430, 430))
    place_plane(image, CAMEL, (400, 600), 820, -32, 16, 12)
    grain_and_vignette(image).save(OUT / "title-sky.jpg", quality=86, optimize=True, progressive=True)
    drift_clouds().save(OUT / "title-clouds.png", optimize=True)
    print("wrote", OUT / "title-sky.jpg", "and", OUT / "title-clouds.png")


if __name__ == "__main__":
    main()
