"""Normalize & stylize all 48 Blender renders into soft hand-drawn crayon sprites.

Transforms sharp Blender EEVEE toon renders so they match the velvety colored-pencil
look, line softness, and organic warmth of the canonical 2D `idle_open.png`:
  - Exact same uniform scale & ground baseline (BASELINE_Y=294, TARGET_H=224).
  - ZERO UnsharpMask (no razor-sharp digital edges!).
  - Authentic source-resolution softening (~204px intermediate -> 320px LANCZOS),
    matching the exact native pixel softness of cell (3,3) on the reference sheet.
  - Gentle RGB-only Gaussian diffusion (0.45px).
  - Subtle deterministic hand-drawn edge wobble (+/-0.85px smooth wave field).
  - Delicate colored-pencil paper grain & dry-brush ink tone modulation on the
    #7B6358 warm taupe outline and #F3D5B9 peach fur (never punches holes in fur!).

Outputs:
  - public/assets/cat/turnaround/turn_000.png .. turn_345.png (24 angles, 15 deg)
  - public/assets/cat/turnaround/walk_r_0.png .. walk_r_11.png (12-frame right trot)
  - public/assets/cat/turnaround/walk_l_0.png .. walk_l_11.png (12-frame left trot)
  - public/assets/cat/turnaround/turnaround.json
  - scripts/turnaround_contact_sheet.png
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "assets_src" / "blender_raw"
OUT_DIR = ROOT / "public" / "assets" / "cat" / "turnaround"
IDLE_REF = ROOT / "public" / "assets" / "cat" / "idle_open.png"
CONTACT_PATH = ROOT / "scripts" / "turnaround_contact_sheet.png"

CANVAS = 320
BASELINE_Y = 294
TARGET_H = 224  # Exact match to idle_open.png height on 320x320


def build_paper_tooth(size: int, seed: int = 42) -> list[list[float]]:
    """Deterministic soft colored-pencil paper grain field in [-1.0, +1.0]."""
    rng = random.Random(seed)
    # Create low-freq + high-freq noise via Pillow resize for smooth organic tooth
    lo = Image.new("L", (64, 64))
    lo.putdata([rng.randint(85, 175) for _ in range(64 * 64)])
    lo = lo.resize((size, size), Image.Resampling.BICUBIC)

    hi = Image.new("L", (160, 160))
    hi.putdata([rng.randint(96, 160) for _ in range(160 * 160)])
    hi = hi.resize((size, size), Image.Resampling.BILINEAR)

    lp, hp = lo.load(), hi.load()
    return [
        [((lp[x, y] * 0.55 + hp[x, y] * 0.45) - 128.0) / 128.0 for x in range(size)]
        for y in range(size)
    ]


def apply_hand_drawn_wobble(img: Image.Image, amp: float = 0.85, phase_seed: float = 0.0) -> Image.Image:
    """Gentle smooth sine-wave displacement so digital curves feel hand-sketched."""
    w, h = img.size
    src = img.load()
    dst = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dp = dst.load()
    for y in range(h):
        dx_row = amp * math.sin(y * 0.075 + phase_seed) + (amp * 0.45) * math.cos(y * 0.16 + phase_seed * 1.7)
        for x in range(w):
            dy = amp * math.sin(x * 0.071 + phase_seed * 1.3) + (amp * 0.45) * math.cos(x * 0.15 + phase_seed * 0.9)
            sx = x + dx_row
            sy = y + dy
            ix, iy = int(sx), int(sy)
            if 0 <= ix < w - 1 and 0 <= iy < h - 1:
                fx, fy = sx - ix, sy - iy
                c00 = src[ix, iy]
                c10 = src[ix + 1, iy]
                c01 = src[ix, iy + 1]
                c11 = src[ix + 1, iy + 1]
                # Fast bilinear blend (skip fully transparent neighborhood)
                if c00[3] or c10[3] or c01[3] or c11[3]:
                    w00 = (1 - fx) * (1 - fy)
                    w10 = fx * (1 - fy)
                    w01 = (1 - fx) * fy
                    w11 = fx * fy
                    a = c00[3] * w00 + c10[3] * w10 + c01[3] * w01 + c11[3] * w11
                    if a > 2:
                        # Premultiply-safe RGB blend avoids dark fringes!
                        r = (c00[0] * c00[3] * w00 + c10[0] * c10[3] * w10 + c01[0] * c01[3] * w01 + c11[0] * c11[3] * w11) / a
                        g = (c00[1] * c00[3] * w00 + c10[1] * c10[3] * w10 + c01[1] * c01[3] * w01 + c11[1] * c11[3] * w11) / a
                        b = (c00[2] * c00[3] * w00 + c10[2] * c10[3] * w10 + c01[2] * c01[3] * w01 + c11[2] * c11[3] * w11) / a
                        dp[x, y] = (int(r), int(g), int(b), int(a))
    return dst


def apply_crayon_texture(img: Image.Image, tooth: list[list[float]], phase_seed: float = 0.0) -> Image.Image:
    """Apply velvety colored-pencil tooth onto outlines and pastel peach fur."""
    w, h = img.size
    out = img.copy()
    px = out.load()
    for y in range(h):
        row_t = tooth[y]
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 10:
                continue
            lum = (r + g + b) / 3.0
            t = row_t[x]
            # 1. Warm taupe outline pixels (lum < 155): subtle colored-pencil tooth + soft warmth
            if lum < 155:
                shift = t * 18.0
                nr = max(0, min(255, int(r + shift + 6)))
                ng = max(0, min(255, int(g + shift * 0.92 + 5)))
                nb = max(0, min(255, int(b + shift * 0.85 + 6)))
                # Subtle organic dry-brush ink opacity wobble (never breaks silhouette harshly!)
                dry = 0.89 + 0.11 * math.sin(x * 0.22 + y * 0.18 + phase_seed)
                na = max(0, min(255, int(a * (0.94 + t * 0.10) * dry)))
                px[x, y] = (nr, ng, nb, na)
            # 2. Peach/stripe fur (not pure white): ultra-delicate powdery pastel tooth
            elif lum < 246:
                shift = t * 6.5
                nr = max(0, min(255, int(r + shift)))
                ng = max(0, min(255, int(g + shift * 0.95)))
                nb = max(0, min(255, int(b + shift * 0.88)))
                px[x, y] = (nr, ng, nb, a)
    return out


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Remove any stale old files (e.g. old 8-frame walk or 30-deg files)
    for old in OUT_DIR.glob("*.png"):
        old.unlink()

    ref0 = Image.open(RAW_DIR / "turn_000.png").convert("RGBA")
    bbox0 = ref0.split()[3].point(lambda v: 255 if v > 16 else 0).getbbox()
    if bbox0 is None:
        raise RuntimeError("turn_000.png is completely transparent!")

    raw_h = bbox0[3] - bbox0[1]
    raw_ground_y = bbox0[3]
    raw_center_x = ref0.width / 2.0
    scale = TARGET_H / raw_h
    print(f"Canonical turn_000 bbox={bbox0} raw_h={raw_h} -> uniform scale={scale:.4f}")

    tooth = build_paper_tooth(CANVAS, seed=77)

    def normalize_and_stylize(src_path: Path, idx: int) -> Image.Image:
        img = Image.open(src_path).convert("RGBA")
        # 1. Scale uniformly onto 320x320 canvas aligned to BASELINE_Y=294
        nw = max(1, round(img.width * scale))
        nh = max(1, round(img.height * scale))
        r, g, b, a = img.split()
        rgb_rs = Image.merge("RGB", (r, g, b)).resize((nw, nh), Image.Resampling.LANCZOS)
        a_rs = a.resize((nw, nh), Image.Resampling.LANCZOS)
        scaled = Image.merge("RGBA", (*rgb_rs.split(), a_rs))

        ox = round(CANVAS / 2.0 - raw_center_x * scale)
        oy = round(BASELINE_Y - raw_ground_y * scale)
        canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        canvas.alpha_composite(scaled, (ox, oy))

        # 2. Match exact native colored-pencil softness of reference sheet (204px -> 320px)
        mid = 204
        cr, cg, cb, ca = canvas.split()
        rgb_soft = (
            Image.merge("RGB", (cr, cg, cb))
            .resize((mid, mid), Image.Resampling.LANCZOS)
            .resize((CANVAS, CANVAS), Image.Resampling.LANCZOS)
            .filter(ImageFilter.GaussianBlur(radius=0.42))
        )
        a_soft = (
            ca.resize((mid, mid), Image.Resampling.LANCZOS)
            .resize((CANVAS, CANVAS), Image.Resampling.LANCZOS)
        )
        softened = Image.merge("RGBA", (*rgb_soft.split(), a_soft))

        # 3. Subtle deterministic hand-drawn edge wobble (gentle so zero flicker!)
        # Use shared mild phase across angles so turning feels steady & drawn by one hand
        phase = 0.8 + (idx % 3) * 0.14
        wobbled = apply_hand_drawn_wobble(softened, amp=0.80, phase_seed=phase)

        # 4. Velvety crayon paper tooth & dry-brush ink softness
        styled = apply_crayon_texture(wobbled, tooth, phase_seed=phase)
        return styled

    turn_angles = list(range(0, 360, 15))
    turn_files = [f"turn_{deg:03d}.png" for deg in turn_angles]
    walk_r_files = [f"walk_r_{i}.png" for i in range(12)]
    walk_l_files = [f"walk_l_{i}.png" for i in range(12)]
    all_files = turn_files + walk_r_files + walk_l_files

    rendered: dict[str, Image.Image] = {}
    for idx, fname in enumerate(all_files):
        src = RAW_DIR / fname
        if not src.exists():
            raise FileNotFoundError(f"Missing raw render: {src}")
        out_img = normalize_and_stylize(src, idx)
        out_img.save(OUT_DIR / fname, "PNG", optimize=True)
        rendered[fname] = out_img

    meta = {
        "canvasSize": CANVAS,
        "baselineY": BASELINE_Y,
        "turnAngles": turn_angles,
        "walkFrames": 12,
        "uniformScale": round(scale, 5),
        "turnFiles": [f"/assets/cat/turnaround/{f}" for f in turn_files],
        "walkRightFiles": [f"/assets/cat/turnaround/{f}" for f in walk_r_files],
        "walkLeftFiles": [f"/assets/cat/turnaround/{f}" for f in walk_l_files],
    }
    (OUT_DIR / "turnaround.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    # Compact side-by-side comparison contact sheet: 2D ref + 50/50 OVERLAY + key angles + full 12-frame walk!
    items: list[tuple[str, Image.Image]] = []
    if IDLE_REF.exists():
        ref2d = Image.open(IDLE_REF).convert("RGBA")
        items.append(("2D_REF:idle_open", ref2d))
        items.append(("3D:turn_000", rendered["turn_000.png"]))
        # Build 50/50 overlay to verify exact silhouette alignment!
        ov = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        r2 = ref2d.copy()
        r2.putalpha(r2.split()[3].point(lambda v: int(v * 0.52)))
        r3 = rendered["turn_000.png"].copy()
        r3.putalpha(r3.split()[3].point(lambda v: int(v * 0.52)))
        ov.alpha_composite(r2)
        ov.alpha_composite(r3)
        items.append(("OVERLAY_50_50", ov))

        # Print exact pixel width comparison table!
        p2, p3 = ref2d.load(), rendered["turn_000.png"].load()
        print("\n=== EXACT WIDTH COMPARISON (2D idle_open vs 3D turn_000, x=40..240) ===")
        for y in (100, 145, 165, 205, 230, 260, 285):
            xs2 = [x for x in range(40, 240) if p2[x, y][3] > 60]
            xs3 = [x for x in range(40, 240) if p3[x, y][3] > 60]
            w2 = (max(xs2) - min(xs2)) if xs2 else 0
            w3 = (max(xs3) - min(xs3)) if xs3 else 0
            pct = ((w3 - w2) / w2 * 100.0) if w2 else 0.0
            print(f"  y={y:3d}: 2D={w2:3d}px  3D={w3:3d}px  diff={w3-w2:+3d}px ({pct:+.1f}%)")
        print("")

    for deg in (15, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 345):
        fn = f"turn_{deg:03d}.png"
        items.append((fn.replace(".png", ""), rendered[fn]))
    for fn in walk_r_files:
        items.append((fn.replace(".png", ""), rendered[fn]))

    cols = 7
    rows = math.ceil(len(items) / cols)
    cw, ch = 180, 200
    sheet = Image.new("RGB", (cols * cw, rows * ch), (255, 252, 246))
    draw = ImageDraw.Draw(sheet)
    tile = 12
    for idx, (label, img) in enumerate(items):
        r, c = divmod(idx, cols)
        ox, oy = c * cw, r * ch
        for ty in range(0, 164, tile):
            for tx in range(0, cw - 16, tile):
                col = (248, 244, 236) if ((tx // tile + ty // tile) % 2 == 0) else (228, 222, 212)
                draw.rectangle(
                    [ox + 8 + tx, oy + 8 + ty, min(ox + cw - 8, ox + 8 + tx + tile), min(oy + 172, oy + 8 + ty + tile)],
                    fill=col,
                )
        thumb = img.resize((164, 164), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (ox + 8, oy + 8), thumb)
        by = oy + 8 + round((BASELINE_Y / CANVAS) * 164)
        draw.line([(ox + 10, by), (ox + cw - 10, by)], fill=(214, 72, 68), width=1)
        draw.rectangle([ox + 8, oy + 8, ox + cw - 8, oy + 172], outline=(200, 184, 168), width=1)
        draw.text((ox + 10, oy + 178), label, fill=(92, 63, 50))

    sheet.save(CONTACT_PATH, "PNG")
    print(f"Done! Stylized {len(all_files)} hand-drawn crayon sprites -> {OUT_DIR}")


if __name__ == "__main__":
    main()
