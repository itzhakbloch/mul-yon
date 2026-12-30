#!/usr/bin/env python3
"""Blender 5.3 headless generator for the 6 animated Mul-Yon Hub 3D M-emblems (v2).

Usage:
  blender --factory-startup --background --python tools/hub-emblems/build_hub_m_emblems.py -- \
    --phase contact --temp-dir "%TEMP%\\mulyon-hub-emblems" --samples 16

  blender --factory-startup --background --python tools/hub-emblems/build_hub_m_emblems.py -- \
    --phase export --temp-dir "%TEMP%\\mulyon-hub-emblems" --out-dir public/hub-assets/emblems \
    --contact-copy E:/mul-yon-project/hub-emblems-v2-contact-sheet.png \
    --motion-copy E:/mul-yon-project/hub-emblems-v2-motion-strip.png --samples 20
"""

import argparse
import json
import math
import os
import random
import sys
import time
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from emblems_a import build_multiverse, build_shops, build_games
from emblems_b import build_maps, build_learning_zone, build_media
from imaging import (
    load_rgba_topdown,
    save_poster_webp,
    pack_sprite_sheet,
    measure_alpha_margins,
    compute_loop_seam,
    build_contact_sheet,
    build_closeup_strip,
    build_motion_strip,
)


MODULE_ORDER = [
    "multiverse",
    "shops",
    "games",
    "maps",
    "learning-zone",
    "media",
]

BUILDERS = {
    "multiverse": build_multiverse,
    "shops": build_shops,
    "games": build_games,
    "maps": build_maps,
    "learning-zone": build_learning_zone,
    "media": build_media,
}

FRAMES = 16
COLS = 4
ROWS = 4
CELL_W = 512
CELL_H = 384
POSTER_W = 512
POSTER_H = 384
CONTACT_W = 512
CONTACT_H = 384
FPS = 12
MODULE_FPS = {
    "multiverse": 8.4,
}
MOTION_INDICES = (0, 3, 6, 9, 12, 15)


def _parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Build Mul-Yon Hub 3D M-emblems v2")
    parser.add_argument("--phase", choices=("contact", "export"), default="contact")
    parser.add_argument("--temp-dir", required=True)
    parser.add_argument("--out-dir", default="public/hub-assets/emblems")
    parser.add_argument("--contact-copy", default="")
    parser.add_argument("--motion-copy", default="")
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--no-bloom", action="store_true")
    parser.add_argument("--modules", default=",".join(MODULE_ORDER))
    parser.add_argument("--cell-w", type=int, default=CELL_W)
    parser.add_argument("--cell-h", type=int, default=CELL_H)
    parser.add_argument("--poster-q", type=int, default=88)
    parser.add_argument("--poster-max-bytes", type=int, default=140_000)
    parser.add_argument("--sheet-q", type=int, default=84)
    return parser.parse_args(argv)


def _render_to_topdown(scene, path):
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return load_rgba_topdown(path)


def _crop_center(arr, x0_f, y0_f, x1_f, y1_f):
    h, w, _ = arr.shape
    x0 = max(0, int(w * x0_f))
    y0 = max(0, int(h * y0_f))
    x1 = min(w, int(w * x1_f))
    y1 = min(h, int(h * y1_f))
    return arr[y0:y1, x0:x1, :].copy()


def run_contact_phase(args, modules):
    t_start = time.time()
    os.makedirs(args.temp_dir, exist_ok=True)
    preview_dir = os.path.join(args.temp_dir, "contact_frames")
    os.makedirs(preview_dir, exist_ok=True)

    items = []
    closeups = []
    scene = bpy.context.scene
    for mod_id in modules:
        tm0 = time.time()
        builder = BUILDERS[mod_id]
        animate, bloom_ok = builder(CONTACT_W, CONTACT_H, samples=args.samples, use_bloom=not args.no_bloom)
        animate(0.0)
        frame_path = os.path.join(preview_dir, f"{mod_id}.png")
        arr = _render_to_topdown(scene, frame_path)
        margins = measure_alpha_margins(arr)
        dt = time.time() - tm0
        print(
            f"[CONTACT] {mod_id:14s} bloom={bloom_ok} time={dt:.2f}s "
            f"pad(L/R/T/B)={margins['left_pct']}/{margins['right_pct']}/{margins['top_pct']}/{margins['bottom_pct']}% "
            f"border={margins['border_touch_px']} cov={margins['coverage_pct']}%",
            flush=True,
        )
        items.append((mod_id, arr))
        if mod_id == "shops":
            closeups.append(("SHOPS SIGNS/WIN", _crop_center(arr, 0.16, 0.12, 0.86, 0.88)))
        elif mod_id == "games":
            closeups.append(("GAMES CRT/BTNS", _crop_center(arr, 0.18, 0.12, 0.86, 0.88)))

    sheet_path = os.path.join(args.temp_dir, "contact-sheet.png")
    sheet_bytes = build_contact_sheet(items, sheet_path, scene, cols=3)
    print(f"[CONTACT] Saved {sheet_path} ({sheet_bytes / 1024:.1f} KB) total={time.time() - t_start:.2f}s", flush=True)

    if closeups:
        cu_path = os.path.join(args.temp_dir, "closeup-strip.png")
        cu_bytes = build_closeup_strip(closeups, cu_path, scene)
        print(f"[CONTACT] Saved {cu_path} ({cu_bytes / 1024:.1f} KB)", flush=True)


def run_export_phase(args, modules):
    t_start = time.time()
    os.makedirs(args.temp_dir, exist_ok=True)
    os.makedirs(args.out_dir, exist_ok=True)
    scene = bpy.context.scene

    manifest_emblems = {}
    contact_items = []
    motion_rows = []
    total_asset_bytes = 0

    for mod_id in modules:
        tm0 = time.time()
        builder = BUILDERS[mod_id]

        cell_w = int(args.cell_w)
        cell_h = int(args.cell_h)
        # 1. Build at target loop resolution & render seamless 16-frame cycle
        animate, bloom_ok = builder(cell_w, cell_h, samples=args.samples, use_bloom=not args.no_bloom)
        mod_tmp = os.path.join(args.temp_dir, "frames", mod_id)
        os.makedirs(mod_tmp, exist_ok=True)

        frame_arrays = []
        worst_l, worst_r, worst_t, worst_b = 100.0, 100.0, 100.0, 100.0
        worst_border = 0
        for f_i in range(FRAMES):
            theta = 2.0 * math.pi * f_i / FRAMES
            animate(theta)
            fp = os.path.join(mod_tmp, f"f_{f_i:02d}.png")
            f_arr = _render_to_topdown(scene, fp)
            fm = measure_alpha_margins(f_arr)
            worst_l = min(worst_l, fm["left_pct"])
            worst_r = min(worst_r, fm["right_pct"])
            worst_t = min(worst_t, fm["top_pct"])
            worst_b = min(worst_b, fm["bottom_pct"])
            worst_border = max(worst_border, fm["border_touch_px"])
            frame_arrays.append(f_arr)

        # Reuse frame 0 as the crisp poster for exact 1:1 parity with zero hover pop.
        poster_arr = frame_arrays[0]
        poster_margins = measure_alpha_margins(poster_arr)
        poster_path = os.path.join(args.out_dir, f"{mod_id}-poster.webp")
        poster_bytes, poster_q = save_poster_webp(
            poster_arr,
            poster_path,
            scene,
            initial_quality=int(args.poster_q),
            target_max_bytes=int(args.poster_max_bytes),
        )
        contact_items.append((mod_id, poster_arr))

        seam = compute_loop_seam(frame_arrays)
        sheet_path = os.path.join(args.out_dir, f"{mod_id}-sheet.webp")
        sheet_bytes, sheet_q, sw, sh = pack_sprite_sheet(
            frame_arrays,
            sheet_path,
            scene,
            cols=COLS,
            rows=ROWS,
            max_bytes=1_150_000,
            initial_quality=int(args.sheet_q),
        )
        motion_rows.append((mod_id, [frame_arrays[i] for i in MOTION_INDICES]))

        total_asset_bytes += poster_bytes + sheet_bytes
        dt = time.time() - tm0
        print(
            f"[EXPORT] {mod_id:14s} bloom={bloom_ok} time={dt:.1f}s "
            f"poster={poster_bytes / 1024:.1f}KB(q{poster_q},{cell_w}x{cell_h}) "
            f"sheet={sheet_bytes / 1024:.1f}KB(q{sheet_q},{sw}x{sh}) "
            f"seam={seam['seam_mae']}/step={seam['avg_step_mae']} ratio={seam['seam_ratio']} "
            f"pad_poster(L/R/T/B)={poster_margins['left_pct']}/{poster_margins['right_pct']}/{poster_margins['top_pct']}/{poster_margins['bottom_pct']}% "
            f"pad_min24(L/R/T/B)={worst_l}/{worst_r}/{worst_t}/{worst_b}% "
            f"border={poster_margins['border_touch_px']}/{worst_border}",
            flush=True,
        )

        manifest_emblems[mod_id] = {
            "poster": f"./hub-assets/emblems/{mod_id}-poster.webp",
            "sheet": f"./hub-assets/emblems/{mod_id}-sheet.webp",
            "frameWidth": cell_w,
            "frameHeight": cell_h,
            "cols": COLS,
            "rows": ROWS,
            "frames": FRAMES,
            "fps": MODULE_FPS.get(mod_id, FPS),
        }

    manifest_path = os.path.join(args.out_dir, "manifest.json")
    existing_emblems = {}
    if os.path.isfile(manifest_path):
        try:
            with open(manifest_path, "r", encoding="utf-8") as fh:
                existing_raw = json.load(fh)
            if isinstance(existing_raw, dict) and isinstance(existing_raw.get("emblems"), dict):
                existing_emblems = dict(existing_raw["emblems"])
        except Exception as exc:
            print(f"[WARN] Could not merge existing manifest {manifest_path}: {exc}", flush=True)
    existing_emblems.update(manifest_emblems)
    ordered_emblems = {}
    for mod_id in MODULE_ORDER:
        if mod_id in existing_emblems:
            ordered_emblems[mod_id] = existing_emblems[mod_id]
    for mod_id, entry in existing_emblems.items():
        if mod_id not in ordered_emblems:
            ordered_emblems[mod_id] = entry
    manifest = {
        "version": 3,
        "emblems": ordered_emblems,
    }
    with open(manifest_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")

    motion_path = os.path.join(args.temp_dir, "motion-strip.png")
    build_motion_strip(motion_rows, motion_path, scene, frame_indices=MOTION_INDICES)
    if args.motion_copy:
        build_motion_strip(motion_rows, args.motion_copy, scene, frame_indices=MOTION_INDICES)
        print(f"[EXPORT] Saved motion strip copy: {args.motion_copy}", flush=True)

    summary_path = os.path.join(args.temp_dir, "contact-sheet-final.png")
    build_contact_sheet(contact_items, summary_path, scene, cols=3)
    if args.contact_copy:
        build_contact_sheet(contact_items, args.contact_copy, scene, cols=3)
        print(f"[EXPORT] Saved summary contact sheet copy: {args.contact_copy}", flush=True)

    print(
        f"[EXPORT] DONE manifest={manifest_path} total_webp={total_asset_bytes / 1024:.1f}KB "
        f"({total_asset_bytes / (1024 * 1024):.2f}MB) elapsed={time.time() - t_start:.1f}s",
        flush=True,
    )


def main():
    random.seed(42)
    args = _parse_args()
    modules = [m.strip() for m in args.modules.split(",") if m.strip()]
    for m in modules:
        if m not in BUILDERS:
            raise SystemExit(f"Unknown module id: {m}")
    print(f"[HUB-EMBLEMS V3] Blender {bpy.app.version_string} phase={args.phase} samples={args.samples} modules={modules}", flush=True)
    if args.phase == "contact":
        run_contact_phase(args, modules)
    else:
        run_export_phase(args, modules)


if __name__ == "__main__":
    main()
