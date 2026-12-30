"""
Clean layered dry colored-pencil & pastel crayon renderer for bop-meo-xiem (v3).
Rebuilt from harmonious layered illustrator shapes (Tail -> Body -> Ears -> Head ->
Face -> Integrated Paws) with 100% CONTINUOUS warm cocoa colored-pencil outlines
(zero broken-hole gaps, zero lumpy polygons, zero missing ears!).
"""

import json
import math
import random
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "assets" / "cat"
ICONS_DIR = ROOT / "public" / "icons"
CONTACT_PATH = Path(__file__).resolve().parent / "contact_sheet.png"

SIZE = 320
SCALE = 2
W = SIZE * SCALE
H = SIZE * SCALE
BASELINE_Y = 290

# Clean warm pastel palette sampled from reference
FUR_CREAM = (255, 253, 248)
FUR_SHADE = (251, 238, 222)
PEACH_CAP = (242, 207, 178)
BEIGE_PATCH = (229, 200, 174)
TABBY_STRIPE = (191, 154, 128)
PENCIL_BROWN = (134, 102, 86)
EYE_BROWN = (88, 64, 52)
BLUSH_PINK = (255, 174, 172)
EAR_PINK = (252, 196, 194)
HEART_PINK = (249, 182, 190)
MOUTH_PINK = (244, 158, 162)
PAPER_BG = (255, 249, 239, 255)

ALL_POSES = [
    "idle_open", "idle_blink", "bongo_left", "bongo_right",
    "bongo_both", "walk_1", "walk_2", "peek_edge",
    "laugh_happy", "shy_blush", "angry_pout", "surprised",
    "sleep_loaf", "hold_heart", "roll_play", "confused_tilt",
]


def make_tint(rgb: tuple[int, int, int], mask: Image.Image) -> Image.Image:
    """Zero-fringe RGBA fill using putalpha directly (no black premultiplication halo)."""
    layer = Image.new("RGBA", (W, H), (rgb[0], rgb[1], rgb[2], 255))
    layer.putalpha(mask)
    return layer


def catmull_rom(pts, samples_per_seg=20, closed=False):
    if len(pts) < 2:
        return list(pts)
    if closed:
        p = [pts[-1]] + list(pts) + [pts[0], pts[1]]
        n = len(pts)
    else:
        p = [pts[0]] + list(pts) + [pts[-1]]
        n = len(pts) - 1
    out = []
    for i in range(n):
        p0, p1, p2, p3 = p[i], p[i + 1], p[i + 2], p[i + 3]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            x = 0.5 * (
                2 * p1[0]
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                2 * p1[1]
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
    if not closed:
        out.append(pts[-1])
    return out


def resample(pts, step=1.8):
    if len(pts) < 2:
        return list(pts)
    out = [pts[0]]
    acc = 0.0
    for i in range(1, len(pts)):
        x0, y0 = pts[i - 1]
        x1, y1 = pts[i]
        seg = math.hypot(x1 - x0, y1 - y0)
        if seg < 1e-6:
            continue
        while acc + seg >= step:
            t = (step - acc) / seg
            nx, ny = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            out.append((nx, ny))
            x0, y0 = nx, ny
            seg = math.hypot(x1 - x0, y1 - y0)
            acc = 0.0
        acc += seg
    if out[-1] != pts[-1]:
        out.append(pts[-1])
    return out


def smooth_pencil_line(
    img: Image.Image,
    pts,
    color=PENCIL_BROWN,
    width: float = 8.4,
    closed: bool = False,
    wobble: float = 0.35,
    seed: int = 1,
    alpha: int = 248,
):
    """
    100% CONTINUOUS warm colored-pencil line!
    Gentle organic hand feel and soft velvety texture — ZERO gaps/holes/pin-dots.
    """
    rng = random.Random(seed)
    smooth = catmull_rom(pts, samples_per_seg=24, closed=closed)
    spaced = resample(smooth, step=1.1)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")
    r_base = width * 0.5
    cr, cg, cb = color[:3]

    for i, (px, py) in enumerate(spaced):
        jx = math.sin(i * 0.14 + seed * 1.3) * wobble
        jy = math.cos(i * 0.12 + seed * 1.9) * wobble
        rad = r_base * (0.97 + 0.06 * math.sin(i * 0.25 + seed))
        d.ellipse([px + jx - rad, py + jy - rad, px + jx + rad, py + jy + rad], fill=(cr, cg, cb, alpha))
        if rng.random() < 0.22:
            ox, oy = rng.uniform(-rad * 0.28, rad * 0.28), rng.uniform(-rad * 0.28, rad * 0.28)
            sr = rad * 0.55
            d.ellipse([px + jx + ox - sr, py + jy + oy - sr, px + jx + ox + sr, py + jy + oy + sr], fill=(cr, cg, cb, 110))

    img.alpha_composite(layer)


def superellipse_pts(cx, cy, rx, ry, power=2.35, count=36):
    """Soft chubby mochi rounded-oval contour."""
    pts = []
    for i in range(count):
        a = (2 * math.pi * i) / count
        ca, sa = math.cos(a), math.sin(a)
        x = cx + math.copysign(abs(ca) ** (2 / power), ca) * rx
        y = cy + math.copysign(abs(sa) ** (2 / power), sa) * ry
        pts.append((x, y))
    return pts


def poly_mask(pts, closed=True) -> Image.Image:
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(catmull_rom(pts, 22, closed=closed), fill=255)
    return m


def crayon_fill(mask: Image.Image, rgb: tuple[int, int, int], seed: int = 1, grain: float = 0.06, opacity: float = 1.0) -> Image.Image:
    soft = mask.filter(ImageFilter.GaussianBlur(radius=0.6))
    if opacity < 1.0:
        soft = soft.point(lambda a: int(a * opacity))
    out = make_tint(rgb, soft)
    bbox = mask.getbbox()
    if bbox and grain > 0:
        rng = random.Random(seed)
        speck = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(speck, "RGBA")
        x0, y0, x1, y1 = bbox
        n = min(420, max(80, ((x1 - x0) * (y1 - y0)) // 420))
        for _ in range(n):
            sx, sy = rng.uniform(x0, x1), rng.uniform(y0, y1)
            sr = rng.uniform(3.0, 9.0)
            c = (
                (min(255, rgb[0] + 9), min(255, rgb[1] + 8), min(255, rgb[2] + 6), int(255 * grain))
                if rng.random() < 0.55
                else (max(0, rgb[0] - 10), max(0, rgb[1] - 10), max(0, rgb[2] - 8), int(255 * grain * 0.72))
            )
            sd.ellipse([sx - sr, sy - sr * 0.72, sx + sr, sy + sr * 0.72], fill=c)
        speck.putalpha(ImageChops.multiply(speck.getchannel("A"), soft))
        out.alpha_composite(speck)
    return out


def clip_to(layer: Image.Image, mask: Image.Image) -> Image.Image:
    out = layer.copy()
    out.putalpha(ImageChops.multiply(layer.getchannel("A"), mask))
    return out


def draw_ear(img: Image.Image, cx: float, cy: float, w: float = 82, h: float = 78, angle_deg: float = -16, color=PEACH_CAP, seed: int = 1):
    """Draws one clean, symmetrical, stubby rounded cat ear with soft pink inner triangle."""
    pts = [
        (-w * 0.52, h * 0.48),
        (-w * 0.44, -h * 0.08),
        (-w * 0.14, -h * 0.52),
        (w * 0.06, -h * 0.56),
        (w * 0.28, -h * 0.34),
        (w * 0.52, h * 0.44),
    ]
    inner_pts = [
        (-w * 0.28, h * 0.28),
        (-w * 0.16, -h * 0.12),
        (w * 0.03, -h * 0.30),
        (w * 0.28, h * 0.26),
    ]
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)

    def xform(arr):
        return [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in arr]

    e_pts = xform(pts)
    em = poly_mask(e_pts)
    img.alpha_composite(crayon_fill(em, color, seed=seed, grain=0.07))

    # Bright soft inner ear pink
    im = poly_mask(xform(inner_pts)).filter(ImageFilter.GaussianBlur(radius=2.2))
    img.alpha_composite(clip_to(make_tint(EAR_PINK, im), em))

    # Continuous rounded outer ear stroke (open along base where it meets the head!)
    smooth_pencil_line(img, e_pts, width=8.2, closed=False, wobble=0.3, seed=seed + 5)


def draw_tail(img: Image.Image, pts, width: float = 42, seed: int = 1):
    """Seamless rounded tabby tail with soft stripes & continuous outline."""
    sm = catmull_rom(pts, samples_per_seg=22, closed=False)
    spaced = resample(sm, step=2.6)
    mask = Image.new("L", (W, H), 0)
    md = ImageDraw.Draw(mask)
    r = width * 0.5
    for px, py in spaced:
        md.ellipse([px - r, py - r, px + r, py + r], fill=255)

    # First draw thick continuous outline silhouette (guarantees 0 overlap glitches at tip!)
    outline_mask = Image.new("L", (W, H), 0)
    od = ImageDraw.Draw(outline_mask)
    ro = r + 4.4
    for px, py in spaced:
        od.ellipse([px - ro, py - ro, px + ro, py + ro], fill=255)
    img.alpha_composite(make_tint(PENCIL_BROWN, outline_mask.filter(ImageFilter.GaussianBlur(radius=0.45))))

    # Inner cream + soft peach wash
    fill = crayon_fill(mask, FUR_CREAM, seed=seed, grain=0.04)
    fill.alpha_composite(crayon_fill(mask, PEACH_CAP, seed=seed + 2, grain=0.08, opacity=0.6))

    # Cute tabby stripes clipped inside
    st = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for frac in (0.28, 0.54, 0.79):
        idx = min(len(spaced) - 2, max(1, int(frac * len(spaced))))
        x0, y0 = spaced[idx]
        x1, y1 = spaced[idx + 1]
        dx, dy = x1 - x0, y1 - y0
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln, dx / ln
        smooth_pencil_line(
            st,
            [(x0 - nx * r * 1.15, y0 - ny * r * 1.15), (x0 + nx * r * 1.15, y0 + ny * r * 1.15)],
            color=TABBY_STRIPE,
            width=12.5,
            wobble=0.35,
            seed=seed + int(frac * 100),
            alpha=215,
        )
    fill.alpha_composite(clip_to(st, mask))
    img.alpha_composite(fill)


def draw_integrated_arm(img: Image.Image, x0, y0, x1, y1, radius: float = 25, seed: int = 1):
    """Smooth rounded stubby arm emerging seamlessly from shoulder."""
    pts = [(x0, y0), ((x0 + x1) * 0.5, (y0 + y1) * 0.5), (x1, y1)]
    sm = catmull_rom(pts, 14, False)
    spaced = resample(sm, 2.2)

    # Outer border capsule (leaving base open inside body for seamless shoulder merge!)
    ol = Image.new("L", (W, H), 0)
    od = ImageDraw.Draw(ol)
    for i, (px, py) in enumerate(spaced):
        if i >= len(spaced) * 0.16:
            od.ellipse([px - radius - 4.2, py - radius - 4.2, px + radius + 4.2, py + radius + 4.2], fill=255)
    img.alpha_composite(make_tint(PENCIL_BROWN, ol.filter(ImageFilter.GaussianBlur(radius=0.4))))

    fm = Image.new("L", (W, H), 0)
    fd = ImageDraw.Draw(fm)
    for px, py in spaced:
        fd.ellipse([px - radius, py - radius, px + radius, py + radius], fill=255)
    img.alpha_composite(crayon_fill(fm, FUR_CREAM, seed=seed, grain=0.04))


def draw_head_cap_and_stripes(img: Image.Image, head_mask: Image.Image, cx: float, cy: float, rx: float, ry: float, seed: int = 1, bicolor: bool = False):
    """Soft rounded pastel peach ear-lobes + 3 tidy forehead tabby stripes clipped cleanly to head."""
    cap = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    l_pts = [
        (cx - rx * 1.05, cy - ry * 1.15),
        (cx - rx * 1.05, cy + ry * 0.10),
        (cx - rx * 0.44, cy + ry * 0.12),
        (cx - rx * 0.18, cy - ry * 0.25),
        (cx - rx * 0.08, cy - ry * 1.15),
    ]
    r_pts = [
        (cx + rx * 0.08, cy - ry * 1.15),
        (cx + rx * 0.18, cy - ry * 0.25),
        (cx + rx * 0.44, cy + ry * 0.14),
        (cx + rx * 1.05, cy + ry * 0.08),
        (cx + rx * 1.05, cy - ry * 1.15),
    ]
    mid_pts = [
        (cx - rx * 0.42, cy - ry * 1.15),
        (cx + rx * 0.42, cy - ry * 1.15),
        (cx + rx * 0.28, cy - ry * 0.44),
        (cx, cy - ry * 0.54),
        (cx - rx * 0.28, cy - ry * 0.44),
    ]
    merged = ImageChops.lighter(poly_mask(mid_pts), ImageChops.lighter(poly_mask(l_pts), poly_mask(r_pts)))
    cap.alpha_composite(crayon_fill(merged, PEACH_CAP, seed=seed + 1, grain=0.09, opacity=0.92))
    if bicolor:
        cap.alpha_composite(crayon_fill(poly_mask(l_pts), BEIGE_PATCH, seed=seed + 2, grain=0.08, opacity=0.72))

    # 3 short cute forehead tabby stripes
    st = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for dx, h_len, tilt in ((-26, 30, -4), (0, 36, 0), (26, 29, 4)):
        smooth_pencil_line(
            st,
            [(cx + dx, cy - ry * 0.94), (cx + dx + tilt, cy - ry * 0.94 + h_len)],
            color=TABBY_STRIPE,
            width=10.5,
            wobble=0.25,
            seed=seed + 40 + dx,
            alpha=215,
        )
    # Two subtle cheek stripe ticks
    smooth_pencil_line(st, [(cx - rx * 0.92, cy - ry * 0.08), (cx - rx * 0.72, cy - ry * 0.04)], color=TABBY_STRIPE, width=8.5, wobble=0.2, seed=seed + 81, alpha=170)
    smooth_pencil_line(st, [(cx + rx * 0.92, cy - ry * 0.10), (cx + rx * 0.72, cy - ry * 0.06)], color=TABBY_STRIPE, width=8.5, wobble=0.2, seed=seed + 82, alpha=170)
    cap.alpha_composite(st)

    img.alpha_composite(clip_to(cap, head_mask))


def draw_blush(img: Image.Image, cx: float, cy: float, rx: float = 32, ry: float = 18, hatch: bool = False, intensity: float = 0.86, seed: int = 1):
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=int(255 * intensity))
    m = m.filter(ImageFilter.GaussianBlur(radius=6.0))
    img.alpha_composite(make_tint(BLUSH_PINK, m))
    if hatch:
        for k, dx in enumerate((-10, 2, 14)):
            smooth_pencil_line(img, [(cx + dx - 3, cy + 5), (cx + dx + 3, cy - 6)], color=(234, 134, 134), width=3.8, wobble=0.15, seed=seed + k, alpha=155)


def draw_face(img: Image.Image, cx: float, eye_y: float, expr: str = "neutral", eye_dx: float = 64, seed: int = 1):
    lx, rx = cx - eye_dx, cx + eye_dx
    blush_int = 0.96 if expr in ("shy", "laugh", "heart") else 0.82
    draw_blush(img, lx - 34, eye_y + 14, rx=31, ry=17, hatch=(expr in ("shy", "laugh", "heart", "angry")), intensity=blush_int, seed=seed)
    draw_blush(img, rx + 34, eye_y + 14, rx=31, ry=17, hatch=(expr in ("shy", "laugh", "heart", "angry")), intensity=blush_int, seed=seed + 1)

    d = ImageDraw.Draw(img, "RGBA")
    if expr in ("blink", "sleep"):
        smooth_pencil_line(img, [(lx - 13, eye_y - 2), (lx, eye_y + 6), (lx + 13, eye_y - 2)], color=EYE_BROWN, width=7.2, wobble=0.15, seed=seed + 2)
        smooth_pencil_line(img, [(rx - 13, eye_y - 2), (rx, eye_y + 6), (rx + 13, eye_y - 2)], color=EYE_BROWN, width=7.2, wobble=0.15, seed=seed + 3)
    elif expr in ("shy", "heart"):
        smooth_pencil_line(img, [(lx - 13, eye_y + 4), (lx, eye_y - 6), (lx + 13, eye_y + 4)], color=EYE_BROWN, width=7.2, wobble=0.15, seed=seed + 4)
        smooth_pencil_line(img, [(rx - 13, eye_y + 4), (rx, eye_y - 6), (rx + 13, eye_y + 4)], color=EYE_BROWN, width=7.2, wobble=0.15, seed=seed + 5)
    elif expr == "laugh":
        smooth_pencil_line(img, [(lx - 12, eye_y - 8), (lx + 9, eye_y), (lx - 12, eye_y + 8)], color=EYE_BROWN, width=7.4, wobble=0.15, seed=seed + 6)
        smooth_pencil_line(img, [(rx + 12, eye_y - 8), (rx - 9, eye_y), (rx + 12, eye_y + 8)], color=EYE_BROWN, width=7.4, wobble=0.15, seed=seed + 7)
    elif expr == "surprised":
        for ex in (lx, rx):
            d.ellipse([ex - 16, eye_y - 16, ex + 16, eye_y + 16], fill=(255, 255, 255, 255))
            smooth_pencil_line(img, superellipse_pts(ex, eye_y, 16, 16, 2.0, 24), color=EYE_BROWN, width=6.0, closed=True, wobble=0.15, seed=seed + int(ex))
            d.ellipse([ex - 5.5, eye_y - 5.5, ex + 5.5, eye_y + 5.5], fill=(*EYE_BROWN, 255))
    elif expr == "angry":
        d.ellipse([lx - 9.5, eye_y - 9.5, lx + 9.5, eye_y + 9.5], fill=(*EYE_BROWN, 255))
        d.ellipse([rx - 9.5, eye_y - 9.5, rx + 9.5, eye_y + 9.5], fill=(*EYE_BROWN, 255))
        smooth_pencil_line(img, [(lx - 16, eye_y - 20), (lx + 15, eye_y - 9)], color=EYE_BROWN, width=7.4, wobble=0.15, seed=seed + 8)
        smooth_pencil_line(img, [(rx + 16, eye_y - 20), (rx - 15, eye_y - 9)], color=EYE_BROWN, width=7.4, wobble=0.15, seed=seed + 9)
    elif expr == "confused":
        d.ellipse([lx - 11, eye_y - 11, lx + 11, eye_y + 11], fill=(*EYE_BROWN, 255))
        d.ellipse([rx - 7.5, eye_y - 7.5, rx + 7.5, eye_y + 7.5], fill=(*EYE_BROWN, 255))
    else:
        d.ellipse([lx - 9.5, eye_y - 9.5, lx + 9.5, eye_y + 9.5], fill=(*EYE_BROWN, 255))
        d.ellipse([rx - 9.5, eye_y - 9.5, rx + 9.5, eye_y + 9.5], fill=(*EYE_BROWN, 255))

    my = eye_y + 6
    if expr == "laugh":
        m_pts = [(cx - 13, my - 5), (cx + 13, my - 5), (cx + 10, my + 17), (cx - 10, my + 17)]
        d.polygon(catmull_rom(m_pts, 10, True), fill=(*MOUTH_PINK, 255))
        smooth_pencil_line(img, m_pts, color=EYE_BROWN, width=5.6, closed=True, wobble=0.15, seed=seed + 15)
    elif expr == "surprised":
        d.ellipse([cx - 8, my - 8, cx + 8, my + 12], fill=(*MOUTH_PINK, 255))
        smooth_pencil_line(img, superellipse_pts(cx, my + 2, 8, 10, 2.0, 20), color=EYE_BROWN, width=5.2, closed=True, wobble=0.15, seed=seed + 16)
    elif expr == "angry":
        smooth_pencil_line(img, [(cx - 12, my + 7), (cx, my - 2), (cx + 12, my + 7)], color=EYE_BROWN, width=6.2, wobble=0.15, seed=seed + 17)
    elif expr == "confused":
        smooth_pencil_line(img, [(cx - 13, my + 2), (cx - 4, my - 4), (cx + 4, my + 4), (cx + 13, my - 2)], color=EYE_BROWN, width=5.8, wobble=0.15, seed=seed + 18)
    else:
        smooth_pencil_line(img, [(cx - 14, my - 2), (cx - 6.5, my + 5), (cx, my - 2.5), (cx + 6.5, my + 5), (cx + 14, my - 2)], color=EYE_BROWN, width=6.0, wobble=0.15, seed=seed + 19)


def draw_whiskers(img: Image.Image, cx: float, cy: float, spread: float = 166, seed: int = 1):
    smooth_pencil_line(img, [(cx - spread + 8, cy - 6), (cx - spread - 24, cy - 12)], width=5.8, wobble=0.2, seed=seed + 11)
    smooth_pencil_line(img, [(cx - spread + 10, cy + 15), (cx - spread - 22, cy + 20)], width=5.6, wobble=0.2, seed=seed + 12)
    smooth_pencil_line(img, [(cx + spread - 8, cy - 6), (cx + spread + 24, cy - 12)], width=5.8, wobble=0.2, seed=seed + 13)
    smooth_pencil_line(img, [(cx + spread - 10, cy + 15), (cx + spread + 22, cy + 20)], width=5.6, wobble=0.2, seed=seed + 14)


def draw_heart(img: Image.Image, cx: float, cy: float, size: float = 56, seed: int = 1):
    pts = [
        (cx, cy + size * 0.72),
        (cx - size * 0.90, cy + size * 0.04),
        (cx - size * 0.80, cy - size * 0.66),
        (cx - size * 0.22, cy - size * 0.68),
        (cx, cy - size * 0.28),
        (cx + size * 0.22, cy - size * 0.68),
        (cx + size * 0.80, cy - size * 0.66),
        (cx + size * 0.90, cy + size * 0.04),
    ]
    m = poly_mask(pts)
    img.alpha_composite(crayon_fill(m, HEART_PINK, seed=seed, grain=0.07))
    smooth_pencil_line(img, pts, width=7.2, closed=True, wobble=0.25, seed=seed + 3)


def draw_tucked_paw_arc(img: Image.Image, cx: float, cy: float, rx: float = 28, ry: float = 22, seed: int = 1):
    """Cute tucked rounded sitting paw bump (no floating L-brackets!)."""
    pts = superellipse_pts(cx, cy, rx, ry, 2.2, 24)
    m = poly_mask(pts)
    img.alpha_composite(crayon_fill(m, FUR_CREAM, seed=seed, grain=0.04))
    smooth_pencil_line(img, pts, width=7.2, closed=True, wobble=0.2, seed=seed + 2)


def render_front_cat(
    expr: str = "neutral",
    paw_mode: str = "rest",
    tail_up: bool = False,
    squash_x: float = 1.0,
    squash_y: float = 1.0,
    tilt_deg: float = 0.0,
    prop: str | None = None,
    seed: int = 1,
) -> Image.Image:
    """Clean, chubby, symmetrical-yet-warm mochi kitten built from harmonious layered shapes."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cx = W * 0.47
    base_y = BASELINE_Y * SCALE - 8

    # 1) Tail behind body
    if tail_up:
        tail_pts = [(cx + 96, base_y - 44), (cx + 162, base_y - 82), (cx + 178, base_y - 166)]
    else:
        tail_pts = [(cx + 96, base_y - 38), (cx + 162, base_y - 46), (cx + 186, base_y - 102)]
    draw_tail(img, tail_pts, width=42, seed=seed + 2)

    # 2) Plump compact bean body
    b_rx = 122 * squash_x
    b_ry = 98 * squash_y
    b_cy = base_y - b_ry + 4
    body_pts = superellipse_pts(cx, b_cy, b_rx, b_ry, power=2.55, count=36)
    bm = poly_mask(body_pts)
    body_fill = crayon_fill(bm, FUR_CREAM, seed=seed + 1, grain=0.04)
    # Soft peach flank patch
    flank = Image.new("L", (W, H), 0)
    ImageDraw.Draw(flank).ellipse([cx - b_rx * 1.15, b_cy - 34, cx - b_rx * 0.56, b_cy + 58], fill=215)
    body_fill.alpha_composite(clip_to(crayon_fill(flank, PEACH_CAP, seed=seed + 7, grain=0.08, opacity=0.82), bm))
    # Gentle warm honey cream bottom tint
    shade = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shade).ellipse([cx - b_rx, base_y - 54, cx + b_rx, base_y + 26], fill=88)
    body_fill.alpha_composite(clip_to(make_tint(FUR_SHADE, shade.filter(ImageFilter.GaussianBlur(14))), bm))
    img.alpha_composite(body_fill)
    smooth_pencil_line(img, body_pts, width=8.4, closed=True, wobble=0.3, seed=seed + 3)

    # 3) Head & Both Stubby Ears (drawn cleanly ABOVE body)
    h_rx = 166 * squash_x
    h_ry = 126 * squash_y
    h_cy = base_y - b_ry * 1.48 - h_ry * 0.52

    # Ears first so head cleanly overlaps ear bases
    draw_ear(img, cx - h_rx * 0.60, h_cy - h_ry * 0.80, w=88, h=86, angle_deg=-22, color=PEACH_CAP, seed=seed + 10)
    draw_ear(img, cx + h_rx * 0.60, h_cy - h_ry * 0.80, w=88, h=86, angle_deg=22, color=PEACH_CAP, seed=seed + 11)

    head_pts = superellipse_pts(cx, h_cy, h_rx, h_ry, power=2.35, count=42)
    hm = poly_mask(head_pts)
    img.alpha_composite(crayon_fill(hm, FUR_CREAM, seed=seed + 12, grain=0.04))
    draw_head_cap_and_stripes(img, hm, cx, h_cy, h_rx, h_ry, seed=seed + 15, bicolor=(seed % 3 == 0))
    smooth_pencil_line(img, head_pts, width=8.6, closed=True, wobble=0.3, seed=seed + 18)

    # 4) Expressive low wide face & neat whiskers
    eye_y = h_cy + h_ry * 0.16
    draw_face(img, cx, eye_y, expr=expr, eye_dx=64 * squash_x, seed=seed + 25)
    draw_whiskers(img, cx, eye_y + 8, spread=h_rx - 2, seed=seed + 35)

    # 5) Smoothly integrated stubby kitten paws/arms (kept below cheek line so face stays 100% open & cute!)
    if paw_mode == "rest":
        draw_tucked_paw_arc(img, cx - 50, base_y - 18, rx=28, ry=20, seed=seed + 41)
        draw_tucked_paw_arc(img, cx + 50, base_y - 18, rx=28, ry=20, seed=seed + 42)
    elif paw_mode == "left_up":
        draw_integrated_arm(img, cx - 96, b_cy - 6, cx - 144, b_cy - 34, radius=24, seed=seed + 43)
        draw_tucked_paw_arc(img, cx + 50, base_y - 18, rx=28, ry=20, seed=seed + 44)
    elif paw_mode == "right_up":
        draw_integrated_arm(img, cx + 96, b_cy - 6, cx + 144, b_cy - 34, radius=24, seed=seed + 45)
        draw_tucked_paw_arc(img, cx - 50, base_y - 18, rx=28, ry=20, seed=seed + 46)
    elif paw_mode == "both_up":
        draw_integrated_arm(img, cx - 96, b_cy - 4, cx - 146, b_cy - 36, radius=24, seed=seed + 47)
        draw_integrated_arm(img, cx + 96, b_cy - 4, cx + 146, b_cy - 36, radius=24, seed=seed + 48)
        draw_tucked_paw_arc(img, cx - 48, base_y - 16, rx=26, ry=19, seed=seed + 49)
        draw_tucked_paw_arc(img, cx + 48, base_y - 16, rx=26, ry=19, seed=seed + 50)
    elif paw_mode == "cheer":
        draw_integrated_arm(img, cx - 84, b_cy - 4, cx - 122, b_cy - 28, radius=22, seed=seed + 51)
        draw_integrated_arm(img, cx + 84, b_cy - 4, cx + 122, b_cy - 28, radius=22, seed=seed + 52)
        draw_tucked_paw_arc(img, cx - 48, base_y - 18, rx=27, ry=19, seed=seed + 53)
        draw_tucked_paw_arc(img, cx + 48, base_y - 18, rx=27, ry=19, seed=seed + 54)
    elif paw_mode == "shy_tuck":
        draw_integrated_arm(img, cx - 64, b_cy - 10, cx - 26, b_cy - 24, radius=21, seed=seed + 55)
        draw_integrated_arm(img, cx + 64, b_cy - 10, cx + 26, b_cy - 24, radius=21, seed=seed + 56)
        draw_tucked_paw_arc(img, cx - 48, base_y - 18, rx=27, ry=19, seed=seed + 57)
        draw_tucked_paw_arc(img, cx + 48, base_y - 18, rx=27, ry=19, seed=seed + 58)
    elif paw_mode == "chin_think":
        draw_integrated_arm(img, cx - 70, b_cy - 10, cx - 48, b_cy - 44, radius=22, seed=seed + 59)
        draw_tucked_paw_arc(img, cx + 50, base_y - 18, rx=28, ry=20, seed=seed + 60)
    elif paw_mode == "heart_hug":
        draw_heart(img, cx, b_cy - 10, size=58, seed=seed + 61)
        draw_integrated_arm(img, cx - 76, b_cy - 10, cx - 38, b_cy - 10, radius=21, seed=seed + 62)
        draw_integrated_arm(img, cx + 76, b_cy - 10, cx + 38, b_cy - 10, radius=21, seed=seed + 63)
        draw_tucked_paw_arc(img, cx - 48, base_y - 16, rx=26, ry=18, seed=seed + 64)
        draw_tucked_paw_arc(img, cx + 48, base_y - 16, rx=26, ry=18, seed=seed + 65)

    if prop == "heart_float":
        draw_heart(img, cx + 162, h_cy - 102, size=28, seed=seed + 70)

    if tilt_deg != 0:
        img = img.rotate(tilt_deg, resample=Image.Resampling.BICUBIC, center=(cx, base_y - 80))

    return img


def render_walk_cat(step_idx: int, seed: int = 1) -> Image.Image:
    """Clean, chubby side-3/4 kitten walking RIGHT with natural alternating 4-leg stride."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    base_y = BASELINE_Y * SCALE - 8
    bob = -8 if step_idx == 1 else 0
    cx = W * 0.49

    # Tail swaying behind left
    t_lift = 16 if step_idx == 1 else -4
    draw_tail(img, [(cx - 108, base_y - 110 + bob), (cx - 172, base_y - 140 + t_lift), (cx - 190, base_y - 202 + t_lift)], width=40, seed=seed + 3)

    # Far legs (drawn behind body)
    swing = 22 if step_idx == 0 else -22
    draw_integrated_arm(img, cx - 72, base_y - 86 + bob, cx - 72 - swing, base_y - 26, radius=23, seed=seed + 50)
    draw_integrated_arm(img, cx + 52, base_y - 86 + bob, cx + 52 + swing, base_y - 26, radius=23, seed=seed + 51)

    # Plump oval walking body
    body_pts = superellipse_pts(cx - 8, base_y - 116 + bob, 128, 76, power=2.3, count=36)
    bm = poly_mask(body_pts)
    bf = crayon_fill(bm, FUR_CREAM, seed=seed + 1, grain=0.04)
    # Soft peach back patch + tiny stripes
    patch = Image.new("L", (W, H), 0)
    ImageDraw.Draw(patch).ellipse([cx - 134, base_y - 202 + bob, cx + 10, base_y - 100 + bob], fill=220)
    bf.alpha_composite(clip_to(crayon_fill(patch, PEACH_CAP, seed=seed + 8, grain=0.08), bm))
    st = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for dx in (-82, -46):
        smooth_pencil_line(st, [(cx + dx, base_y - 188 + bob), (cx + dx + 8, base_y - 140 + bob)], color=TABBY_STRIPE, width=10, wobble=0.2, seed=seed + dx, alpha=205)
    bf.alpha_composite(clip_to(st, bm))
    img.alpha_composite(bf)
    smooth_pencil_line(img, body_pts, width=8.2, closed=True, wobble=0.3, seed=seed + 11)

    # Near legs (drawn smoothly in front of lower body!)
    draw_integrated_arm(img, cx - 84, base_y - 86 + bob, cx - 84 + swing, base_y - 24, radius=24, seed=seed + 52)
    draw_integrated_arm(img, cx + 66, base_y - 86 + bob, cx + 66 - swing, base_y - 24, radius=24, seed=seed + 53)

    # Head facing forward-right with BOTH clear stubby ears
    hcx = cx + 48
    hcy = base_y - 216 + bob
    h_rx, h_ry = 148, 114
    draw_ear(img, hcx - h_rx * 0.56, hcy - h_ry * 0.78, w=78, h=76, angle_deg=-20, color=PEACH_CAP, seed=seed + 12)
    draw_ear(img, hcx + h_rx * 0.56, hcy - h_ry * 0.78, w=78, h=76, angle_deg=20, color=PEACH_CAP, seed=seed + 13)
    head_pts = superellipse_pts(hcx, hcy, h_rx, h_ry, power=2.35, count=40)
    hm = poly_mask(head_pts)
    img.alpha_composite(crayon_fill(hm, FUR_CREAM, seed=seed + 14, grain=0.04))
    draw_head_cap_and_stripes(img, hm, hcx, hcy, h_rx, h_ry, seed=seed + 15)
    smooth_pencil_line(img, head_pts, width=8.4, closed=True, wobble=0.3, seed=seed + 19)
    draw_face(img, hcx + 18, hcy + 18, expr="neutral", eye_dx=54, seed=seed + 25)
    draw_whiskers(img, hcx + 14, hcy + 26, spread=h_rx - 4, seed=seed + 35)
    return img


def render_sleep_loaf(seed: int = 1) -> Image.Image:
    """
    Cozy chubby sleeping loaf — BOTH stubby ears clearly visible, continuous clean outline,
    plump tabby sleeping back, wrapped tail, and soft tucked paws under chin!
    """
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    base_y = BASELINE_Y * SCALE - 8
    cx = W * 0.5

    # 1) Plump horizontal sleeping body loaf (drawn slightly behind head)
    b_cx, b_cy, b_rx, b_ry = cx + 44, base_y - 96, 178, 94
    body_pts = superellipse_pts(b_cx, b_cy, b_rx, b_ry, power=2.25, count=40)
    bm = poly_mask(body_pts)
    bf = crayon_fill(bm, FUR_CREAM, seed=seed + 1, grain=0.04)
    # Soft peach sleeping back wash & tabby stripes
    patch = Image.new("L", (W, H), 0)
    ImageDraw.Draw(patch).ellipse([b_cx - 120, b_cy - 120, b_cx + 210, b_cy + 58], fill=225)
    bf.alpha_composite(clip_to(crayon_fill(patch, PEACH_CAP, seed=seed + 2, grain=0.08), bm))
    st = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for dx in (-18, 30, 78):
        smooth_pencil_line(st, [(b_cx + dx, b_cy - 86), (b_cx + dx + 14, b_cy - 22)], color=TABBY_STRIPE, width=11, wobble=0.25, seed=seed + dx, alpha=210)
    bf.alpha_composite(clip_to(st, bm))
    img.alpha_composite(bf)
    smooth_pencil_line(img, body_pts, width=8.4, closed=True, wobble=0.3, seed=seed + 5)

    # 2) Snug wrapped striped tail curling across front right
    draw_tail(img, [(b_cx + 150, base_y - 36), (b_cx + 96, base_y - 22), (b_cx + 16, base_y - 26)], width=40, seed=seed + 8)

    # 3) Resting head on the left with BOTH CLEAR CUTE STUBBY EARS!
    h_cx, h_cy, h_rx, h_ry = cx - 78, base_y - 110, 134, 102
    draw_ear(img, h_cx - h_rx * 0.58, h_cy - h_ry * 0.78, w=76, h=74, angle_deg=-24, color=PEACH_CAP, seed=seed + 10)
    draw_ear(img, h_cx + h_rx * 0.58, h_cy - h_ry * 0.78, w=76, h=74, angle_deg=24, color=PEACH_CAP, seed=seed + 11)

    head_pts = superellipse_pts(h_cx, h_cy, h_rx, h_ry, power=2.35, count=40)
    hm = poly_mask(head_pts)
    img.alpha_composite(crayon_fill(hm, FUR_CREAM, seed=seed + 12, grain=0.04))
    draw_head_cap_and_stripes(img, hm, h_cx, h_cy, h_rx, h_ry, seed=seed + 14)
    smooth_pencil_line(img, head_pts, width=8.4, closed=True, wobble=0.3, seed=seed + 16)

    # Peaceful sleeping closed eyes + blush + tiny whiskers
    draw_face(img, h_cx, h_cy + 16, expr="sleep", eye_dx=50, seed=seed + 22)
    draw_whiskers(img, h_cx, h_cy + 24, spread=h_rx - 2, seed=seed + 30)

    # 4) Soft tucked horizontal front paws peeking cleanly under chin!
    draw_tucked_paw_arc(img, h_cx - 52, base_y - 18, rx=30, ry=19, seed=seed + 40)
    draw_tucked_paw_arc(img, h_cx + 48, base_y - 18, rx=30, ry=19, seed=seed + 41)
    return img


def render_roll_play(seed: int = 1) -> Image.Image:
    """Genuine adorable rolled-on-back dumpling kitten — BOTH ears & 4 stubby paws waving in air!"""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    base_y = BASELINE_Y * SCALE - 8
    cx = W * 0.5

    # Tail curling playfully on the right
    draw_tail(img, [(cx + 122, base_y - 68), (cx + 186, base_y - 84), (cx + 206, base_y - 148)], width=38, seed=seed + 2)

    # Round belly-up body oval resting on ground
    b_cx, b_cy, b_rx, b_ry = cx + 28, base_y - 88, 126, 86
    body_pts = superellipse_pts(b_cx, b_cy, b_rx, b_ry, power=2.2, count=36)
    bm = poly_mask(body_pts)
    bf = crayon_fill(bm, FUR_CREAM, seed=seed + 1, grain=0.04)
    patch = Image.new("L", (W, H), 0)
    ImageDraw.Draw(patch).ellipse([b_cx + 46, b_cy - 54, b_cx + 170, b_cy + 94], fill=215)
    bf.alpha_composite(clip_to(crayon_fill(patch, PEACH_CAP, seed=seed + 4, grain=0.08), bm))
    img.alpha_composite(bf)
    smooth_pencil_line(img, body_pts, width=8.2, closed=True, wobble=0.3, seed=seed + 6)

    # 4 cute plump stubby dumpling paws waving playfully upward!
    draw_integrated_arm(img, b_cx - 32, b_cy - 40, b_cx - 48, b_cy - 78, radius=21, seed=seed + 10)
    draw_integrated_arm(img, b_cx + 18, b_cy - 48, b_cx + 14, b_cy - 86, radius=21, seed=seed + 11)
    draw_integrated_arm(img, b_cx + 72, b_cy - 40, b_cx + 96, b_cy - 76, radius=21, seed=seed + 12)
    draw_integrated_arm(img, b_cx + 98, b_cy - 10, b_cx + 132, b_cy - 34, radius=21, seed=seed + 13)

    # Happy tilted head resting on left side with BOTH stubby ears!
    h_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    h_cx, h_cy, h_rx, h_ry = cx - 84, base_y - 134, 132, 102
    draw_ear(h_layer, h_cx - h_rx * 0.56, h_cy - h_ry * 0.78, w=76, h=74, angle_deg=-24, color=PEACH_CAP, seed=seed + 20)
    draw_ear(h_layer, h_cx + h_rx * 0.56, h_cy - h_ry * 0.78, w=76, h=74, angle_deg=24, color=PEACH_CAP, seed=seed + 21)
    head_pts = superellipse_pts(h_cx, h_cy, h_rx, h_ry, power=2.35, count=40)
    hm = poly_mask(head_pts)
    h_layer.alpha_composite(crayon_fill(hm, FUR_CREAM, seed=seed + 22, grain=0.04))
    draw_head_cap_and_stripes(h_layer, hm, h_cx, h_cy, h_rx, h_ry, seed=seed + 24)
    smooth_pencil_line(h_layer, head_pts, width=8.4, closed=True, wobble=0.3, seed=seed + 26)
    draw_face(h_layer, h_cx, h_cy + 14, expr="laugh", eye_dx=48, seed=seed + 30)
    draw_whiskers(h_layer, h_cx, h_cy + 22, spread=h_rx - 2, seed=seed + 34)
    h_layer = h_layer.rotate(22, resample=Image.Resampling.BICUBIC, center=(h_cx, h_cy))
    img.alpha_composite(h_layer)
    return img


def render_peek_edge(seed: int = 1) -> Image.Image:
    """Clean kitten peeking out from the left edge (x=0) with clinging stubby paw."""
    base = render_front_cat(expr="neutral", paw_mode="rest", seed=seed)
    shifted = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shifted.alpha_composite(base, (-int(W * 0.24), 0))
    ImageDraw.Draw(shifted, "RGBA").rectangle([0, 0, 18, H], fill=(0, 0, 0, 0))
    smooth_pencil_line(shifted, [(18, 128), (18, BASELINE_Y * SCALE - 4)], width=8.0, wobble=0.25, seed=seed + 99)
    draw_tucked_paw_arc(shifted, 40, BASELINE_Y * SCALE - 128, rx=28, ry=22, seed=seed + 101)
    return shifted


def build_contact_sheet(sprites: dict[str, Image.Image], out_path: Path) -> None:
    cols, rows = 4, (len(sprites) + 3) // 4
    cell = 200
    sheet = Image.new("RGBA", (cols * cell, rows * cell), PAPER_BG)
    draw = ImageDraw.Draw(sheet)

    for idx, (name, sp) in enumerate(sprites.items()):
        ox, oy = (idx % cols) * cell, (idx // cols) * cell
        sq = 20
        for cy in range(0, cell, sq):
            for cx in range(0, cell, sq):
                c = (242, 236, 224, 255) if ((cx // sq) + (cy // sq)) % 2 == 0 else (255, 250, 242, 255)
                draw.rectangle([ox + cx, oy + cy, ox + cx + sq, oy + cy + sq], fill=c)
        thumb = sp.resize((cell - 16, cell - 24), Image.Resampling.LANCZOS)
        sheet.alpha_composite(thumb, (ox + 8, oy + 4))
        by = oy + 4 + int((BASELINE_Y / SIZE) * (cell - 24))
        draw.line([(ox + 12, by), (ox + cell - 12, by)], fill=(230, 140, 120, 140), width=1)
        draw.rectangle([ox, oy, ox + cell - 1, oy + cell - 1], outline=(134, 102, 86, 120), width=1)
        draw.text((ox + 10, oy + cell - 18), name, fill=(88, 64, 52, 255))

    sheet.convert("RGB").save(out_path, quality=92)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ICONS_DIR.mkdir(parents=True, exist_ok=True)

    renderers = {
        "idle_open": lambda: render_front_cat(expr="neutral", paw_mode="rest", seed=10),
        "idle_blink": lambda: render_front_cat(expr="blink", paw_mode="rest", seed=11),
        "bongo_left": lambda: render_front_cat(expr="neutral", paw_mode="left_up", squash_x=1.02, squash_y=0.98, seed=12),
        "bongo_right": lambda: render_front_cat(expr="neutral", paw_mode="right_up", squash_x=1.02, squash_y=0.98, seed=13),
        "bongo_both": lambda: render_front_cat(expr="laugh", paw_mode="both_up", squash_x=1.04, squash_y=0.97, seed=14),
        "walk_1": lambda: render_walk_cat(0, seed=20),
        "walk_2": lambda: render_walk_cat(1, seed=21),
        "peek_edge": lambda: render_peek_edge(seed=25),
        "laugh_happy": lambda: render_front_cat(expr="laugh", paw_mode="cheer", squash_x=1.02, squash_y=0.99, seed=30),
        "shy_blush": lambda: render_front_cat(expr="shy", paw_mode="shy_tuck", tilt_deg=-4, seed=31),
        "angry_pout": lambda: render_front_cat(expr="angry", paw_mode="rest", tail_up=True, seed=32),
        "surprised": lambda: render_front_cat(expr="surprised", paw_mode="cheer", squash_x=0.97, squash_y=1.03, seed=33),
        "sleep_loaf": lambda: render_sleep_loaf(seed=40),
        "hold_heart": lambda: render_front_cat(expr="heart", paw_mode="heart_hug", prop="heart_float", seed=41),
        "roll_play": lambda: render_roll_play(seed=42),
        "confused_tilt": lambda: render_front_cat(expr="confused", paw_mode="chin_think", tilt_deg=10, seed=43),
    }

    sprites: dict[str, Image.Image] = {}
    for name in ALL_POSES:
        sp = renderers[name]().resize((SIZE, SIZE), Image.Resampling.LANCZOS)
        sp.save(OUT_DIR / f"{name}.png", optimize=True)
        sprites[name] = sp

    (OUT_DIR / "sprites.json").write_text(
        json.dumps({"spriteSize": SIZE, "baselineY": BASELINE_Y, "frames": ALL_POSES}, indent=2),
        encoding="utf-8",
    )
    build_contact_sheet(sprites, CONTACT_PATH)

    # Auto-center idle_open in PWA icons
    base = sprites["idle_open"]
    bbox = base.getchannel("A").point(lambda v: 255 if v > 32 else 0).getbbox()
    cropped = base.crop(bbox) if bbox else base
    cw, ch = cropped.size
    for fname, sz in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
        bg = Image.new("RGBA", (sz, sz), PAPER_BG)
        fit = int(sz * 0.78)
        scale = min(fit / cw, fit / ch)
        nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
        thumb = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        bg.alpha_composite(thumb, ((sz - nw) // 2, (sz - nh) // 2))
        bg.convert("RGB").save(ICONS_DIR / fname, optimize=True)

    print("v3 complete: 16 continuous-line layered sprites, contact sheet & icons saved.")


if __name__ == "__main__":
    main()
