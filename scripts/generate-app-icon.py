"""
Desktop app icon for Aces Over the Front: the title screen's winged roundel on a
dark leather tile with a brass rim. Original, drawn from code.

Writes apps/desktop/build/icon.png (512x512); electron-builder makes the .ico from it.
Run: python scripts/generate-app-icon.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SIZE = 512
SCALE = 4
OUT = Path(__file__).resolve().parent.parent / "apps" / "desktop" / "build" / "icon.png"


def wing(draw: ImageDraw.ImageDraw, cx: float, cy: float, side: int, s: float) -> None:
    """Five tapering feathers sweeping out and slightly up from the roundel."""
    for index in range(5):
        length = (300 - index * 44) * s
        thickness = (34 - index * 4) * s
        y = cy - 54 * s + index * 30 * s
        x0 = cx + side * 120 * s
        x1 = x0 + side * length
        lift = -(40 - index * 14) * s
        shade = 240 - index * 18
        colour = (shade, int(shade * 0.78), int(shade * 0.42), 255)
        points = [
            (x0, y - thickness / 2),
            (x1, y + lift - thickness * 0.15),
            (x1 - side * thickness * 0.6, y + lift + thickness * 0.35),
            (x0, y + thickness / 2),
        ]
        draw.polygon(points, fill=colour, outline=(70, 50, 20, 255), width=int(4 * s))


def main() -> None:
    canvas = SIZE * SCALE
    s = SCALE
    image = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    # Tile: brass rim around dark leather, with a soft glow in the middle.
    margin = 18 * s
    radius = 96 * s
    draw.rounded_rectangle((margin, margin, canvas - margin, canvas - margin), radius, fill=(168, 128, 62, 255))
    inner = margin + 14 * s
    draw.rounded_rectangle((inner, inner, canvas - inner, canvas - inner), radius - 14 * s, fill=(30, 32, 28, 255))
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse(
        (canvas * 0.18, canvas * 0.2, canvas * 0.82, canvas * 0.84), fill=(120, 96, 52, 150)
    )
    glow = glow.filter(ImageFilter.GaussianBlur(70 * s))
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (inner, inner, canvas - inner, canvas - inner), radius - 14 * s, fill=255
    )
    image.paste(Image.alpha_composite(image, glow), (0, 0), mask)
    draw = ImageDraw.Draw(image)

    cx, cy = canvas / 2, canvas / 2 + 6 * s
    for side in (-1, 1):
        wing(draw, cx, cy, side, s * 0.5)

    # Roundel: blue, white, red, with a dark ink rim.
    for r, colour in ((132, (24, 22, 20)), (124, (36, 58, 122)), (84, (238, 232, 216)), (44, (180, 40, 34))):
        rr = r * s * 0.95
        draw.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=(*colour, 255))
    # A small highlight so it reads as enamel, not flat paint.
    hl = 100 * s * 0.95
    draw.arc(
        (cx - hl, cy - hl, cx + hl, cy + hl),
        start=200,
        end=250,
        fill=(255, 255, 255, 110),
        width=int(10 * s),
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    image.resize((SIZE, SIZE), Image.LANCZOS).save(OUT)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
