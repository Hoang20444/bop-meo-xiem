"""
Delicate colored-pencil chroma-key extractor, connected-component edge flood-fill,
color-spill refiner, and baseline-aligned sprite slicer for bop-meo-xiem.

Supports BOTH:
  - Pale sky-blue background (#BEE8FF) via connected-component border flood-fill
    (NEVER eats interior cream/white fur even across intentionally broken pencil lines!)
  - Legacy mint-green background (#00D97E) via green-excess removal

Usage:
  python scripts/slice_sprites.py 0::sheet1 1::sheet2 2::sheet3 3::sheet4
"""

from collections import deque
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "cat"
SPRITE_SIZE = 320  # Crisp 2x retina for ~160px on-screen cat
BASELINE_Y = 294   # Exact foot line so frames never jitter vertically

SHEET_LAYOUT = [
    ("idle_open", "idle_blink", "bongo_left", "bongo_right"),
    ("bongo_both", "walk_1", "walk_2", "peek_edge"),
    ("laugh_happy", "shy_blush", "angry_pout", "surprised"),
    ("sleep_loaf", "hold_heart", "roll_play", "confused_tilt"),
]

TARGET_HEIGHT_RATIO = {
    "sleep_loaf": 0.56,
    "roll_play": 0.78,
    "walk_1": 0.80,
    "walk_2": 0.80,
    "peek_edge": 0.78,
}


def sample_bg_color(img: Image.Image) -> tuple[int, int, int]:
    px = img.convert("RGB")
    w, h = px.size
    samples = [
        px.getpixel((6, 6)),
        px.getpixel((w - 7, 6)),
        px.getpixel((6, h - 7)),
        px.getpixel((w - 7, h - 7)),
        px.getpixel((w // 2, 6)),
        px.getpixel((w // 2, h - 7)),
    ]
    r = sum(c[0] for c in samples) // len(samples)
    g = sum(c[1] for c in samples) // len(samples)
    b = sum(c[2] for c in samples) // len(samples)
    return (r, g, b)


def detect_bg_mode(bg: tuple[int, int, int]) -> str:
    r, g, b = bg
    if (b - r) > 18:
        return "pale_blue"
    if (g - max(r, b)) > 18:
        return "mint_green"
    return "pale_blue"


def remove_pale_blue_floodfill(cell: Image.Image, bg: tuple[int, int, int]) -> Image.Image:
    """
    Edge-seeded BFS flood-fill for pale sky-blue (#BEE8FF) backgrounds.
    Warm cream fur (#FFFBF2) has R >= B, so the flood-fill stops cleanly right at the
    character silhouette EVEN where colored-pencil outlines have intentional gaps!
    """
    rgba = cell.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    br, bg_g, bb = bg

    def is_bg_pixel(r: int, g: int, b: int) -> bool:
        dist = ((r - br) ** 2 + (g - bg_g) ** 2 + (b - bb) ** 2) ** 0.5
        b_exc = b - r
        # Strict enough to never enter warm cream (b - r <= 0), warm peach, pink, or brown
        return (dist < 46 and b_exc > 12) or (b_exc > 28 and b > 175 and dist < 85)

    visited = bytearray(w * h)
    removed = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def seed(x: int, y: int) -> None:
        idx = y * w + x
        if visited[idx]:
            return
        r, g, b, _ = px[x, y]
        if is_bg_pixel(r, g, b):
            visited[idx] = 1
            q.append((x, y))

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)

    while q:
        x, y = q.popleft()
        idx = y * w + x
        removed[idx] = 1
        px[x, y] = (px[x, y][0], px[x, y][1], px[x, y][2], 0)

        if x > 0 and not visited[idx - 1]:
            r, g, b, _ = px[x - 1, y]
            if is_bg_pixel(r, g, b):
                visited[idx - 1] = 1
                q.append((x - 1, y))
        if x + 1 < w and not visited[idx + 1]:
            r, g, b, _ = px[x + 1, y]
            if is_bg_pixel(r, g, b):
                visited[idx + 1] = 1
                q.append((x + 1, y))
        if y > 0 and not visited[idx - w]:
            r, g, b, _ = px[x, y - 1]
            if is_bg_pixel(r, g, b):
                visited[idx - w] = 1
                q.append((x, y - 1))
        if y + 1 < h and not visited[idx + w]:
            r, g, b, _ = px[x, y + 1]
            if is_bg_pixel(r, g, b):
                visited[idx + w] = 1
                q.append((x, y + 1))

    # Also clear trapped pure blue pockets (e.g. between tail curve & body or under arm)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if removed[idx]:
                continue
            r, g, b, _ = px[x, y]
            b_exc = b - r
            dist = ((r - br) ** 2 + (g - bg_g) ** 2 + (b - bb) ** 2) ** 0.5
            if b_exc > 34 and b > 190 and dist < 56:
                removed[idx] = 1
                px[x, y] = (r, g, b, 0)

    # Soft alpha feathering & blue despill ONLY on pixels touching removed background
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if removed[idx]:
                continue
            touches_bg = (
                (x > 0 and removed[idx - 1])
                or (x + 1 < w and removed[idx + 1])
                or (y > 0 and removed[idx - w])
                or (y + 1 < h and removed[idx + w])
            )
            if not touches_bg:
                continue
            r, g, b, a = px[x, y]
            b_exc = b - r
            if b_exc > 4:
                # Feather anti-aliased sky-blue fringe smoothly & despill blue into warm brown/cream
                alpha_factor = max(0.0, min(1.0, 1.0 - (b_exc - 4) / 36.0))
                new_a = int(round(alpha_factor * 255))
                if new_a < 18:
                    px[x, y] = (r, g, b, 0)
                else:
                    safe_b = min(b, int(r * 0.98 + 4))
                    safe_g = min(g, int(max(r, safe_b) * 1.02 + 2))
                    px[x, y] = (r, safe_g, safe_b, new_a)

    return rgba


def remove_mint_chroma_and_despill(cell: Image.Image, bg: tuple[int, int, int]) -> Image.Image:
    rgba = cell.convert("RGBA")
    w, h = rgba.size
    pixels = rgba.load()
    br, bg_g, bb = bg

    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            g_exc = g - max(r, b)
            dist = ((r - br) ** 2 + (g - bg_g) ** 2 + (b - bb) ** 2) ** 0.5

            if dist < 82 or g_exc > 46:
                pixels[x, y] = (r, g, b, 0)
            elif g_exc > 10 or dist < 138:
                alpha_exc = 1.0 - max(0.0, min(1.0, (g_exc - 10) / 36.0))
                alpha_dist = max(0.0, min(1.0, (dist - 82) / 56.0))
                new_a = int(round(min(alpha_exc, alpha_dist) * 255))
                if new_a < 18:
                    pixels[x, y] = (r, g, b, 0)
                else:
                    safe_g = min(g, int(max(r, b) * 0.96 + 6))
                    pixels[x, y] = (r, safe_g, b, new_a)
            elif g > max(r, b) + 6:
                pixels[x, y] = (r, int(max(r, b) * 0.98 + 2), b, a)

    return rgba


def trim_and_place(name: str, rgba: Image.Image) -> Image.Image:
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda v: 255 if v > 48 else 0)
    bbox = mask.getbbox()
    if not bbox:
        return Image.new("RGBA", (SPRITE_SIZE, SPRITE_SIZE), (0, 0, 0, 0))

    pad = 4
    w, h = rgba.size
    crop_box = (
        max(0, bbox[0] - pad),
        max(0, bbox[1] - pad),
        min(w, bbox[2] + pad),
        min(h, bbox[3] + pad),
    )
    cropped = rgba.crop(crop_box)
    cw, ch = cropped.size

    canvas = Image.new("RGBA", (SPRITE_SIZE, SPRITE_SIZE), (0, 0, 0, 0))

    if name == "peek_edge":
        target_h = int(SPRITE_SIZE * TARGET_HEIGHT_RATIO["peek_edge"])
        scale = min(target_h / ch, (SPRITE_SIZE * 0.85) / cw)
        nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        py = (SPRITE_SIZE - nh) // 2 + 8
        canvas.alpha_composite(resized, (0, py))
        return canvas

    target_ratio = TARGET_HEIGHT_RATIO.get(name, 0.84)
    target_h = int(SPRITE_SIZE * target_ratio)
    max_w = int(SPRITE_SIZE * 0.88)
    scale = min(target_h / ch, max_w / cw)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    px = (SPRITE_SIZE - nw) // 2
    py = BASELINE_Y - nh
    canvas.alpha_composite(resized, (px, py))
    return canvas


def build_contact_sheet(sprites: dict[str, Image.Image], out_path: Path) -> None:
    cols = 4
    rows = (len(sprites) + cols - 1) // cols
    cell = 200
    sheet = Image.new("RGBA", (cols * cell, rows * cell), (255, 249, 239, 255))
    draw = ImageDraw.Draw(sheet)

    names = list(sprites.keys())
    for idx, name in enumerate(names):
        col = idx % cols
        row = idx // cols
        ox, oy = col * cell, row * cell

        sq = 20
        for cy in range(0, cell, sq):
            for cx in range(0, cell, sq):
                c = (242, 236, 224, 255) if ((cx // sq) + (cy // sq)) % 2 == 0 else (255, 250, 242, 255)
                draw.rectangle([ox + cx, oy + cy, ox + cx + sq, oy + cy + sq], fill=c)

        thumb = sprites[name].resize((cell - 16, cell - 24), Image.Resampling.LANCZOS)
        sheet.alpha_composite(thumb, (ox + 8, oy + 4))

        by = oy + 4 + int((BASELINE_Y / SPRITE_SIZE) * (cell - 24))
        draw.line([(ox + 12, by), (ox + cell - 12, by)], fill=(230, 140, 120, 140), width=1)
        draw.rectangle([ox, oy, ox + cell - 1, oy + cell - 1], outline=(126, 98, 83, 120), width=1)
        draw.text((ox + 10, oy + cell - 18), name, fill=(90, 67, 55, 255))

    sheet.convert("RGB").save(out_path, quality=92)


def main():
    paths = sys.argv[1:]
    if len(paths) < 1:
        print("Expected sheet paths!")
        sys.exit(1)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    extracted: dict[str, Image.Image] = {}

    for arg in paths:
        # Format: "0::path" or "0::path::flip_walk1"
        parts = arg.split("::")
        if len(parts) >= 2 and parts[0].isdigit():
            sheet_idx = int(parts[0])
            sheet_path = parts[1]
            flip_walk1 = "flip_walk1" in parts[2:]
        else:
            sheet_idx = paths.index(arg)
            sheet_path = arg
            flip_walk1 = False

        img = Image.open(sheet_path)
        w, h = img.size
        bg = sample_bg_color(img)
        mode = detect_bg_mode(bg)
        print(f"Sheet {sheet_idx + 1}: {w}x{h}, sampled bg={bg}, mode={mode}")

        hw, hh = w // 2, h // 2
        boxes = [
            (0, 0, hw, hh),
            (hw, 0, w, hh),
            (0, hh, hw, h),
            (hw, hh, w, h),
        ]
        names = SHEET_LAYOUT[sheet_idx]
        for name, box in zip(names, boxes):
            cell = img.crop(box)
            if name == "walk_1" and flip_walk1:
                cell = cell.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            cleaned = (
                remove_pale_blue_floodfill(cell, bg)
                if mode == "pale_blue"
                else remove_mint_chroma_and_despill(cell, bg)
            )
            placed = trim_and_place(name, cleaned)
            out_file = OUT_DIR / f"{name}.png"
            placed.save(out_file, optimize=True)
            extracted[name] = placed
            print(f"  -> saved {name}.png ({out_file.stat().st_size // 1024} KB)")

    manifest = {
        "spriteSize": SPRITE_SIZE,
        "baselineY": BASELINE_Y,
        "frames": list(extracted.keys()),
    }
    (OUT_DIR / "sprites.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    contact_path = Path(__file__).resolve().parent / "contact_sheet.png"
    build_contact_sheet(extracted, contact_path)
    print(f"Contact sheet saved to {contact_path}")

    if "idle_open" in extracted:
        icons_dir = Path(__file__).resolve().parent.parent / "public" / "icons"
        icons_dir.mkdir(parents=True, exist_ok=True)
        base = extracted["idle_open"]
        for fname, sz in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
            bg_img = Image.new("RGBA", (sz, sz), (255, 249, 239, 255))
            inner = int(sz * 0.9)
            thumb = base.resize((inner, inner), Image.Resampling.LANCZOS)
            ox = (sz - inner) // 2
            oy = (sz - inner) // 2 + int(sz * 0.03)
            bg_img.alpha_composite(thumb, (ox, oy))
            bg_img.convert("RGB").save(icons_dir / fname, optimize=True)
            print(f"Updated PWA icon {fname} ({sz}x{sz})")


if __name__ == "__main__":
    main()
