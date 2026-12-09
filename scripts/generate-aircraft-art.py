"""
Generate original top-down aircraft sprites for Aces Over the Front.

All art here is drawn from code (no third-party source images), so the output
is the project's own work. Sprites face nose-right (+X), 512 x 512, transparent,
rendered at 4x and downsampled for smooth edges.

    python scripts/generate-aircraft-art.py

Writes apps/web/public/assets/aircraft/{camel,albatros}-top.png
"""

from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SIZE = 512
SS = 4  # supersampling
W = SIZE * SS
OUT = Path(__file__).resolve().parent.parent / "apps" / "web" / "public" / "assets" / "aircraft"

Color = tuple[int, int, int]


def hexc(value: str, alpha: int = 255) -> tuple[int, int, int, int]:
    value = value.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), alpha)


def s(v: float) -> int:
    return int(round(v * SS))


def pts(points: list[tuple[float, float]]) -> list[tuple[int, int]]:
    return [(s(x), s(y)) for x, y in points]


def new_layer() -> Image.Image:
    return Image.new("RGBA", (W, W), (0, 0, 0, 0))


def new_mask() -> Image.Image:
    return Image.new("L", (W, W), 0)


def fill_mask(layer: Image.Image, mask: Image.Image, fill: Image.Image | tuple[int, int, int, int]) -> None:
    """Paint `fill` (solid colour or full-size image) into `layer` through `mask`."""
    if isinstance(fill, tuple):
        solid = Image.new("RGBA", (W, W), fill)
        layer.paste(solid, (0, 0), mask)
    else:
        layer.paste(fill, (0, 0), mask)


def gradient(c0: tuple[int, int, int, int], c1: tuple[int, int, int, int], axis: str, a: float, b: float) -> Image.Image:
    """Linear gradient image from c0 at coordinate a to c1 at b along x or y (in 512 space)."""
    size = W
    strip = Image.new("RGBA", (size, 1) if axis == "x" else (1, size))
    pa, pb = s(a), s(b)
    for i in range(size):
        t = 0.0 if pb == pa else min(1.0, max(0.0, (i - pa) / (pb - pa)))
        col = tuple(int(c0[k] + (c1[k] - c0[k]) * t) for k in range(4))
        strip.putpixel((i, 0) if axis == "x" else (0, i), col)
    return strip.resize((size, size), Image.NEAREST)


def ridge_gradient(edge: tuple[int, int, int, int], mid: tuple[int, int, int, int], center: float, half: float) -> Image.Image:
    """Cylinder shading across Y: dark at center±half, light at center."""
    strip = Image.new("RGBA", (1, W))
    for i in range(W):
        y = i / SS
        t = min(1.0, abs(y - center) / max(half, 1e-6))
        t = t ** 1.6
        col = tuple(int(mid[k] + (edge[k] - mid[k]) * t) for k in range(4))
        strip.putpixel((0, i), col)
    return strip.resize((W, W), Image.NEAREST)


def noise_layer(seed: int, strength: int, scale: int = 3) -> Image.Image:
    """Fine mottled noise (L mode, centred at 128)."""
    rng = random.Random(seed)
    small = Image.new("L", (W // scale, W // scale))
    small.putdata([128 + rng.randint(-strength, strength) for _ in range(small.width * small.height)])
    return small.resize((W, W), Image.BILINEAR).filter(ImageFilter.GaussianBlur(SS * 0.6))


def apply_noise(layer: Image.Image, mask: Image.Image, seed: int, strength: int) -> None:
    """Modulate brightness of `layer` inside `mask` with mottled noise."""
    noise = noise_layer(seed, strength)
    rgb = layer.convert("RGB")
    lighter = ImageChops.add(rgb, Image.merge("RGB", [noise.point(lambda v: max(0, v - 128))] * 3))
    darker = ImageChops.subtract(lighter, Image.merge("RGB", [noise.point(lambda v: max(0, 128 - v))] * 3))
    result = Image.merge("RGBA", (*darker.split(), layer.getchannel("A")))
    layer.paste(result, (0, 0), mask)


def composite(base: Image.Image, top: Image.Image) -> None:
    base.alpha_composite(top)


def shadow_from(mask: Image.Image, offset: tuple[float, float], blur: float, alpha: int) -> Image.Image:
    shadow = Image.new("RGBA", (W, W), (20, 16, 10, 0))
    shifted = ImageChops.offset(mask, s(offset[0]), s(offset[1])).filter(ImageFilter.GaussianBlur(s(blur)))
    shadow.putalpha(shifted.point(lambda v: v * alpha // 255))
    return shadow


# Union of every part drawn so far; `finish` trims baked shadows to this silhouette
# because the game draws its own altitude shadow under the sprite.
SILHOUETTE: list[Image.Image] = []


def outline(mask: Image.Image, color: tuple[int, int, int, int], width: float) -> Image.Image:
    SILHOUETTE.append(mask.filter(ImageFilter.MaxFilter(max(3, (s(width) // 2) * 2 + 1))))
    grown = mask.filter(ImageFilter.MaxFilter(max(3, (s(width) // 2) * 2 + 1)))
    ring = ImageChops.subtract(grown, mask)
    layer = new_layer()
    fill_mask(layer, ring, color)
    return layer


def poly_mask(points: list[tuple[float, float]]) -> Image.Image:
    mask = new_mask()
    ImageDraw.Draw(mask).polygon(pts(points), fill=255)
    return mask


def rrect_mask(x0: float, y0: float, x1: float, y1: float, r: float) -> Image.Image:
    mask = new_mask()
    ImageDraw.Draw(mask).rounded_rectangle((s(x0), s(y0), s(x1), s(y1)), radius=s(r), fill=255)
    return mask


def ellipse_mask(cx: float, cy: float, rx: float, ry: float) -> Image.Image:
    mask = new_mask()
    ImageDraw.Draw(mask).ellipse((s(cx - rx), s(cy - ry), s(cx + rx), s(cy + ry)), fill=255)
    return mask


def lines(layer: Image.Image, segments: list[tuple[float, float, float, float]], color, width: float) -> None:
    draw = ImageDraw.Draw(layer)
    for x0, y0, x1, y1 in segments:
        draw.line((s(x0), s(y0), s(x1), s(y1)), fill=color, width=max(1, s(width)))


def clip(layer: Image.Image, mask: Image.Image) -> Image.Image:
    """Return `layer` restricted to `mask`."""
    out = new_layer()
    out.paste(layer, (0, 0), ImageChops.multiply(mask, layer.getchannel("A")))
    return out


# ---------------------------------------------------------------- shared parts


def wing(
    canvas: Image.Image,
    x_le: float,
    chord: float,
    span: float,
    tip_r: float,
    base: tuple[int, int, int, int],
    seed: int,
    ribs: int,
    camo: list[tuple[int, int, int, int]] | None = None,
    cutout: tuple[float, float] | None = None,
    shade: float = 1.0,
) -> Image.Image:
    """Draw a wing across Y (leading edge at x_le, trailing at x_le - chord). Returns its mask."""
    cy = SIZE / 2
    x0, x1 = x_le - chord, x_le
    mask = rrect_mask(x0, cy - span / 2, x1, cy + span / 2, tip_r)
    if cutout is not None:
        depth, width = cutout
        cut = ellipse_mask(x0, cy, depth, width / 2)
        mask = ImageChops.subtract(mask, cut)

    layer = new_layer()
    # Chordwise shading: leading edge catches light, trailing edge darker.
    light = tuple(min(255, int(c * 1.14 * shade)) for c in base[:3]) + (255,)
    dark = tuple(int(c * 0.78 * shade) for c in base[:3]) + (255,)
    fill_mask(layer, mask, gradient(dark, light, "x", x0, x1))

    if camo is not None:
        rng = random.Random(seed + 7)
        blot = new_mask()
        draw = ImageDraw.Draw(blot)
        for _ in range(30):
            bx = rng.uniform(x0 - 10, x1 + 10)
            by = rng.uniform(cy - span / 2, cy + span / 2)
            rw, rh = rng.uniform(14, 34), rng.uniform(10, 26)
            sides = rng.randint(5, 7)
            angle0 = rng.uniform(0, math.pi)
            poly = [
                (bx + math.cos(angle0 + i * 2 * math.pi / sides) * rw, by + math.sin(angle0 + i * 2 * math.pi / sides) * rh)
                for i in range(sides)
            ]
            draw.polygon(pts(poly), fill=255)
        for index, colour in enumerate(camo):
            part = ImageChops.multiply(blot, mask)
            # Alternate colours by slicing the blot field with a second random field.
            if index % 2 == 1:
                part = ImageChops.multiply(part, noise_layer(seed + index, 127, 40).point(lambda v: 255 if v > 128 else 0))
            tinted = gradient(
                tuple(int(c * 0.82) for c in colour[:3]) + (255,),
                tuple(min(255, int(c * 1.1)) for c in colour[:3]) + (255,),
                "x",
                x0,
                x1,
            )
            fill_mask(layer, part, tinted)

    apply_noise(layer, mask, seed, 9)

    # Ribs: fabric sags between them, so each rib is a faint light line with a dark neighbour.
    rib_layer = new_layer()
    for i in range(1, ribs):
        y = cy - span / 2 + span * i / ribs
        lines(rib_layer, [(x0 + 2, y, x1 - 3, y)], (255, 250, 230, 34), 1.2)
        lines(rib_layer, [(x0 + 2, y + 1.6, x1 - 3, y + 1.6)], (0, 0, 0, 26), 1.0)
    # Spars and the aileron hinge line.
    lines(rib_layer, [(x1 - chord * 0.22, cy - span / 2 + 4, x1 - chord * 0.22, cy + span / 2 - 4)], (0, 0, 0, 22), 1.4)
    lines(rib_layer, [(x0 + chord * 0.3, cy - span / 2 + 4, x0 + chord * 0.3, cy - span * 0.2)], (0, 0, 0, 40), 1.2)
    lines(rib_layer, [(x0 + chord * 0.3, cy + span * 0.2, x0 + chord * 0.3, cy + span / 2 - 4)], (0, 0, 0, 40), 1.2)
    # Leading-edge highlight.
    lines(rib_layer, [(x1 - 2.2, cy - span / 2 + tip_r, x1 - 2.2, cy + span / 2 - tip_r)], (255, 250, 235, 70), 2.2)
    composite(layer, clip(rib_layer, mask))

    composite(canvas, shadow_from(mask, (5, 7), 5, 110))
    composite(canvas, layer)
    composite(canvas, outline(mask, (20, 14, 8, 215), 2.0))
    return mask


def roundel(canvas: Image.Image, cx: float, cy: float, r: float) -> None:
    layer = new_layer()
    draw = ImageDraw.Draw(layer)
    for radius, colour in ((r, hexc("1f3768")), (r * 0.66, hexc("efeadb")), (r * 0.33, hexc("b3262a"))):
        draw.ellipse((s(cx - radius), s(cy - radius), s(cx + radius), s(cy + radius)), fill=colour)
    weather = noise_layer(int(cx * 13 + cy), 14)
    apply_noise(layer, layer.getchannel("A"), int(cx + cy), 10)
    del weather
    composite(canvas, layer)


def cross_pattee(canvas: Image.Image, cx: float, cy: float, size: float, white: bool = True) -> None:
    """1917-style German cross with flared arms, on a white field."""
    layer = new_layer()
    draw = ImageDraw.Draw(layer)
    if white:
        draw.rectangle((s(cx - size), s(cy - size), s(cx + size), s(cy + size)), fill=hexc("efe9d8"))
    arm_in = size * 0.18
    arm_out = size * 0.62
    polys = []
    for angle in (0, 90, 180, 270):
        a = math.radians(angle)
        ca, sa = math.cos(a), math.sin(a)

        def rot(x: float, y: float) -> tuple[float, float]:
            return (cx + x * ca - y * sa, cy + x * sa + y * ca)

        polys.append([rot(0, -arm_in * 0.6), rot(size * 0.96, -arm_out), rot(size * 0.96, arm_out), rot(0, arm_in * 0.6)])
    for poly in polys:
        draw.polygon(pts(poly), fill=hexc("15130f"))
    draw.rectangle((s(cx - arm_in), s(cy - arm_in), s(cx + arm_in), s(cy + arm_in)), fill=hexc("15130f"))
    apply_noise(layer, layer.getchannel("A"), int(cx * 3 + cy), 8)
    composite(canvas, layer)


def propeller(canvas: Image.Image, x: float, radius: float, hub: tuple[int, int, int, int]) -> None:
    cy = SIZE / 2
    disc = new_layer()
    draw = ImageDraw.Draw(disc)
    # Motion-blurred disc seen edge-on from above: a thin translucent ellipse with two blade ghosts.
    draw.ellipse((s(x - 5), s(cy - radius), s(x + 5), s(cy + radius)), fill=(210, 200, 175, 46))
    draw.ellipse((s(x - 3), s(cy - radius * 0.96), s(x + 3), s(cy - radius * 0.2)), fill=(90, 62, 36, 110))
    draw.ellipse((s(x - 3), s(cy + radius * 0.2), s(x + 3), s(cy + radius * 0.96)), fill=(90, 62, 36, 110))
    disc = disc.filter(ImageFilter.GaussianBlur(s(0.8)))
    SILHOUETTE.append(disc.getchannel("A").point(lambda v: 255 if v > 0 else 0))
    composite(canvas, disc)
    hub_layer = new_layer()
    ImageDraw.Draw(hub_layer).ellipse((s(x - 7), s(cy - 7), s(x + 7), s(cy + 7)), fill=hub)
    composite(canvas, hub_layer)


def pilot(canvas: Image.Image, x: float) -> None:
    cy = SIZE / 2
    layer = new_layer()
    draw = ImageDraw.Draw(layer)
    draw.ellipse((s(x - 13), s(cy - 12), s(x + 13), s(cy + 12)), fill=hexc("1a140d"))  # cockpit opening
    draw.ellipse((s(x - 8), s(cy - 8), s(x + 8), s(cy + 8)), fill=hexc("5a3a22"))  # leather helmet
    draw.ellipse((s(x - 3), s(cy - 6), s(x + 6), s(cy + 6)), fill=hexc("7a5434"))
    draw.ellipse((s(x + 4), s(cy - 6), s(x + 8), s(cy - 1)), fill=hexc("c9d6d8"))  # goggles
    draw.ellipse((s(x + 4), s(cy + 1), s(x + 8), s(cy + 6)), fill=hexc("c9d6d8"))
    draw.arc((s(x - 16), s(cy - 15), s(x + 16), s(cy + 15)), 300, 60, fill=hexc("2a1f14"), width=s(3.2))  # coaming
    composite(canvas, layer)


def finish(canvas: Image.Image, name: str) -> None:
    union = new_mask()
    for part in SILHOUETTE:
        union = ImageChops.lighter(union, part)
    SILHOUETTE.clear()
    canvas.putalpha(ImageChops.multiply(canvas.getchannel("A"), union))
    image = canvas.resize((SIZE, SIZE), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    image.save(OUT / name, optimize=True)
    print(f"wrote {OUT / name}")


# ---------------------------------------------------------------- Sopwith Camel


def camel() -> None:
    canvas = new_layer()
    cy = SIZE / 2
    # PC10 "khaki": a brown olive, kept light enough to read against green fields.
    olive = hexc("7a6a40")
    olive_dark = hexc("4e4428")

    # Lower wing peeks out behind the staggered upper wing.
    wing(canvas, 300, 66, 452, 18, hexc("625636"), 11, 12, shade=0.86)

    # Tailplane and elevators.
    tail_pts = [(88, cy - 74), (128, cy - 66), (136, cy - 20), (136, cy + 20), (128, cy + 66), (88, cy + 74), (80, cy + 60), (80, cy - 60)]
    tail_mask = poly_mask(tail_pts)
    tail_layer = new_layer()
    fill_mask(tail_layer, tail_mask, gradient(olive_dark, olive, "x", 80, 136))
    apply_noise(tail_layer, tail_mask, 21, 8)
    lines(tail_layer, [(100, cy - 70, 100, cy + 70)], (0, 0, 0, 50), 1.2)
    composite(canvas, shadow_from(tail_mask, (4, 6), 4, 100))
    composite(canvas, clip(tail_layer, tail_mask))
    composite(canvas, outline(tail_mask, (20, 14, 8, 210), 1.8))

    # Fuselage: short and stubby, square-ish section, tapering to the tail post.
    body = [(390, cy - 30), (406, cy - 24), (410, cy), (406, cy + 24), (390, cy + 30), (300, cy + 28), (220, cy + 21), (140, cy + 12), (96, cy + 7), (84, cy + 4), (84, cy - 4), (96, cy - 7), (140, cy - 12), (220, cy - 21), (300, cy - 28)]
    body_mask = poly_mask(body)
    body_layer = new_layer()
    fill_mask(body_layer, body_mask, ridge_gradient(hexc("3e3620"), hexc("85774a"), cy, 30))
    apply_noise(body_layer, body_mask, 31, 10)
    # Stringer lines and the light fabric/plywood join behind the cockpit.
    lines(body_layer, [(300, cy - 13, 100, cy - 4), (300, cy + 13, 100, cy + 4)], (0, 0, 0, 40), 1.1)
    # Light metal decking panel behind the cockpit, as on the real aircraft.
    deck = poly_mask([(268, cy - 18), (240, cy - 15), (240, cy + 15), (268, cy + 18)])
    fill_mask(body_layer, ImageChops.multiply(deck, body_mask), hexc("7d7556"))
    composite(canvas, shadow_from(body_mask, (5, 7), 5, 120))
    composite(canvas, clip(body_layer, body_mask))
    composite(canvas, outline(body_mask, (20, 14, 8, 215), 2.0))

    # Rudder/fin seen edge-on with the white-blue-red tail stripes the RFC used.
    fin = new_layer()
    draw = ImageDraw.Draw(fin)
    draw.rounded_rectangle((s(72), s(cy - 4), s(124), s(cy + 4)), radius=s(3), fill=hexc("3a3520"))
    composite(canvas, fin)

    # Upper wing with the Camel's centre-section cut-out over the cockpit.
    wing(canvas, 322, 72, 470, 20, olive, 41, 14, cutout=(22, 64))

    # Natural-metal cowling with radial engine detail, and the twin Vickers "hump".
    cowl = ellipse_mask(402, cy, 22, 34)
    cowl_layer = new_layer()
    fill_mask(cowl_layer, cowl, ridge_gradient(hexc("6f6f6a"), hexc("d9d7cf"), cy, 34))
    lines(cowl_layer, [(392, cy - 30, 392, cy + 30)], (40, 38, 32, 120), 1.4)
    for k in range(-3, 4):
        lines(cowl_layer, [(406, cy + k * 8, 420, cy + k * 8)], (60, 56, 48, 90), 1.0)
    composite(canvas, shadow_from(cowl, (3, 5), 3, 110))
    composite(canvas, clip(cowl_layer, cowl))
    composite(canvas, outline(cowl, (30, 28, 24, 170), 1.4))

    hump = new_layer()
    draw = ImageDraw.Draw(hump)
    draw.rounded_rectangle((s(300), s(cy - 13), s(372), s(cy + 13)), radius=s(8), fill=hexc("5a5130"))
    for gy in (cy - 7, cy + 7):
        draw.rounded_rectangle((s(316), s(gy - 3.4), s(388), s(gy + 3.4)), radius=s(2), fill=hexc("1d1d1b"))
        draw.line((s(318), s(gy - 1.2), s(386), s(gy - 1.2)), fill=hexc("6a6a66"), width=s(1))
    composite(canvas, hump)

    pilot(canvas, 290)

    # Roundels on the upper wing tips.
    for sign in (-1, 1):
        roundel(canvas, 286, cy + sign * 176, 26)

    # Interplane strut heads poking through the wing.
    struts = new_layer()
    for sign in (-1, 1):
        for x in (262, 312):
            ImageDraw.Draw(struts).ellipse((s(x - 2.5), s(cy + sign * 150 - 2.5), s(x + 2.5), s(cy + sign * 150 + 2.5)), fill=hexc("2a2416"))
    composite(canvas, struts)

    propeller(canvas, 428, 54, hexc("8a6a40"))
    finish(canvas, "camel-top.png")


# ---------------------------------------------------------------- Albatros D.V


def albatros() -> None:
    canvas = new_layer()
    cy = SIZE / 2
    camo = [hexc("4d5a35"), hexc("6b4a5e")]  # olive green and mauve

    # Sesquiplane: short, narrow lower wing barely shows behind the upper one.
    wing(canvas, 318, 44, 408, 14, hexc("55603a"), 12, 10, shade=0.84)

    # Rounded tailplane, plywood fuselage, and the long elegant body.
    tail_mask = ellipse_mask(92, cy, 30, 76)
    tail_mask = ImageChops.subtract(tail_mask, ellipse_mask(56, cy, 22, 30))
    tail_layer = new_layer()
    fill_mask(tail_layer, tail_mask, gradient(hexc("8c8a6c"), hexc("c9c3a4"), "x", 62, 122))
    apply_noise(tail_layer, tail_mask, 22, 8)
    composite(canvas, shadow_from(tail_mask, (4, 6), 4, 100))
    composite(canvas, clip(tail_layer, tail_mask))
    composite(canvas, outline(tail_mask, (20, 14, 8, 210), 1.8))

    body = [(400, cy - 26), (412, cy - 14), (414, cy), (412, cy + 14), (400, cy + 26), (330, cy + 30), (240, cy + 25), (150, cy + 15), (80, cy + 6), (66, cy + 2), (66, cy - 2), (80, cy - 6), (150, cy - 15), (240, cy - 25), (330, cy - 30)]
    body_mask = poly_mask(body)
    body_layer = new_layer()
    fill_mask(body_layer, body_mask, ridge_gradient(hexc("7a5530"), hexc("d4a868"), cy, 30))
    # Varnished plywood grain.
    rng = random.Random(5)
    grain = new_layer()
    for _ in range(90):
        y = cy + rng.uniform(-28, 28)
        x0 = rng.uniform(70, 360)
        lines(grain, [(x0, y, x0 + rng.uniform(30, 90), y + rng.uniform(-1.2, 1.2))], (90, 55, 25, rng.randint(25, 60)), 0.8)
    composite(body_layer, clip(grain, body_mask))
    apply_noise(body_layer, body_mask, 32, 7)
    lines(body_layer, [(210, cy - 26, 210, cy + 26), (130, cy - 16, 130, cy + 16)], (70, 40, 18, 70), 1.1)
    composite(canvas, shadow_from(body_mask, (5, 7), 5, 120))
    composite(canvas, clip(body_layer, body_mask))
    composite(canvas, outline(body_mask, (34, 20, 8, 215), 2.0))

    # Upper wing with lozenge-like two-tone camouflage and a straight trailing edge.
    wing(canvas, 340, 84, 458, 12, hexc("5a6240"), 42, 16, camo=camo)

    # Exposed Mercedes six: cylinder heads in a row, exhaust manifold, cooling radiator in the wing.
    engine = new_layer()
    draw = ImageDraw.Draw(engine)
    draw.rounded_rectangle((s(352), s(cy - 9), s(404), s(cy + 9)), radius=s(4), fill=hexc("3b3a36"))
    for k in range(6):
        x = 356 + k * 8
        draw.rounded_rectangle((s(x), s(cy - 7), s(x + 6), s(cy + 7)), radius=s(1.5), fill=hexc("8d8b84"))
        draw.line((s(x + 1), s(cy - 5), s(x + 5), s(cy - 5)), fill=hexc("c8c6be"), width=s(1))
    draw.rounded_rectangle((s(356), s(cy + 9), s(402), s(cy + 14)), radius=s(2), fill=hexc("2a2622"))  # exhaust
    draw.rectangle((s(300), s(cy - 22), s(318), s(cy - 8)), fill=hexc("6d6e66"))  # wing radiator
    for k in range(5):
        draw.line((s(301), s(cy - 21 + k * 3), s(317), s(cy - 21 + k * 3)), fill=hexc("3a3a35"), width=s(1))
    composite(canvas, engine)

    # Twin Spandaus in front of the cockpit.
    guns = new_layer()
    draw = ImageDraw.Draw(guns)
    for gy in (cy - 6, cy + 6):
        draw.rounded_rectangle((s(300), s(gy - 3), s(352), s(gy + 3)), radius=s(1.5), fill=hexc("1c1c1a"))
        draw.line((s(302), s(gy - 1), s(350), s(gy - 1)), fill=hexc("62625d"), width=s(1))
    composite(canvas, guns)

    pilot(canvas, 282)

    # Spinner and crosses on the upper wing tips.
    spinner = ellipse_mask(414, cy, 12, 16)
    spin_layer = new_layer()
    fill_mask(spin_layer, spinner, ridge_gradient(hexc("8a6e3a"), hexc("e3c890"), cy, 16))
    composite(canvas, clip(spin_layer, spinner))
    composite(canvas, outline(spinner, (40, 28, 12, 170), 1.2))
    for sign in (-1, 1):
        cross_pattee(canvas, 296, cy + sign * 182, 28)

    struts = new_layer()
    for sign in (-1, 1):
        ImageDraw.Draw(struts).ellipse((s(300 - 3), s(cy + sign * 148 - 3), s(300 + 3), s(cy + sign * 148 + 3)), fill=hexc("2a2416"))
    composite(canvas, struts)

    propeller(canvas, 428, 58, hexc("b08850"))
    finish(canvas, "albatros-top.png")


if __name__ == "__main__":
    camel()
    albatros()
