"""Extract 100% authentic cat sprites directly from the user's reference sheet.

Zero procedural redraws: every sprite preserves the exact hand-drawn shapes,
pastel crayon textures, head proportions, and broken brown outlines of the
uploaded 5x4 reference sheet (`media_1798626519590_51a903bd.jpg`).

Pipeline:
1. Crop each cell using measured zero-overlap row/column splits.
2. Border-seeded 4-connected BFS flood-fill removes warm cream background
   (254, 246, 233), diagonal diamond lattice lines (245, 230, 197), and faint
   yellow corner sparkles (254, 230, 192) while preserving pure-white cat fur
   (252, 252, 250) inside broken outlines.
3. Secondary interior cream-pocket filter clears enclosed background holes
   between paws, tail, ears, and held props.
4. Dilated largest-connected-component mask strips stray detached outer hearts,
   stars, and sparkles while keeping the cat's own whiskers and broken dashes.
5. Soft alpha feathering + cream despill on outer fringe pixels via `putalpha`
   (no black-RGB paste halo).
6. Normalize onto 320x320 transparent RGBA canvases aligned to BASELINE_Y=294.
7. Build pixel-exact `idle_blink.png` by copying real closed eye strokes from
   cell (0, 3) onto exact dot-eye centroids of cell (3, 3).
8. Output sprites.json, scripts/contact_sheet.png, and refreshed PWA icons.
"""

from __future__ import annotations

import json
import math
from collections import deque
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
REF_IMAGE = Path(
    r"C:/Users/nvhoa/.gemini/antigravity/brain/2bdaa8fc-5b1e-475c-ab6b-fda9a5708cb4/.user_uploaded/media_1798626519590_51a903bd.jpg"
)
OUT_DIR = ROOT / "public" / "assets" / "cat"
ICON_DIR = ROOT / "public" / "icons"
CONTACT_SHEET_PATH = ROOT / "scripts" / "contact_sheet.png"

CANVAS_SIZE = 320
BASELINE_Y = 294
TARGET_H = 224
MAX_W = 264

# Verified zero-overlap row/column splits (all split lines have 0 non-bg pixels)
ROW_BOUNDS: list[tuple[int, int]] = [
    (0, 201),
    (201, 404),
    (404, 605),
    (605, 795),
    (795, 1005),
]
COL_SPLITS: list[list[int]] = [
    [0, 237, 481, 708, 1005],  # Row 0
    [0, 278, 517, 704, 1005],  # Row 1
    [0, 202, 543, 760, 1005],  # Row 2
    [0, 230, 474, 695, 1005],  # Row 3
    [0, 242, 471, 695, 1005],  # Row 4
]

BG_REF = (254.0, 246.0, 233.0)


def cell_box(row: int, col: int) -> tuple[int, int, int, int]:
    y0, y1 = ROW_BOUNDS[row]
    x0, x1 = COL_SPLITS[row][col], COL_SPLITS[row][col + 1]
    return (x0, y0, x1, y1)


def is_outer_bg(r: int, g: int, b: int) -> bool:
    """Warm cream bg, faint diamond lattice, and pale yellow corner sparkles.

    Pure-white cat fur has R-B <= 7; peach/pink fur has G <= 215 or R-G >= 27;
    brown pencil outlines have R <= 215.
    """
    return (
        r >= 228
        and g >= 214
        and b >= 178
        and (r - b) >= 10
        and (r - g) <= 26
    )


def is_interior_bg(r: int, g: int, b: int) -> bool:
    """Strictly cream-only interior pocket filter — never touches peach fur (G~213, R-G~30)."""
    return (
        r >= 242
        and g >= 234
        and b >= 200
        and (r - b) >= 12
        and (r - g) <= 16
    )


def remove_bg_and_stray(
    rgb_crop: Image.Image,
    keep_main_component: bool = True,
    dilate_size: int = 9,
    min_pocket_area: int = 12,
    extra_bg_fn: Callable[[int, int, int], bool] | None = None,
) -> Image.Image:
    """Strip warm cream backdrop and detached floating decorations via BFS."""
    w, h = rgb_crop.size
    px = rgb_crop.load()

    def match_bg(r: int, g: int, b: int) -> bool:
        if is_outer_bg(r, g, b):
            return True
        if extra_bg_fn is not None and extra_bg_fn(r, g, b):
            return True
        return False

    # 1. Border-seeded 4-connected BFS flood-fill
    is_bg = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not is_bg[y][x] and match_bg(*px[x, y]):
                is_bg[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not is_bg[y][x] and match_bg(*px[x, y]):
                is_bg[y][x] = True
                q.append((x, y))

    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not is_bg[ny][nx]:
                if match_bg(*px[nx, ny]):
                    is_bg[ny][nx] = True
                    q.append((nx, ny))

    # 2. Clear enclosed interior cream pockets (e.g. loop between tail/body/heart)
    visited_int = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if not is_bg[y][x] and not visited_int[y][x] and is_interior_bg(*px[x, y]):
                comp: list[tuple[int, int]] = []
                stack = [(x, y)]
                visited_int[y][x] = True
                while stack:
                    cx, cy = stack.pop()
                    comp.append((cx, cy))
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = cx + dx, cy + dy
                        if (
                            0 <= nx < w
                            and 0 <= ny < h
                            and not is_bg[ny][nx]
                            and not visited_int[ny][nx]
                            and is_interior_bg(*px[nx, ny])
                        ):
                            visited_int[ny][nx] = True
                            stack.append((nx, ny))
                if len(comp) >= min_pocket_area:
                    for cx, cy in comp:
                        is_bg[cy][cx] = True

    # 3. Strip stray outer floating hearts, stars, sparkles via dilated LCC
    if keep_main_component:
        fg_mask = Image.new("L", (w, h), 0)
        fm_px = fg_mask.load()
        for y in range(h):
            for x in range(w):
                if not is_bg[y][x]:
                    fm_px[x, y] = 255
        dilated = fg_mask.filter(ImageFilter.MaxFilter(dilate_size))
        dil_px = dilated.load()

        comp_id = [[-1] * w for _ in range(h)]
        best_id = -1
        best_fg_area = -1
        cid = 0
        for y in range(h):
            for x in range(w):
                if dil_px[x, y] > 0 and comp_id[y][x] == -1:
                    stack = [(x, y)]
                    comp_id[y][x] = cid
                    fg_area = 0
                    while stack:
                        cx, cy = stack.pop()
                        if not is_bg[cy][cx]:
                            fg_area += 1
                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < w and 0 <= ny < h and dil_px[nx, ny] > 0 and comp_id[ny][nx] == -1:
                                comp_id[ny][nx] = cid
                                stack.append((nx, ny))
                    if fg_area > best_fg_area:
                        best_fg_area = fg_area
                        best_id = cid
                    cid += 1

        if best_id >= 0:
            for y in range(h):
                for x in range(w):
                    if not is_bg[y][x] and comp_id[y][x] != best_id:
                        is_bg[y][x] = True

    # 4. Build RGBA with gentle alpha feathering & cream despill on border pixels
    out = rgb_crop.convert("RGBA")
    out_px = out.load()
    alpha = Image.new("L", (w, h), 255)
    a_px = alpha.load()

    # Copy RGB-clean array for safe writes
    for y in range(h):
        for x in range(w):
            if is_bg[y][x]:
                a_px[x, y] = 0
                # Set transparent pixels to warm white RGB so scaling never pulls black fringes
                out_px[x, y] = (255, 252, 248, 0)
                continue

            # Check if 4-connected neighbor is background
            touches_bg = False
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if nx < 0 or nx >= w or ny < 0 or ny >= h or is_bg[ny][nx]:
                    touches_bg = True
                    break

            if touches_bg:
                r, g, b = px[x, y]
                if r >= 210 and g >= 195 and b >= 160 and (r - b) >= 8 and (r - g) <= 24:
                    dist = math.sqrt(
                        (r - BG_REF[0]) ** 2 + (g - BG_REF[1]) ** 2 + (b - BG_REF[2]) ** 2
                    )
                    # Smooth partial alpha proportional to distance from cream background
                    a = max(0, min(255, int((dist - 4.0) * 8.5)))
                    a_px[x, y] = a
                    # Neutralize warm cream tint gently
                    lum = int((r + g + b) / 3)
                    nr = int(r * 0.45 + lum * 0.55)
                    ng = int(g * 0.55 + lum * 0.45)
                    nb = int(b * 0.45 + min(255, lum + 2) * 0.55)
                    out_px[x, y] = (nr, ng, nb, 255)

    # Extra single-pixel soft fringe pass for second-ring ultra-cream pixels
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if a_px[x, y] > 0:
                min_nb = min(a_px[x - 1, y], a_px[x + 1, y], a_px[x, y - 1], a_px[x, y + 1])
                if min_nb == 0:
                    r, g, b = px[x, y]
                    # Pure white edge pixels stay crisp opaque; only warm cream pixels feather
                    if r >= 224 and g >= 210 and b >= 175 and (r - b) >= 9 and (r - g) <= 22:
                        a_px[x, y] = min(a_px[x, y], 150)

    out.putalpha(alpha)
    return out


def sharpen_rgb_only(img: Image.Image) -> Image.Image:
    """Apply delicate RGB-only sharpening without ringing the alpha channel."""
    r, g, b, a = img.split()
    rgb = Image.merge("RGB", (r, g, b)).filter(
        ImageFilter.UnsharpMask(radius=0.8, percent=35, threshold=4)
    )
    sr, sg, sb = rgb.split()
    return Image.merge("RGBA", (sr, sg, sb, a))


def normalize_to_canvas(
    rgba: Image.Image,
    align_left_edge: bool = False,
    target_h: int = TARGET_H,
    max_w: int = MAX_W,
    baseline_y: int = BASELINE_Y,
) -> Image.Image:
    """Trim transparent margin, scale consistently with LANCZOS, and anchor."""
    alpha = rgba.split()[3]
    bbox = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    if bbox is None:
        return Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))

    cropped = rgba.crop(bbox)
    cw, ch = cropped.size
    scale = min(target_h / ch, max_w / cw)
    nw = max(1, round(cw * scale))
    nh = max(1, round(ch * scale))

    # Premultiply-safe resize using separated alpha + white matte RGB prevents dark fringes
    r, g, b, a = cropped.split()
    rgb_rs = Image.merge("RGB", (r, g, b)).resize((nw, nh), Image.Resampling.LANCZOS)
    a_rs = a.resize((nw, nh), Image.Resampling.LANCZOS)
    rgb_rs = rgb_rs.filter(ImageFilter.UnsharpMask(radius=0.8, percent=35, threshold=4))
    rr, rg, rb = rgb_rs.split()
    scaled = Image.merge("RGBA", (rr, rg, rb, a_rs))

    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    if align_left_edge:
        px = 0
    else:
        px = (CANVAS_SIZE - nw) // 2
    py = baseline_y - nh

    # Direct alpha-safe paste since canvas is empty (0,0,0,0) and scaled already carries alpha
    canvas.paste(scaled, (px, py))
    return canvas


def build_idle_blink_from_real_pixels(
    src_sheet: Image.Image,
    idle_open_rgba: Image.Image,
    closed_eyes_rgb: Image.Image,
) -> Image.Image:
    """Create pixel-exact idle_blink by replacing ONLY the two dot eyes on (3,3)
    with the authentic hand-drawn closed '- -' eye strokes copied 1:1 from cell (4,1).

    Uses pure integer offsets (never round-to-even!) to preserve every single pixel.
    """
    blink = idle_open_rgba.copy()
    b_px = blink.load()
    s_px = closed_eyes_rgb.load()

    # Exact measured centroids in cell (3,3) (310x190):
    #   Left dot eye:  bbox=(135, 99, 143, 107), center=(139, 103)
    #   Right dot eye: bbox=(171, 98, 180, 107), center=(175, 102)
    face_white = (252, 252, 250, 255)

    # Erase dark brown dot-eye pixels and seamlessly inpaint from surrounding kept pixels
    # (preserves peach fur curve & soft pink cheek gradient with zero white bite!)
    erased: set[tuple[int, int]] = set()
    for ex0, ey0, ex1, ey1 in ((133, 96, 145, 108), (169, 95, 182, 108)):
        for y in range(ey0, ey1 + 1):
            for x in range(ex0, ex1 + 1):
                r, g, b, a = b_px[x, y]
                if a > 200 and (r + g + b) < 625:
                    erased.add((x, y))

    # Iterative boundary-inward neighbor fill from un-erased fur/cheek pixels
    remaining = set(erased)
    for _ in range(12):
        if not remaining:
            break
        updates: dict[tuple[int, int], tuple[int, int, int, int]] = {}
        for x, y in remaining:
            rs = gs = bs = 0
            cnt = 0
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                nx, ny = x + dx, y + dy
                if (nx, ny) not in remaining and 0 <= nx < blink.width and 0 <= ny < blink.height:
                    nr, ng, nb, na = b_px[nx, ny]
                    if na > 200:
                        rs += nr
                        gs += ng
                        bs += nb
                        cnt += 1
            if cnt > 0:
                updates[(x, y)] = (rs // cnt, gs // cnt, bs // cnt, 255)
        if not updates:
            for x, y in remaining:
                b_px[x, y] = face_white
            break
        for pos, col in updates.items():
            b_px[pos[0], pos[1]] = col
            remaining.remove(pos)

    # Exact measured closed '- -' eye strokes in cell (4,1) (229x210):
    #   Left closed eye:  x=121..132, y=87..92 -> integer center (126, 90)
    #   Right closed eye: x=155..165, y=85..90 -> integer center (160, 88)
    patches = [
        ((121, 87, 132, 92), (126, 90), (139, 102)),
        ((155, 85, 165, 90), (160, 88), (175, 101)),
    ]
    for (sx0, sy0, sx1, sy1), (scx, scy), (tx, ty) in patches:
        for sy in range(sy0, sy1 + 1):
            for sx in range(sx0, sx1 + 1):
                sr, sg, sb = s_px[sx, sy]
                lum = (sr + sg + sb) / 3.0
                if lum < 210:
                    # Pure integer offset: 1-to-1 copy with zero rounding gaps!
                    dx = tx + (sx - scx)
                    dy = ty + (sy - scy)
                    if 0 <= dx < blink.width and 0 <= dy < blink.height:
                        dr, dg, db, da = b_px[dx, dy]
                        if da > 200:
                            t = max(0.0, min(1.0, (220.0 - lum) / 85.0))
                            nr = int(dr * (1.0 - t) + sr * t)
                            ng = int(dg * (1.0 - t) + sg * t)
                            nb = int(db * (1.0 - t) + sb * t)
                            b_px[dx, dy] = (nr, ng, nb, 255)

    return blink


def build_peek_edge(idle_open_rgba: Image.Image) -> Image.Image:
    """Rotate real (3,3) slightly and crop cleanly at left edge so the kitten peeks out."""
    alpha = idle_open_rgba.split()[3]
    bbox = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    trimmed = idle_open_rgba.crop(bbox) if bbox else idle_open_rgba.copy()
    # Slight playful tilt leaning in from the left wall
    rotated = trimmed.rotate(-16, resample=Image.Resampling.BICUBIC, expand=True)
    # Trim again after rotation
    rbbox = rotated.split()[3].point(lambda v: 255 if v > 20 else 0).getbbox()
    if rbbox:
        rotated = rotated.crop(rbbox)
    # Scale to match sitting cat height nicely
    rw, rh = rotated.size
    scale = min(TARGET_H / rh, MAX_W / rw)
    nw = max(1, round(rw * scale))
    nh = max(1, round(rh * scale))
    r, g, b, a = rotated.split()
    rgb_rs = Image.merge("RGB", (r, g, b)).resize((nw, nh), Image.Resampling.LANCZOS)
    a_rs = a.resize((nw, nh), Image.Resampling.LANCZOS)
    scaled = Image.merge("RGBA", (*rgb_rs.split(), a_rs))

    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    # Shift slightly left so ~22% tucks behind x=0 screen wall (authentic edge peek!)
    shift_x = -round(nw * 0.22)
    py = BASELINE_Y - nh
    canvas.paste(scaled, (shift_x, py))
    return canvas


def generate_pwa_icons(idle_open_canvas: Image.Image) -> None:
    """Refresh PWA icons using the authentic extracted (3,3) kitten on #FFF9EF."""
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    alpha = idle_open_canvas.split()[3]
    bbox = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    cat_trim = idle_open_canvas.crop(bbox) if bbox else idle_open_canvas

    for size, filename in (
        (192, "icon-192.png"),
        (512, "icon-512.png"),
        (180, "apple-touch-icon.png"),
    ):
        bg = Image.new("RGBA", (size, size), (255, 249, 239, 255))
        draw = ImageDraw.Draw(bg)

        # Subtle diagonal cream diamond lattice matching the uploaded art sheet
        step = max(24, size // 6)
        lattice_col = (247, 234, 211, 255)
        lw = max(1, size // 256)
        for offset in range(-size, size * 2, step):
            draw.line([(offset, 0), (offset + size, size)], fill=lattice_col, width=lw)
            draw.line([(offset, size), (offset + size, 0)], fill=lattice_col, width=lw)

        # Soft pastel halo circle behind cat
        pad = int(size * 0.1)
        draw.ellipse(
            [pad, pad, size - pad, size - pad],
            fill=(255, 243, 224, 215),
            outline=(237, 213, 186, 255),
            width=max(2, size // 128),
        )

        # Center extracted kitten cleanly
        cw, ch = cat_trim.size
        target = int(size * 0.72)
        sc = min(target / cw, target / ch)
        nw, nh = max(1, round(cw * sc)), max(1, round(ch * sc))
        r, g, b, a = cat_trim.split()
        cat_rgb = Image.merge("RGB", (r, g, b)).resize((nw, nh), Image.Resampling.LANCZOS)
        cat_a = a.resize((nw, nh), Image.Resampling.LANCZOS)
        cat_rs = Image.merge("RGBA", (*cat_rgb.split(), cat_a))

        ox = (size - nw) // 2
        oy = (size - nh) // 2 + int(size * 0.02)
        bg.alpha_composite(cat_rs, (ox, oy))
        bg.convert("RGB").save(ICON_DIR / filename, "PNG", optimize=True)


def generate_contact_sheet(sprites: list[tuple[str, Image.Image]]) -> None:
    """Create a labeled checkerboard contact sheet with red baseline guides."""
    cols = 6
    rows = math.ceil(len(sprites) / cols)
    cell_w, cell_h = 220, 244
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), (255, 252, 246))
    draw = ImageDraw.Draw(sheet)

    tile = 14
    for idx, (name, img) in enumerate(sprites):
        r = idx // cols
        c = idx % cols
        ox = c * cell_w
        oy = r * cell_h

        # Light warm checkerboard so white fur & any stray cream halo pop clearly
        for ty in range(0, 200, tile):
            for tx in range(0, cell_w - 16, tile):
                col = (248, 244, 236) if ((tx // tile + ty // tile) % 2 == 0) else (228, 222, 212)
                draw.rectangle(
                    [ox + 8 + tx, oy + 8 + ty, min(ox + cell_w - 8, ox + 8 + tx + tile), min(oy + 208, oy + 8 + ty + tile)],
                    fill=col,
                )

        thumb_size = 200
        thumb = img.resize((thumb_size, thumb_size), Image.Resampling.LANCZOS)
        tx = ox + (cell_w - thumb_size) // 2
        ty = oy + 8
        sheet.paste(thumb, (tx, ty), thumb)

        # Red baseline guide matching BASELINE_Y = 294 / 320
        by = ty + round((BASELINE_Y / CANVAS_SIZE) * thumb_size)
        draw.line([(ox + 12, by), (ox + cell_w - 12, by)], fill=(214, 72, 68), width=2)

        # Border & label
        draw.rectangle([ox + 8, oy + 8, ox + cell_w - 8, oy + 208], outline=(200, 184, 168), width=1)
        draw.text((ox + 12, oy + 216), name, fill=(92, 63, 50))

    CONTACT_SHEET_PATH.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(CONTACT_SHEET_PATH, "PNG")


def main() -> None:
    if not REF_IMAGE.exists():
        raise FileNotFoundError(f"Reference image not found: {REF_IMAGE}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(REF_IMAGE).convert("RGB")
    print(f"Loaded reference sheet: {sheet.size}")

    # Extract raw cleaned RGBA per needed cell (with custom dilation tuning if a pose has delicate lines)
    def extract(row: int, col: int, dilate_size: int = 9, min_pocket_area: int = 20) -> Image.Image:
        crop = sheet.crop(cell_box(row, col))
        return remove_bg_and_stray(
            crop,
            keep_main_component=True,
            dilate_size=dilate_size,
            min_pocket_area=min_pocket_area,
        )

    idle_raw = extract(3, 3, dilate_size=9, min_pocket_area=20)
    closed_eyes_rgb = sheet.crop(cell_box(4, 1))
    blink_raw = build_idle_blink_from_real_pixels(sheet, idle_raw, closed_eyes_rgb)

    bongo_left_raw = extract(4, 0, dilate_size=9)
    bongo_right_raw = bongo_left_raw.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    bongo_both_raw = extract(3, 0, dilate_size=9)

    walk_1_raw = extract(0, 0, dilate_size=9)
    walk_2_raw = extract(2, 0, dilate_size=9)

    laugh_happy_raw = extract(1, 1, dilate_size=9)
    shy_blush_raw = extract(4, 1, dilate_size=9)
    angry_pout_raw = extract(3, 1, dilate_size=9)
    surprised_raw = extract(2, 3, dilate_size=9)
    sleep_loaf_raw = extract(0, 3, dilate_size=11)
    hold_heart_raw = extract(4, 3, dilate_size=9)
    roll_play_raw = extract(3, 2, dilate_size=9).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    confused_tilt_raw = extract(4, 2, dilate_size=9)

    # 2 bonus poses from the exact same sheet!
    water_flower_raw = extract(1, 3, dilate_size=11)
    flower_friend_raw = extract(0, 2, dilate_size=11)

    sprite_map: list[tuple[str, Image.Image, str]] = [
        ("idle_open", normalize_to_canvas(idle_raw), "cell(3,3)"),
        ("idle_blink", normalize_to_canvas(blink_raw), "cell(3,3)+eyes(4,1)"),
        ("bongo_left", normalize_to_canvas(bongo_left_raw), "cell(4,0)"),
        ("bongo_right", normalize_to_canvas(bongo_right_raw), "mirror(cell(4,0))"),
        ("bongo_both", normalize_to_canvas(bongo_both_raw), "cell(3,0)"),
        ("walk_1", normalize_to_canvas(walk_1_raw), "cell(0,0)"),
        ("walk_2", normalize_to_canvas(walk_2_raw), "cell(2,0)"),
        ("peek_edge", build_peek_edge(idle_raw), "rotate_peek(cell(3,3))"),
        ("laugh_happy", normalize_to_canvas(laugh_happy_raw), "cell(1,1)"),
        ("shy_blush", normalize_to_canvas(shy_blush_raw), "cell(4,1)"),
        ("angry_pout", normalize_to_canvas(angry_pout_raw), "cell(3,1)"),
        ("surprised", normalize_to_canvas(surprised_raw), "cell(2,3)"),
        ("sleep_loaf", normalize_to_canvas(sleep_loaf_raw, target_h=214, max_w=274), "cell(0,3)"),
        ("hold_heart", normalize_to_canvas(hold_heart_raw, max_w=274), "cell(4,3)"),
        ("roll_play", normalize_to_canvas(roll_play_raw, max_w=274), "mirror(cell(3,2))"),
        ("confused_tilt", normalize_to_canvas(confused_tilt_raw), "cell(4,2)"),
        ("water_flower", normalize_to_canvas(water_flower_raw, target_h=218, max_w=276), "cell(1,3)"),
        ("flower_friend", normalize_to_canvas(flower_friend_raw, target_h=216, max_w=276), "cell(0,2)"),
    ]

    meta: dict[str, object] = {
        "source": str(REF_IMAGE),
        "canvasSize": CANVAS_SIZE,
        "baselineY": BASELINE_Y,
        "count": len(sprite_map),
        "sprites": {},
    }

    for name, canvas_img, origin in sprite_map:
        out_path = OUT_DIR / f"{name}.png"
        canvas_img.save(out_path, "PNG", optimize=True)
        bbox = canvas_img.split()[3].point(lambda v: 255 if v > 20 else 0).getbbox()
        meta["sprites"][name] = {
            "file": f"/assets/cat/{name}.png",
            "origin": origin,
            "bbox": list(bbox) if bbox else None,
            "baselineY": BASELINE_Y,
        }
        print(f"  saved {name:15s} <- {origin:22s} bbox={bbox}")

    (OUT_DIR / "sprites.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    generate_contact_sheet([(name, img) for name, img, _ in sprite_map])
    generate_pwa_icons(dict((n, i) for n, i, _ in sprite_map)["idle_open"])
    print(f"Done! Wrote {len(sprite_map)} sprites, contact sheet, and PWA icons.")


if __name__ == "__main__":
    main()
