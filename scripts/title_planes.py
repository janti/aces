"""
Cartoon biplanes for the title screen, rendered from a tiny 3D model.

Each aircraft is built from simple solids (a lofted fuselage, box wings, struts,
tail surfaces, wheels, a propeller disc and a pilot), projected at a chosen
angle, painted flat with soft shading, and given a dark cartoon outline.
Used by generate-title-art.py; all original, drawn from code.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Vec = np.ndarray
RGB = tuple[int, int, int]


@dataclass
class PlaneStyle:
    body: RGB
    wing: RGB
    under: RGB
    cowling: RGB
    accent: RGB
    marking: str  # "roundel" or "cross"
    wings: int = 2  # 2 biplane, 3 triplane
    span: float = 4.0


@dataclass
class Poly:
    points: list[Vec]
    colour: RGB
    outline: bool = True
    alpha: int = 255
    bias: float = 0.0  # added to depth; negative draws later (in front)
    shade: bool = True
    billboard: float = 0.0  # > 0: a camera-facing disc of this radius at points[0]
    facing: tuple[float, float, float] | None = None  # markings: hidden when this side faces away


@dataclass
class Model:
    polys: list[Poly] = field(default_factory=list)

    def add(self, points: list[tuple[float, float, float]], colour: RGB, **kwargs: object) -> None:
        self.polys.append(Poly([np.array(p, dtype=float) for p in points], colour, **kwargs))  # type: ignore[arg-type]


def box(model: Model, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float, top: RGB, side: RGB, bottom: RGB) -> None:
    corners = {
        (a, b, c): (x, y, z)
        for a, x in enumerate((x0, x1))
        for b, y in enumerate((y0, y1))
        for c, z in enumerate((z0, z1))
    }

    def face(keys: list[tuple[int, int, int]], colour: RGB) -> None:
        model.add([corners[k] for k in keys], colour)

    face([(0, 1, 0), (1, 1, 0), (1, 1, 1), (0, 1, 1)], top)
    face([(0, 0, 0), (0, 0, 1), (1, 0, 1), (1, 0, 0)], bottom)
    face([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], side)
    face([(0, 0, 1), (0, 1, 1), (1, 1, 1), (1, 0, 1)], side)
    face([(1, 0, 0), (1, 0, 1), (1, 1, 1), (1, 1, 0)], side)
    face([(0, 0, 0), (0, 1, 0), (0, 1, 1), (0, 0, 1)], side)


def wing(model: Model, x: float, y: float, chord: float, half_span: float, style: PlaneStyle, decal: str) -> None:
    thick = 0.12
    # Slight rounding at the tips: a box plus bevelled tip faces is enough at this size.
    box(model, x - chord, x, y, y + thick, -half_span, half_span, style.wing, style.under, style.under)
    if decal in ("top", "bottom"):
        surface_y = y + thick + 0.01 if decal == "top" else y - 0.01
        for tip in (-1, 1):
            centre = np.array([x - chord / 2, surface_y, tip * (half_span - 0.75)])
            add_marking(model, centre, np.array([1.0, 0, 0]), np.array([0, 0, 1.0]), chord * 0.36, style.marking)


def add_marking(model: Model, centre: Vec, u: Vec, v: Vec, radius: float, kind: str) -> None:
    """A national marking flat on a surface spanned by unit vectors u, v (seen from u x v or its reverse)."""
    normal = np.cross(u, v)
    out = centre / max(1e-9, float(np.linalg.norm(centre)))
    facing = tuple(normal if float(normal @ out) >= 0 else -normal)
    def ring(r: float, n: int = 24) -> list[tuple[float, float, float]]:
        return [tuple(centre + u * math.cos(t) * r + v * math.sin(t) * r) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]  # type: ignore[misc]

    if kind == "roundel":
        model.add(ring(radius), (38, 58, 118), outline=False, bias=-0.02, facing=facing)
        model.add(ring(radius * 0.66), (236, 230, 214), outline=False, bias=-0.03, facing=facing)
        model.add(ring(radius * 0.33), (176, 42, 36), outline=False, bias=-0.04, facing=facing)
    else:
        model.add([tuple(centre + u * a * radius + v * b * radius) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], (236, 230, 214), outline=False, bias=-0.02, facing=facing)  # type: ignore[misc]
        arm = 0.32
        cross = [(-arm, -1), (arm, -1), (arm, -arm), (1, -arm), (1, arm), (arm, arm), (arm, 1), (-arm, 1), (-arm, arm), (-1, arm), (-1, -arm), (-arm, -arm)]
        model.add([tuple(centre + u * a * radius * 0.85 + v * b * radius * 0.85) for a, b in cross], (24, 24, 26), outline=False, bias=-0.03, facing=facing)  # type: ignore[misc]


def fuselage(model: Model, style: PlaneStyle) -> None:
    # (x, half-height, half-width, y-centre)
    stations = [
        (2.35, 0.50, 0.50, 0.05),
        (2.0, 0.56, 0.54, 0.05),
        (1.2, 0.56, 0.50, 0.08),
        (0.2, 0.52, 0.46, 0.10),
        (-1.0, 0.40, 0.34, 0.14),
        (-2.2, 0.24, 0.20, 0.20),
        (-3.2, 0.08, 0.06, 0.28),
    ]
    segments = 16
    rings = []
    for x, hh, hw, yc in stations:
        rings.append([(x, yc + hh * math.sin(t), hw * math.cos(t)) for t in np.linspace(0, 2 * math.pi, segments, endpoint=False)])
    for index in range(len(rings) - 1):
        colour = style.cowling if index == 0 else style.body
        for k in range(segments):
            a, b = rings[index][k], rings[index][(k + 1) % segments]
            c, d = rings[index + 1][(k + 1) % segments], rings[index + 1][k]
            model.add([a, b, c, d], colour, outline=False)
    # Engine face: dark cowling mouth.
    model.add(list(reversed(rings[0])), (40, 36, 34), outline=False)
    # Side marking on the fuselage (both sides; the hidden one is culled).
    for side in (-1, 1):
        centre = np.array([-1.6, 0.18, side * 0.29])
        add_marking(model, centre, np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), 0.22, style.marking)
    # A coloured band behind the cockpit.
    # Cockpit rim.
    rim = [(0.15 + 0.32 * math.cos(t), 0.62, 0.30 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
    model.add(rim, (34, 30, 26), outline=False, bias=-0.05)


def tail(model: Model, style: PlaneStyle) -> None:
    # Tailplane (trapezoid) and fin with rudder.
    y = 0.28
    model.add([(-2.6, y, -0.15), (-3.2, y, -1.25), (-3.45, y, -1.1), (-3.4, y, 0)], style.wing)
    model.add([(-2.6, y, 0.15), (-3.4, y, 0), (-3.45, y, 1.1), (-3.2, y, 1.25)], style.wing)
    model.add([(-2.5, 0.3, 0), (-3.2, 1.1, 0), (-3.55, 1.05, 0), (-3.5, 0.25, 0)], style.accent)


def undercarriage(model: Model, style: PlaneStyle) -> None:
    for side in (-1, 1):
        z = side * 0.62
        strut = (60, 52, 42)
        model.add([(1.4, -0.35, side * 0.3), (1.5, -0.35, side * 0.3), (1.05, -1.0, z), (0.95, -1.0, z)], strut)
        model.add([(0.6, -0.35, side * 0.3), (0.7, -0.35, side * 0.3), (1.05, -1.0, z), (0.95, -1.0, z)], strut)
        wheel = [(1.0 + 0.36 * math.cos(t), -1.05 + 0.36 * math.sin(t), z + side * 0.06) for t in np.linspace(0, 2 * math.pi, 18, endpoint=False)]
        hub = [(1.0 + 0.12 * math.cos(t), -1.05 + 0.12 * math.sin(t), z + side * 0.1) for t in np.linspace(0, 2 * math.pi, 10, endpoint=False)]
        model.add(wheel, (34, 32, 30))
        model.add(hub, (190, 180, 160), outline=False, bias=-0.02)
    box(model, 0.96, 1.04, -1.08, -1.0, -0.62, 0.62, (60, 52, 42), (60, 52, 42), (60, 52, 42))


def struts(model: Model, wing_ys: list[float], style: PlaneStyle) -> None:
    colour = (72, 60, 44)
    top, bottom = wing_ys[-1], wing_ys[0]
    for z in (-style.span * 0.62, style.span * 0.62):
        for x in (0.15, 0.95):
            box(model, x - 0.05, x + 0.05, bottom + 0.12, top, z - 0.05, z + 0.05, colour, colour, colour)
    # Cabane struts up to the top wing.
    for z in (-0.35, 0.35):
        box(model, 0.4, 0.48, 0.5, top, z - 0.04, z + 0.04, colour, colour, colour)


def pilot(model: Model) -> None:
    # Leather helmet, goggles on the forehead and a scarf: camera-facing discs.
    model.add([(0.1, 0.92, 0)], (112, 72, 40), bias=-0.3, shade=False, billboard=0.24)
    model.add([(0.2, 1.0, 0)], (150, 190, 200), bias=-0.35, shade=False, billboard=0.09)
    model.add([(-0.25, 0.72, 0)], (236, 230, 214), bias=-0.25, shade=False, billboard=0.14)


def propeller(model: Model) -> None:
    disc = [(2.45, 0.05 + 1.25 * math.sin(t), 1.25 * math.cos(t)) for t in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
    model.add(disc, (235, 228, 210), outline=False, alpha=70, bias=-0.5, shade=False)
    model.add([(2.47, 1.2, -0.07), (2.47, 1.2, 0.07), (2.47, -1.1, 0.07), (2.47, -1.1, -0.07)], (90, 62, 34), alpha=150, bias=-0.6)
    hub = [(2.5, 0.05 + 0.14 * math.sin(t), 0.14 * math.cos(t)) for t in np.linspace(0, 2 * math.pi, 10, endpoint=False)]
    model.add(hub, (70, 60, 50), bias=-0.7)


def build(style: PlaneStyle) -> Model:
    model = Model()
    fuselage(model, style)
    tail(model, style)
    undercarriage(model, style)
    if style.wings == 3:
        ys = [-0.35, 0.55, 1.35]
        chord = 1.0
        spans = [style.span * 0.85, style.span * 0.92, style.span]
    else:
        ys = [-0.4, 1.35]
        chord = 1.25
        spans = [style.span * 0.95, style.span]
    for index, (y, half_span) in enumerate(zip(ys, spans)):
        stagger = 0.25 * index
        decal = "top" if index == len(ys) - 1 else "bottom" if index == 0 else ""
        wing(model, 1.05 + stagger, y, chord, half_span, style, decal=decal)
    struts(model, ys, style)
    pilot(model)
    propeller(model)
    return model


def rotation(yaw: float, pitch: float, roll: float) -> np.ndarray:
    cy, sy = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)
    cr, sr = math.cos(roll), math.sin(roll)
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    # Roll about the plane's own axis first, then turn to the camera.
    return rx @ ry @ rz


def render(style: PlaneStyle, size: int, yaw: float, pitch: float, roll: float, tint: RGB = (255, 236, 200)) -> Image.Image:
    """Render the plane to a transparent square image `size` pixels across."""
    scale = 3
    canvas = size * scale
    model = build(style)
    matrix = rotation(math.radians(yaw), math.radians(pitch), math.radians(roll))
    light = np.array([0.35, 0.8, -0.5])
    light /= np.linalg.norm(light)
    unit = canvas / 10.5
    distance = 22.0
    drawn: list[tuple[float, list[tuple[float, float]], RGB, Poly]] = []
    for poly in model.polys:
        points = [matrix @ p for p in poly.points]
        if poly.billboard > 0:
            centre = points[0]
            k = distance / (distance + centre[2])
            cx, cy = canvas / 2 + centre[0] * unit * k, canvas / 2 - centre[1] * unit * k
            r = poly.billboard * unit * k
            ring = [(cx + r * math.cos(t), cy + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 20, endpoint=False)]
            lit = tuple(int(c * t / 255) for c, t in zip(poly.colour, tint))
            drawn.append((float(centre[2]) + poly.bias, ring, lit, poly))  # type: ignore[arg-type]
            continue
        normal = np.cross(points[1] - points[0], points[2] - points[0])
        if np.linalg.norm(normal) < 1e-9 and len(points) > 3:
            normal = np.cross(points[2] - points[0], points[3] - points[0])
        length = np.linalg.norm(normal)
        normal = normal / length if length > 0 else np.array([0, 0, -1.0])
        # Painter's order hides back faces; only markings need an explicit side check.
        if poly.facing is not None and float((matrix @ np.array(poly.facing))[2]) > 0:
            continue
        depth = float(np.mean([p[2] for p in points])) + poly.bias
        projected = []
        for p in points:
            k = distance / (distance + p[2])
            projected.append((canvas / 2 + p[0] * unit * k, canvas / 2 - p[1] * unit * k))
        facing = normal if normal[2] <= 0 else -normal
        shade = 0.6 + 0.45 * max(0.0, float(facing @ light)) if poly.shade else 1.0
        lit = tuple(int(min(255, c * shade * t / 255)) for c, t in zip(poly.colour, tint))
        drawn.append((depth, projected, lit, poly))  # type: ignore[arg-type]
    drawn.sort(key=lambda entry: -entry[0])
    image = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image, "RGBA")
    ink = (28, 22, 18, 255)
    for _, projected, colour, poly in drawn:
        draw.polygon(projected, fill=(*colour, poly.alpha))
        if poly.outline:
            draw.line(projected + [projected[0]], fill=ink, width=max(2, scale * 2), joint="curve")
    # Cartoon silhouette outline: dilate the shape and put ink behind it.
    alpha = image.getchannel("A").point(lambda v: 255 if v > 100 else 0)
    outline = alpha.filter(ImageFilter.MaxFilter(scale * 4 + 1))
    back = Image.new("RGBA", image.size, ink)
    back.putalpha(outline)
    back.alpha_composite(image)
    return back.resize((size, size), Image.LANCZOS)


CAMEL = PlaneStyle(body=(122, 104, 62), wing=(132, 112, 66), under=(208, 196, 160), cowling=(180, 168, 140), accent=(186, 176, 150), marking="roundel")
TRIPLANE = PlaneStyle(body=(170, 42, 34), wing=(176, 48, 38), under=(150, 40, 32), cowling=(220, 212, 190), accent=(236, 230, 214), marking="cross", wings=3, span=3.4)
ALBATROS = PlaneStyle(body=(150, 112, 70), wing=(96, 110, 66), under=(160, 176, 190), cowling=(120, 112, 100), accent=(236, 230, 214), marking="cross")


if __name__ == "__main__":
    sheet = Image.new("RGBA", (1500, 500), (140, 160, 180, 255))
    for index, (style, yaw) in enumerate(((CAMEL, -35), (TRIPLANE, 210), (ALBATROS, 200))):
        sheet.alpha_composite(render(style, 500, yaw, 18, 8), (index * 500, 0))
    sheet.save("title-planes-sheet.png")
    print("wrote title-planes-sheet.png")
