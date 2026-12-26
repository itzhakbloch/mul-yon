#!/usr/bin/env python3
"""Headless Blender 5.3 building generator for the Three.js Brooklyn block.

Builds ONE building from its world-JSON contract as a connected wall shell with
true recessed apertures, storefront framing, striped awning, signboard backing,
cornice, plinth, seamless walk-in interior shell/furnishings, and Smart Object
schema v1 Empty nodes (`col_*`, `anchor_*`) with glTF `extras`, then exports a
single-root GLB.

Smart Object schema v1 (exported on Empty nodes with `export_extras=True`):
  Root node extras:
    smartSchema: 1
    buildingId: "<id>"
    seamlessWalkIn: true
  All extras vectors are in the node's local glTF frame (Y-up, metres).
  Blender (bx, by, bz) converts to glTF:
    size:   (bx, by, bz) -> [bx, bz, by]
    facing: (fx, fy)     -> normalize([fx, 0, -fy])
  Collider nodes (`col_*`, Empty, no rotation, scale 1, translation = box centre):
    smartSchema: 1
    role: "collider"
    shape: "box"
    size: [sx, sy, sz]
    tag: "wall" | "counter" | "shelf" | "ceiling"
    blocksCamera: bool
    blocksPlayer: bool
  Anchor nodes (`anchor_*`, Empty, no rotation, scale 1, floor anchors at z=0.19):
    smartSchema: 1
    role: "anchor"
    kind: "door-entry" | "browse" | "npc-idle" | "inspect" | "light"
    facing: [x, 0, z]   (omitted on omnidirectional lights)
    interactable: bool
    radius: float
    (+ kind-specific fields: width/zoneId/cue, action/storefrontId/prompt,
       clipHint/altClipHint, lightColor/lightIntensity/lightDistance/lightDecay/pooled)
    Note: anchor_door_entry is a zone/greeting/light cue only, NOT a teleport.
    Note: anchor_light_ceiling_01 must reuse the unified <=4 PointLight pool.

Usage (from the repo root):
  blender -b --factory-startup -P tools/build-brooklyn-building.py -- \
      --world public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json \
      --building corner-pharmacy \
      --out public/assets/models/brooklyn/corner-pharmacy.glb

Blender is Z-up; the glTF exporter converts to Three.js Y-up
(Blender +Z -> glTF +Y, Blender +Y -> glTF -Z). Every mesh is built in
building-local metres with the footprint centred on the origin and the base at
Z = 0, so the runtime only has to position the root at the building centre.

The GLB embeds only existing local repo textures (512px max) plus one tiny
generated awning stripe image; nothing is downloaded.
"""

import argparse
import json
import math
import os
import sys
from pathlib import Path

import bpy
import bmesh


# ---------------------------------------------------------------------------
# CLI and world contract
# ---------------------------------------------------------------------------

def parse_cli():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser(description="Build one Brooklyn building GLB.")
    parser.add_argument("--world", required=True, help="World JSON path.")
    parser.add_argument("--building", required=True, help="Building id inside the world.")
    parser.add_argument("--out", required=True, help="Output .glb path.")
    parser.add_argument("--project-root", default=None, help="Repo root (defaults to script parent).")
    parser.add_argument("--omit-placeholder-goods", action="store_true", help="Omit bare gray shelf boxes and slab register (replaced by GLB props).")
    parser.add_argument("--preset", choices=("pharmacy", "barber", "records", "diner"), default="pharmacy", help="Interior furnishing and storefront preset.")
    return parser.parse_args(argv)


def resolve_project_root(cli_root):
    if cli_root:
        return Path(cli_root).resolve()
    return Path(__file__).resolve().parents[1]


def load_contract(world_path, building_id):
    with open(world_path, "r", encoding="utf-8") as handle:
        world = json.load(handle)
    building = next((b for b in world.get("buildings", []) if b.get("id") == building_id), None)
    if building is None:
        raise SystemExit(f"building '{building_id}' not found in {world_path}")
    home = next((h for h in world.get("homes", []) if h.get("buildingId") == building_id), None)
    return world, building, home


# ---------------------------------------------------------------------------
# Scene helpers
# ---------------------------------------------------------------------------

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for datablock in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(datablock):
            if item.users == 0:
                datablock.remove(item)


def link_object(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def box_verts(cx, cy, cz, sx, sy, sz):
    x0, x1 = cx - sx * 0.5, cx + sx * 0.5
    y0, y1 = cy - sy * 0.5, cy + sy * 0.5
    z0, z1 = cz - sz * 0.5, cz + sz * 0.5
    return [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)
    ]


BOX_FACES = [
    (0, 3, 2, 1), (4, 5, 6, 7),
    (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)
]


def mesh_object(name, verts, faces, material=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)
    if material is not None:
        mesh.materials.append(material)
    return obj


def box_object(name, center, size, material=None):
    verts = box_verts(center[0], center[1], center[2], size[0], size[1], size[2])
    return mesh_object(name, verts, BOX_FACES, material)


def join_objects(objects, name):
    objects = [obj for obj in objects if obj is not None]
    if not objects:
        return None
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = f"{name}-mesh"
    return joined


def clean_mesh(obj, weld=1e-5):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if weld:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def shade_flat(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = False


def apply_boolean(target, cutter):
    mod = target.modifiers.new(name="aperture-cut", type='BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.solver = 'EXACT'
    mod.object = cutter
    bpy.context.view_layer.objects.active = target
    target.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def cube_project(obj, cube_size):
    if obj is None:
        return
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=cube_size, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def parent_keep_local(child, root):
    child.parent = root
    child.matrix_parent_inverse = (root.matrix_world.inverted())


# ---------------------------------------------------------------------------
# Materials (existing local 512px textures only)
# ---------------------------------------------------------------------------

def load_image(path, color_space="sRGB", scale_to=None, tmp_dir=None):
    path = Path(path)
    if scale_to is not None and tmp_dir is not None:
        src = bpy.data.images.load(str(path), check_existing=False)
        tw, th = int(scale_to[0]), int(scale_to[1])
        if src.size[0] > tw or src.size[1] > th:
            src.scale(tw, th)
        ext = ".jpg" if color_space == "sRGB" or "nor" in path.name else ".png"
        fmt = "JPEG" if ext == ".jpg" else "PNG"
        out_path = Path(tmp_dir) / f"{path.stem}_{tw}x{th}{ext}"
        src.filepath_raw = str(out_path)
        src.file_format = fmt
        src.save()
        bpy.data.images.remove(src)
        path = out_path
    image = bpy.data.images.load(str(path), check_existing=False)
    if color_space:
        image.colorspace_settings.name = color_space
    try:
        image.pack()
    except RuntimeError:
        pass
    return image


def make_pbr_material(
    name,
    base_image=None,
    roughness_image=None,
    normal_image=None,
    base_color=(0.8, 0.8, 0.8, 1.0),
    roughness=0.85,
    metallic=0.0,
    normal_strength=0.55,
    alpha=None,
    double_sided=False
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if base_image is not None:
        tex = nodes.new("ShaderNodeTexImage")
        tex.name = f"{name}-base"
        tex.image = base_image
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if roughness_image is not None:
        tex = nodes.new("ShaderNodeTexImage")
        tex.name = f"{name}-rough"
        tex.image = roughness_image
        links.new(tex.outputs["Color"], bsdf.inputs["Roughness"])

    if normal_image is not None:
        tex = nodes.new("ShaderNodeTexImage")
        tex.name = f"{name}-normal"
        tex.image = normal_image
        normal_map = nodes.new("ShaderNodeNormalMap")
        normal_map.inputs["Strength"].default_value = normal_strength
        links.new(tex.outputs["Color"], normal_map.inputs["Color"])
        links.new(normal_map.outputs["Normal"], bsdf.inputs["Normal"])

    if alpha is not None:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = 'BLENDED'
        if hasattr(mat, "blend_method"):
            mat.blend_method = 'BLEND'
        if hasattr(mat, "show_transparent_back"):
            mat.show_transparent_back = False

    mat.use_backface_culling = not double_sided
    return mat


def make_diner_menu_atlas(name, accent_rgb, width=512, height=256):
    """Combined awning-stripe (top half) + painted 1984 Marina Diner menu board
    (bottom half) packed into one PNG so marina-diner stays within 8/8 mats."""
    import struct
    import zlib

    # Minimal crisp 5x7 uppercase/digit bitmap font for zero-dependency menu text.
    font_5x7 = {
        " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
        "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
        "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
        "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
        "D": ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
        "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
        "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
        "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
        "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
        "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
        "J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
        "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
        "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
        "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
        "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
        "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
        "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
        "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
        "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
        "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
        "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
        "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
        "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
        "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
        "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
        "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
        "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
        "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
        "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
        "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
        "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
        "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
        "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
        "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
        "$": ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
        ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
        "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
        "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
        ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
    }

    # Build RGB buffer (bottom-up for Blender image.pixels).
    buf = [0.0] * (width * height * 4)
    accent = [c / 255.0 for c in accent_rgb]
    cream = [227 / 255.0, 215 / 255.0, 189 / 255.0]
    half_h = height // 2
    stripe_w = max(8, width // 16)

    for y in range(height):
        for x in range(width):
            idx = (y * width + x) * 4
            if y >= half_h:
                # Top half (V >= 0.5): woven canvas awning stripes.
                stripe = (x // stripe_w) % 2
                base = accent if stripe == 0 else cream
                seam = 0.74 if (x % stripe_w) < 1 else 1.0
                grain = 0.94 + 0.06 * (((x * 7 + y * 13) % 11) / 11.0)
                sh = seam * grain
                buf[idx] = base[0] * sh
                buf[idx + 1] = base[1] * sh
                buf[idx + 2] = base[2] * sh
                buf[idx + 3] = 1.0
            else:
                # Bottom half (V < 0.5): dark green-slate 1984 diner menu board.
                border = (x < 6 or x >= width - 6 or y < 6 or y >= half_h - 6)
                inner_rule = (x == 11 or x == width - 12 or y == 11 or y == half_h - 12)
                if border:
                    buf[idx], buf[idx + 1], buf[idx + 2] = 0.12, 0.14, 0.13
                elif inner_rule:
                    buf[idx], buf[idx + 1], buf[idx + 2] = 0.72, 0.56, 0.30
                else:
                    chalk_grain = 0.93 + 0.07 * (((x * 13 + y * 29) % 17) / 17.0)
                    buf[idx] = 0.08 * chalk_grain
                    buf[idx + 1] = 0.115 * chalk_grain
                    buf[idx + 2] = 0.105 * chalk_grain
                buf[idx + 3] = 1.0

    def draw_text(text, x0, y_top, scale_x, scale_y, color):
        # y_top measured downward from top of menu region (half_h - 1).
        cur_x = x0
        for ch in text.upper():
            glyph = font_5x7.get(ch, font_5x7[" "])
            for gy, row in enumerate(glyph):
                for gx, bit in enumerate(row):
                    if bit != "1":
                        continue
                    for sy in range(scale_y):
                        py = (half_h - 1) - (y_top + gy * scale_y + sy)
                        if py < 6 or py >= half_h - 6:
                            continue
                        for sx in range(scale_x):
                            px = cur_x + gx * scale_x + sx
                            if px < 6 or px >= width - 6:
                                continue
                            idx = (py * width + px) * 4
                            buf[idx], buf[idx + 1], buf[idx + 2] = color
            cur_x += 6 * scale_x

    # Header bar text + horizontal divider + 2 columns of fictional 1984 specials.
    warm_gold = (0.95, 0.78, 0.42)
    chalk_white = (0.92, 0.89, 0.81)
    diner_red = (0.90, 0.44, 0.36)
    draw_text("MARINA DINER - SPECIALS", 62, 16, 3, 2, warm_gold)
    for x in range(28, width - 28):
        for dy in (34, 35):
            py = (half_h - 1) - dy
            idx = (py * width + x) * 4
            buf[idx], buf[idx + 1], buf[idx + 2] = 0.80, 0.62, 0.32

    left_rows = [
        ("2 EGGS & TOAST", "$2.45"),
        ("CLASSIC BURGER", "$3.25"),
        ("TUNA MELT",      "$2.95"),
        ("GRILLED CHEESE", "$1.95"),
    ]
    right_rows = [
        ("CHERRY PIE",     "$1.65"),
        ("APPLE PIE",      "$1.65"),
        ("MALT SHAKE",     "$1.85"),
        ("FRESH COFFEE",   "$0.65"),
    ]
    for i, (label, price) in enumerate(left_rows):
        ry = 46 + i * 19
        draw_text(label, 24, ry, 2, 2, chalk_white)
        draw_text(price, 198, ry, 2, 2, diner_red if i == 1 else warm_gold)
    for x in range(255, 257):
        for ry in range(44, half_h - 16):
            py = (half_h - 1) - ry
            idx = (py * width + x) * 4
            buf[idx], buf[idx + 1], buf[idx + 2] = 0.36, 0.38, 0.34
    for i, (label, price) in enumerate(right_rows):
        ry = 46 + i * 19
        draw_text(label, 268, ry, 2, 2, chalk_white)
        draw_text(price, 434, ry, 2, 2, diner_red if i == 0 else warm_gold)

    image = bpy.data.images.new(name, width=width, height=height, alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels = buf
    image.file_format = 'PNG'
    image.pack()
    return image


def make_stripe_image(name, accent_rgb, width=64, height=32):
    """Tiny woven canvas stripe image (accent / cream), packed into the GLB."""
    image = bpy.data.images.new(name, width=width, height=height, alpha=False)
    image.colorspace_settings.name = "sRGB"
    accent = [c / 255.0 for c in accent_rgb]
    cream = [227 / 255.0, 215 / 255.0, 189 / 255.0]
    pixels = []
    stripe_w = width // 8
    for y in range(height):
        for x in range(width):
            stripe = (x // stripe_w) % 2
            base = accent if stripe == 0 else cream
            seam = 0.72 if (x % stripe_w) < 1 else 1.0
            grain = 0.94 + 0.06 * (((x * 7 + y * 13) % 11) / 11.0)
            shade = seam * grain
            pixels.extend([base[0] * shade, base[1] * shade, base[2] * shade, 1.0])
    image.pixels = pixels
    image.file_format = 'PNG'
    image.pack()
    return image


# ---------------------------------------------------------------------------
# Building geometry
# ---------------------------------------------------------------------------

def build_building(world, building, home, project_root, out_path, omit_placeholder_goods=False, preset="pharmacy"):
    is_barber = preset == "barber"
    is_records = preset == "records"
    is_diner = preset == "diner"
    prefix = preset if preset in ("barber", "records", "diner") else "pharmacy"
    width, height, depth = (float(v) for v in building["size"][:3])
    side = building.get("side", "right")
    direction = 1.0 if side == "left" else -1.0  # facade normal, toward the street
    facade_x = direction * width * 0.5
    back_x = facade_x - direction * width
    wall_t = 0.25
    # Small clearance keeps nested vestibule/trim from sitting coplanar with the
    # brick shell (z-fighting shows as a flickering dotted outline on the facade).
    wall_clearance = 0.02
    # Blender +Y maps to glTF -Z; negate world-relative Z so non-zero door
    # offsets land on the correct side of the facade after glTF Y-up export.
    door_y = -(float(home.get("doorCenterZ", building["position"][1])) - float(building["position"][1]))
    door_w = float(home.get("doorwayWidth", 1.6))
    door_h = 2.35
    floors = max(2, int(building.get("floors", 3)))
    identity = world.get("streetIdentity", {})
    awning_rgb = (
        building.get("signColor", [40, 74, 101]) if is_barber
        else building.get("signColor", [83, 55, 94]) if is_records
        else building.get("signColor", [151, 59, 43]) if is_diner
        else identity.get("awningAccent", [151, 59, 43])
    )

    def ix(u):
        """Blender X coordinate `u` metres inward from the facade plane."""
        return facade_x - direction * u

    def u_box(name, u0, u1, y0, y1, z0, z1, material=None):
        cx = (ix(u0) + ix(u1)) * 0.5
        cy = (y0 + y1) * 0.5
        cz = (z0 + z1) * 0.5
        return box_object(name, (cx, cy, cz), (abs(u1 - u0), abs(y1 - y0), abs(z1 - z0)), material)

    import tempfile
    tex_dir = project_root / "public/assets/textures/brooklyn"
    with tempfile.TemporaryDirectory(prefix="mulyon_bldg_tex_") as _tex_tmp:
        brick_diff = load_image(tex_dir / "red_brick_diff_512.jpg", "sRGB")
        brick_rough = load_image(tex_dir / "red_brick_rough_512.jpg", "Non-Color", scale_to=(256, 256), tmp_dir=_tex_tmp)
        brick_nor = load_image(tex_dir / "red_brick_nor_gl_512.jpg", "Non-Color", scale_to=(256, 256), tmp_dir=_tex_tmp)
        stone_diff = load_image(tex_dir / "plastered_stone_wall_diff_512.jpg", "sRGB", scale_to=(256, 256), tmp_dir=_tex_tmp)
        stone_rough = load_image(tex_dir / "plastered_stone_wall_rough_512.jpg", "Non-Color", scale_to=(256, 256), tmp_dir=_tex_tmp)
        pine_diff = load_image(tex_dir / "coated_pine_diff_512.jpg", "sRGB", scale_to=(256, 256), tmp_dir=_tex_tmp)
        pine_rough = load_image(tex_dir / "coated_pine_rough_512.jpg", "Non-Color", scale_to=(256, 256), tmp_dir=_tex_tmp)
        floor_diff = load_image(tex_dir / "concrete_layers_diff_512.jpg", "sRGB", scale_to=(256, 256), tmp_dir=_tex_tmp)
        floor_rough = load_image(tex_dir / "concrete_layers_rough_512.jpg", "Non-Color", scale_to=(256, 256), tmp_dir=_tex_tmp)

    brick_mat = make_pbr_material(
        "pharmacy-brick", base_image=brick_diff, roughness_image=brick_rough,
        normal_image=brick_nor, roughness=0.92, normal_strength=0.45
    )
    stone_mat = make_pbr_material(
        "pharmacy-stone", base_image=stone_diff, roughness_image=stone_rough,
        roughness=0.86, normal_strength=0.2
    )
    metal_mat = make_pbr_material(
        "pharmacy-storefront-metal", base_color=(0.10, 0.09, 0.08, 1.0),
        roughness=0.52, metallic=0.28
    )
    sign_mat = metal_mat  # Signboard backing is painted metal; the legible text
    # overlay is a Three.js canvas texture parented under the same root.
    interior_wood_mat = make_pbr_material(
        "pharmacy-interior-wood", base_image=pine_diff, roughness_image=pine_rough,
        roughness=0.80
    )
    wood_bsdf = interior_wood_mat.node_tree.nodes.get("Principled BSDF")
    if "Emission Color" in wood_bsdf.inputs:
        wood_bsdf.inputs["Emission Color"].default_value = (1.0, 0.72, 0.38, 1.0)
    if "Emission Strength" in wood_bsdf.inputs:
        wood_bsdf.inputs["Emission Strength"].default_value = 0.05 if is_diner else 0.12
    interior_floor_mat = make_pbr_material(
        "pharmacy-interior-floor", base_image=floor_diff, roughness_image=floor_rough,
        roughness=0.88
    )
    floor_bsdf = interior_floor_mat.node_tree.nodes.get("Principled BSDF")
    if "Emission Color" in floor_bsdf.inputs:
        floor_bsdf.inputs["Emission Color"].default_value = (0.96, 0.88, 0.74, 1.0) if is_diner else (0.96, 0.91, 0.82, 1.0)
    if "Emission Strength" in floor_bsdf.inputs:
        floor_bsdf.inputs["Emission Strength"].default_value = 0.015 if is_diner else 0.10
    glass_mat = make_pbr_material(
        "pharmacy-storefront-glass", base_color=(0.52, 0.66, 0.68, 1.0),
        roughness=0.06, metallic=0.1, alpha=0.32
    )
    upper_glass_mat = make_pbr_material(
        "pharmacy-window-glass", base_color=(0.16, 0.20, 0.22, 1.0),
        roughness=0.12, metallic=0.35
    )
    stripe_img = make_diner_menu_atlas("diner-awning-menu-atlas", awning_rgb) if is_diner else make_stripe_image("pharmacy-awning-stripes", awning_rgb)
    awning_mat = make_pbr_material(
        "pharmacy-awning-fabric", base_image=stripe_img, roughness=0.9, double_sided=True
    )

    # --- wall shell -------------------------------------------------------
    front = box_object(
        "front-wall", (facade_x - direction * wall_t * 0.5, 0, height * 0.5),
        (wall_t, depth, height), brick_mat
    )
    shell_parts = [
        front,
        box_object("back-wall", (back_x + direction * wall_t * 0.5, 0, height * 0.5),
                   (wall_t, depth, height), brick_mat),
        box_object("side-wall-a", (facade_x - direction * width * 0.5, -depth * 0.5 + wall_t * 0.5, height * 0.5),
                   (width, wall_t, height), brick_mat),
        box_object("side-wall-b", (facade_x - direction * width * 0.5, depth * 0.5 - wall_t * 0.5, height * 0.5),
                   (width, wall_t, height), brick_mat),
        box_object("roof-slab", (facade_x - direction * width * 0.5, 0, height - 0.08),
                   (width, depth, 0.16), brick_mat)
    ]

    # Parapet ring above the roof line.
    parapet_h = 0.32
    shell_parts += [
        box_object("parapet-front", (facade_x + direction * 0.06, 0, height + parapet_h * 0.5),
                   (0.12, depth, parapet_h), brick_mat),
        box_object("parapet-back", (back_x - direction * 0.06, 0, height + parapet_h * 0.5),
                   (0.12, depth, parapet_h), brick_mat),
        box_object("parapet-a", (facade_x - direction * width * 0.5, -depth * 0.5 + 0.06, height + parapet_h * 0.5),
                   (width, 0.12, parapet_h), brick_mat),
        box_object("parapet-b", (facade_x - direction * width * 0.5, depth * 0.5 - 0.06, height + parapet_h * 0.5),
                   (width, 0.12, parapet_h), brick_mat)
    ]

    # Cutters: door + two storefront windows + (optional) upper window bays.
    if abs(door_y) > 1.0:
        # Offset doorway (e.g. marina-diner doorCenterZ=1.9 -> door_y=+3.1): fit
        # two clean diner bays along the wide unobstructed wall span.
        if door_y > 0:
            near_hi = door_y - door_w * 0.5 - 0.35
            mid_y = (-4.25 + near_hi) * 0.5
            storefront = {
                "near": (-4.25, mid_y - 0.18),
                "far": (mid_y + 0.18, near_hi)
            }
        else:
            far_lo = door_y + door_w * 0.5 + 0.35
            mid_y = (far_lo + 4.25) * 0.5
            storefront = {
                "near": (far_lo, mid_y - 0.18),
                "far": (mid_y + 0.18, 4.25)
            }
    elif is_barber:
        # Leave north end (py 2.95..4.75) open for the street-level stairwell door
        # leading up to the cozy 2nd-floor piano apartment.
        storefront = {
            "near": (door_y - 0.95, door_y - 3.65),
            "far": (door_y + 0.95, door_y + 2.55)
        }
    else:
        storefront = {
            "near": (door_y - 0.95, door_y - 3.65),
            "far": (door_y + 0.95, door_y + 3.65)
        }
    stair_door = (3.25, 4.45, 2.38) if is_barber else None
    window_w, window_h = 1.15, 1.52
    window_columns = [-depth * 0.3, 0.0, depth * 0.3]
    window_rows = [
        (4.95 if is_barber else 4.65) + (floor - 1) * ((height - 5.2) / max(1, floors - 1))
        for floor in range(1, floors)
    ]

    def make_aperture_cutters(name, include_upper=True):
        cutters = []

        def cutter_box(cname, y0, y1, z0, z1):
            cy = (y0 + y1) * 0.5
            cz = (z0 + z1) * 0.5
            cutters.append(box_object(
                cname,
                (facade_x, cy, cz),
                (wall_t + 0.8, abs(y1 - y0), abs(z1 - z0))
            ))

        # Bury raw brick/liner cut edges 4cm inside the metal door sleeve (eliminates jamb/header z-fighting).
        door_cut_pad = 0.04
        cutter_box("cut-door", door_y - door_w * 0.5 - door_cut_pad, door_y + door_w * 0.5 + door_cut_pad, 0.0, door_h + door_cut_pad)
        if stair_door is not None:
            sd0, sd1, sdh = stair_door
            cutter_box("cut-stair-door", sd0 - door_cut_pad, sd1 + door_cut_pad, 0.0, sdh + door_cut_pad)
        for key, (y0, y1) in storefront.items():
            cutter_box(f"cut-shop-{key}", y0, y1, 0.55, 2.5)
        if include_upper:
            for floor_idx, wy in enumerate(window_rows, start=1):
                for wz in window_columns:
                    cutter_box(
                        f"cut-win-{floor_idx}-{wz:.1f}",
                        wz - window_w * 0.5, wz + window_w * 0.5,
                        wy - window_h * 0.5, wy + window_h * 0.5
                    )
        return join_objects(cutters, name)

    apply_boolean(front, make_aperture_cutters("aperture-cutters-shell", include_upper=True))
    shell = join_objects(shell_parts + [front], "pharmacy-shell")
    clean_mesh(shell)
    shade_flat(shell)
    cube_project(shell, 2.0)

    # --- stone trim: plinth, belt course, cornice, upper window surrounds --
    trim_parts = []

    def add_trim(name, center, size):
        trim_parts.append(box_object(name, center, size, stone_mat))

    # Plinth ring (facade + both exposed sides). Subtract ALL storefront window
    # bays AND the doorway opening so offset doors (e.g. marina-diner) never get
    # blocked by a solid 0.90m stone wall across the threshold.
    trim_in = 0.01
    front_lo = -depth * 0.5 - 0.03
    front_hi = depth * 0.5 + 0.03
    cut_intervals = [
        (door_y - door_w * 0.5 - 0.05, door_y + door_w * 0.5 + 0.05)
    ]
    if stair_door is not None:
        cut_intervals.append((stair_door[0] - 0.05, stair_door[1] + 0.05))
    for _py0, _py1 in storefront.values():
        cut_intervals.append((min(_py0, _py1), max(_py0, _py1)))
    cut_intervals.sort()
    solid_spans = [(front_lo, front_hi)]
    for c_lo, c_hi in cut_intervals:
        next_spans = []
        for s_lo, s_hi in solid_spans:
            if c_hi <= s_lo or c_lo >= s_hi:
                next_spans.append((s_lo, s_hi))
                continue
            if s_lo < c_lo:
                next_spans.append((s_lo, c_lo))
            if c_hi < s_hi:
                next_spans.append((c_hi, s_hi))
        solid_spans = next_spans
    for _sidx, (_s0, _s1) in enumerate(solid_spans):
        if _s1 - _s0 > 0.04:
            add_trim(f"plinth-front-{_sidx}", (facade_x + direction * (0.015 - trim_in), (_s0 + _s1) * 0.5, 0.45), (0.03, _s1 - _s0, 0.9))
    for _pkey, (_py0, _py1) in storefront.items():
        add_trim(f"plinth-under-{_pkey}", (facade_x + direction * (0.015 - trim_in), (_py0 + _py1) * 0.5, 0.25), (0.03, abs(_py1 - _py0), 0.50))
    add_trim("plinth-a", (facade_x - direction * width * 0.5, -depth * 0.5 - 0.03, 0.45), (width, 0.12, 0.9))
    add_trim("plinth-b", (facade_x - direction * width * 0.5, depth * 0.5 + 0.03, 0.45), (width, 0.12, 0.9))
    # Belt course across the facade, like the neighbouring procedural buildings.
    add_trim("belt", (facade_x + direction * 0.06, 0, 3.62), (0.18, depth + 0.06, 0.22))
    # Three-band cornice at the roof line.
    add_trim("cornice-shadow", (facade_x + direction * 0.05, 0, height - 0.05), (0.14, depth + 0.08, 0.14))
    add_trim("cornice-band", (facade_x - direction * width * 0.5, 0, height + 0.1), (width + 0.3, depth + 0.24, 0.18))
    add_trim("cornice-cap", (facade_x - direction * width * 0.5, 0, height + 0.32), (width + 0.36, depth + 0.3, 0.12))

    # Upper window surrounds (attached to the wall, protruding outward).
    for wy in window_rows:
        for wz in window_columns:
            add_trim("win-lintel", (facade_x + direction * 0.07, wz, wy + window_h * 0.5 + 0.08), (0.2, window_w + 0.25, 0.14))
            add_trim("win-sill", (facade_x + direction * 0.09, wz, wy - window_h * 0.5 - 0.05), (0.22, window_w + 0.33, 0.1))
            add_trim("win-jamb-a", (facade_x + direction * 0.05, wz - window_w * 0.5 - 0.05, wy), (0.12, 0.1, window_h + 0.24))
            add_trim("win-jamb-b", (facade_x + direction * 0.05, wz + window_w * 0.5 + 0.05, wy), (0.12, 0.1, window_h + 0.24))

    # --- seamless walk-in interior shell (stone plaster + ceiling) --------
    # Brick inner faces sit at u = 0.25, u = width - 0.25, |y| = depth/2 - 0.25.
    # Every liner sits 2cm off brick (wall_clearance) and buries edges >=1cm
    # into neighbours so zero faces share a plane inside or outside.
    floor_top = 0.19  # 1cm proud of the 0.18 sidewalk (flush, no z-fighting)
    ceil_bot = 3.30
    ceil_top = 3.42
    inner_u = width - wall_t
    inner_y = depth * 0.5 - wall_t
    liner_t = 0.02
    liner_u_front = wall_t + wall_clearance  # 0.27..0.29
    liner_u_back = inner_u - wall_clearance - liner_t  # 5.71..5.73

    interior_floor_parts = []
    if is_barber:
        # Leave the north stairwell shaft (py 2.90..4.75, worldZ -11.75..-9.90) open vertically
        # so climbing from Y=0.19m to Y=3.55m never clips the ground-floor ceiling.
        interior_floor_parts.append(u_box("int-ceiling", wall_t - 0.01, inner_u + 0.01, -(inner_y + 0.01), 2.90, ceil_bot, ceil_top, interior_floor_mat))
        interior_floor_parts.append(u_box("int-stair-partition", wall_t - 0.01, inner_u + 0.01, 2.86, 2.98, floor_top, ceil_top, interior_floor_mat))
    else:
        interior_floor_parts.append(u_box("int-ceiling", wall_t - 0.01, inner_u + 0.01, -(inner_y + 0.01), inner_y + 0.01, ceil_bot, ceil_top, interior_floor_mat))
    interior_floor_parts.append(u_box("int-liner-back", liner_u_back, liner_u_back + liner_t, -(inner_y + 0.01), inner_y + 0.01, 0.15, ceil_bot + 0.04, interior_floor_mat))
    interior_floor_parts.append(u_box("int-liner-side-a", liner_u_front + 0.01, liner_u_back + 0.01, -(inner_y - wall_clearance), -(inner_y - wall_clearance - liner_t), 0.15, ceil_bot + 0.04, interior_floor_mat))
    interior_floor_parts.append(u_box("int-liner-side-b", liner_u_front + 0.01, liner_u_back + 0.01, inner_y - wall_clearance - liner_t, inner_y - wall_clearance, 0.15, ceil_bot + 0.04, interior_floor_mat))

    front_liner = u_box("int-liner-front", liner_u_front, liner_u_front + liner_t, -(inner_y + 0.01), inner_y + 0.01, 0.15, ceil_bot + 0.04, interior_floor_mat)
    apply_boolean(front_liner, make_aperture_cutters("aperture-cutters-liner", include_upper=False))
    interior_floor_parts.append(front_liner)

    # Interior stone tops + ceiling diffuser + shelf product blocks.
    if is_barber:
        # Flanking grooming counter tops (leave wide center aisle y=-1.35..1.35 clear for mirror!)
        trim_parts.append(u_box("counter-a-top", 5.02, 5.68, -3.68, -1.37, 0.93, 0.97, stone_mat))
        trim_parts.append(u_box("counter-b-top", 5.02, 5.68, 1.37, 3.68, 0.93, 0.97, stone_mat))
        # Ceiling fixture diffuser
        trim_parts.append(u_box("ceiling-light-diffuser", 2.26, 3.34, -0.39, 0.39, 3.215, 3.235, stone_mat))
    elif is_records:
        # Warm stone trim band behind wall poster bays + ceiling fixture diffuser
        trim_parts.append(u_box("records-display-ledge", 5.50, 5.69, -3.40, 3.40, 1.32, 1.38, stone_mat))
        trim_parts.append(u_box("ceiling-light-diffuser", 2.26, 3.34, -0.39, 0.39, 3.215, 3.235, stone_mat))
    elif is_diner:
        # Classic lunch counter stone/laminate overhanging top + ceiling light diffuser.
        # Menu board face shares the awning atlas primitive so material count stays 8/8.
        trim_parts.append(u_box("diner-counter-top", 3.55, 4.30, -3.10, 1.95, 1.00, 1.06, stone_mat))
        trim_parts.append(u_box("ceiling-light-diffuser", 2.26, 3.34, -0.39, 0.39, 3.215, 3.235, stone_mat))
    else:
        # Back prescription counter top (overhangs 0.03 on every side).
        trim_parts.append(u_box("counter-back-top", 4.27, 4.93, -3.03, 3.03, 1.05, 1.09, stone_mat))
        # Checkout counter top (off the doorway corridor).
        trim_parts.append(u_box("counter-checkout-top", 1.47, 2.13, 1.47, 3.33, 1.00, 1.04, stone_mat))
        # Ceiling fixture diffuser (top 5mm buried in metal frame bottom at 3.23).
        trim_parts.append(u_box("ceiling-light-diffuser", 2.26, 3.34, -0.39, 0.39, 3.215, 3.235, stone_mat))
        # Side shelf product blocks (inset from uprights and front/back edges).
        shelf_z_centers = (0.80, 1.25, 1.70, 2.15)
        bay_u_pairs = ((1.38, 1.62), (1.72, 1.94), (2.28, 2.52), (2.64, 2.86), (3.18, 3.42), (3.52, 3.74))
        if not omit_placeholder_goods:
            for side_label, y_sign in (("a", -1.0), ("b", 1.0)):
                y_prod_0 = y_sign * 4.44
                y_prod_1 = y_sign * 4.62
                y_lo, y_hi = min(y_prod_0, y_prod_1), max(y_prod_0, y_prod_1)
                for s_idx, sz in enumerate(shelf_z_centers):
                    for b_idx, (bu0, bu1) in enumerate(bay_u_pairs):
                        if (s_idx + b_idx) % 2 == 0:
                            prod_h = 0.16 + 0.04 * ((s_idx * 3 + b_idx) % 3)
                            trim_parts.append(u_box(
                                f"shelf-prod-{side_label}-{s_idx}-{b_idx}",
                                bu0, bu1, y_lo, y_hi, sz + 0.015, sz + 0.015 + prod_h, stone_mat
                            ))

    trim = join_objects(trim_parts, f"{prefix}-stone-trim")
    clean_mesh(trim, weld=0)
    shade_flat(trim)
    cube_project(trim, 1.5)

    # --- storefront framing, door frame, signboard ------------------------
    metal_parts = []
    glass_parts = []
    upper_glass_parts = []
    interior_parts = []

    def add_metal(name, center, size):
        metal_parts.append(box_object(name, center, size, metal_mat))

    def add_glass(bucket, name, center, size, material):
        bucket.append(box_object(name, center, size, material))

    frame_in = 0.01
    sleeve_u0, sleeve_u1 = -0.015, liner_u_front + liner_t + 0.005
    for key, (y0, y1) in storefront.items():
        y_lo, y_hi = min(y0, y1), max(y0, y1)
        cy = (y_lo + y_hi) * 0.5
        # Full-depth sleeve bridges outer brick, 2cm gap, and inner liner; protrudes 1.5cm only.
        metal_parts.append(u_box(f"shop-head-{key}", sleeve_u0, sleeve_u1, y_lo - 0.03, y_hi + 0.03, 2.43, 2.55, metal_mat))
        metal_parts.append(u_box(f"shop-sill-{key}", sleeve_u0, sleeve_u1, y_lo - 0.03, y_hi + 0.03, 0.48, 0.59, metal_mat))
        metal_parts.append(u_box(f"shop-jamb-a-{key}", sleeve_u0, sleeve_u1, y_lo - 0.03, y_lo + 0.06, 0.59, 2.43, metal_mat))
        metal_parts.append(u_box(f"shop-jamb-b-{key}", sleeve_u0, sleeve_u1, y_hi - 0.06, y_hi + 0.03, 0.59, 2.43, metal_mat))
        # Stagger transom/mullion depth so no faces share a plane at the intersection.
        metal_parts.append(u_box(f"shop-transom-{key}", 0.01, 0.07, y_lo + 0.06, y_hi - 0.06, 2.08, 2.14, metal_mat))
        metal_parts.append(u_box(f"shop-mullion-{key}", 0.015, 0.065, cy - 0.035, cy + 0.035, 0.59, 2.43, metal_mat))
        # Single BLEND glass pane >= 6cm behind mullions and >= 11cm from inner liner.
        glass_parts.append(u_box(f"shop-glass-{key}", 0.13, 0.145, y_lo + 0.06, y_hi - 0.06, 0.59, 2.43, glass_mat))

    # Full-depth door sleeve closes the brick-to-liner gap while leaving 1.6m open.
    metal_parts.append(u_box("door-jamb-a", sleeve_u0, sleeve_u1, door_y - door_w * 0.5 - 0.10, door_y - door_w * 0.5, 0.0, door_h, metal_mat))
    metal_parts.append(u_box("door-jamb-b", sleeve_u0, sleeve_u1, door_y + door_w * 0.5, door_y + door_w * 0.5 + 0.10, 0.0, door_h, metal_mat))
    metal_parts.append(u_box("door-head", sleeve_u0, sleeve_u1, door_y - door_w * 0.5 - 0.10, door_y + door_w * 0.5 + 0.10, door_h, door_h + 0.14, metal_mat))
    # Threshold stops 8mm below floor_top (0.19) and 2mm proud of sidewalk (0.18).
    metal_parts.append(u_box(
        "door-threshold", -0.02, wall_t + 0.01,
        door_y - (door_w * 0.5 - 0.005), door_y + (door_w * 0.5 - 0.005),
        0.03, 0.182, metal_mat
    ))
    if stair_door is not None:
        sd0, sd1, sdh = stair_door
        metal_parts.append(u_box("stair-door-jamb-a", sleeve_u0, sleeve_u1, sd0 - 0.08, sd0, 0.0, sdh, metal_mat))
        metal_parts.append(u_box("stair-door-jamb-b", sleeve_u0, sleeve_u1, sd1, sd1 + 0.08, 0.0, sdh, metal_mat))
        metal_parts.append(u_box("stair-door-head", sleeve_u0, sleeve_u1, sd0 - 0.08, sd1 + 0.08, sdh, sdh + 0.12, metal_mat))
        metal_parts.append(u_box("stair-door-threshold", -0.02, wall_t + 0.01, sd0 + 0.005, sd1 - 0.005, 0.03, 0.182, metal_mat))

    # Signboard backing slab (the legible text overlay stays a Three.js canvas
    # texture parented under the same root, so it hides with the building).
    # 1cm inward nudge buries the back face inside the brick shell.
    metal_parts.append(box_object(
        "signboard-backing",
        (facade_x + direction * (0.07 - frame_in), 0, 3.18),
        (0.14, depth * 0.64, 0.5),
        sign_mat
    ))

    # Checkout cash register block (pharmacy) OR mirror frame + barber pole (barber).
    if is_barber:
        # Full-length mirror frame on back wall (u=5.61..5.69), clear unobstructed aisle!
        metal_parts.append(u_box("mirror-frame-top", 5.60, 5.70, -1.03, 1.03, 2.28, 2.36, metal_mat))
        metal_parts.append(u_box("mirror-frame-bot", 5.60, 5.70, -1.03, 1.03, 0.22, 0.30, metal_mat))
        metal_parts.append(u_box("mirror-frame-a", 5.60, 5.70, -1.03, -0.95, 0.30, 2.28, metal_mat))
        metal_parts.append(u_box("mirror-frame-b", 5.60, 5.70, 0.95, 1.03, 0.30, 2.28, metal_mat))
        # Barber pole bracket flanking exterior doorway
        metal_parts.append(u_box("barber-pole-cap-top", -0.18, -0.02, door_y + 1.00, door_y + 1.16, 1.88, 1.98, metal_mat))
        metal_parts.append(u_box("barber-pole-cap-bot", -0.18, -0.02, door_y + 1.00, door_y + 1.16, 1.08, 1.18, metal_mat))
        interior_floor_parts.append(u_box("barber-pole-core", -0.16, -0.04, door_y + 1.02, door_y + 1.14, 1.18, 1.88, interior_floor_mat))
    elif is_records:
        # Framed fictional LP poster rails along back wall (no external textures)
        for py in (-2.5, -0.85, 0.85, 2.5):
            metal_parts.append(u_box(f"poster-frame-{py:.2f}", 5.62, 5.69, py - 0.42, py + 0.42, 1.56, 2.40, metal_mat))
            interior_parts.append(u_box(f"poster-inner-{py:.2f}", 5.60, 5.63, py - 0.36, py + 0.36, 1.62, 2.34, interior_wood_mat))
    elif is_diner:
        # Chrome frame around rear menu board + backing + Grid Viper retro arcade cabinet body
        metal_parts.append(u_box("menu-frame-back", 5.60, 5.69, -2.26, 2.26, 1.65, 2.67, metal_mat))
        metal_parts.append(u_box("menu-frame-top", 5.55, 5.69, -2.26, 2.26, 2.60, 2.67, metal_mat))
        metal_parts.append(u_box("menu-frame-bot", 5.55, 5.69, -2.26, 2.26, 1.65, 1.72, metal_mat))
        metal_parts.append(u_box("menu-frame-a", 5.55, 5.69, -2.26, -2.19, 1.72, 2.60, metal_mat))
        metal_parts.append(u_box("menu-frame-b", 5.55, 5.69, 2.19, 2.26, 1.72, 2.60, metal_mat))
        # Retro upright arcade cabinet silhouette (Grid Viper) at back corner clear of counter/door
        metal_parts.append(u_box("arcade-body", 4.72, 5.42, -4.38, -3.66, floor_top, 1.88, metal_mat))
        interior_parts.append(u_box("arcade-marquee", 4.66, 4.78, -4.36, -3.68, 1.60, 1.84, interior_wood_mat))
        metal_parts.append(u_box("arcade-ctrl", 4.50, 4.72, -4.34, -3.70, 0.96, 1.06, metal_mat))
    elif not omit_placeholder_goods:
        metal_parts.append(u_box("checkout-register", 1.64, 1.96, 2.72, 3.08, 1.04, 1.28, metal_mat))
    metal_parts.append(u_box("ceiling-light-frame", 2.20, 3.40, -0.45, 0.45, 3.23, 3.31, metal_mat))

    # Upper window glass + dark backing (reuses metal slot to stay <= 8 mats).
    # For Empire Barber's 2nd floor (floor_idx == 1), skip opaque backing and
    # use clear storefront glass so the piano apartment looks straight down onto Atlantic Ave.
    for floor_idx, wy in enumerate(window_rows, start=1):
        open_apt_window = is_barber and floor_idx == 1
        for wz in window_columns:
            if open_apt_window:
                add_glass(glass_parts, "apt-win-glass", (facade_x - direction * 0.11, wz, wy), (0.016, window_w - 0.02, window_h - 0.02), glass_mat)
            else:
                add_glass(upper_glass_parts, "win-glass", (facade_x - direction * 0.11, wz, wy), (0.02, window_w - 0.02, window_h - 0.02), upper_glass_mat)
                metal_parts.append(box_object(
                    "win-backing",
                    (facade_x - direction * (wall_t + 0.14), wz, wy),
                    (0.28, window_w + 0.06, window_h + 0.06),
                    metal_mat
                ))
            # Thin sash cross attached to the glass plane.
            add_metal("win-mullion-v", (facade_x - direction * 0.045, wz, wy), (0.04, 0.05, window_h - 0.04))
            add_metal("win-mullion-h", (facade_x - direction * 0.045, wz, wy), (0.05, window_w - 0.04, 0.05))

    # --- seamless walk-in interior floor & pine furnishings ---------------
    # Floor spans brick-to-brick (buried 1cm into inner brick faces) at z=0.19.
    interior_floor_parts.append(u_box(
        "int-floor", wall_t - 0.01, inner_u + 0.01, -(inner_y + 0.01), inner_y + 0.01,
        0.03, floor_top, interior_floor_mat
    ))
    if is_barber:
        # Grooming counters flanking center mirror aisle
        interior_parts.append(u_box("counter-a-body", 5.05, 5.66, -3.65, -1.40, floor_top, 0.93, interior_wood_mat))
        interior_parts.append(u_box("counter-b-body", 5.05, 5.66, 1.40, 3.65, floor_top, 0.93, interior_wood_mat))
        # Two flanking barber chairs (pedestal base, cushion seat, backrest)
        for label, yc in (("a", -2.55), ("b", 2.55)):
            metal_parts.append(u_box(f"chair-{label}-base", 3.92, 4.44, yc - 0.26, yc + 0.26, floor_top, 0.46, metal_mat))
            interior_parts.append(u_box(f"chair-{label}-seat", 3.86, 4.46, yc - 0.30, yc + 0.30, 0.46, 0.62, interior_wood_mat))
            interior_parts.append(u_box(f"chair-{label}-back", 3.86, 4.02, yc - 0.28, yc + 0.28, 0.62, 1.18, interior_wood_mat))
            metal_parts.append(u_box(f"chair-{label}-footrest", 4.46, 4.66, yc - 0.22, yc + 0.22, 0.28, 0.34, metal_mat))
        # Waiting bench moved to south side wall so north vestibule stays open for the 2nd-floor stairs
        interior_parts.append(u_box("wait-bench-seat", 1.55, 3.55, -4.65, -4.10, 0.48, 0.56, interior_wood_mat))
        interior_parts.append(u_box("wait-bench-back", 1.55, 3.55, -4.65, -4.53, 0.56, 1.02, interior_wood_mat))
        metal_parts.append(u_box("wait-bench-leg-a", 1.68, 1.80, -4.61, -4.14, floor_top, 0.48, metal_mat))
        metal_parts.append(u_box("wait-bench-leg-b", 3.30, 3.42, -4.61, -4.14, floor_top, 0.48, metal_mat))
    elif is_records:
        # Side wooden LP wall racks (wide center aisle stays clear for GLB record bins & turntable)
        for side_label, y_sign in (("a", -1.0), ("b", 1.0)):
            ya, yb = y_sign * 4.30, y_sign * 4.69
            y_lo, y_hi = min(ya, yb), max(ya, yb)
            interior_parts.append(u_box(f"lp-rack-{side_label}-base", 1.00, 4.40, y_lo, y_hi, floor_top, 1.05, interior_wood_mat))
            interior_parts.append(u_box(f"lp-rack-{side_label}-back", 1.00, 4.40, (y_lo if y_sign < 0 else y_hi - 0.08), (y_lo + 0.08 if y_sign < 0 else y_hi), 1.05, 2.25, interior_wood_mat))
    elif is_diner:
        # Classic diner counter base with warm wood wainscot + pass-through kitchen shelf
        interior_parts.append(u_box("diner-counter-base", 3.65, 4.26, -3.06, 1.91, floor_top, 1.00, interior_wood_mat))
        interior_parts.append(u_box("diner-back-shelf", 5.20, 5.69, -2.50, 2.30, 0.90, 1.02, interior_wood_mat))
        metal_parts.append(u_box("diner-footrail", 3.46, 3.54, -2.90, 1.80, 0.34, 0.39, metal_mat))
    else:
        # Back prescription counter body.
        interior_parts.append(u_box("counter-back-body", 4.30, 4.90, -3.00, 3.00, floor_top, 1.05, interior_wood_mat))
        # Back shelf unit (u 5.35..5.69, 2cm clear of back liner at 5.71).
        for y_c in (-2.58, 0.0, 2.58):
            interior_parts.append(u_box(f"back-shelf-upright-{y_c:.2f}", 5.35, 5.69, y_c - 0.02, y_c + 0.02, floor_top, 2.60, interior_wood_mat))
        for b_idx, z_c in enumerate((0.60, 1.08, 1.56, 2.04, 2.52)):
            interior_parts.append(u_box(f"back-shelf-board-{b_idx}", 5.36, 5.68, -2.59, 2.59, z_c - 0.015, z_c + 0.015, interior_wood_mat))
        # Side shelving units (both sides, 2cm clear of side liners at +/-4.71).
        for side_label, y_sign in (("a", -1.0), ("b", 1.0)):
            ya, yb = y_sign * 4.25, y_sign * 4.69
            y_lo, y_hi = min(ya, yb), max(ya, yb)
            interior_parts.append(u_box(f"side-shelf-{side_label}-plinth", 1.21, 3.89, y_lo + 0.01, y_hi - 0.01, floor_top, 0.35, interior_wood_mat))
            for u_c in (1.22, 2.10, 3.00, 3.88):
                interior_parts.append(u_box(f"side-shelf-{side_label}-upright-{u_c:.2f}", u_c - 0.02, u_c + 0.02, y_lo, y_hi, floor_top, 2.35, interior_wood_mat))
            for s_idx, sz in enumerate(shelf_z_centers):
                interior_parts.append(u_box(f"side-shelf-{side_label}-board-{s_idx}", 1.21, 3.89, y_lo + 0.01, y_hi - 0.01, sz - 0.015, sz + 0.015, interior_wood_mat))
        # Checkout counter body (off doorway corridor).
        interior_parts.append(u_box("counter-checkout-body", 1.50, 2.10, 1.50, 3.30, floor_top, 1.00, interior_wood_mat))

    metal = join_objects(metal_parts, "pharmacy-storefront-metal")
    clean_mesh(metal, weld=0)
    shade_flat(metal)

    storefront_glass = join_objects(glass_parts, "pharmacy-storefront-glass")
    clean_mesh(storefront_glass, weld=0)
    shade_flat(storefront_glass)

    upper_glass = join_objects(upper_glass_parts, "pharmacy-window-glass")
    clean_mesh(upper_glass, weld=0)
    shade_flat(upper_glass)

    interior = join_objects(interior_parts, "pharmacy-interior")
    clean_mesh(interior, weld=0)
    shade_flat(interior)
    cube_project(interior, 1.2)

    interior_floor = join_objects(interior_floor_parts, "pharmacy-interior-floor")
    clean_mesh(interior_floor, weld=0)
    shade_flat(interior_floor)
    cube_project(interior_floor, 1.5)

    # --- striped awning ---------------------------------------------------
    # Recess inner edge slightly into the wall so its back face is not coplanar
    # with the brick facade (z-fighting).
    inner_x = facade_x - direction * wall_clearance
    outer_x = facade_x + direction * 0.55
    top_inner, top_outer = 2.88, 2.62
    thick = 0.05
    aw_verts = [
        (inner_x, -depth * 0.32, top_inner - thick), (outer_x, -depth * 0.32, top_outer - thick),
        (outer_x, depth * 0.32, top_outer - thick), (inner_x, depth * 0.32, top_inner - thick),
        (inner_x, -depth * 0.32, top_inner), (outer_x, -depth * 0.32, top_outer),
        (outer_x, depth * 0.32, top_outer), (inner_x, depth * 0.32, top_inner)
    ]
    awning = mesh_object("pharmacy-awning", aw_verts, BOX_FACES, awning_mat)
    valance = box_object(
        "awning-valance", (outer_x + direction * 0.02, 0, top_outer - 0.13),
        (0.04, depth * 0.64, 0.22), awning_mat
    )
    awning = join_objects([awning, valance], "pharmacy-awning")
    clean_mesh(awning, weld=0)
    shade_flat(awning)
    # Custom world-space UVs: stripes run along the street (Blender Y), so the
    # stripe repeat stays 0.4m regardless of face orientation.
    uv_layer = awning.data.uv_layers.new(name="UVMap")
    for poly in awning.data.polygons:
        nx, ny, nz = poly.normal
        for loop_index in poly.loop_indices:
            co = awning.data.vertices[awning.data.loops[loop_index].vertex_index].co
            if abs(nz) > abs(nx) and abs(nz) > abs(ny):
                u, v = co.y, co.x
            else:
                u, v = co.y, co.z
            if is_diner:
                # Top half (V in [0.54, 0.96]) carries the canvas stripes.
                v_mapped = 0.54 + (((v * 0.25) % 1.0) * 0.42)
                uv_layer.data[loop_index].uv = (u / 3.2, v_mapped)
            else:
                uv_layer.data[loop_index].uv = (u / 3.2, v)
    if is_diner:
        # Crisp painted menu board plane mounted 1.5cm proud of menu-frame-back.
        menu_x = ix(5.582)
        menu_verts = [
            (menu_x, -2.19, 1.72),
            (menu_x, 2.19, 1.72),
            (menu_x, 2.19, 2.60),
            (menu_x, -2.19, 2.60),
        ]
        # Face inward toward the diner interior (-direction along X).
        menu_faces = [(0, 1, 2, 3)] if direction < 0 else [(1, 0, 3, 2)]
        # Flip U on menu face when looking from interior (+X facing -X) so text reads left-to-right!
        menu_uvs = [(1.0, 0.0), (0.0, 0.0), (0.0, 0.5), (1.0, 0.5)] if direction < 0 else [(0.0, 0.0), (1.0, 0.0), (1.0, 0.5), (0.0, 0.5)]
        menu_obj = mesh_object("diner-menu-face", menu_verts, menu_faces, awning_mat)
        muv = menu_obj.data.uv_layers.new(name="UVMap")
        for lp_idx, uv in zip(menu_obj.data.polygons[0].loop_indices, menu_uvs):
            muv.data[lp_idx].uv = uv
        awning = join_objects([awning, menu_obj], "pharmacy-awning")
        clean_mesh(awning, weld=0)
        shade_flat(awning)

    # --- hierarchy + Smart Object schema v1 + export ---------------------
    root = bpy.data.objects.new(building["id"], None)
    root.empty_display_type = 'PLAIN_AXES'
    root["smartSchema"] = 1
    root["buildingId"] = building["id"]
    root["seamlessWalkIn"] = True
    link_object(root)
    for child in [shell, trim, metal, storefront_glass, upper_glass, interior, interior_floor, awning]:
        if child is not None:
            parent_keep_local(child, root)

    smart_nodes = []

    def blender_facing_to_gltf(facing_b):
        fx, fy = float(facing_b[0]), float(facing_b[1])
        length = math.hypot(fx, fy)
        if length < 1e-8:
            return [0.0, 0.0, 1.0]
        return [round(fx / length, 6), 0.0, round(-fy / length, 6)]

    def add_smart_collider(name, center_b, size_b, tag, blocks_camera=True, blocks_player=True):
        obj = bpy.data.objects.new(name, None)
        obj.empty_display_type = 'CUBE'
        obj.location = (float(center_b[0]), float(center_b[1]), float(center_b[2]))
        obj.rotation_euler = (0.0, 0.0, 0.0)
        obj.scale = (1.0, 1.0, 1.0)
        obj["smartSchema"] = 1
        obj["role"] = "collider"
        obj["shape"] = "box"
        # Blender (bx, by, bz) -> glTF local Y-up [bx, bz, by].
        obj["size"] = [round(float(size_b[0]), 6), round(float(size_b[2]), 6), round(float(size_b[1]), 6)]
        obj["tag"] = tag
        obj["blocksCamera"] = bool(blocks_camera)
        obj["blocksPlayer"] = bool(blocks_player)
        link_object(obj)
        parent_keep_local(obj, root)
        smart_nodes.append(obj)
        return obj

    def add_u_collider(name, u0, u1, y0, y1, z0, z1, tag, blocks_camera=True, blocks_player=True):
        return add_smart_collider(
            name,
            ((ix(u0) + ix(u1)) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5),
            (abs(u1 - u0), abs(y1 - y0), abs(z1 - z0)),
            tag,
            blocks_camera=blocks_camera,
            blocks_player=blocks_player
        )

    def add_smart_anchor(name, pos_b, facing_b, kind, **props):
        obj = bpy.data.objects.new(name, None)
        obj.empty_display_type = 'CUBE'
        obj.location = (float(pos_b[0]), float(pos_b[1]), float(pos_b[2]))
        obj.rotation_euler = (0.0, 0.0, 0.0)
        obj.scale = (1.0, 1.0, 1.0)
        obj["smartSchema"] = 1
        obj["role"] = "anchor"
        obj["kind"] = kind
        if facing_b is not None:
            obj["facing"] = blender_facing_to_gltf(facing_b)
        for key, value in props.items():
            obj[key] = value
        link_object(obj)
        parent_keep_local(obj, root)
        smart_nodes.append(obj)
        return obj

    # Colliders: doorway corridor [door_y - door_w/2, door_y + door_w/2] stays open.
    add_u_collider("col_wall_front_a", 0.0, wall_t, -depth * 0.5, door_y - door_w * 0.5, 0.0, height, "wall", True, True)
    if stair_door is not None:
        sd0, sd1, _ = stair_door
        add_u_collider("col_wall_front_b", 0.0, wall_t, door_y + door_w * 0.5, sd0, 0.0, height, "wall", True, True)
        add_u_collider("col_wall_front_c", 0.0, wall_t, sd1, depth * 0.5, 0.0, height, "wall", True, True)
    else:
        add_u_collider("col_wall_front_b", 0.0, wall_t, door_y + door_w * 0.5, depth * 0.5, 0.0, height, "wall", True, True)
    add_u_collider("col_wall_back", inner_u, width, -depth * 0.5, depth * 0.5, 0.0, height, "wall", True, True)
    add_u_collider("col_wall_side_a", 0.0, width, -depth * 0.5, -inner_y, 0.0, height, "wall", True, True)
    add_u_collider("col_wall_side_b", 0.0, width, inner_y, depth * 0.5, 0.0, height, "wall", True, True)
    add_u_collider("col_ceiling_ground", wall_t, inner_u, -inner_y, inner_y, ceil_bot, ceil_top, "ceiling", True, False)
    if is_barber:
        add_u_collider("col_counter_a", 5.02, 5.68, -3.68, -1.37, floor_top, 0.97, "counter", False, True)
        add_u_collider("col_counter_b", 5.02, 5.68, 1.37, 3.68, floor_top, 0.97, "counter", False, True)
        add_u_collider("col_chair_a", 3.86, 4.66, -2.85, -2.25, floor_top, 1.18, "shelf", False, True)
        add_u_collider("col_chair_b", 3.86, 4.66, 2.25, 2.85, floor_top, 1.18, "shelf", False, True)
        add_u_collider("col_bench_wait", 1.55, 3.55, -4.65, -4.10, floor_top, 1.02, "shelf", False, True)
        # Ground-floor partition wall separating Empire Barber from the north stairwell vestibule.
        add_u_collider("col_stair_partition", wall_t, inner_u, 2.86, 2.98, floor_top, ceil_top, "wall", True, True)

        add_smart_anchor(
            "anchor_door_entry", (ix(0.12), door_y, floor_top), (-direction, 0.0), "door-entry",
            interactable=False, radius=0.8, width=door_w, zoneId=home["id"], cue="greeting"
        )
        add_smart_anchor(
            "anchor_mirror_01", (ix(5.58), 0.0, 1.29), (direction, 0.0), "mirror",
            interactable=False, radius=4.5, width=1.90, height=1.98
        )
        add_smart_anchor(
            "anchor_barber_browse", (ix(3.05), 0.0, floor_top), (-direction, 0.0), "browse",
            interactable=True, radius=1.4, action="storefront-card",
            storefrontId=building["id"], prompt="BROWSE THE BARBER SHOP"
        )
        add_smart_anchor(
            "anchor_light_ceiling_01", (ix(2.80), 0.0, 3.20), None, "light",
            interactable=False, radius=3.5,
            lightColor=[1.0, 0.90, 0.72], lightIntensity=1.35,
            lightDistance=7.5, lightDecay=1.5, pooled=True
        )
    elif is_records:
        # Records colliders: back listening counter + side LP racks (center bins added via GLB props)
        add_u_collider("col_counter_records", 4.55, 5.30, -0.95, 0.95, floor_top, 1.12, "counter", False, True)
        add_u_collider("col_rack_side_a", 1.00, 4.40, -4.69, -4.30, floor_top, 2.25, "shelf", False, True)
        add_u_collider("col_rack_side_b", 1.00, 4.40, 4.30, 4.69, floor_top, 2.25, "shelf", False, True)
        add_u_collider("col_bin_a", 1.75, 2.38, -2.95, -1.70, floor_top, 1.05, "shelf", False, True)
        add_u_collider("col_bin_b", 1.75, 2.38, 1.70, 2.95, floor_top, 1.05, "shelf", False, True)

        add_smart_anchor(
            "anchor_door_entry", (ix(0.12), door_y, floor_top), (-direction, 0.0), "door-entry",
            interactable=False, radius=0.8, width=door_w, zoneId=home["id"], cue="greeting"
        )
        add_smart_anchor(
            "anchor_records_browse", (ix(3.25), -2.10, floor_top), (-direction, 0.0), "browse",
            interactable=True, radius=1.5, action="storefront-card",
            storefrontId=building["id"], prompt="BROWSE NEEDLE & GROOVE RECORDS"
        )
        add_smart_anchor(
            "anchor_turntable_01", (ix(4.15), 0.0, floor_top), (-direction, 0.0), "music",
            interactable=True, radius=2.1, action="music-toggle",
            prompt="PLAY / PAUSE TURNTABLE GROOVE"
        )
        add_smart_anchor(
            "anchor_light_ceiling_01", (ix(2.80), 0.0, 3.20), None, "light",
            interactable=False, radius=3.5,
            lightColor=[1.0, 0.80, 0.56], lightIntensity=1.30,
            lightDistance=7.5, lightDecay=1.5, pooled=True
        )
    elif is_diner:
        # Diner colliders: lunch counter + booth footprints + arcade cabinet + jukebox corner
        add_u_collider("col_counter_diner", 3.55, 4.30, -3.10, 1.95, floor_top, 1.06, "counter", False, True)
        add_u_collider("col_booth_a", 1.05, 2.65, -2.95, -1.20, floor_top, 1.02, "shelf", False, True)
        add_u_collider("col_booth_b", 1.05, 2.65, -0.75, 1.00, floor_top, 1.02, "shelf", False, True)
        add_u_collider("col_arcade_01", 4.50, 5.42, -4.38, -3.66, floor_top, 1.88, "shelf", False, True)
        add_u_collider("col_jukebox_01", 4.55, 5.25, 3.60, 4.48, floor_top, 1.56, "shelf", False, True)

        add_smart_anchor(
            "anchor_door_entry", (ix(0.12), door_y, floor_top), (-direction, 0.0), "door-entry",
            interactable=False, radius=0.8, width=door_w, zoneId=home["id"], cue="greeting"
        )
        add_smart_anchor(
            "anchor_diner_browse", (ix(3.05), 0.2, floor_top), (-direction, 0.0), "browse",
            interactable=True, radius=1.5, action="storefront-card",
            storefrontId=building["id"], prompt="VIEW MARINA DINER MENU"
        )
        add_smart_anchor(
            "anchor_jukebox_01", (ix(4.10), 3.90, floor_top), (-direction, 0.0), "music",
            interactable=True, radius=2.2, action="music-toggle",
            prompt="PLAY / PAUSE DINER JUKEBOX"
        )
        add_smart_anchor(
            "anchor_arcade_01", (ix(4.05), -3.95, floor_top), (-direction, 0.0), "arcade",
            interactable=True, radius=2.0, action="arcade",
            prompt="PLAY GRID VIPER · 1 TOKEN"
        )
        add_smart_anchor(
            "anchor_light_ceiling_01", (ix(2.80), 0.0, 3.20), None, "light",
            interactable=False, radius=3.5,
            lightColor=[1.0, 0.78, 0.50], lightIntensity=0.92,
            lightDistance=7.2, lightDecay=1.7, pooled=True
        )
    else:
        add_u_collider("col_counter_back", 4.27, 4.93, -3.03, 3.03, floor_top, 1.09, "counter", False, True)
        add_u_collider("col_counter_checkout", 1.47, 2.13, 1.47, 3.33, floor_top, 1.04, "counter", False, True)
        add_u_collider("col_shelf_back", 5.35, 5.69, -2.60, 2.60, floor_top, 2.60, "shelf", False, True)
        add_u_collider("col_shelf_side_a", 1.20, 3.90, -4.69, -4.25, floor_top, 2.35, "shelf", False, True)
        add_u_collider("col_shelf_side_b", 1.20, 3.90, 4.25, 4.69, floor_top, 2.35, "shelf", False, True)

        # Smart Object anchors.
        # zone/greeting/light cue only, NOT a teleport.
        add_smart_anchor(
            "anchor_door_entry", (ix(0.12), door_y, floor_top), (-direction, 0.0), "door-entry",
            interactable=False, radius=0.8, width=door_w, zoneId=home["id"], cue="greeting"
        )
        add_smart_anchor(
            "anchor_counter_browse", (ix(3.75), 0.0, floor_top), (-direction, 0.0), "browse",
            interactable=True, radius=1.4, action="storefront-card",
            storefrontId=building["id"], prompt="BROWSE THE PHARMACY COUNTER"
        )
        add_smart_anchor(
            "anchor_counter_clerk", (ix(5.12), 0.0, floor_top), (direction, 0.0), "npc-idle",
            interactable=False, radius=0.6, clipHint="standing_idle", altClipHint="bored"
        )
        add_smart_anchor(
            "anchor_shelf_01", (ix(2.55), -3.80, floor_top), (0.0, -1.0), "inspect",
            interactable=True, radius=1.2, prompt="BROWSE THE SHELF"
        )
        # Must reuse the unified <= 4 PointLight pool, never create a new light.
        add_smart_anchor(
            "anchor_light_ceiling_01", (ix(2.80), 0.0, 3.20), None, "light",
            interactable=False, radius=3.5,
            lightColor=[1.0, 0.85, 0.63], lightIntensity=1.2,
            lightDistance=7.0, lightDecay=1.6, pooled=True
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_extras=True
    )

    mesh_objects = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    tris = sum(len(o.data.loop_triangles) if o.data.loop_triangles else 0 for o in mesh_objects)
    print(f"[build-brooklyn-building] exported {out_path} ({out_path.stat().st_size} bytes)")
    print(f"[build-brooklyn-building] smart nodes: {len(smart_nodes)}")
    print(f"[build-brooklyn-building] root children: {[c.name for c in root.children]}")


def main():
    cli = parse_cli()
    project_root = resolve_project_root(cli.project_root)
    world_path = (project_root / cli.world).resolve() if not os.path.isabs(cli.world) else Path(cli.world)
    out_path = (project_root / cli.out).resolve() if not os.path.isabs(cli.out) else Path(cli.out)
    world, building, home = load_contract(world_path, cli.building)
    if home is None:
        raise SystemExit(f"building '{cli.building}' has no home/interior contract")
    reset_scene()
    build_building(world, building, home, project_root, out_path, omit_placeholder_goods=cli.omit_placeholder_goods, preset=cli.preset)


if __name__ == "__main__":
    main()
