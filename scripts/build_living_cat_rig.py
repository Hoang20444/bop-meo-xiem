"""Build a 100% authentic 2D articulated puppet rig + props from the reference sheet.

Cuts real hand-drawn pieces directly from `media_1798626519590_51a903bd.jpg`
(ZERO procedural head/body redraws):
  - rig/tail.png             Striped tail overlapping right hip for gap-free wagging
  - rig/body_base.png        Lower body + feet with tail removed and tucked paws smoothly inpainted
  - rig/paw_left.png         Real left U-shaped paw with feathered shoulder joint
  - rig/paw_right.png        Real right U-shaped paw with feathered shoulder joint
  - rig/head_base.png        Real round mochi head with eyes & mouth seamlessly inpainted
  - rig/face_*.png (x10)     Real-artist expression overlays (aligned to head_base)
  - rig/prop_heart.png       Separated pastel pink heart (from cell 4,3)
  - rig/prop_flower_pot.png  100% standalone terracotta pot with 3 white daisies (Row 2)
  - rig/prop_watering_can.png Separated pastel-blue watering can (Row 2 Col 1)
  - rig/rig.json             Exact pivot coordinates for CanvasBongoCat 60fps renderer
  - scripts/rig_contact_sheet.png Visual QA sheet (parts + 10 faces + 6 live pose previews)
"""

from __future__ import annotations

import json
import math
import sys
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
import extract_reference_sprites as ex

ROOT = SCRIPT_DIR.parent
RIG_DIR = ROOT / "public" / "assets" / "cat" / "rig"
CONTACT_PATH = SCRIPT_DIR / "rig_contact_sheet.png"

CANVAS = ex.CANVAS_SIZE  # 320
BASELINE_Y = ex.BASELINE_Y  # 294

# Measured pivots on normalized 320x320 idle_open.png
HEAD_PIVOT = (148, 196)
TAIL_PIVOT = (220, 248)
LEFT_PAW_PIVOT = (98, 224)
RIGHT_PAW_PIVOT = (198, 224)

# Measured eye & mouth anchors on normalized 320x320 idle_open.png
IDLE_L_EYE = (118, 161)
IDLE_R_EYE = (174, 161)
IDLE_MOUTH = (144, 170)


def inpaint_region(img: Image.Image, mask_set: set[tuple[int, int]], max_iters: int = 24) -> None:
    """In-place iterative boundary-inward neighbor fill + soft blend over masked pixels."""
    px = img.load()
    w, h = img.size
    remaining = set(mask_set)
    for _ in range(max_iters):
        if not remaining:
            break
        updates: dict[tuple[int, int], tuple[int, int, int, int]] = {}
        for x, y in remaining:
            rs = gs = bs = 0
            cnt = 0
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                nx, ny = x + dx, y + dy
                if (nx, ny) not in remaining and 0 <= nx < w and 0 <= ny < h:
                    nr, ng, nb, na = px[nx, ny]
                    if na > 180:
                        rs += nr
                        gs += ng
                        bs += nb
                        cnt += 1
            if cnt > 0:
                updates[(x, y)] = (rs // cnt, gs // cnt, bs // cnt, 255)
        if not updates:
            break
        for (x, y), col in updates.items():
            px[x, y] = col
            remaining.remove((x, y))

    # Gentle RGB smoothing strictly inside the filled mask so seams vanish completely
    if mask_set:
        blurred = img.convert("RGB").filter(ImageFilter.GaussianBlur(radius=1.4))
        b_px = blurred.load()
        for x, y in mask_set:
            if 0 <= x < w and 0 <= y < h and px[x, y][3] > 200:
                br, bg, bb = b_px[x, y]
                px[x, y] = (br, bg, bb, px[x, y][3])


def cut_idle_parts(idle_canvas: Image.Image) -> dict[str, Image.Image]:
    """Slice canonical normalized 320x320 idle_open into articulated rig layers."""
    w, h = idle_canvas.size
    src_px = idle_canvas.load()

    # 1. TAIL (x >= 214, y = 194..272) — slight overlap behind body hip so wagging has zero gap
    tail = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    t_px = tail.load()
    for y in range(192, 276):
        for x in range(212, 290):
            r, g, b, a = src_px[x, y]
            if a > 0:
                # Keep tail strictly (exclude upper-right body corner above y=236 for x<226)
                if x < 224 and y < 236:
                    continue
                if x < 218 and y > 260:
                    continue
                t_px[x, y] = (r, g, b, a)
    # Feather root edge slightly so it tucks gracefully under hip
    for y in range(236, 268):
        for x in range(212, 219):
            r, g, b, a = t_px[x, y]
            if a > 0:
                t_px[x, y] = (r, g, b, int(a * (x - 211) / 8.0))

    # 2. PAW LEFT & PAW RIGHT (real U-shaped paws cut from idle_open)
    def extract_paw(x0: int, y0: int, x1: int, y1: int, side: str) -> Image.Image:
        paw = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        p_px = paw.load()
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                r, g, b, a = src_px[x, y]
                if a == 0:
                    continue
                # Include rounded U-shaped paw pad & outer contour
                if side == "left":
                    # Avoid cutting the main outer arm edge above shoulder y=224
                    cx_d = (x - 102) / 22.0
                    cy_d = (y - 237) / 18.0
                    # Keep lower curve cleanly + fade gently at top shoulder attachment
                    if cx_d * cx_d + cy_d * cy_d <= 1.25 and y >= 220:
                        fa = 1.0 if y >= 226 else (y - 219) / 7.0
                        # Keep dark brown outline crisp along bottom/side
                        p_px[x, y] = (r, g, b, int(a * min(1.0, max(0.0, fa))))
                else:
                    cx_d = (x - 196) / 21.0
                    cy_d = (y - 241) / 18.0
                    if cx_d * cx_d + cy_d * cy_d <= 1.28 and y >= 222:
                        fa = 1.0 if y >= 228 else (y - 221) / 7.0
                        p_px[x, y] = (r, g, b, int(a * min(1.0, max(0.0, fa))))
        return paw

    paw_left = extract_paw(81, 219, 124, 258, "left")
    paw_right = extract_paw(173, 221, 218, 260, "right")

    # 3. BODY BASE (y = 188..298, minus tail beyond hip and minus tucked paw dark lines)
    body = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    b_px = body.load()
    for y in range(186, h):
        for x in range(w):
            r, g, b, a = src_px[x, y]
            if a == 0:
                continue
            # Remove detached tail right of hip curve
            if x >= 228 and y <= 264:
                continue
            if x >= 223 and y <= 246:
                continue
            b_px[x, y] = (r, g, b, a)

    # Smoothly erase dark U-shaped paw outlines from body_base so raising paws reveals clean fur!
    paw_erase: set[tuple[int, int]] = set()
    # Left paw outline sits inside x=86..121, y=232..256
    for y in range(232, 258):
        for x in range(86, 121):
            r, g, b, a = b_px[x, y]
            if a > 180 and (r + g + b) < 630:
                paw_erase.add((x, y))
    # Right paw outline sits inside x=174..214, y=233..260
    for y in range(233, 260):
        for x in range(174, 214):
            r, g, b, a = b_px[x, y]
            if a > 180 and (r + g + b) < 630:
                paw_erase.add((x, y))
    inpaint_region(body, paw_erase, max_iters=18)

    # Softly round top neck overlap edge of body_base so it hides seamlessly under head_base
    for y in range(186, 196):
        alpha_f = (y - 185) / 11.0
        for x in range(w):
            r, g, b, a = b_px[x, y]
            if a > 0:
                b_px[x, y] = (r, g, b, int(a * alpha_f))

    # 4. HEAD BASE (y <= 207, overlapping neck generously behind/over body_base)
    head = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    h_px = head.load()
    for y in range(0, 209):
        for x in range(w):
            r, g, b, a = src_px[x, y]
            if a == 0:
                continue
            # Exclude tail tip peeking up at bottom-right (x >= 232, y >= 190)
            if x >= 232 and y >= 190:
                continue
            # Slight soft fade along bottom neck edge (y=199..208) so head rotates seamlessly
            if y >= 200:
                fa = max(0.0, 1.0 - (y - 199) / 9.5)
                h_px[x, y] = (r, g, b, int(a * fa))
            else:
                h_px[x, y] = (r, g, b, a)

    # Seamlessly inpaint ONLY the two dot eyes + tiny 'w' mouth on head_base
    face_erase: set[tuple[int, int]] = set()
    # Left dot eye (112..124, 156..168) + soft AA border
    for y in range(152, 172):
        for x in range(109, 128):
            r, g, b, a = h_px[x, y]
            if a > 180 and (r + g + b) < 625:
                face_erase.add((x, y))
    # Right dot eye (167..182, 154..168) + soft AA border
    for y in range(150, 172):
        for x in range(163, 186):
            r, g, b, a = h_px[x, y]
            if a > 180 and (r + g + b) < 625:
                face_erase.add((x, y))
    # Mouth 'w' (137..151, 168..173) + tiny pink nose dot right above it
    for y in range(163, 177):
        for x in range(134, 155):
            r, g, b, a = h_px[x, y]
            if a > 180 and (r + g + b) < 650:
                face_erase.add((x, y))
    inpaint_region(head, face_erase, max_iters=22)

    return {
        "tail": tail,
        "body_base": body,
        "paw_left": paw_left,
        "paw_right": paw_right,
        "head_base": head,
    }


def extract_stroke_overlay(
    src_rgb: Image.Image,
    feature_boxes: list[tuple[int, int, int, int]],
    src_center: tuple[int, int],
    scale: float,
    dst_center: tuple[int, int],
    keep_pink_mouth: bool = False,
) -> Image.Image:
    """Extract real ink strokes (eyes, mouth, tiny pink tongue) onto transparent 320x320."""
    w, h = src_rgb.size
    s_px = src_rgb.load()
    # Collect dark/mouth ink pixels strictly inside feature_boxes
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    l_px = layer.load()

    for x0, y0, x1, y1 in feature_boxes:
        for y in range(max(0, y0), min(h, y1 + 1)):
            for x in range(max(0, x0), min(w, x1 + 1)):
                r, g, b = s_px[x, y]
                lum = (r + g + b) / 3.0
                # Pure-white face fur is lum ~252; dark brown pencil strokes are lum ~70..215
                keep = False
                alpha = 0
                if lum < 218:
                    alpha = max(0, min(255, int((228.0 - lum) * 3.4)))
                    keep = True
                elif keep_pink_mouth and r > 220 and g < 205 and b < 190:
                    # Pastel pink open laughing mouth interior
                    alpha = 245
                    keep = True
                if keep and alpha > 12:
                    l_px[x, y] = (r, g, b, alpha)

    # Crop tight around drawn pixels & scale cleanly onto 320x320 aligned to dst_center
    bbox = layer.split()[3].getbbox()
    if bbox is None:
        return Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))

    crop = layer.crop(bbox)
    # Center relative to src_center
    rel_x0 = (bbox[0] - src_center[0]) * scale
    rel_y0 = (bbox[1] - src_center[1]) * scale
    nw = max(1, round(crop.width * scale))
    nh = max(1, round(crop.height * scale))

    cr, cg, cb, ca = crop.split()
    rgb_rs = Image.merge("RGB", (cr, cg, cb)).resize((nw, nh), Image.Resampling.LANCZOS)
    a_rs = ca.resize((nw, nh), Image.Resampling.LANCZOS)
    scaled = Image.merge("RGBA", (*rgb_rs.split(), a_rs))

    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    px = int(dst_center[0] + rel_x0)
    py = int(dst_center[1] + rel_y0)
    canvas.alpha_composite(scaled, (px, py))
    return canvas


def build_all_faces(sheet: Image.Image, idle_canvas: Image.Image) -> dict[str, Image.Image]:
    """Build 10 authentic real-artist facial expression overlays aligned to head_base."""
    faces: dict[str, Image.Image] = {}
    i_px = idle_canvas.load()

    # 1. face_neutral — exact pixel-for-pixel eyes & 'w' mouth from normalized idle_open
    neutral = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    n_px = neutral.load()
    for x0, y0, x1, y1 in ((108, 152, 128, 172), (163, 150, 186, 172), (134, 162, 155, 176)):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                r, g, b, a = i_px[x, y]
                lum = (r + g + b) / 3.0
                if a > 180 and lum < 224:
                    alpha = max(0, min(255, int((232.0 - lum) * 3.8)))
                    n_px[x, y] = (r, g, b, alpha)
    faces["face_neutral"] = neutral

    # 2. face_half_blink — exact dot eyes vertically squashed to 45% height + mouth
    half = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    # Mouth stays identical
    for y in range(162, 177):
        for x in range(134, 156):
            val = n_px[x, y]
            if val[3] > 0:
                half.putpixel((x, y), val)
    # Squash each eye patch vertically around its center (y=161)
    for x0, y0, x1, y1 in ((108, 152, 128, 171), (163, 150, 186, 171)):
        eye = neutral.crop((x0, y0, x1, y1))
        ew, eh = eye.size
        nh = max(4, int(eh * 0.44))
        er, eg, eb, ea = eye.split()
        e_rgb = Image.merge("RGB", (er, eg, eb)).resize((ew, nh), Image.Resampling.LANCZOS)
        e_a = ea.resize((ew, nh), Image.Resampling.LANCZOS)
        e_sq = Image.merge("RGBA", (*e_rgb.split(), e_a))
        cy = (y0 + y1) // 2 + 1
        half.alpha_composite(e_sq, (x0, cy - nh // 2))
    faces["face_half_blink"] = half

    # Helper to copy mouth from neutral onto another expression if desired
    mouth_only = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    for y in range(162, 177):
        for x in range(134, 156):
            val = n_px[x, y]
            if val[3] > 0:
                mouth_only.putpixel((x, y), val)

    # 3. face_blink — real closed '- -' eyes from cell (4,1) + neutral 'w' mouth
    c41 = sheet.crop(ex.cell_box(4, 1))
    blink = extract_stroke_overlay(
        c41,
        feature_boxes=[(120, 86, 132, 93), (155, 84, 166, 91)],
        src_center=(143, 89),
        scale=1.58,
        dst_center=(146, 161),
    )
    blink.alpha_composite(mouth_only)
    faces["face_blink"] = blink

    # 4. face_happy_squint — real '> <' eyes + happy 'w' mouth from cell (4,0)
    c40 = sheet.crop(ex.cell_box(4, 0))
    faces["face_happy_squint"] = extract_stroke_overlay(
        c40,
        feature_boxes=[(137, 83, 147, 91), (171, 83, 182, 94), (149, 91, 169, 98)],
        src_center=(159, 88),
        scale=1.60,
        dst_center=(146, 161),
    )

    # 5. face_laugh_open — real happy eyes + open laughing mouth from cell (1,1)
    c11 = sheet.crop(ex.cell_box(1, 1))
    faces["face_laugh_open"] = extract_stroke_overlay(
        c11,
        feature_boxes=[(110, 90, 123, 99), (150, 96, 164, 105), (124, 97, 146, 120)],
        src_center=(136, 98),
        scale=1.36,
        dst_center=(146, 162),
        keep_pink_mouth=True,
    )

    # 6. face_surprised — real dot eyes + round open 'o' mouth from cell (3,0)
    c30 = sheet.crop(ex.cell_box(3, 0))
    faces["face_surprised"] = extract_stroke_overlay(
        c30,
        feature_boxes=[(127, 82, 141, 95), (163, 82, 173, 95), (148, 90, 157, 106)],
        src_center=(151, 90),
        scale=1.55,
        dst_center=(146, 162),
        keep_pink_mouth=True,
    )

    # 7. face_wink — real wink eye + cute 'o' chirp mouth from cell (0,0)
    c00 = sheet.crop(ex.cell_box(0, 0))
    faces["face_wink"] = extract_stroke_overlay(
        c00,
        feature_boxes=[(138, 96, 153, 105), (179, 92, 190, 104), (160, 103, 173, 123)],
        src_center=(165, 101),
        scale=1.38,
        dst_center=(146, 161),
        keep_pink_mouth=True,
    )

    # 8. face_sleepy — real soft droopy '- -' eyes + tiny mouth from cell (0,3)
    c03 = sheet.crop(ex.cell_box(0, 3))
    faces["face_sleepy"] = extract_stroke_overlay(
        c03,
        feature_boxes=[(115, 83, 129, 92), (156, 83, 168, 92), (135, 89, 149, 96)],
        src_center=(142, 89),
        scale=1.42,
        dst_center=(146, 161),
    )

    # 9. face_grumpy — real clenched '> <' + grumbling mouth from cell (3,1)
    c31 = sheet.crop(ex.cell_box(3, 1))
    faces["face_grumpy"] = extract_stroke_overlay(
        c31,
        feature_boxes=[(131, 80, 143, 91), (162, 84, 176, 97), (141, 91, 159, 107)],
        src_center=(152, 89),
        scale=1.55,
        dst_center=(146, 162),
        keep_pink_mouth=True,
    )

    # 10. face_shy — real shy closed '- -' eyes + tiny w mouth from cell (4,1) + cute blush ticks
    shy = extract_stroke_overlay(
        c41,
        feature_boxes=[(120, 86, 132, 93), (155, 84, 166, 91), (137, 90, 151, 97)],
        src_center=(143, 90),
        scale=1.56,
        dst_center=(146, 162),
    )
    # Add two subtle rosy blush strokes on each cheek (exact sampled pink-rose pencil tone)
    sd = ImageDraw.Draw(shy)
    rose = (239, 152, 146, 175)
    for bx in (96, 104, 186, 194):
        sd.line([(bx + 2, 168), (bx - 2, 176)], fill=rose, width=3)
    faces["face_shy"] = shy

    # Helper: 2x-supersampled hand-drawn crayon sweat drop + soft pencil grain
    ink_brown = (123, 99, 88, 255)
    ink_brown_soft = (123, 99, 88, 240)

    def draw_sweat_drop_2x(draw: ImageDraw.ImageDraw, cx: float, cy: float, sc: float = 1.0) -> None:
        # Rounded teardrop silhouette tilted slightly outward
        pts = []
        steps = 28
        for i in range(steps):
            t = (i / steps) * math.pi * 2
            sx = math.sin(t) * (1.0 - 0.55 * math.cos(t)) * 13.0 * sc
            sy = -math.cos(t) * 18.0 * sc
            # Gentle outward tilt (~14 deg)
            ang = 0.24
            rx = sx * math.cos(ang) - sy * math.sin(ang)
            ry = sx * math.sin(ang) + sy * math.cos(ang)
            pts.append((cx + rx, cy + ry))
        draw.polygon(pts, fill=(149, 217, 238, 235), outline=ink_brown)
        # Soft rounded brown outline stroke around teardrop
        draw.line(pts + [pts[0]], fill=ink_brown, width=max(3, round(4.5 * sc)), joint="curve")
        # Tiny glossy white dot highlight inside drop
        hx = cx - 4.0 * sc
        hy = cy + 3.0 * sc
        hr = 3.2 * sc
        draw.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(255, 255, 255, 225))

    def draw_rounded_line_2x(
        draw: ImageDraw.ImageDraw,
        pts: list[tuple[float, float]],
        fill: tuple[int, int, int, int],
        width: int,
    ) -> None:
        if len(pts) >= 2:
            draw.line(pts, fill=fill, width=width, joint="curve")
        r = width * 0.45
        for px, py in (pts[0], pts[-1]):
            draw.ellipse([px - r, py - r, px + r, py + r], fill=fill)

    def downsample_2x_soft(hi: Image.Image, blur_radius: float = 0.4) -> Image.Image:
        lo = hi.resize((CANVAS, CANVAS), Image.Resampling.LANCZOS)
        if blur_radius > 0:
            r, g, b, a = lo.split()
            rgb_soft = Image.merge("RGB", (r, g, b)).filter(ImageFilter.GaussianBlur(radius=blur_radius))
            lo = Image.merge("RGBA", (*rgb_soft.split(), a.filter(ImageFilter.GaussianBlur(radius=blur_radius * 0.5))))
        return lo

    # 11. face_pickup — lifted up & dangling (surprised face + worried brows + blue sweat drop)
    pickup = faces["face_surprised"].copy()
    p_hi = Image.new("RGBA", (CANVAS * 2, CANVAS * 2), (0, 0, 0, 0))
    pd = ImageDraw.Draw(p_hi)
    # Worried tilted eyebrows right above dot eyes
    draw_rounded_line_2x(pd, [(111 * 2, 146 * 2), (123 * 2, 143 * 2)], ink_brown_soft, 6)
    draw_rounded_line_2x(pd, [(169 * 2, 143 * 2), (181 * 2, 146 * 2)], ink_brown_soft, 6)
    # Soft pastel-blue sweat drop at upper-right temple
    draw_sweat_drop_2x(pd, 200 * 2, 126 * 2, sc=1.0)
    pickup.alpha_composite(downsample_2x_soft(p_hi, blur_radius=0.45))
    faces["face_pickup"] = pickup

    # 12. face_falling — clenched '> <' eyes + open shouting mouth + blush + sweat drop
    falling = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    f_px = falling.load()
    sq_px = faces["face_happy_squint"].load()
    for y in range(148, 172):
        for x in range(96, 198):
            if 133 <= x <= 159 and 160 <= y <= 176:
                continue
            val = sq_px[x, y]
            if val[3] > 0:
                f_px[x, y] = val
    # Copy open shouting pink mouth cleanly from face_laugh_open
    lo_px = faces["face_laugh_open"].load()
    for y in range(162, 193):
        for x in range(130, 165):
            val = lo_px[x, y]
            if val[3] > 0:
                f_px[x, y] = val
    # Add rosy cheek blush strokes + smaller sweat drop at (202, 130)
    fd = ImageDraw.Draw(falling)
    for bx in (96, 104, 186, 194):
        fd.line([(bx + 2, 168), (bx - 2, 176)], fill=rose, width=3)
    f_hi = Image.new("RGBA", (CANVAS * 2, CANVAS * 2), (0, 0, 0, 0))
    fhd = ImageDraw.Draw(f_hi)
    draw_sweat_drop_2x(fhd, 202 * 2, 130 * 2, sc=0.86)
    falling.alpha_composite(downsample_2x_soft(f_hi, blur_radius=0.45))
    faces["face_falling"] = falling

    # 13. face_dizzy — cozy hand-drawn spiral eyes '@  @' + wavy '~' mouth + blush
    d_hi = Image.new("RGBA", (CANVAS * 2, CANVAS * 2), (0, 0, 0, 0))
    dd = ImageDraw.Draw(d_hi)
    for ec_x, ec_y in ((IDLE_L_EYE[0] * 2, IDLE_L_EYE[1] * 2), (IDLE_R_EYE[0] * 2, IDLE_R_EYE[1] * 2)):
        sp_pts: list[tuple[float, float]] = []
        total_theta = 4.2 * math.pi
        steps = 80
        for i in range(steps + 1):
            theta = (i / steps) * total_theta
            rad = (theta / total_theta) * 21.5
            sp_pts.append((ec_x + math.cos(theta) * rad, ec_y + math.sin(theta) * rad))
        draw_rounded_line_2x(dd, sp_pts, ink_brown, 5)
    # Cute wavy '~' mouth centered at (146*2, 172*2)
    wave_pts: list[tuple[float, float]] = []
    for i in range(36):
        u = i / 35.0
        wx = (146 - 11 + u * 22) * 2
        wy = (172 + math.sin(u * math.pi * 2.5 - 0.3) * 3.0) * 2
        wave_pts.append((wx, wy))
    draw_rounded_line_2x(dd, wave_pts, ink_brown, 5)
    # Rosy blush strokes on both cheeks
    rose_dizzy = (239, 152, 146, 180)
    for bx in (96, 104, 186, 194):
        draw_rounded_line_2x(dd, [((bx + 2) * 2, 168 * 2), ((bx - 2) * 2, 176 * 2)], rose_dizzy, 5)
    faces["face_dizzy"] = downsample_2x_soft(d_hi, blur_radius=0.4)

    # 14. face_land_squish — soft closed '- -' & 'w' nudged +1px + rosy cheek clouds
    land = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    clouds = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    cd = ImageDraw.Draw(clouds)
    cloud_pink = (248, 166, 158, 110)
    cd.ellipse([100 - 15, 172 - 9, 100 + 15, 172 + 9], fill=cloud_pink)
    cd.ellipse([192 - 15, 172 - 9, 192 + 15, 172 + 9], fill=cloud_pink)
    clouds = clouds.filter(ImageFilter.GaussianBlur(radius=3.5))
    land.alpha_composite(clouds)
    land.alpha_composite(faces["face_shy"], (0, 1))
    faces["face_land_squish"] = land

    return faces


def extract_props(sheet: Image.Image) -> dict[str, Image.Image]:
    """Extract 3 separated interactive props cleanly onto 160x160 transparent canvases."""
    props: dict[str, Image.Image] = {}

    def center_prop(rgba: Image.Image, target: int = 128) -> Image.Image:
        alpha = rgba.split()[3]
        bbox = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
        if not bbox:
            return Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        crop = rgba.crop(bbox)
        sc = min(target / crop.width, target / crop.height)
        nw = max(1, round(crop.width * sc))
        nh = max(1, round(crop.height * sc))
        cr, cg, cb, ca = crop.split()
        rgb_rs = Image.merge("RGB", (cr, cg, cb)).resize((nw, nh), Image.Resampling.LANCZOS)
        a_rs = ca.resize((nw, nh), Image.Resampling.LANCZOS)
        rgb_rs = rgb_rs.filter(ImageFilter.UnsharpMask(radius=0.7, percent=28, threshold=4))
        scaled = Image.merge("RGBA", (*rgb_rs.split(), a_rs))
        canvas = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        canvas.paste(scaled, ((160 - nw) // 2, (160 - nh) // 2))
        return canvas

    def extract_seeded_prop(
        crop_rgb: Image.Image,
        seeds: list[tuple[int, int]],
        is_fill_fn,
        outline_expand: int = 4,
    ) -> Image.Image:
        """Flood-fill prop interior from known seeds, then grab ONLY its enclosing brown outline."""
        w, h = crop_rgb.size
        px = crop_rgb.load()
        interior = Image.new("L", (w, h), 0)
        ip = interior.load()
        q: deque[tuple[int, int]] = deque()
        for sx, sy in seeds:
            if 0 <= sx < w and 0 <= sy < h and ip[sx, sy] == 0:
                ip[sx, sy] = 255
                q.append((sx, sy))
        while q:
            x, y = q.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and ip[nx, ny] == 0:
                    if is_fill_fn(*px[nx, ny]):
                        ip[nx, ny] = 255
                        q.append((nx, ny))

        # Expand interior mask slightly to include the prop's exact dark brown pencil outline
        keep_mask = interior.filter(ImageFilter.MaxFilter(outline_expand * 2 + 1))
        kp = keep_mask.load()
        out = Image.new("RGBA", (w, h), (255, 252, 248, 0))
        op = out.load()
        for y in range(h):
            for x in range(w):
                if kp[x, y] == 0:
                    continue
                r, g, b = px[x, y]
                if ip[x, y] > 0:
                    op[x, y] = (r, g, b, 255)
                else:
                    # Strictly keep ONLY the prop's brown outline stroke + its warm inner AA pixels
                    if r < 185 and g < 165 and b < 150:
                        alpha = max(0, min(255, int((200.0 - r) * 3.8)))
                        op[x, y] = (r, g, b, alpha)
                    elif r < 236 and g < 224 and b < 216 and (r - g) < 34:
                        alpha = max(0, min(225, int((242.0 - r) * 4.5)))
                        op[x, y] = (r, g, b, alpha)
        return out

    # 1. STANDALONE DAISY FLOWER POT from Row 2 (x=202..345, y=404..605) — ZERO cat overlap!
    pot_crop = sheet.crop((202, 412, 345, 605))
    pot_rgba = ex.remove_bg_and_stray(pot_crop, keep_main_component=True, dilate_size=7, min_pocket_area=18)
    props["prop_flower_pot"] = center_prop(pot_rgba, target=142)

    # 2. PASTEL PINK HEART from left side of cell (4,3) — seed strictly inside heart pink fill!
    heart_crop = sheet.crop((754, 878, 822, 944))
    def is_heart_fill(r: int, g: int, b: int) -> bool:
        # Pastel pink fill (249,198,195) + soft white glossy highlight (255,250,250), NOT dark brown outline (r<180)
        return r >= 218 and ((r - g >= 22 and b >= 165) or (r >= 242 and g >= 232 and b >= 228))
    heart_rgba = extract_seeded_prop(heart_crop, seeds=[(32, 32), (24, 24), (40, 26)], is_fill_fn=is_heart_fill, outline_expand=4)
    props["prop_heart"] = center_prop(heart_rgba, target=126)

    # 3. PASTEL-BLUE WATERING CAN from Row 2 Col 1 — seed strictly inside pastel-blue metal!
    wc_crop = sheet.crop((348, 514, 476, 602))
    def is_can_fill(r: int, g: int, b: int) -> bool:
        # Pastel slate-blue fill (B >= R - 6 and G >= R - 4), excludes warm peach/white cat fur & dark outline
        return b >= r - 2 and g >= r - 4 and r < 228 and b > 145
    # Multiple seeds cover main body, spout, rim, and handle cleanly
    wc_rgba = extract_seeded_prop(
        wc_crop,
        seeds=[(76, 56), (72, 36), (34, 38), (18, 20), (118, 48)],
        is_fill_fn=is_can_fill,
        outline_expand=4,
    )
    props["prop_watering_can"] = center_prop(wc_rgba, target=138)

    return props


def rotate_around(img: Image.Image, pivot: tuple[int, int], angle_deg: float, dy: float = 0.0) -> Image.Image:
    """Rotate a 320x320 RGBA layer around a fixed pivot coordinate for preview rendering."""
    px, py = pivot
    # Translate pivot to canvas center, rotate, translate back
    pad = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    # Rotate around (px, py) using Pillow's center argument
    rot = img.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, center=(px, py))
    if dy != 0:
        pad.alpha_composite(rot, (0, int(round(dy))))
        return pad
    return rot


def compose_pose(
    parts: dict[str, Image.Image],
    face: Image.Image,
    head_deg: float = 0.0,
    tail_deg: float = 0.0,
    lpaw_deg: float = 0.0,
    lpaw_dy: float = 0.0,
    rpaw_deg: float = 0.0,
    rpaw_dy: float = 0.0,
    heart: Image.Image | None = None,
    sleep_squash: bool = False,
) -> Image.Image:
    out = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    out.alpha_composite(rotate_around(parts["tail"], TAIL_PIVOT, tail_deg))
    out.alpha_composite(parts["body_base"])
    if heart is not None:
        h_small = heart.resize((88, 88), Image.Resampling.LANCZOS)
        out.alpha_composite(h_small, (105, 198))
    head_grp = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    head_grp.alpha_composite(parts["head_base"])
    head_grp.alpha_composite(face)
    out.alpha_composite(rotate_around(head_grp, HEAD_PIVOT, head_deg))
    out.alpha_composite(rotate_around(parts["paw_left"], LEFT_PAW_PIVOT, lpaw_deg, lpaw_dy))
    out.alpha_composite(rotate_around(parts["paw_right"], RIGHT_PAW_PIVOT, rpaw_deg, rpaw_dy))
    if sleep_squash:
        nw, nh = int(CANVAS * 1.07), int(CANVAS * 0.88)
        sq = out.resize((nw, nh), Image.Resampling.LANCZOS)
        c = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        c.alpha_composite(sq, ((CANVAS - nw) // 2, BASELINE_Y - int(BASELINE_Y * 0.88)))
        return c
    return out


def make_contact_sheet(
    parts: dict[str, Image.Image],
    props: dict[str, Image.Image],
    faces: dict[str, Image.Image],
) -> None:
    items: list[tuple[str, Image.Image]] = []
    # Row 1: 5 rig parts + 3 props
    for k in ("tail", "body_base", "head_base", "paw_left", "paw_right"):
        items.append((f"part:{k}", parts[k]))
    for k in ("prop_heart", "prop_flower_pot", "prop_watering_can"):
        items.append((k, props[k]))
    # Row 2 & 3: All 10 face overlays assembled onto the real rig!
    for fk, fimg in faces.items():
        items.append((fk, compose_pose(parts, fimg)))
    # Row 4: 6 live articulation pose previews!
    items.append(("pose:idle", compose_pose(parts, faces["face_neutral"], tail_deg=4)))
    items.append(("pose:tilt_curious", compose_pose(parts, faces["face_wink"], head_deg=11, tail_deg=-10)))
    items.append(("pose:bongo_L", compose_pose(parts, faces["face_happy_squint"], head_deg=-5, lpaw_deg=-52, lpaw_dy=-14, tail_deg=14)))
    items.append(("pose:bongo_R", compose_pose(parts, faces["face_laugh_open"], head_deg=5, rpaw_deg=52, rpaw_dy=-14, tail_deg=-14)))
    items.append(("pose:hug_heart", compose_pose(parts, faces["face_shy"], head_deg=-4, lpaw_deg=-24, rpaw_deg=24, heart=props["prop_heart"], tail_deg=16)))
    items.append(("pose:sleep", compose_pose(parts, faces["face_sleepy"], head_deg=7, tail_deg=-8, sleep_squash=True)))
    items.append(("pose:pickup", compose_pose(parts, faces["face_pickup"], head_deg=-4, lpaw_deg=24, lpaw_dy=-10, rpaw_deg=-24, rpaw_dy=-10, tail_deg=18)))
    items.append(("pose:falling", compose_pose(parts, faces["face_falling"], head_deg=3, lpaw_deg=-48, lpaw_dy=-16, rpaw_deg=48, rpaw_dy=-16, tail_deg=-18)))
    items.append(("pose:dizzy", compose_pose(parts, faces["face_dizzy"], head_deg=9, lpaw_deg=14, rpaw_deg=-14, tail_deg=10)))
    items.append(("pose:land_squish", compose_pose(parts, faces["face_land_squish"], head_deg=-3, tail_deg=16, sleep_squash=True)))

    cols = 6
    rows = math.ceil(len(items) / cols)
    cw, ch = 196, 218
    sheet = Image.new("RGB", (cols * cw, rows * ch), (255, 252, 246))
    draw = ImageDraw.Draw(sheet)
    tile = 12
    for idx, (label, img) in enumerate(items):
        r, c = divmod(idx, cols)
        ox, oy = c * cw, r * ch
        for ty in range(0, 180, tile):
            for tx in range(0, cw - 16, tile):
                col = (248, 244, 236) if ((tx // tile + ty // tile) % 2 == 0) else (228, 222, 212)
                draw.rectangle([ox + 8 + tx, oy + 8 + ty, min(ox + cw - 8, ox + 8 + tx + tile), min(oy + 188, oy + 8 + ty + tile)], fill=col)
        thumb = img.resize((180, 180), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (ox + 8, oy + 8), thumb)
        by = oy + 8 + round((BASELINE_Y / CANVAS) * 180)
        if not label.startswith("prop_"):
            draw.line([(ox + 12, by), (ox + cw - 12, by)], fill=(214, 72, 68), width=1)
        draw.rectangle([ox + 8, oy + 8, ox + cw - 8, oy + 188], outline=(200, 184, 168), width=1)
        draw.text((ox + 10, oy + 194), label, fill=(92, 63, 50))
    sheet.save(CONTACT_PATH, "PNG")


def main() -> None:
    RIG_DIR.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(ex.REF_IMAGE).convert("RGB")
    print(f"Loaded reference sheet: {sheet.size}")

    # Clean canonical idle_open with tighter LCC dilation (dilate=5 strips floating hearts!)
    idle_raw = ex.remove_bg_and_stray(
        sheet.crop(ex.cell_box(3, 3)),
        keep_main_component=True,
        dilate_size=5,
        min_pocket_area=20,
    )
    idle_canvas = ex.normalize_to_canvas(idle_raw)

    parts = cut_idle_parts(idle_canvas)
    faces = build_all_faces(sheet, idle_canvas)
    props = extract_props(sheet)

    for name, img in parts.items():
        img.save(RIG_DIR / f"{name}.png", "PNG", optimize=True)
        print(f"  saved rig/{name}.png")
    for name, img in faces.items():
        img.save(RIG_DIR / f"{name}.png", "PNG", optimize=True)
        print(f"  saved rig/{name}.png")
    for name, img in props.items():
        img.save(RIG_DIR / f"{name}.png", "PNG", optimize=True)
        print(f"  saved rig/{name}.png")

    meta = {
        "canvasSize": CANVAS,
        "baselineY": BASELINE_Y,
        "pivots": {
            "head": list(HEAD_PIVOT),
            "tail": list(TAIL_PIVOT),
            "leftPaw": list(LEFT_PAW_PIVOT),
            "rightPaw": list(RIGHT_PAW_PIVOT),
        },
        "faces": list(faces.keys()),
        "props": list(props.keys()),
    }
    (RIG_DIR / "rig.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    make_contact_sheet(parts, props, faces)
    print(f"Done! Built {len(parts)} parts, {len(faces)} faces, {len(props)} props -> {RIG_DIR}")


if __name__ == "__main__":
    main()
