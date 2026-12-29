"""Pure bpy.data.images + numpy RGBA compositing, sheet packing, labels, and metrics."""

import os
import bpy
import numpy as np


# Crisp 5x7 bitmap font (uppercase A-Z, digits 0-9, '-', ':', '/', '.', ' ')
FONT_5X7 = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    "D": ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
    "J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
    "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
}


def load_rgba_topdown(path):
    """Load an image via Blender into a float32 (H, W, 4) top-down numpy array in sRGB."""
    img = bpy.data.images.load(path, check_existing=False)
    try:
        img.colorspace_settings.name = "sRGB"
        w, h = img.size[0], img.size[1]
        buf = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(buf)
        arr = buf.reshape((h, w, 4))[::-1].copy()
        return arr
    finally:
        bpy.data.images.remove(img)


def save_rgba_topdown(arr_topdown, out_path, scene, file_format="WEBP", quality=85, alpha_floor=0.004):
    """Save a float32 (H, W, 4) top-down sRGB array without double AgX tone-mapping."""
    clean = np.clip(arr_topdown, 0.0, 1.0).astype(np.float32, copy=True)
    # Clear hidden RGB inside transparent background pixels for crisp edges and smaller WebP.
    transparent = clean[:, :, 3] < alpha_floor
    clean[transparent, :3] = 0.0
    clean[transparent, 3] = 0.0

    h, w, _ = clean.shape
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    img = bpy.data.images.new("TempExportImg", width=w, height=h, alpha=True)
    prev_vt = scene.view_settings.view_transform
    prev_look = scene.view_settings.look
    prev_exp = scene.view_settings.exposure
    prev_gamma = scene.view_settings.gamma
    prev_fmt = scene.render.image_settings.file_format
    prev_mode = scene.render.image_settings.color_mode
    prev_qual = scene.render.image_settings.quality
    try:
        img.colorspace_settings.name = "sRGB"
        img.pixels.foreach_set(clean[::-1].ravel())
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.0
        scene.view_settings.gamma = 1.0
        scene.render.image_settings.file_format = file_format
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.quality = int(quality)
        img.save_render(out_path, scene=scene)
    finally:
        bpy.data.images.remove(img)
        scene.view_settings.view_transform = prev_vt
        scene.view_settings.look = prev_look
        scene.view_settings.exposure = prev_exp
        scene.view_settings.gamma = prev_gamma
        scene.render.image_settings.file_format = prev_fmt
        scene.render.image_settings.color_mode = prev_mode
        scene.render.image_settings.quality = prev_qual
    return os.path.getsize(out_path)


def save_poster_webp(arr_topdown, out_path, scene, initial_quality=88, target_max_bytes=95_000):
    """Save hero poster WebP, gently stepping quality down only if above target cap."""
    size = 0
    chosen_q = initial_quality
    if initial_quality > 88:
        candidates = []
        for q in (initial_quality, max(88, initial_quality - 3), 88, 84, 80, 76):
            if q not in candidates:
                candidates.append(q)
    else:
        candidates = (initial_quality, 84, 80, 76)
    for q in candidates:
        chosen_q = q
        size = save_rgba_topdown(arr_topdown, out_path, scene, file_format="WEBP", quality=q)
        if size <= target_max_bytes:
            return size, chosen_q
    return size, chosen_q


def pack_sprite_sheet(frame_arrays, out_path, scene, cols=6, rows=4, max_bytes=950_000, initial_quality=84):
    """Pack row-major RGBA frames into a single grid WebP, staying strictly under max_bytes."""
    assert len(frame_arrays) == cols * rows, f"Expected {cols * rows} frames, got {len(frame_arrays)}"
    cell_h, cell_w, _ = frame_arrays[0].shape
    sheet = np.zeros((rows * cell_h, cols * cell_w, 4), dtype=np.float32)
    for idx, frame in enumerate(frame_arrays):
        r = idx // cols
        c = idx % cols
        sheet[r * cell_h:(r + 1) * cell_h, c * cell_w:(c + 1) * cell_w, :] = frame

    size = 0
    chosen_q = initial_quality
    if initial_quality > 84:
        candidates = []
        for q in (initial_quality, initial_quality - 2, initial_quality - 4, 86, 84, 82, 80, 78, 74, 70, 66):
            if q <= initial_quality and q not in candidates:
                candidates.append(q)
    else:
        candidates = (84, 82, 80, 78, 74, 70, 66)
    for q in candidates:
        chosen_q = q
        size = save_rgba_topdown(sheet, out_path, scene, file_format="WEBP", quality=q)
        if size <= max_bytes:
            break
    return size, chosen_q, cols * cell_w, rows * cell_h


def measure_alpha_margins(arr_topdown, threshold=0.05):
    """Measure transparent padding percentages and border-touch pixel counts."""
    alpha = arr_topdown[:, :, 3]
    h, w = alpha.shape
    mask = alpha >= threshold
    border_touch = int(
        np.sum(mask[0, :]) + np.sum(mask[-1, :]) + np.sum(mask[:, 0]) + np.sum(mask[:, -1])
    )
    if not np.any(mask):
        return {
            "left_pct": 100.0,
            "right_pct": 100.0,
            "top_pct": 100.0,
            "bottom_pct": 100.0,
            "border_touch_px": 0,
            "coverage_pct": 0.0,
        }
    ys, xs = np.where(mask)
    return {
        "left_pct": round(100.0 * float(xs.min()) / w, 1),
        "right_pct": round(100.0 * float(w - 1 - xs.max()) / w, 1),
        "top_pct": round(100.0 * float(ys.min()) / h, 1),
        "bottom_pct": round(100.0 * float(h - 1 - ys.max()) / h, 1),
        "border_touch_px": border_touch,
        "coverage_pct": round(100.0 * float(np.mean(mask)), 1),
    }


def compute_loop_seam(frame_arrays):
    """Compare last->0 delta against average consecutive step delta."""
    n = len(frame_arrays)
    if n < 2:
        return {"seam_mae": 0.0, "avg_step_mae": 0.0, "seam_ratio": 1.0}
    step_maes = [float(np.mean(np.abs(frame_arrays[i + 1] - frame_arrays[i]))) for i in range(n - 1)]
    seam_mae = float(np.mean(np.abs(frame_arrays[0] - frame_arrays[-1])))
    avg_step = float(sum(step_maes) / len(step_maes))
    ratio = seam_mae / max(avg_step, 1e-6)
    return {
        "seam_mae": round(seam_mae, 5),
        "avg_step_mae": round(avg_step, 5),
        "seam_ratio": round(ratio, 3),
    }


def _draw_text(canvas, text, x, y, color_rgb, scale=2):
    """Draw uppercase bitmap text directly onto a top-down float32 RGBA canvas."""
    h, w, _ = canvas.shape
    cx = int(x)
    cy = int(y)
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        for row_i, row in enumerate(glyph):
            for col_i, bit in enumerate(row):
                if bit == "1":
                    px0 = cx + col_i * scale
                    py0 = cy + row_i * scale
                    px1 = min(w, px0 + scale)
                    py1 = min(h, py0 + scale)
                    if px0 >= 0 and py0 >= 0 and px0 < w and py0 < h:
                        canvas[py0:py1, px0:px1, :3] = color_rgb
                        canvas[py0:py1, px0:px1, 3] = 1.0
        cx += 6 * scale


def _composite_over(dst, src, x, y):
    """Alpha-composite top-down straight-alpha RGBA src onto dst at (x, y)."""
    sh, sw, _ = src.shape
    dh, dw, _ = dst.shape
    x0 = max(0, x)
    y0 = max(0, y)
    x1 = min(dw, x + sw)
    y1 = min(dh, y + sh)
    if x1 <= x0 or y1 <= y0:
        return
    sub_src = src[y0 - y:y1 - y, x0 - x:x1 - x]
    sub_dst = dst[y0:y1, x0:x1]
    sa = sub_src[:, :, 3:4]
    sub_dst[:, :, :3] = sub_src[:, :, :3] * sa + sub_dst[:, :, :3] * (1.0 - sa)
    sub_dst[:, :, 3:4] = np.clip(sa + sub_dst[:, :, 3:4] * (1.0 - sa), 0.0, 1.0)


def build_contact_sheet(items, out_path, scene, cols=3, cell_pad=24, header_h=48, footer_h=38, tile_bg=(0.075, 0.068, 0.115)):
    """Composite hero renders onto a dark Hub-toned contact sheet PNG with external labels."""
    if not items:
        return 0
    rows = (len(items) + cols - 1) // cols
    ih, iw, _ = items[0][1].shape
    tile_w = iw + 24
    tile_h = ih + footer_h
    total_w = cols * tile_w + (cols + 1) * cell_pad
    total_h = header_h + rows * tile_h + (rows + 1) * cell_pad

    canvas = np.zeros((total_h, total_w, 4), dtype=np.float32)
    grad = np.linspace(0.0, 1.0, total_h, dtype=np.float32)[:, None]
    canvas[:, :, 0] = 0.032 + 0.018 * (1.0 - grad)
    canvas[:, :, 1] = 0.034 + 0.015 * (1.0 - grad)
    canvas[:, :, 2] = 0.062 + 0.028 * (1.0 - grad)
    canvas[:, :, 3] = 1.0

    _draw_text(canvas, "MUL-YON HUB 3D M-EMBLEMS V3 REVIEW", cell_pad, 16, (0.97, 0.87, 0.72), scale=2)

    border_col = np.array([0.28, 0.24, 0.36, 1.0], dtype=np.float32)
    for idx, (label, img_arr) in enumerate(items):
        r = idx // cols
        c = idx % cols
        tx = cell_pad + c * (tile_w + cell_pad)
        ty = header_h + cell_pad + r * (tile_h + cell_pad)
        canvas[ty:ty + tile_h, tx:tx + tile_w, :3] = tile_bg
        canvas[ty:ty + tile_h, tx:tx + tile_w, 3] = 1.0
        canvas[ty:ty + 1, tx:tx + tile_w] = border_col
        canvas[ty + tile_h - 1:ty + tile_h, tx:tx + tile_w] = border_col
        canvas[ty:ty + tile_h, tx:tx + 1] = border_col
        canvas[ty:ty + tile_h, tx + tile_w - 1:tx + tile_w] = border_col
        _composite_over(canvas, img_arr, tx + 12, ty + 4)
        ly = ty + ih + 2
        canvas[ly:ly + 1, tx + 12:tx + tile_w - 12, :3] = (0.24, 0.22, 0.32)
        _draw_text(canvas, label, tx + 14, ly + 11, (0.96, 0.92, 0.88), scale=2)

    return save_rgba_topdown(canvas, out_path, scene, file_format="PNG", quality=92, alpha_floor=0.0)


def build_closeup_strip(items, out_path, scene, cell_pad=20, header_h=44, footer_h=34, tile_bg=(0.075, 0.068, 0.115)):
    """Build a 1:1 close-up horizontal inspection strip (shops signs/windows, games CRT/buttons)."""
    if not items:
        return 0
    max_h = max(arr.shape[0] for _, arr in items)
    total_w = cell_pad + sum(arr.shape[1] + 16 + cell_pad for _, arr in items)
    total_h = header_h + cell_pad + max_h + footer_h + cell_pad
    canvas = np.zeros((total_h, total_w, 4), dtype=np.float32)
    canvas[:, :, 0] = 0.032
    canvas[:, :, 1] = 0.034
    canvas[:, :, 2] = 0.062
    canvas[:, :, 3] = 1.0
    _draw_text(canvas, "CLOSE-UP LEGIBILITY CHECK (1:1)", cell_pad, 14, (0.97, 0.87, 0.72), scale=2)
    border_col = np.array([0.32, 0.28, 0.42, 1.0], dtype=np.float32)
    tx = cell_pad
    ty = header_h + cell_pad
    for label, arr in items:
        ah, aw, _ = arr.shape
        tw = aw + 16
        th = max_h + footer_h
        canvas[ty:ty + th, tx:tx + tw, :3] = tile_bg
        canvas[ty:ty + th, tx:tx + tw, 3] = 1.0
        canvas[ty:ty + 1, tx:tx + tw] = border_col
        canvas[ty + th - 1:ty + th, tx:tx + tw] = border_col
        canvas[ty:ty + th, tx:tx + 1] = border_col
        canvas[ty:ty + th, tx + tw - 1:tx + tw] = border_col
        _composite_over(canvas, arr, tx + 8, ty + (max_h - ah) // 2 + 4)
        _draw_text(canvas, label, tx + 10, ty + max_h + 10, (0.92, 0.90, 0.96), scale=2)
        tx += tw + cell_pad
    return save_rgba_topdown(canvas, out_path, scene, file_format="PNG", quality=92, alpha_floor=0.0)


def build_motion_strip(rows_data, out_path, scene, frame_indices=(0, 4, 8, 12, 16, 20)):
    """Build a 6-row x N-column motion verification PNG showing selected loop frames."""
    if not rows_data:
        return 0
    fh, fw, _ = rows_data[0][1][0].shape
    label_w = 180
    pad = 10
    header_h = 36
    cols = len(frame_indices)
    total_w = label_w + cols * (fw + pad) + pad
    total_h = header_h + len(rows_data) * (fh + pad) + pad

    canvas = np.zeros((total_h, total_w, 4), dtype=np.float32)
    canvas[:, :, 0] = 0.032
    canvas[:, :, 1] = 0.034
    canvas[:, :, 2] = 0.062
    canvas[:, :, 3] = 1.0

    _draw_text(canvas, "MOTION V3", 14, 11, (0.97, 0.87, 0.72), scale=2)
    for ci, fi in enumerate(frame_indices):
        fx = label_w + pad + ci * (fw + pad)
        _draw_text(canvas, f"F{fi:02d}", fx + fw // 2 - 18, 11, (0.68, 0.90, 1.0), scale=2)

    for ri, (mod_id, frames) in enumerate(rows_data):
        ry = header_h + pad + ri * (fh + pad)
        _draw_text(canvas, mod_id, 14, ry + fh // 2 - 7, (0.95, 0.92, 0.88), scale=2)
        for ci, f_arr in enumerate(frames):
            fx = label_w + pad + ci * (fw + pad)
            canvas[ry:ry + fh, fx:fx + fw, :3] = (0.075, 0.068, 0.115)
            canvas[ry:ry + fh, fx:fx + fw, 3] = 1.0
            canvas[ry:ry + 1, fx:fx + fw, :3] = (0.26, 0.24, 0.36)
            canvas[ry + fh - 1:ry + fh, fx:fx + fw, :3] = (0.26, 0.24, 0.36)
            _composite_over(canvas, f_arr, fx, ry)

    return save_rgba_topdown(canvas, out_path, scene, file_format="PNG", quality=92, alpha_floor=0.0)
