"""Procedural numpy PBR, emissive, alpha-glow, and sign textures for Hub M-emblems v2.

Zero PIL/Pillow/ImageMagick dependencies: generates float32 RGBA numpy arrays and
packs them directly into Blender datablocks via bpy.data.images.
"""

import math
import bpy
import numpy as np


def _to_rgba(rgb, alpha=1.0):
    h, w, _ = rgb.shape
    out = np.empty((h, w, 4), dtype=np.float32)
    out[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    if np.isscalar(alpha):
        out[:, :, 3] = float(np.clip(alpha, 0.0, 1.0))
    else:
        out[:, :, 3] = np.clip(alpha, 0.0, 1.0)
    return out


def _gray_to_rgba(gray):
    g = np.clip(gray, 0.0, 1.0).astype(np.float32)
    out = np.empty((g.shape[0], g.shape[1], 4), dtype=np.float32)
    out[:, :, 0] = g
    out[:, :, 1] = g
    out[:, :, 2] = g
    out[:, :, 3] = 1.0
    return out


def numpy_to_blender_image(name, arr_topdown, colorspace="sRGB", pack=True):
    """Convert top-down float32 (H, W, 4) array into a packed Blender image."""
    clean = np.clip(arr_topdown, 0.0, 1.0).astype(np.float32, copy=False)
    h, w, c = clean.shape
    if c == 3:
        clean = _to_rgba(clean, 1.0)
    if name in bpy.data.images:
        old = bpy.data.images[name]
        if old.users == 0:
            bpy.data.images.remove(old)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    try:
        # Must set colorspace BEFORE foreach_set in Blender 5.3 (setting after clears pixels!).
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pixels.foreach_set(np.ascontiguousarray(clean[::-1]).ravel())
    img.update()
    if pack:
        try:
            img.pack()
        except Exception:
            pass
    return img


def _tileable_value_noise(h, w, fy, fx, rng):
    """Generate smooth periodic (tileable) 2D value noise via bilinear-smoothstep upsampling."""
    grid = rng.random((fy, fx), dtype=np.float32)
    yy = (np.arange(h, dtype=np.float32) / h) * fy
    xx = (np.arange(w, dtype=np.float32) / w) * fx
    y0 = np.floor(yy).astype(np.int32) % fy
    x0 = np.floor(xx).astype(np.int32) % fx
    y1 = (y0 + 1) % fy
    x1 = (x0 + 1) % fx
    ty = yy - np.floor(yy)
    tx = xx - np.floor(xx)
    ty = ty * ty * (3.0 - 2.0 * ty)
    tx = tx * tx * (3.0 - 2.0 * tx)
    c00 = grid[y0[:, None], x0[None, :]]
    c10 = grid[y0[:, None], x1[None, :]]
    c01 = grid[y1[:, None], x0[None, :]]
    c11 = grid[y1[:, None], x1[None, :]]
    top = c00 + (c10 - c00) * tx[None, :]
    bot = c01 + (c11 - c01) * tx[None, :]
    return top + (bot - top) * ty[:, None]


def fbm_2d(h, w, base_freq_y=4, base_freq_x=None, octaves=4, seed=42):
    """Deterministic tileable multi-octave fBM normalized to [0, 1]."""
    if base_freq_x is None:
        base_freq_x = base_freq_y
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    total = 0.0
    fy, fx = base_freq_y, base_freq_x
    for _ in range(octaves):
        acc += amp * _tileable_value_noise(h, w, max(2, min(h, fy)), max(2, min(w, fx)), rng)
        total += amp
        amp *= 0.5
        fy *= 2
        fx *= 2
    acc /= max(total, 1e-6)
    mn, mx = float(acc.min()), float(acc.max())
    if mx - mn > 1e-6:
        acc = (acc - mn) / (mx - mn)
    return acc


def _box_blur_1d(arr, radius, axis):
    if radius <= 0:
        return arr
    k = 2 * radius + 1
    pad_w = [(0, 0)] * arr.ndim
    pad_w[axis] = (radius, radius)
    padded = np.pad(arr, pad_w, mode="edge")
    cs = np.cumsum(padded, axis=axis)
    slicer_hi = [slice(None)] * arr.ndim
    slicer_lo = [slice(None)] * arr.ndim
    slicer_hi[axis] = slice(k, None)
    slicer_lo[axis] = slice(None, -k)
    # Prepend zero slice for accurate index 0
    z_shape = list(padded.shape)
    z_shape[axis] = 1
    cs = np.concatenate([np.zeros(z_shape, dtype=arr.dtype), cs], axis=axis)
    return (cs[tuple(slicer_hi)] - cs[tuple(slicer_lo)]) / float(k)


def blur_2d(arr, radius=2, passes=2):
    out = arr.astype(np.float32, copy=True)
    for _ in range(passes):
        out = _box_blur_1d(out, radius, axis=0)
        out = _box_blur_1d(out, radius, axis=1)
    return out


def _stamp_sparkle(rgb, alpha, cy, cx, radius, color, intensity=1.0):
    h, w = alpha.shape
    y0 = max(0, int(cy - radius * 1.4))
    y1 = min(h, int(cy + radius * 1.4) + 1)
    x0 = max(0, int(cx - radius * 1.4))
    x1 = min(w, int(cx + radius * 1.4) + 1)
    if y1 <= y0 or x1 <= x0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dy = (yy - cy) / max(radius, 1.0)
    dx = (xx - cx) / max(radius, 1.0)
    d2 = dx * dx + dy * dy
    core = np.exp(-d2 * 6.5)
    ray_h = np.exp(-np.abs(dy) * 7.5 - np.abs(dx) * 1.8)
    ray_v = np.exp(-np.abs(dx) * 7.5 - np.abs(dy) * 1.8)
    s = np.clip((core + 0.65 * (ray_h + ray_v)) * intensity, 0.0, 2.0)
    col = np.array(color, dtype=np.float32)[None, None, :]
    rgb[y0:y1, x0:x1] = np.clip(rgb[y0:y1, x0:x1] + col * s[:, :, None], 0.0, 1.0)
    alpha[y0:y1, x0:x1] = np.clip(alpha[y0:y1, x0:x1] + s * 0.85, 0.0, 1.0)


# Crisp bold 7x9 stroke font for signs & marquees
BOLD_GLYPHS = {
    "A": [
        "0011100",
        "0111110",
        "1100011",
        "1100011",
        "1111111",
        "1111111",
        "1100011",
        "1100011",
        "1100011",
    ],
    "B": [
        "1111110",
        "1111111",
        "1100011",
        "1100011",
        "1111110",
        "1111111",
        "1100011",
        "1111111",
        "1111110",
    ],
    "C": [
        "0111110",
        "1111111",
        "1100011",
        "1100000",
        "1100000",
        "1100000",
        "1100011",
        "1111111",
        "0111110",
    ],
    "D": [
        "1111100",
        "1111110",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1111110",
        "1111100",
    ],
    "E": [
        "1111111",
        "1111111",
        "1100000",
        "1100000",
        "1111110",
        "1100000",
        "1100000",
        "1111111",
        "1111111",
    ],
    "F": [
        "1111111",
        "1111111",
        "1100000",
        "1100000",
        "1111110",
        "1100000",
        "1100000",
        "1100000",
        "1100000",
    ],
    "G": [
        "0111110",
        "1111111",
        "1100011",
        "1100000",
        "1101111",
        "1101111",
        "1100011",
        "1111111",
        "0111111",
    ],
    "H": [
        "1100011",
        "1100011",
        "1100011",
        "1111111",
        "1111111",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
    ],
    "I": [
        "1111111",
        "1111111",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
        "1111111",
        "1111111",
    ],
    "K": [
        "1100011",
        "1100110",
        "1101100",
        "1111000",
        "1111000",
        "1101100",
        "1100110",
        "1100011",
        "1100011",
    ],
    "L": [
        "1100000",
        "1100000",
        "1100000",
        "1100000",
        "1100000",
        "1100000",
        "1100000",
        "1111111",
        "1111111",
    ],
    "M": [
        "1100011",
        "1110111",
        "1111111",
        "1101011",
        "1101011",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
    ],
    "N": [
        "1100011",
        "1110011",
        "1111011",
        "1101111",
        "1100111",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
    ],
    "O": [
        "0111110",
        "1111111",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1111111",
        "0111110",
    ],
    "P": [
        "1111110",
        "1111111",
        "1100011",
        "1100011",
        "1111111",
        "1111110",
        "1100000",
        "1100000",
        "1100000",
    ],
    "R": [
        "1111110",
        "1111111",
        "1100011",
        "1100011",
        "1111111",
        "1111110",
        "1100110",
        "1100011",
        "1100011",
    ],
    "S": [
        "0111111",
        "1111111",
        "1100000",
        "1111110",
        "0111111",
        "0000011",
        "0000011",
        "1111111",
        "1111110",
    ],
    "T": [
        "1111111",
        "1111111",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
    ],
    "U": [
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1111111",
        "0111110",
    ],
    "V": [
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1110111",
        "0111110",
        "0011100",
        "0001000",
    ],
    "W": [
        "1100011",
        "1100011",
        "1100011",
        "1100011",
        "1101011",
        "1101011",
        "1111111",
        "1110111",
        "1100011",
    ],
    "X": [
        "1100011",
        "1110111",
        "0111110",
        "0011100",
        "0011100",
        "0111110",
        "1110111",
        "1100011",
        "1100011",
    ],
    "Y": [
        "1100011",
        "1100011",
        "0110110",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
        "0011100",
    ],
    "Z": [
        "1111111",
        "1111111",
        "0000110",
        "0001100",
        "0011000",
        "0110000",
        "1100000",
        "1111111",
        "1111111",
    ],
    "1": [
        "0011100",
        "0111100",
        "1101100",
        "0001100",
        "0001100",
        "0001100",
        "0001100",
        "1111111",
        "1111111",
    ],
    "2": [
        "0111110",
        "1111111",
        "0000011",
        "0000110",
        "0011100",
        "0110000",
        "1100000",
        "1111111",
        "1111111",
    ],
    "P_UP": ["010"] * 9,
    " ": ["00000"] * 9,
}


def render_text_mask(text, w, h, letter_gap=2, pad_x_frac=0.09, pad_y_frac=0.20):
    """Render bold uppercase text into a crisp antialiased float32 (H, W) mask."""
    cols = []
    text_u = text.upper()
    for idx, ch in enumerate(text_u):
        g = BOLD_GLYPHS.get(ch, BOLD_GLYPHS[" "])
        gw = len(g[0])
        if idx > 0:
            cols.append(np.zeros((9, letter_gap), dtype=np.float32))
        mat = np.array([[1.0 if c == "1" else 0.0 for c in row] for row in g], dtype=np.float32)
        cols.append(mat)
    if not cols:
        return np.zeros((h, w), dtype=np.float32)
    bitmap = np.concatenate(cols, axis=1)
    bh, bw = bitmap.shape
    avail_w = w * (1.0 - 2.0 * pad_x_frac)
    avail_h = h * (1.0 - 2.0 * pad_y_frac)
    scale = min(avail_w / max(bw, 1), avail_h / max(bh, 1))
    draw_w = bw * scale
    draw_h = bh * scale
    ox = (w - draw_w) * 0.5
    oy = (h - draw_h) * 0.5
    yy = np.arange(h, dtype=np.float32)
    xx = np.arange(w, dtype=np.float32)
    # Supersampled 2x2 coverage for crisp smooth edges
    mask = np.zeros((h, w), dtype=np.float32)
    for sy in (-0.25, 0.25):
        by = np.floor((yy + sy - oy) / scale).astype(np.int32)
        vy = (by >= 0) & (by < bh)
        by_c = np.clip(by, 0, bh - 1)
        for sx in (-0.25, 0.25):
            bx = np.floor((xx + sx - ox) / scale).astype(np.int32)
            vx = (bx >= 0) & (bx < bw)
            bx_c = np.clip(bx, 0, bw - 1)
            hit = bitmap[by_c[:, None], bx_c[None, :]] * (vy[:, None] & vx[None, :])
            mask += hit * 0.25
    return np.clip(mask, 0.0, 1.0)


def render_sign_texture(name, text, w=512, h=160, bg_rgb=(0.18, 0.06, 0.05), fg_rgb=(1.0, 0.88, 0.58),
                        border_rgb=(0.95, 0.68, 0.26), glow_rgb=(1.0, 0.72, 0.26), pad_x=0.10, pad_y=0.22):
    """Create crisp painted/illuminated architectural sign albedo + emissive images."""
    noise = fbm_2d(h, w, 6, 16, octaves=3, seed=abs(hash(name)) % 10000)
    grad_y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    bg = np.array(bg_rgb, dtype=np.float32)[None, None, :] * (0.85 + 0.25 * (1.0 - grad_y[:, :, None]) + 0.08 * noise[:, :, None])
    border_col = np.array(border_rgb, dtype=np.float32)[None, None, :]
    fg_col = np.array(fg_rgb, dtype=np.float32)[None, None, :]
    glow_col = np.array(glow_rgb, dtype=np.float32)[None, None, :]

    # Frame molding border
    yy, xx = np.mgrid[0:h, 0:w]
    bw = max(6, int(min(w, h) * 0.055))
    inner_bw = max(12, int(min(w, h) * 0.095))
    outer = (yy < bw) | (yy >= h - bw) | (xx < bw) | (xx >= w - bw)
    pinstripe = ((yy >= inner_bw) & (yy < inner_bw + 3) & (xx >= inner_bw) & (xx < w - inner_bw)) | \
                ((yy >= h - inner_bw - 3) & (yy < h - inner_bw) & (xx >= inner_bw) & (xx < w - inner_bw)) | \
                ((xx >= inner_bw) & (xx < inner_bw + 3) & (yy >= inner_bw) & (yy < h - inner_bw)) | \
                ((xx >= w - inner_bw - 3) & (xx < w - inner_bw) & (yy >= inner_bw) & (yy < h - inner_bw))
    bg[outer] = border_col
    bg[pinstripe] = border_col * 0.9

    mask = render_text_mask(text, w, h, letter_gap=2, pad_x_frac=pad_x, pad_y_frac=pad_y)
    # Soft drop shadow + outer glow halo
    shadow = np.roll(np.roll(blur_2d(mask, radius=3, passes=2), 3, axis=0), 3, axis=1)
    halo = blur_2d(mask, radius=5, passes=2)

    albedo = bg * (1.0 - 0.55 * shadow[:, :, None])
    albedo = np.clip(albedo + glow_col * halo[:, :, None] * 0.35, 0.0, 1.0)
    albedo = albedo * (1.0 - mask[:, :, None]) + fg_col * mask[:, :, None]

    emissive = np.clip(
        bg * 0.14
        + glow_col * halo[:, :, None] * 0.45
        + fg_col * mask[:, :, None] * 1.15
        + border_col * pinstripe[:, :, None] * 0.35,
        0.0,
        1.0,
    )
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
    }


# ---------------------------------------------------------------------------
# 1. MULTIVERSE textures
# ---------------------------------------------------------------------------

def gen_galaxy_vortex(size=512, seed=11):
    """Multi-arm swirling galaxy nebula with incandescent core, dust lanes, sparkles & radial alpha fade."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = (yy / (size - 1)) * 2.0 - 1.0
    nx = (xx / (size - 1)) * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    ang = np.arctan2(ny, nx)
    noise = fbm_2d(size, size, 6, 6, octaves=4, seed=seed)

    # 3 primary logarithmic spiral arms + fine secondary wisps
    twist = 6.4 * np.power(np.clip(r, 0.01, 1.2), 0.72) + (noise - 0.5) * 1.4
    arms_a = np.power(0.5 + 0.5 * np.cos(2.0 * ang - twist), 2.4)
    arms_b = np.power(0.5 + 0.5 * np.cos(3.0 * ang - twist * 1.15 + 1.2), 3.6)
    arms_fine = np.power(0.5 + 0.5 * np.cos(5.0 * ang - twist * 1.45 - 0.6), 4.0)

    radial_env = np.exp(-r * r * 3.8)
    edge_fade = np.clip((0.96 - r) / 0.34, 0.0, 1.0)
    edge_fade = edge_fade * edge_fade * (3.0 - 2.0 * edge_fade)
    core = np.exp(-r * r * 26.0)
    mid_glow = np.exp(-r * r * 7.5)

    # Palette matching splash_vortex_lux warmth + reference violet/cyan/peach galaxy
    c_core = np.array([1.00, 0.96, 0.86], dtype=np.float32)
    c_gold = np.array([1.00, 0.66, 0.24], dtype=np.float32)
    c_violet = np.array([0.66, 0.24, 0.98], dtype=np.float32)
    c_cyan = np.array([0.16, 0.84, 1.00], dtype=np.float32)
    c_magenta = np.array([0.96, 0.30, 0.76], dtype=np.float32)

    nebula = (
        c_core[None, None, :] * core[:, :, None] * 1.4
        + c_gold[None, None, :] * (mid_glow * (0.55 + 0.75 * arms_a))[:, :, None]
        + c_magenta[None, None, :] * (radial_env * arms_b * 0.85)[:, :, None]
        + c_violet[None, None, :] * (radial_env * (0.45 + 0.85 * arms_a) * np.clip(r * 1.8, 0.0, 1.0))[:, :, None]
        + c_cyan[None, None, :] * (radial_env * arms_fine * np.clip((r - 0.14) * 2.4, 0.0, 1.0) * 1.05)[:, :, None]
    )
    # Dark dust-lane contrast carving
    dust = np.clip(0.55 + 0.65 * noise - 0.35 * np.exp(-r * r * 9.0), 0.35, 1.25)
    rgb = np.clip(nebula * dust[:, :, None], 0.0, 1.0)

    alpha = np.clip(
        (core * 1.2 + mid_glow * 0.68 + radial_env * (0.42 * arms_a + 0.35 * arms_b + 0.22 * arms_fine)) * edge_fade,
        0.0,
        1.0,
    )

    # Embedded star sparkles along spiral arms (splash_vortex_lux hallmark)
    for _ in range(38):
        sr = float(rng.uniform(0.14, 0.80))
        sa = float(rng.uniform(0.0, 2.0 * math.pi))
        cy = (sr * math.sin(sa) + 1.0) * 0.5 * (size - 1)
        cx = (sr * math.cos(sa) + 1.0) * 0.5 * (size - 1)
        scol = [(1.0, 0.96, 0.84), (0.62, 0.94, 1.0), (1.0, 0.72, 0.95)][int(rng.integers(0, 3))]
        _stamp_sparkle(rgb, alpha, cy, cx, radius=float(rng.uniform(4.5, 11.5)), color=scol, intensity=float(rng.uniform(0.55, 1.05)))

    return numpy_to_blender_image("MV_GalaxyVortex", _to_rgba(rgb, alpha), "sRGB")


def gen_halo_streak_band(name, w=512, h=64, col_a=(1.0, 0.76, 0.24), col_b=(0.30, 0.88, 1.0), seed=19):
    """Horizontally seamless luminous energy-ring streak texture with smooth vertical alpha falloff."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / w
    v = (yy / (h - 1)) * 2.0 - 1.0
    noise = fbm_2d(h, w, 4, 16, octaves=3, seed=seed)

    core_line = np.exp(-v * v * 28.0)
    soft_halo = np.exp(-v * v * 4.8)
    edge_fade = np.clip(1.0 - np.abs(v), 0.0, 1.0) ** 1.6

    # Periodic traveling energy streaks around full circle (integer frequencies!)
    streak1 = np.power(0.5 + 0.5 * np.sin(2.0 * math.pi * (u * 2.0 + 0.12 * noise)), 4.0)
    streak2 = np.power(0.5 + 0.5 * np.cos(2.0 * math.pi * (u * 3.0 - 0.18)), 3.0)
    mix_t = 0.5 + 0.5 * np.sin(2.0 * math.pi * u)

    ca = np.array(col_a, dtype=np.float32)[None, None, :]
    cb = np.array(col_b, dtype=np.float32)[None, None, :]
    cw = np.array([1.0, 0.98, 0.92], dtype=np.float32)[None, None, :]
    base_col = ca * (1.0 - mix_t[:, :, None]) + cb * mix_t[:, :, None]

    intensity = soft_halo * (0.28 + 0.65 * streak1 + 0.42 * streak2) + core_line * (0.75 + 0.85 * streak1)
    rgb = np.clip(base_col * intensity[:, :, None] + cw * (core_line * streak1 * 0.75)[:, :, None], 0.0, 1.0)
    alpha = np.clip(intensity * edge_fade * 0.95, 0.0, 1.0)

    for _ in range(14):
        cx = float(rng.uniform(0, w - 1))
        cy = float(h * 0.5 + rng.uniform(-h * 0.24, h * 0.24))
        _stamp_sparkle(rgb, alpha, cy, cx, radius=float(rng.uniform(3.5, 7.5)), color=(1.0, 0.96, 0.88), intensity=0.85)

    return numpy_to_blender_image(name, _to_rgba(rgb, alpha), "sRGB")


def gen_planet_banded(name, palette, w=256, h=128, cratered=False, seed=23):
    """Equirectangular textured planet map (gas giant bands, cratered moon, or marbled exoplanet)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    v = yy / (h - 1)
    u = xx / w
    n1 = fbm_2d(h, w, 6, 8, octaves=4, seed=seed)
    n2 = fbm_2d(h, w, 12, 16, octaves=3, seed=seed + 7)

    c0 = np.array(palette[0], dtype=np.float32)
    c1 = np.array(palette[1], dtype=np.float32)
    c2 = np.array(palette[2], dtype=np.float32)

    if cratered:
        t = np.clip(0.25 + 0.55 * n1 + 0.25 * n2, 0.0, 1.0)
        rgb = c0 * (1.0 - t[:, :, None]) + c1 * t[:, :, None]
        bump = 0.5 + 0.35 * (n1 - 0.5) + 0.25 * (n2 - 0.5)
        for _ in range(22):
            cy = float(rng.uniform(8, h - 8))
            cx = float(rng.uniform(8, w - 8))
            cr = float(rng.uniform(4.0, 14.0))
            d = np.sqrt((yy - cy) ** 2 + (xx - cx) ** 2) / cr
            bowl = np.clip(1.0 - d * d, 0.0, 1.0)
            rim = np.exp(-((d - 0.92) / 0.16) ** 2)
            bump = np.clip(bump - 0.28 * bowl + 0.20 * rim, 0.0, 1.0)
            rgb = np.clip(rgb * (1.0 - 0.24 * bowl[:, :, None]) + c2 * (0.20 * rim[:, :, None]), 0.0, 1.0)
        rough = np.clip(0.68 + 0.24 * (1.0 - bump), 0.4, 0.95)
    else:
        warp = v * 12.0 + (n1 - 0.5) * 1.9 + 0.65 * np.sin(2.0 * math.pi * u + n2 * 2.2)
        b1 = 0.5 + 0.5 * np.sin(warp * math.pi * 0.65)
        b2 = 0.5 + 0.5 * np.cos(warp * math.pi * 1.25 + 0.7)
        rgb = c0 * (1.0 - b1[:, :, None]) + c1 * b1[:, :, None]
        rgb = rgb * (1.0 - 0.45 * b2[:, :, None]) + c2 * (0.45 * b2[:, :, None])
        # Subtle swirling storm oval
        sd = np.sqrt(((u - 0.38) / 0.11) ** 2 + ((v - 0.56) / 0.075) ** 2)
        storm = np.exp(-sd * sd * 1.8)
        rgb = np.clip(rgb * (1.0 - 0.45 * storm[:, :, None]) + c2 * (0.75 * storm[:, :, None]), 0.0, 1.0)
        bump = np.clip(0.45 + 0.30 * b1 + 0.20 * (n2 - 0.5), 0.0, 1.0)
        rough = np.clip(0.24 + 0.26 * b2 + 0.12 * n1, 0.14, 0.62)

    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(rgb), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_planet_ring_band(name="MV_SaturnRing", w=256, h=64):
    """Translucent banded gas-giant ring ribbon (v = radial inner->outer)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    v = yy / (h - 1)
    n = fbm_2d(h, w, 10, 8, octaves=3, seed=31)
    bands = 0.55 + 0.45 * np.sin(v * 34.0 + n * 2.4)
    cassini = 1.0 - 0.85 * np.exp(-((v - 0.62) / 0.045) ** 2)
    env = np.clip(np.sin(v * math.pi), 0.0, 1.0) ** 0.55
    c_gold = np.array([1.0, 0.84, 0.54], dtype=np.float32)
    c_cream = np.array([0.96, 0.92, 0.86], dtype=np.float32)
    c_violet = np.array([0.74, 0.58, 0.98], dtype=np.float32)
    rgb = c_gold * (1.0 - bands[:, :, None]) + c_cream * bands[:, :, None]
    rgb = rgb * (1.0 - 0.35 * v[:, :, None]) + c_violet * (0.35 * v[:, :, None])
    alpha = np.clip((0.35 + 0.60 * bands) * cassini * env, 0.0, 0.92)
    return numpy_to_blender_image(name, _to_rgba(rgb, alpha), "sRGB")


def gen_skyscraper_facade(name="MV_Skyscraper", size=256, seed=41):
    """Dark glossy futuristic glass tower facade with crisp gold & cyan lit micro-windows."""
    rng = np.random.default_rng(seed)
    n = fbm_2d(size, size, 8, 8, octaves=3, seed=seed)
    albedo = np.zeros((size, size, 3), dtype=np.float32)
    albedo[:, :, 0] = 0.07 + 0.06 * n
    albedo[:, :, 1] = 0.10 + 0.07 * n
    albedo[:, :, 2] = 0.24 + 0.14 * n
    emissive = np.zeros((size, size, 3), dtype=np.float32)
    bump = np.full((size, size), 0.35, dtype=np.float32)
    rough = np.full((size, size), 0.24, dtype=np.float32)

    rows, cols = 20, 8
    ch = size // rows
    cw = size // cols
    for r in range(rows):
        for c in range(cols):
            y0, y1 = r * ch + 3, (r + 1) * ch - 3
            x0, x1 = c * cw + 4, (c + 1) * cw - 4
            if y1 <= y0 or x1 <= x0:
                continue
            bump[y0:y1, x0:x1] = 0.72
            rough[y0:y1, x0:x1] = 0.09
            lit = rng.random()
            if lit < 0.56:
                if rng.random() < 0.62:
                    col = np.array([1.0, 0.80, 0.38], dtype=np.float32) * float(rng.uniform(0.65, 1.0))
                elif rng.random() < 0.78:
                    col = np.array([0.24, 0.90, 1.0], dtype=np.float32) * float(rng.uniform(0.65, 1.0))
                else:
                    col = np.array([0.92, 0.42, 1.0], dtype=np.float32) * float(rng.uniform(0.55, 0.9))
                albedo[y0:y1, x0:x1] = col * 0.85
                emissive[y0:y1, x0:x1] = col
            else:
                albedo[y0:y1, x0:x1] *= 0.65
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_nebula_backdrop(name="MV_Nebula", size=256, seed=53):
    """Deep cosmic indigo-violet nebula + crisp starfield for glassy M shell interior."""
    rng = np.random.default_rng(seed)
    n1 = fbm_2d(size, size, 4, 4, octaves=4, seed=seed)
    n2 = fbm_2d(size, size, 8, 8, octaves=3, seed=seed + 5)
    c_deep = np.array([0.04, 0.03, 0.14], dtype=np.float32)
    c_vio = np.array([0.46, 0.16, 0.78], dtype=np.float32)
    c_cya = np.array([0.08, 0.56, 0.88], dtype=np.float32)
    c_gld = np.array([0.95, 0.62, 0.24], dtype=np.float32)
    rgb = c_deep + c_vio * (np.power(n1, 1.8) * 0.75)[:, :, None] + c_cya * (np.power(n2, 2.2) * 0.55)[:, :, None]
    rgb += c_gld * (np.power(n1 * n2, 2.4) * 0.85)[:, :, None]
    alpha = np.ones((size, size), dtype=np.float32)
    for _ in range(95):
        cy = int(rng.integers(2, size - 2))
        cx = int(rng.integers(2, size - 2))
        scol = [(1.0, 0.96, 0.88), (0.62, 0.92, 1.0), (1.0, 0.76, 0.98)][int(rng.integers(0, 3))]
        _stamp_sparkle(rgb, alpha, cy, cx, radius=float(rng.uniform(1.6, 4.2)), color=scol, intensity=float(rng.uniform(0.5, 1.1)))
    rgb = np.clip(rgb, 0.0, 1.0)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(rgb), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(rgb * 0.92), "sRGB"),
    }


# ---------------------------------------------------------------------------
# 2. SHOPS textures (inspired directly by splash_logo.glb!)
# ---------------------------------------------------------------------------

def gen_brick_lux(name="SH_BrickLux", size=256, seed=61):
    """Rich running-bond masonry matching splash_brick_lux: tonal brick variance, dark mortar, mineral grain."""
    rng = np.random.default_rng(seed)
    grain = fbm_2d(size, size, 16, 16, octaves=4, seed=seed)
    fine = rng.normal(0.0, 0.032, (size, size)).astype(np.float32)

    rows, cols = 12, 4
    rh = size / rows
    cw = size / cols
    mortar_y = 2.6
    mortar_x = 2.8

    brick_colors = np.zeros((rows, cols, 3), dtype=np.float32)
    base_palette = np.array([
        [0.54, 0.22, 0.14],
        [0.45, 0.18, 0.12],
        [0.62, 0.28, 0.17],
        [0.39, 0.15, 0.11],
        [0.58, 0.25, 0.15],
    ], dtype=np.float32)
    for r in range(rows):
        for c in range(cols):
            p = base_palette[int(rng.integers(0, len(base_palette)))]
            brick_colors[r, c] = np.clip(p + rng.uniform(-0.045, 0.045, 3), 0.08, 0.85)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ri = np.floor(yy / rh).astype(np.int32) % rows
    ry = yy - ri * rh
    shift = (ri % 2) * (cw * 0.5)
    xxs = (xx + shift) % size
    ci = np.floor(xxs / cw).astype(np.int32) % cols
    rx = xxs - ci * cw

    is_mortar = (ry < mortar_y) | (ry > rh - mortar_y * 0.55) | (rx < mortar_x) | (rx > cw - mortar_x * 0.55)
    albedo = brick_colors[ri, ci] * (0.86 + 0.28 * grain[:, :, None]) + fine[:, :, None]
    mortar_col = np.array([0.16, 0.12, 0.11], dtype=np.float32)
    albedo[is_mortar] = mortar_col + grain[is_mortar, None] * 0.06

    bump = np.where(is_mortar, 0.15, 0.68 + 0.22 * (grain - 0.5) + fine * 1.4)
    rough = np.where(is_mortar, 0.94, 0.72 + 0.18 * (grain - 0.5))
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_limestone_trim(name="SH_Limestone", size=256, seed=67):
    """Warm cream carved limestone blocks for cornices, arches & pilasters."""
    n1 = fbm_2d(size, size, 8, 8, octaves=4, seed=seed)
    n2 = fbm_2d(size, size, 24, 12, octaves=3, seed=seed + 3)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    joint_h = (yy % 64) < 3
    joint_v = ((xx + ((yy // 64) % 2) * 64) % 128) < 3
    joints = joint_h | joint_v
    base = np.array([0.86, 0.77, 0.62], dtype=np.float32)
    albedo = base * (0.88 + 0.20 * n1[:, :, None] + 0.07 * n2[:, :, None])
    albedo[joints] *= 0.62
    bump = np.where(joints, 0.20, 0.62 + 0.24 * (n1 - 0.5))
    rough = np.where(joints, 0.90, 0.62 + 0.16 * (n2 - 0.5))
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_cobblestone(name="SH_Cobble", size=256, seed=71):
    """Warm grey-tan rounded cobblestone street pavers with dark grout."""
    n = fbm_2d(size, size, 12, 12, octaves=4, seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    rows, cols = 8, 8
    rh, cw = size / rows, size / cols
    ri = np.floor(yy / rh).astype(np.int32)
    xs = (xx + (ri % 2) * (cw * 0.5)) % size
    fy = (yy % rh) / rh - 0.5
    fx = (xs % cw) / cw - 0.5
    d = np.maximum(np.abs(fx) * 1.95, np.abs(fy) * 1.95)
    # Rounded cobble corners
    d = np.sqrt(np.maximum(np.abs(fx) - 0.22, 0.0) ** 2 + np.maximum(np.abs(fy) - 0.22, 0.0) ** 2) * 3.8 + d * 0.45
    stone_mask = np.clip((0.98 - d) * 6.0, 0.0, 1.0)
    rng = np.random.default_rng(seed)
    ci = np.floor(xs / cw).astype(np.int32) % cols
    var = rng.uniform(0.76, 1.15, (rows, cols)).astype(np.float32)[ri % rows, ci]
    stone_col = np.array([0.36, 0.30, 0.27], dtype=np.float32) * (var[:, :, None] * (0.85 + 0.30 * n[:, :, None]))
    grout_col = np.array([0.11, 0.09, 0.09], dtype=np.float32)
    albedo = grout_col * (1.0 - stone_mask[:, :, None]) + stone_col * stone_mask[:, :, None]
    bump = 0.14 + 0.72 * stone_mask * (0.75 + 0.25 * n)
    rough = 0.88 - 0.22 * stone_mask
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_awning_stripes(name, col_a=(0.78, 0.15, 0.13), col_b=(0.94, 0.87, 0.74), size=256, stripes=8):
    """Crisp woven striped storefront awning fabric with soft pleat shading."""
    n = fbm_2d(size, size, 24, 24, octaves=3, seed=79)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xx / size
    phase = (u * stripes) % 1.0
    is_a = (np.floor(u * stripes) % 2) == 0
    pleat = 0.82 + 0.18 * np.sin(phase * math.pi)
    ca = np.array(col_a, dtype=np.float32)[None, None, :]
    cb = np.array(col_b, dtype=np.float32)[None, None, :]
    albedo = np.where(is_a[:, :, None], ca, cb) * pleat[:, :, None] * (0.92 + 0.14 * n[:, :, None])
    # Subtle scalloped dark bottom trim border
    border = yy > size * 0.90
    albedo[border] *= 0.70
    bump = 0.35 + 0.45 * np.sin(phase * math.pi) + 0.12 * n
    rough = np.full((size, size), 0.74, dtype=np.float32)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_upper_window(name="SH_UpperWin", w=128, h=192, warm_tint=(1.0, 0.72, 0.30)):
    """Dark-framed mullioned window with rich warm interior gradient (modeled on splash_win_a/b)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ny = yy / (h - 1)
    nx = xx / (w - 1)
    # Warm glow brighter toward bottom-center like lit room interior
    room = np.exp(-((nx - 0.5) ** 2) * 2.2) * (0.42 + 0.78 * np.power(ny, 0.78))
    curtain = 0.78 + 0.22 * np.sin(nx * 24.0)
    wt = np.array(warm_tint, dtype=np.float32)[None, None, :]
    glass = np.clip(wt * (room * curtain)[:, :, None] + np.array([0.16, 0.08, 0.02])[None, None, :], 0.0, 1.0)
    frame_col = np.array([0.11, 0.075, 0.06], dtype=np.float32)

    is_frame = (ny < 0.08) | (ny > 0.92) | (nx < 0.10) | (nx > 0.90) | (np.abs(nx - 0.5) < 0.035) | (np.abs(ny - 0.48) < 0.032)
    albedo = np.where(is_frame[:, :, None], frame_col[None, None, :], glass)
    emissive = np.where(is_frame[:, :, None], 0.0, glass * 1.05)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
    }


def gen_shop_interior_backdrop(name="SH_Interior", w=256, h=128):
    """Bright warm-amber boutique interior glow so dark moving shopper silhouettes read vividly."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ny = yy / (h - 1)
    nx = xx / (w - 1)
    # Overhead pendant lamp pools + warm shelf glow
    lamp1 = np.exp(-(((nx - 0.28) * 3.4) ** 2 + ((ny - 0.22) * 2.2) ** 2))
    lamp2 = np.exp(-(((nx - 0.72) * 3.4) ** 2 + ((ny - 0.22) * 2.2) ** 2))
    wall = np.array([1.0, 0.78, 0.36], dtype=np.float32)[None, None, :] * (0.68 + 0.55 * (lamp1 + lamp2)[:, :, None])
    # Subtle recessed shelves in the background (low contrast so silhouettes dominate)
    shelf_y = (np.abs(ny - 0.42) < 0.025) | (np.abs(ny - 0.68) < 0.025)
    wall[shelf_y] *= 0.62
    floor = ny > 0.86
    wall[floor] *= 0.45
    albedo = np.clip(wall, 0.0, 1.0)
    emissive = np.clip(wall * 1.08, 0.0, 1.0)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
    }


def gen_lamp_halo(name="SH_LampHalo", size=128, color=(1.0, 0.74, 0.32)):
    """Soft Gaussian radial glow halo sprite (splash_lamp_halo_tex style)."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = (yy / (size - 1)) * 2.0 - 1.0
    nx = (xx / (size - 1)) * 2.0 - 1.0
    r2 = nx * nx + ny * ny
    core = np.exp(-r2 * 16.0)
    glow = np.exp(-r2 * 4.2) * np.clip(1.0 - np.sqrt(r2), 0.0, 1.0)
    col = np.array(color, dtype=np.float32)[None, None, :]
    cw = np.array([1.0, 0.94, 0.78], dtype=np.float32)[None, None, :]
    rgb = np.clip(col * glow[:, :, None] + cw * core[:, :, None], 0.0, 1.0)
    alpha = np.clip(glow * 0.88 + core * 0.95, 0.0, 1.0)
    return numpy_to_blender_image(name, _to_rgba(rgb, alpha), "sRGB")


# ---------------------------------------------------------------------------
# 3. GAMES textures
# ---------------------------------------------------------------------------

def gen_arcade_cabinet_tex(name="GM_CabTex", size=256, seed=83):
    """Dark midnight-indigo textured arcade cabinet laminate with subtle neon geometric side art."""
    n = fbm_2d(size, size, 10, 10, octaves=3, seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = yy / (size - 1)
    nx = xx / (size - 1)
    albedo = np.zeros((size, size, 3), dtype=np.float32)
    albedo[:, :, 0] = 0.06 + 0.04 * n
    albedo[:, :, 1] = 0.06 + 0.04 * n
    albedo[:, :, 2] = 0.14 + 0.08 * n
    emissive = np.zeros((size, size, 3), dtype=np.float32)
    # Retro diagonal racing stripes
    s1 = np.abs((ny - 0.55) + (nx - 0.5) * 0.75) < 0.035
    s2 = np.abs((ny - 0.45) + (nx - 0.5) * 0.75) < 0.025
    albedo[s1] = (0.95, 0.16, 0.68)
    albedo[s2] = (0.10, 0.86, 1.0)
    emissive[s1] = (0.65, 0.08, 0.45)
    emissive[s2] = (0.06, 0.55, 0.75)
    # Subtle panel seam lines
    seam = (np.abs(nx - 0.04) < 0.01) | (np.abs(nx - 0.96) < 0.01) | (np.abs(ny - 0.50) < 0.008)
    albedo[seam] *= 0.35
    bump = np.where(seam, 0.15, 0.52 + 0.18 * (n - 0.5))
    rough = np.clip(0.28 + 0.14 * n, 0.18, 0.48)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_crt_game_screen(name, variant="shooter", size=256):
    """High-contrast retro pixel-art CRT arcade screen with scanlines & horizon glow."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = yy / (size - 1)
    nx = xx / (size - 1)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    rgb[:, :, 0] = 0.03
    rgb[:, :, 1] = 0.02
    rgb[:, :, 2] = 0.11

    if variant == "shooter":
        # Horizon synth sun + perspective cyan grid + colorful pixel invaders/lasers
        sun_d = np.sqrt(((nx - 0.5) / 0.24) ** 2 + ((ny - 0.46) / 0.24) ** 2)
        sun = (sun_d < 1.0) & (ny < 0.54)
        rgb[sun, 0] = 1.0
        rgb[sun, 1] = np.clip(0.85 - (ny[sun] - 0.22) * 2.1, 0.12, 0.92)
        rgb[sun, 2] = 0.24
        # Perspective grid below horizon
        grid_mask = ny >= 0.54
        gx = (nx - 0.5) / np.maximum(ny - 0.42, 0.08)
        gz = 1.0 / np.maximum(ny - 0.42, 0.08)
        line = (np.abs(np.sin(gx * 5.0)) > 0.92) | (np.abs(np.sin(gz * 3.8)) > 0.92)
        rgb[grid_mask & line] = (0.10, 0.94, 1.0)
        # Pixel invaders
        for r_i, col in enumerate(((1.0, 0.18, 0.72), (1.0, 0.80, 0.16), (0.20, 1.0, 0.58))):
            cy = 0.18 + r_i * 0.11
            for c_i in range(5):
                cx = 0.18 + c_i * 0.16
                ship = (np.abs(nx - cx) < 0.045) & (np.abs(ny - cy) < 0.032)
                rgb[ship] = col
        # Player laser bolt & cyan ship
        bolt = (np.abs(nx - 0.50) < 0.015) & (ny > 0.34) & (ny < 0.76)
        rgb[bolt] = (1.0, 0.98, 0.65)
        player = (np.abs(nx - 0.50) < 0.075 * (ny - 0.74) / 0.14) & (ny >= 0.76) & (ny < 0.88)
        rgb[player] = (0.18, 0.98, 1.0)
    else:
        # Neon cyber maze / racer with glowing blocks & magenta walls
        gx = np.floor(nx * 16.0).astype(np.int32)
        gy = np.floor(ny * 16.0).astype(np.int32)
        border = (gx == 0) | (gx == 15) | (gy == 0) | (gy == 15)
        walls = border | ((gy == 4) & (gx >= 3) & (gx <= 12) & (gx != 7)) | ((gy == 11) & (gx >= 2) & (gx <= 13) & (gx != 8)) | ((gx == 5) & (gy >= 6) & (gy <= 9)) | ((gx == 10) & (gy >= 6) & (gy <= 9))
        rgb[walls] = (0.18, 0.72, 1.0)
        pellets = (np.abs((nx * 16.0) % 1.0 - 0.5) < 0.18) & (np.abs((ny * 16.0) % 1.0 - 0.5) < 0.18) & (~walls)
        rgb[pellets] = (1.0, 0.84, 0.22)
        # Bright hero & ghosts
        hero = ((nx - 0.48) ** 2 + (ny - 0.52) ** 2) < 0.065 ** 2
        rgb[hero] = (1.0, 0.90, 0.14)
        g1 = ((nx - 0.25) ** 2 + (ny - 0.34) ** 2) < 0.058 ** 2
        g2 = ((nx - 0.75) ** 2 + (ny - 0.68) ** 2) < 0.058 ** 2
        rgb[g1] = (1.0, 0.18, 0.62)
        rgb[g2] = (0.28, 1.0, 0.70)

    # Crisp CRT scanlines + vignette
    scan = 0.72 + 0.28 * (0.5 + 0.5 * np.sin(ny * size * 0.65))
    vig = np.clip(1.05 - 0.85 * ((nx - 0.5) ** 2 + (ny - 0.5) ** 2), 0.35, 1.0)
    rgb = np.clip(rgb * (scan * vig)[:, :, None], 0.0, 1.0)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(rgb), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(rgb * 1.15), "sRGB"),
    }


def gen_coin_door_tex(name="GM_CoinDoor", w=128, h=192):
    """Stamped dark steel arcade coin-door plate with rivets, louver vents & twin amber slots."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ny = yy / (h - 1)
    nx = xx / (w - 1)
    n = fbm_2d(h, w, 12, 8, octaves=3, seed=91)
    albedo = np.full((h, w, 3), 0.08, dtype=np.float32) + n[:, :, None] * 0.04
    emissive = np.zeros((h, w, 3), dtype=np.float32)
    bump = np.full((h, w), 0.5, dtype=np.float32)
    rough = np.full((h, w), 0.38, dtype=np.float32)
    # Recessed border frame
    frame = (nx < 0.08) | (nx > 0.92) | (ny < 0.05) | (ny > 0.95)
    albedo[frame] = (0.16, 0.17, 0.22)
    bump[frame] = 0.80
    # Twin glowing orange/amber coin reject buttons
    for cx in (0.31, 0.69):
        slot = (np.abs(nx - cx) < 0.11) & (ny > 0.22) & (ny < 0.44)
        albedo[slot] = (1.0, 0.46, 0.08)
        emissive[slot] = (1.0, 0.42, 0.06)
        bump[slot] = 0.88
    # Lower horizontal cooling louvers
    for ly in np.linspace(0.60, 0.84, 5):
        slit = (np.abs(ny - ly) < 0.018) & (nx > 0.18) & (nx < 0.82)
        albedo[slit] = (0.02, 0.02, 0.04)
        bump[slit] = 0.12
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


# ---------------------------------------------------------------------------
# 4. MAPS textures
# ---------------------------------------------------------------------------

def gen_terrain_strata(name="MP_Strata", w=512, h=256, seed=101):
    """Horizontal carved topographic sandstone/limestone/ochre contour strata with rock bump."""
    n1 = fbm_2d(h, w, 8, 12, octaves=4, seed=seed)
    n2 = fbm_2d(h, w, 24, 32, octaves=3, seed=seed + 7)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    v = yy / (h - 1)
    # Geological stepped contour line coordinate with subtle wave
    c = v * 14.0 + (n1 - 0.5) * 0.72 + 0.18 * np.sin(xx / w * 2.0 * math.pi * 2.0)
    band_frac = c % 1.0
    step_line = np.exp(-((band_frac - 0.05) / 0.05) ** 2) + np.exp(-((band_frac - 0.95) / 0.05) ** 2)
    step_line = np.clip(step_line, 0.0, 1.0)

    c_sand = np.array([0.84, 0.70, 0.45], dtype=np.float32)
    c_ochre = np.array([0.70, 0.50, 0.28], dtype=np.float32)
    c_lime = np.array([0.92, 0.84, 0.66], dtype=np.float32)
    c_olive = np.array([0.46, 0.54, 0.26], dtype=np.float32)

    s_mix = 0.5 + 0.5 * np.sin(c * 1.15)
    albedo = c_ochre * (1.0 - s_mix[:, :, None]) + c_sand * s_mix[:, :, None]
    lime_band = np.clip(np.sin(c * 0.55 + 1.1) - 0.35, 0.0, 1.0)
    albedo = albedo * (1.0 - 0.55 * lime_band[:, :, None]) + c_lime * (0.55 * lime_band[:, :, None])
    # Top grassy lip blend
    top_grass = np.clip((0.18 - v) * 6.0, 0.0, 1.0)
    albedo = albedo * (1.0 - top_grass[:, :, None]) + c_olive * top_grass[:, :, None]
    # Crisp dark carved contour grooves
    albedo *= (1.0 - 0.42 * step_line[:, :, None]) * (0.88 + 0.24 * n2[:, :, None])
    bump = np.clip(0.65 - 0.48 * step_line + 0.22 * (n2 - 0.5), 0.0, 1.0)
    rough = np.clip(0.76 + 0.16 * (n1 - 0.5), 0.55, 0.96)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_grass_topo(name="MP_Grass", size=256, seed=107):
    """Lush meadow green topographic grass texture with organic blade noise & contour rings."""
    n1 = fbm_2d(size, size, 8, 8, octaves=4, seed=seed)
    n2 = fbm_2d(size, size, 28, 28, octaves=3, seed=seed + 5)
    c_deep = np.array([0.16, 0.42, 0.18], dtype=np.float32)
    c_lush = np.array([0.36, 0.64, 0.24], dtype=np.float32)
    c_moss = np.array([0.62, 0.72, 0.30], dtype=np.float32)
    t = np.clip(n1 * 0.7 + n2 * 0.3, 0.0, 1.0)
    albedo = c_deep * (1.0 - t[:, :, None]) + c_lush * t[:, :, None]
    # Subtle pale topo contour lines
    ring = np.exp(-(((n1 * 6.0) % 1.0 - 0.5) / 0.06) ** 2)
    albedo = albedo * (1.0 - 0.30 * ring[:, :, None]) + c_moss * (0.30 * ring[:, :, None])
    bump = np.clip(0.45 + 0.40 * (n2 - 0.5) + 0.20 * (n1 - 0.5), 0.0, 1.0)
    rough = np.clip(0.74 + 0.16 * (n2 - 0.5), 0.56, 0.94)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_desert_sand(name="MP_Sand", size=256, seed=113):
    """Warm golden wind-rippled desert sand dunes with fine grain."""
    n = fbm_2d(size, size, 6, 6, octaves=4, seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ripple = 0.5 + 0.5 * np.sin((yy * 0.16 + xx * 0.05) + n * 4.2)
    c_warm = np.array([0.86, 0.66, 0.34], dtype=np.float32)
    c_light = np.array([0.96, 0.84, 0.54], dtype=np.float32)
    albedo = c_warm * (1.0 - ripple[:, :, None]) + c_light * ripple[:, :, None]
    bump = np.clip(0.28 + 0.56 * ripple + 0.16 * n, 0.0, 1.0)
    rough = np.clip(0.76 + 0.14 * (1.0 - ripple), 0.62, 0.94)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_river_water(name="MP_Water", size=256, seed=127):
    """Vertically-tileable glossy teal river texture with bright flowing white-cyan caustic streaks."""
    n = fbm_2d(size, size, 8, 6, octaves=4, seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xx / size
    v = yy / size
    # Exact integer periodic frequencies in v for seamless scrolling!
    wave1 = np.power(0.5 + 0.5 * np.sin(2.0 * math.pi * (v * 3.0 + 0.35 * np.sin(2.0 * math.pi * u * 2.0)) + n * 2.4), 3.6)
    wave2 = np.power(0.5 + 0.5 * np.cos(2.0 * math.pi * (v * 5.0 - 0.30 * u) + n * 2.1), 4.8)
    foam = np.clip(wave1 * 0.85 + wave2 * 0.72, 0.0, 1.0)

    c_deep = np.array([0.04, 0.50, 0.68], dtype=np.float32)
    c_mid = np.array([0.08, 0.80, 0.92], dtype=np.float32)
    c_foam = np.array([0.84, 0.99, 1.00], dtype=np.float32)
    edge = np.clip(np.sin(u * math.pi), 0.0, 1.0)
    albedo = c_deep * (1.0 - edge[:, :, None]) + c_mid * edge[:, :, None]
    albedo = np.clip(albedo * (1.0 - 0.65 * foam[:, :, None]) + c_foam * (0.85 * foam[:, :, None]), 0.0, 1.0)
    emissive = np.clip(c_mid * (0.28 + 0.35 * edge[:, :, None]) + c_foam * (0.95 * foam[:, :, None]), 0.0, 1.0)
    bump = np.clip(0.45 + 0.45 * foam, 0.0, 1.0)
    rough = np.clip(0.06 + 0.14 * foam, 0.04, 0.28)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_sandstorm_wisp(name="MP_SandWisp", size=128, seed=131):
    """Soft alpha-feathered swirling desert dust wisp (strictly localized over sandy patches)."""
    n = fbm_2d(size, size, 4, 4, octaves=4, seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = (yy / (size - 1)) * 2.0 - 1.0
    nx = (xx / (size - 1)) * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    ang = np.arctan2(ny, nx)
    swirl = 0.5 + 0.5 * np.sin(2.0 * ang - r * 5.2 + n * 2.8)
    env = np.clip((0.92 - r) / 0.42, 0.0, 1.0)
    env = env * env * (3.0 - 2.0 * env)
    col = np.array([0.96, 0.80, 0.46], dtype=np.float32)[None, None, :]
    rgb = np.clip(col * (0.82 + 0.25 * n[:, :, None]), 0.0, 1.0)
    alpha = np.clip(swirl * env * (0.35 + 0.55 * n) * 0.72, 0.0, 0.68)
    return numpy_to_blender_image(name, _to_rgba(rgb, alpha), "sRGB")


def gen_compass_dial(name="MP_CompassDial", size=256):
    """Antique ivory & brass compass rose face with 8-point star, ticks, and cardinal letters."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = (yy / (size - 1)) * 2.0 - 1.0
    nx = (xx / (size - 1)) * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    ang = np.arctan2(ny, nx)
    n = fbm_2d(size, size, 8, 8, octaves=3, seed=137)

    ivory = np.array([0.94, 0.89, 0.76], dtype=np.float32)[None, None, :] * (0.90 + 0.14 * n[:, :, None])
    brass = np.array([0.62, 0.44, 0.16], dtype=np.float32)
    dark = np.array([0.22, 0.16, 0.10], dtype=np.float32)
    albedo = ivory.copy()
    # Concentric rings
    ring1 = np.abs(r - 0.88) < 0.025
    ring2 = np.abs(r - 0.72) < 0.018
    albedo[ring1] = brass
    albedo[ring2] = dark
    # 24 degree ticks
    ticks = (r > 0.74) & (r < 0.87) & (np.abs(np.sin(ang * 12.0)) > 0.94)
    albedo[ticks] = dark
    # 8-point compass rose star
    star_main = (r < 0.66 * np.power(np.abs(np.cos(ang * 2.0)), 3.0) + 0.12)
    star_sub = (r < 0.46 * np.power(np.abs(np.sin(ang * 2.0)), 3.0) + 0.10)
    albedo[star_sub] = brass
    albedo[star_main] = dark
    bump = np.clip(0.55 + 0.15 * n - 0.15 * ticks.astype(np.float32), 0.0, 1.0)
    rough = np.full((size, size), 0.34, dtype=np.float32)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


# ---------------------------------------------------------------------------
# 5. LEARNING ZONE textures
# ---------------------------------------------------------------------------

def gen_book_leather(name, base_rgb=(0.46, 0.14, 0.16), size=256, seed=149):
    """Pebbled leather bookbinding with ornate gold-foil border filigree and embossed crest."""
    n1 = fbm_2d(size, size, 12, 12, octaves=4, seed=seed)
    n2 = fbm_2d(size, size, 32, 32, octaves=2, seed=seed + 3)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = yy / (size - 1)
    nx = xx / (size - 1)
    base = np.array(base_rgb, dtype=np.float32)[None, None, :] * (0.78 + 0.38 * n1[:, :, None] + 0.14 * n2[:, :, None])
    gold = np.array([0.96, 0.76, 0.28], dtype=np.float32)

    # Ornate double gold-foil border & center diamond crest
    b1 = ((np.abs(nx - 0.10) < 0.014) | (np.abs(nx - 0.90) < 0.014)) & (ny >= 0.08) & (ny <= 0.92)
    b2 = ((np.abs(ny - 0.09) < 0.014) | (np.abs(ny - 0.91) < 0.014)) & (nx >= 0.09) & (nx <= 0.91)
    d = np.abs(nx - 0.5) + np.abs(ny - 0.5)
    crest = (np.abs(d - 0.18) < 0.018) | (np.abs(d - 0.09) < 0.014)
    foil = b1 | b2 | crest

    albedo = np.where(foil[:, :, None], gold[None, None, :], base)
    bump = np.where(foil, 0.88, 0.35 + 0.35 * n2 + 0.15 * n1)
    rough = np.where(foil, 0.22, 0.62 + 0.16 * (n1 - 0.5))
    metal = np.where(foil, 0.92, 0.0)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
        "metal": numpy_to_blender_image(f"{name}_metal", _gray_to_rgba(metal), "Non-Color"),
    }


def gen_book_pages(name="LZ_Pages", w=256, h=128, seed=151):
    """Stacked cream parchment page-edge striations."""
    n = fbm_2d(h, w, 16, 4, octaves=3, seed=seed)
    yy = np.arange(h, dtype=np.float32)[:, None]
    lines = 0.80 + 0.20 * np.sin(yy * 1.9 + n * 1.4)
    cream = np.array([0.93, 0.87, 0.72], dtype=np.float32)[None, None, :]
    albedo = cream * lines[:, :, None] * (0.90 + 0.14 * n[:, :, None])
    bump = np.clip(0.35 + 0.55 * lines, 0.0, 1.0)
    rough = np.full((h, w), 0.76, dtype=np.float32)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_parchment_scroll(name="LZ_Scroll", size=256, seed=157):
    """Aged cream parchment texture with faint subtle manuscript lines."""
    n = fbm_2d(size, size, 8, 8, octaves=4, seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = yy / (size - 1)
    nx = xx / (size - 1)
    edge = np.minimum(np.minimum(nx, 1.0 - nx), np.minimum(ny, 1.0 - ny))
    vign = np.clip(0.72 + edge * 2.2, 0.72, 1.0)
    albedo = np.array([0.95, 0.88, 0.70], dtype=np.float32)[None, None, :] * (0.86 + 0.20 * n[:, :, None]) * vign[:, :, None]
    # Subtle sepia manuscript rows
    row = (np.abs((ny * 18.0) % 1.0 - 0.5) < 0.08) & (nx > 0.14) & (nx < 0.86)
    albedo[row] *= 0.82
    bump = 0.45 + 0.30 * (n - 0.5)
    rough = np.full((size, size), 0.78, dtype=np.float32)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_mortarboard_fabric(name="LZ_CapFabric", size=256, seed=163):
    """Dark woven wool/felt graduation mortarboard fabric."""
    n = fbm_2d(size, size, 12, 12, octaves=3, seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    weave = 0.5 + 0.25 * np.sin(xx * 2.2) + 0.25 * np.sin(yy * 2.2)
    albedo = np.array([0.08, 0.09, 0.13], dtype=np.float32)[None, None, :] * (0.82 + 0.32 * weave[:, :, None] + 0.16 * n[:, :, None])
    bump = np.clip(0.35 + 0.45 * weave + 0.15 * n, 0.0, 1.0)
    rough = np.clip(0.72 + 0.14 * (1.0 - weave), 0.58, 0.90)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_energy_glow_sprite(name="LZ_Spark", size=128, color=(0.35, 0.95, 1.0)):
    """Crisp electric spark/synapse flare sprite."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = (yy / (size - 1)) * 2.0 - 1.0
    nx = (xx / (size - 1)) * 2.0 - 1.0
    r2 = nx * nx + ny * ny
    core = np.exp(-r2 * 22.0)
    halo = np.exp(-r2 * 5.0)
    rays = np.exp(-np.abs(ny) * 14.0 - np.abs(nx) * 3.0) + np.exp(-np.abs(nx) * 14.0 - np.abs(ny) * 3.0)
    cw = np.array([1.0, 1.0, 1.0], dtype=np.float32)[None, None, :]
    col = np.array(color, dtype=np.float32)[None, None, :]
    rgb = np.clip(col * (halo + 0.65 * rays)[:, :, None] + cw * core[:, :, None], 0.0, 1.0)
    alpha = np.clip(core + halo * 0.78 + rays * 0.55, 0.0, 1.0)
    return numpy_to_blender_image(name, _to_rgba(rgb, alpha), "sRGB")


# ---------------------------------------------------------------------------
# 6. MEDIA textures
# ---------------------------------------------------------------------------

def gen_brushed_metal(name, base_rgb=(0.14, 0.15, 0.21), size=256, radial=False, seed=173):
    """Linear brushed gunmetal or radial lathe-turned brushed steel for film reels."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    if radial:
        ny = (yy / (size - 1)) * 2.0 - 1.0
        nx = (xx / (size - 1)) * 2.0 - 1.0
        r = np.sqrt(nx * nx + ny * ny)
        ang = np.arctan2(ny, nx)
        n = fbm_2d(size, size, 16, 16, octaves=3, seed=seed)
        streaks = 0.5 + 0.35 * np.sin(r * 165.0 + n * 2.0) + 0.15 * np.cos(ang * 4.0)
    else:
        n = fbm_2d(size, size, 4, 32, octaves=3, seed=seed)
        streaks = 0.5 + 0.35 * np.sin(yy * 2.6 + n * 3.0) + 0.15 * (n - 0.5)
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    albedo = np.clip(base * (0.78 + 0.42 * streaks[:, :, None]), 0.0, 1.0)
    bump = np.clip(0.35 + 0.45 * streaks, 0.0, 1.0)
    rough = np.clip(0.18 + 0.24 * (1.0 - streaks), 0.10, 0.48)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_subwoofer_cone(name="MD_SubCone", size=256):
    """Dark ribbed studio subwoofer cone with glowing orange/coral concentric rings."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ny = (yy / (size - 1)) * 2.0 - 1.0
    nx = (xx / (size - 1)) * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    n = fbm_2d(size, size, 12, 12, octaves=3, seed=181)

    ribs = 0.5 + 0.5 * np.sin(r * 46.0)
    albedo = np.array([0.07, 0.07, 0.09], dtype=np.float32)[None, None, :] * (0.75 + 0.35 * ribs[:, :, None] + 0.15 * n[:, :, None])
    # Vibrant coral-orange-red concentric speaker LED rings + warm dust-cap rim
    ring_outer = np.exp(-((r - 0.80) / 0.055) ** 2)
    ring_mid = np.exp(-((r - 0.52) / 0.042) ** 2)
    ring_core = np.exp(-((r - 0.27) / 0.038) ** 2)
    c_coral = np.array([1.0, 0.18, 0.28], dtype=np.float32)
    c_amber = np.array([1.0, 0.48, 0.10], dtype=np.float32)
    glow = c_coral * ring_outer[:, :, None] + c_amber * ring_mid[:, :, None] + c_coral * ring_core[:, :, None] * 1.1
    albedo = np.clip(albedo + glow * 0.9, 0.0, 1.0)
    emissive = np.clip(glow * 1.25, 0.0, 1.0)
    bump = np.clip(0.30 + 0.55 * ribs, 0.0, 1.0)
    rough = np.clip(0.22 + 0.38 * (1.0 - ring_outer - ring_mid), 0.12, 0.65)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
        "bump": numpy_to_blender_image(f"{name}_bump", _gray_to_rgba(bump), "Non-Color"),
        "rough": numpy_to_blender_image(f"{name}_rough", _gray_to_rgba(rough), "Non-Color"),
    }


def gen_film_strip_frames(name="MD_FilmStrip", w=512, h=128):
    """Perforated dark glossy film strip with bright sprocket holes & colorful translucent movie frames."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ny = yy / h
    nx = xx / w
    albedo = np.full((h, w, 3), 0.045, dtype=np.float32)
    emissive = np.zeros((h, w, 3), dtype=np.float32)

    # Top and bottom sprocket perforations (16 holes across width)
    holes_u = (nx * 16.0) % 1.0
    sprocket = ((ny > 0.06) & (ny < 0.18) | (ny > 0.82) & (ny < 0.94)) & (holes_u > 0.24) & (holes_u < 0.76)
    albedo[sprocket] = (0.86, 0.90, 0.98)
    emissive[sprocket] = (0.42, 0.52, 0.72)

    # 8 colorful glowing cinema frames
    frame_cols = [
        (0.08, 0.88, 1.00),
        (1.00, 0.26, 0.52),
        (1.00, 0.66, 0.14),
        (0.66, 0.26, 1.00),
        (0.18, 0.94, 0.66),
        (1.00, 0.34, 0.24),
        (0.24, 0.56, 1.00),
        (1.00, 0.22, 0.80),
    ]
    for i, fc in enumerate(frame_cols):
        f_u0 = i / 8.0 + 0.015
        f_u1 = (i + 1) / 8.0 - 0.015
        in_f = (nx >= f_u0) & (nx <= f_u1) & (ny >= 0.24) & (ny <= 0.76)
        lu = (nx - f_u0) / max(f_u1 - f_u0, 1e-4)
        lv = (ny - 0.24) / 0.52
        grad = 0.55 + 0.65 * (1.0 - np.abs(lv - 0.5) * 1.4) * (0.65 + 0.35 * np.sin(lu * math.pi * 2.0 + i))
        col_arr = np.array(fc, dtype=np.float32)[None, None, :] * grad[:, :, None]
        albedo[in_f] = np.clip(col_arr[in_f], 0.0, 1.0)
        emissive[in_f] = np.clip(col_arr[in_f] * 1.15, 0.0, 1.0)

    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(albedo), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(emissive), "sRGB"),
    }


def gen_eq_gradient(name="MD_EqGrad", w=64, h=256):
    """Segmented multi-color LED spectrum gradient (cyan -> violet -> magenta -> coral -> amber)."""
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]  # top=0 -> bottom=1
    v = 1.0 - yy  # bottom=0 -> top=1
    stops = [
        (0.00, np.array([0.04, 0.88, 1.00], dtype=np.float32)),
        (0.32, np.array([0.46, 0.28, 1.00], dtype=np.float32)),
        (0.62, np.array([1.00, 0.16, 0.64], dtype=np.float32)),
        (0.84, np.array([1.00, 0.44, 0.18], dtype=np.float32)),
        (1.00, np.array([1.00, 0.88, 0.28], dtype=np.float32)),
    ]
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for idx in range(len(stops) - 1):
        p0, c0 = stops[idx]
        p1, c1 = stops[idx + 1]
        m = (v >= p0) & (v <= p1)
        t = np.clip((v - p0) / max(p1 - p0, 1e-4), 0.0, 1.0)
        col = c0 * (1.0 - t) + c1 * t
        rgb[m[:, 0], :, :] = col[m[:, 0], None, :]
    # Crisp horizontal LED segment gaps
    segs = ((v * 14.0) % 1.0) > 0.18
    rgb = np.where(segs[:, :, None], rgb, rgb * 0.12)
    return {
        "albedo": numpy_to_blender_image(f"{name}_albedo", _to_rgba(rgb), "sRGB"),
        "emissive": numpy_to_blender_image(f"{name}_emit", _to_rgba(rgb * 1.18), "sRGB"),
    }
