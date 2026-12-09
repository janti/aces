"""Crop, clean and resize Milestone 1.5 presentation assets."""

from __future__ import annotations

from collections import deque
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "apps" / "web" / "asset-sources"
OUT_AIR = ROOT / "apps" / "web" / "public" / "assets" / "aircraft"
OUT_MAP = ROOT / "apps" / "web" / "public" / "assets" / "battlefield"
OUT_AUD = ROOT / "apps" / "web" / "public" / "assets" / "audio"


def ensure_dirs() -> None:
    for path in (OUT_AIR, OUT_MAP, OUT_AUD, SRC / "aircraft", SRC / "battlefield", SRC / "audio"):
        path.mkdir(parents=True, exist_ok=True)


def near_background(pixel: tuple[int, ...], bg: tuple[int, int, int], threshold: int) -> bool:
    return all(abs(pixel[i] - bg[i]) <= threshold for i in range(3))


def cutout(image: Image.Image, bg: tuple[int, int, int], threshold: int) -> Image.Image:
    rgba = image.convert("RGBA")
    pixels = rgba.load()
    width, height = rgba.size
    for y in range(height):
        for x in range(width):
            pixel = pixels[x, y]
            if near_background(pixel, bg, threshold):
                pixels[x, y] = (0, 0, 0, 0)
    bbox = rgba.getbbox()
    if bbox is None:
        return rgba
    return rgba.crop(bbox)


def keep_connected(image: Image.Image, seed: tuple[int, int], crop: bool = True) -> Image.Image:
    rgba = image.convert("RGBA")
    width, height = rgba.size
    pixels = rgba.load()
    sx, sy = seed
    if not (0 <= sx < width and 0 <= sy < height) or pixels[sx, sy][3] == 0:
        raise RuntimeError(f"seed {seed} is transparent in {width}x{height}")
    seen = [[False] * width for _ in range(height)]
    queue: deque[tuple[int, int]] = deque([(sx, sy)])
    seen[sy][sx] = True
    while queue:
        x, y = queue.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < width and 0 <= ny < height and not seen[ny][nx] and pixels[nx, ny][3] > 0:
                seen[ny][nx] = True
                queue.append((nx, ny))
    for y in range(height):
        for x in range(width):
            if not seen[y][x]:
                pixels[x, y] = (0, 0, 0, 0)
    if not crop:
        return rgba
    bbox = rgba.getbbox()
    return rgba.crop(bbox) if bbox is not None else rgba


def crop_alpha(image: Image.Image) -> Image.Image:
    bbox = image.getbbox()
    return image.crop(bbox) if bbox is not None else image


def estimate_center_x(image: Image.Image) -> int:
    """Fuselage midline from the nose, which is free of the 3/4-view overlap."""
    pixels = image.load()
    width, height = image.size
    bbox = image.getbbox()
    if bbox is None:
        raise RuntimeError("empty sprite")
    _x0, y0, _x1, y1 = bbox
    span = max(y1 - y0, 1)
    centers: list[float] = []
    for y in range(y0 + int(span * 0.82), y0 + int(span * 0.93)):
        xs = [x for x in range(width) if pixels[x, y][3] > 0]
        if len(xs) >= 8:
            centers.append((xs[0] + xs[-1]) / 2)
    if not centers:
        raise RuntimeError("could not estimate fuselage center")
    centers.sort()
    return int(round(centers[len(centers) // 2]))


def expand_for_mirror(image: Image.Image, center_x: int) -> Image.Image:
    pixels = image.load()
    width, height = image.size
    left = next((x for x in range(width) if any(pixels[x, y][3] > 0 for y in range(height))), 0)
    needed = center_x + (center_x - left) + 8
    if needed <= width:
        return image
    canvas = Image.new("RGBA", (needed, height), (0, 0, 0, 0))
    canvas.paste(image, (0, 0))
    return canvas


def mirror_right_from_left(image: Image.Image, center_x: int) -> Image.Image:
    rgba = image.convert("RGBA")
    pixels = rgba.load()
    width, height = rgba.size
    for y in range(height):
        for x in range(center_x + 1, width):
            source_x = 2 * center_x - x
            if 0 <= source_x < width:
                pixels[x, y] = pixels[source_x, y]
            else:
                pixels[x, y] = (0, 0, 0, 0)
    return rgba


def fit_square(image: Image.Image, size: int = 256, padding: int = 8) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = size - padding * 2
    fitted = ImageOps.contain(image, (inner, inner))
    canvas.paste(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2), fitted)
    return canvas


def toward_plus_x(sprite: Image.Image) -> Image.Image:
    # 3-view plan drawings have the nose at the bottom. 90° CCW puts it on +X
    # so heading 0 (north) matches headingAngle.
    return sprite.rotate(90, expand=True, resample=Image.Resampling.BICUBIC)


def process_camel() -> None:
    source = Image.open(SRC / "aircraft" / "Sopwith_F.1_Camel_drawing.jpg").convert("RGBA")
    width, height = source.size
    canvas = Image.new("RGBA", source.size, (0, 0, 0, 0))
    # Wings + nose sit at the bottom; fuselage/tail sit above and overlap the side view,
    # so they are copied from a narrower center strip.
    wings = (0, 1860, width, height)
    fuse = (900, 1210, 1585, 1920)
    canvas.paste(source.crop(wings), (wings[0], wings[1]))
    canvas.paste(source.crop(fuse), (fuse[0], fuse[1]))
    sprite = cutout(canvas, (255, 255, 255), 20)
    sprite = keep_connected(sprite, (sprite.width // 2, int(sprite.height * 0.55)))
    fit_square(toward_plus_x(sprite)).save(OUT_AIR / "camel-top.png", optimize=True)


def punch_background(image: Image.Image, bg: tuple[int, int, int], threshold: int) -> Image.Image:
    rgba = image.convert("RGBA")
    pixels = rgba.load()
    for y in range(rgba.height):
        for x in range(rgba.width):
            if near_background(pixels[x, y], bg, threshold):
                pixels[x, y] = (0, 0, 0, 0)
    return rgba


def process_albatros() -> None:
    source = Image.open(SRC / "aircraft" / "Albatros_D.V_3_vues.jpg").convert("RGBA")
    # The 3/4-view is painted over the port plan-view wing and tail. Copy the
    # visible plan-view, then rebuild the port half by mirroring starboard.
    wings = (0, 1820, 2000, 2770)
    tail = (820, 990, 1450, 1520)
    boom = (980, 1450, 1420, 2020)
    boxes = (wings, tail, boom)
    canvas = Image.new("RGBA", source.size, (0, 0, 0, 0))
    for box in boxes:
        canvas.paste(source.crop(box), (box[0], box[1]))
    union = (
        min(box[0] for box in boxes),
        min(box[1] for box in boxes),
        max(box[2] for box in boxes),
        max(box[3] for box in boxes),
    )
    punched = punch_background(canvas.crop(union), (232, 232, 232), 28)
    punched = punch_background(punched, (240, 240, 240), 12)
    cockpit = (1240 - union[0], 2080 - union[1])
    sprite = keep_connected(punched, cockpit, crop=False)
    center_x = estimate_center_x(sprite)
    sprite = expand_for_mirror(sprite, center_x)
    sprite = mirror_right_from_left(sprite, center_x)
    sprite = crop_alpha(sprite)
    fit_square(toward_plus_x(sprite)).save(OUT_AIR / "albatros-top.png", optimize=True)


def tile_to_512(
    path: Path,
    dest: Path,
    saturate: float = 0.78,
    contrast: float = 0.92,
    blur: float = 0,
) -> None:
    image = Image.open(path).convert("RGB")
    image = ImageOps.fit(image, (512, 512), method=Image.Resampling.LANCZOS)
    image = ImageEnhance.Color(image).enhance(saturate)
    image = ImageEnhance.Contrast(image).enhance(contrast)
    image = ImageEnhance.Brightness(image).enhance(0.92)
    if blur > 0:
        image = image.filter(ImageFilter.GaussianBlur(radius=blur))
    if dest.suffix.lower() in {".jpg", ".jpeg"}:
        image.save(dest, format="JPEG", quality=72, optimize=True)
    else:
        image.save(dest, format="PNG", optimize=True)


def process_nml_reference() -> None:
    aerial = SRC / "battlefield" / "Aerial_view_Loos-Hulluch_trench_system_July_1917.jpg"
    if not aerial.exists():
        return
    image = Image.open(aerial).convert("RGB")
    width, height = image.size
    crop = image.crop((int(width * 0.18), int(height * 0.22), int(width * 0.82), int(height * 0.78)))
    crop = ImageOps.fit(crop, (1024, 640), method=Image.Resampling.LANCZOS)
    crop = ImageOps.grayscale(crop).convert("RGB")
    crop = ImageEnhance.Contrast(crop).enhance(1.15)
    tinted = Image.new("RGB", crop.size)
    pixels = crop.load()
    out = tinted.load()
    for y in range(crop.height):
        for x in range(crop.width):
            value = pixels[x, y][0]
            out[x, y] = (int(value * 0.62), int(value * 0.58), int(value * 0.46))
    tinted = tinted.filter(ImageFilter.GaussianBlur(radius=0.6))
    tinted.save(OUT_MAP / "nml-reference.jpg", format="JPEG", quality=68, optimize=True)


def copy_audio() -> None:
    mapping = {
        SRC / "audio" / "gun-vintage-src.mp3": OUT_AUD / "gun-vintage.mp3",
        SRC / "audio" / "engine-prop-src.mp3": OUT_AUD / "engine-loop.mp3",
    }
    for source, dest in mapping.items():
        if source.exists():
            dest.write_bytes(source.read_bytes())


def main(aircraft_only: bool = False, legacy_aircraft: bool = False) -> None:
    ensure_dirs()
    # Runtime aircraft sprites are now original art from generate-aircraft-art.py.
    # The old Wikimedia 3-view crops are only rebuilt on request (--legacy-aircraft).
    if legacy_aircraft:
        process_camel()
        process_albatros()
    if not aircraft_only:
        tile_to_512(SRC / "battlefield" / "oga-grass34.png", OUT_MAP / "grass.jpg", saturate=0.38, contrast=0.82, blur=0.8)
        tile_to_512(SRC / "battlefield" / "oga-dirt9.png", OUT_MAP / "dirt.jpg", saturate=0.5, contrast=0.88, blur=0.4)
        tile_to_512(SRC / "battlefield" / "oga-mud.jpg", OUT_MAP / "mud.jpg", saturate=0.38, contrast=1.0, blur=0.35)
        process_nml_reference()
        copy_audio()
    for folder in (OUT_AIR,) if aircraft_only else (OUT_AIR, OUT_MAP, OUT_AUD):
        for path in sorted(folder.glob("*")):
            if path.is_file() and path.name != ".gitkeep":
                print(path.relative_to(ROOT), path.stat().st_size)


if __name__ == "__main__":
    import sys

    main(aircraft_only="--aircraft" in sys.argv, legacy_aircraft="--legacy-aircraft" in sys.argv)
