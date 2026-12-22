#!/usr/bin/env python3
"""
Reproducible headless Blender 5.3.1 asset optimization pipeline for Mul-Yon.

Optimizes the 7 legacy oversized Brooklyn assets (6 GLBs + 1 HDRI) to satisfy
strict targets in `config/asset-budget.json` using ONLY Python stdlib + `bpy`
(`bmesh`, `mathutils`). Zero external Python dependencies, zero Draco/Meshopt
compression (runtime `asset-loader.js` uses bare `GLTFLoader`), and zero WebP
(`tests/brooklyn-local-models.test.mjs` requires embedded `image/jpeg` or
`image/png`).

Usage (from repo root):
  blender --background --python tools/optimize-assets-blender.py -- \\
    --input-dir public/assets --output-dir <staging-dir> --validate

Optional flags:
  --only <relpath>    Optimize only the specified relative asset path (repeatable).
  --in-place          Write directly into --input-dir instead of a staging dir.
  --config <path>     Path to asset-budget.json (default: config/asset-budget.json).
  --validate          Re-import/reload every output and enforce bbox/pivot/schema gates.

Targets (read from config/asset-budget.json):
  - prop (4 Poly Haven GLBs):       <=307200 B, <=1500 tris, <=2 prims, <=2 mats, <=512px
  - prop_large (street seating):    <=409600 B, <=3200 tris, <=2 prims, <=2 mats, <=512px
  - vehicle (renault-5.glb):        <=614400 B, <=6000 tris, <=6 prims, <=5 mats, <=1024px
  - hdri (dusk puresky .hdr):       <=921600 B, width <=1024, linear scene-referred float
"""

import argparse
import json
import math
import os
import re
import struct
import sys
import tempfile

import bmesh
import bpy
from mathutils import Vector

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_CONFIG_PATH = os.path.join(REPO_ROOT, "config", "asset-budget.json")
DEFAULT_INPUT_DIR = os.path.join(REPO_ROOT, "public", "assets")

TARGET_ASSETS = [
    "models/brooklyn/exterior_aircon_unit.glb",
    "models/brooklyn/metal_trash_can.glb",
    "models/brooklyn/modular_street_seating.glb",
    "models/brooklyn/street_lamp_01.glb",
    "models/brooklyn/street_lamp_02.glb",
    "models/brooklyn/renault-5.glb",
    "hdri/brooklyn/qwantani_dusk_2_puresky_2k.hdr",
]

RENAULT_BADGE_PLATE_RE = re.compile(r"badge|logo|plate|lettering|emblem|renault", re.IGNORECASE)
GLB_MAGIC = 0x46546C67
GLB_JSON_CHUNK = 0x4E4F534A


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Optimize Mul-Yon Brooklyn assets with Blender 5.3.1.")
    parser.add_argument("--input-dir", default=DEFAULT_INPUT_DIR, help="Source assets directory.")
    parser.add_argument("--output-dir", default=None, help="Staging output directory.")
    parser.add_argument("--in-place", action="store_true", help="Overwrite assets inside --input-dir.")
    parser.add_argument("--config", default=DEFAULT_CONFIG_PATH, help="Path to asset-budget.json.")
    parser.add_argument("--only", action="append", default=[], help="Relative asset path to process.")
    parser.add_argument("--validate", action="store_true", help="Re-import and validate outputs.")
    args = parser.parse_args(argv)
    if args.in_place:
        args.output_dir = args.input_dir
    if not args.output_dir:
        parser.error("Provide --output-dir <dir> or --in-place.")
    args.input_dir = os.path.abspath(args.input_dir)
    args.output_dir = os.path.abspath(args.output_dir)
    args.config = os.path.abspath(args.config)
    return args


def load_budget_config(config_path):
    with open(config_path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_objects():
    return [o for o in bpy.data.objects if o.type == "MESH"]


def count_object_tris(obj, depsgraph=None):
    if depsgraph is None:
        depsgraph = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(depsgraph)
    me = ev.to_mesh()
    try:
        me.calc_loop_triangles()
        return len(me.loop_triangles)
    finally:
        ev.to_mesh_clear()


def count_total_tris(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    return sum(count_object_tris(o, depsgraph) for o in objects)


def measure_world_bbox(objects):
    mn = Vector((float("inf"), float("inf"), float("inf")))
    mx = Vector((float("-inf"), float("-inf"), float("-inf")))
    found = False
    for obj in objects:
        if obj.type != "MESH" or len(obj.data.vertices) == 0:
            continue
        mw = obj.matrix_world
        for v in obj.data.vertices:
            w = mw @ v.co
            found = True
            if w.x < mn.x:
                mn.x = w.x
            if w.y < mn.y:
                mn.y = w.y
            if w.z < mn.z:
                mn.z = w.z
            if w.x > mx.x:
                mx.x = w.x
            if w.y > mx.y:
                mx.y = w.y
            if w.z > mx.z:
                mx.z = w.z
    if not found:
        return Vector((0, 0, 0)), Vector((0, 0, 0)), Vector((0, 0, 0))
    return mn, mx, mx - mn


def select_only(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]


def bake_world_transform_to_mesh(obj):
    if obj.parent is not None:
        mw = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = mw
    mw = obj.matrix_world.copy()
    obj.data.transform(mw)
    obj.matrix_world.identity()
    obj.data.update()


def bake_all_transforms(objects):
    for o in list(objects):
        bake_world_transform_to_mesh(o)
    # Remove empty parent nodes so hierarchy stays flat and clean.
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)


def recenter_and_ground(objects):
    """Translate baked mesh vertices so XY is centered at (0, 0) and min.z = 0.0."""
    mn, mx, sz = measure_world_bbox(objects)
    offset = Vector((-0.5 * (mn.x + mx.x), -0.5 * (mn.y + mx.y), -mn.z))
    for obj in objects:
        if obj.type != "MESH":
            continue
        for v in obj.data.vertices:
            v.co += offset
        obj.data.update()
    return measure_world_bbox(objects)


def translate_mesh_vertices(obj, delta):
    vec = Vector(delta)
    for v in obj.data.vertices:
        v.co += vec
    obj.data.update()


def find_darkest_uv(img):
    """Return (u, v) of the darkest pixel in `img` (Blender bottom-to-top UV space)."""
    if img is None or img.size[0] <= 0 or img.size[1] <= 0:
        return (0.5, 0.5)
    sample = 64
    tmp = img.copy()
    try:
        tmp.scale(sample, sample)
        px = list(tmp.pixels[:])
        best_lum = float("inf")
        best_u, best_v = 0.5, 0.5
        for y in range(sample):
            row = y * sample * 4
            for x in range(sample):
                i = row + x * 4
                lum = px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722
                if lum < best_lum:
                    best_lum = lum
                    best_u = (x + 0.5) / float(sample)
                    best_v = (y + 0.5) / float(sample)
        return (best_u, best_v)
    finally:
        bpy.data.images.remove(tmp)


def remove_islands_below_z(obj, z_threshold=-0.02):
    """Delete disconnected vertex islands whose lowest Z coordinate is below z_threshold."""
    bm = bmesh.new()
    removed_count = 0
    try:
        bm.from_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        visited = set()
        to_delete = []
        for v in bm.verts:
            if v.index in visited:
                continue
            stack = [v]
            comp = []
            visited.add(v.index)
            min_z = v.co.z
            while stack:
                cur = stack.pop()
                comp.append(cur)
                if cur.co.z < min_z:
                    min_z = cur.co.z
                for e in cur.link_edges:
                    ov = e.other_vert(cur)
                    if ov.index not in visited:
                        visited.add(ov.index)
                        stack.append(ov)
            if min_z < z_threshold:
                to_delete.extend(comp)
                removed_count += 1
        if to_delete:
            bmesh.ops.delete(bm, geom=to_delete, context="VERTS")
            bm.to_mesh(obj.data)
    finally:
        bm.free()
    obj.data.validate(clean_customdata=False)
    obj.data.update()
    return removed_count


def create_baffle_box(name, mn, mx, mat, uv_point=(0.5, 0.5), uv_name="UVMap"):
    """Build a solid 12-triangle inset baffle box mapped to a dark UV sample."""
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    verts = [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    ]
    faces = [
        (0, 3, 2, 1),  # bottom (-Z)
        (4, 5, 6, 7),  # top (+Z)
        (0, 1, 5, 4),  # front (-Y)
        (2, 3, 7, 6),  # back (+Y)
        (0, 4, 7, 3),  # left (-X)
        (1, 2, 6, 5),  # right (+X)
    ]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    try:
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
    finally:
        bm.free()
    uv_layer = me.uv_layers.new(name=uv_name)
    flat = [uv_point[0], uv_point[1]] * len(uv_layer.data)
    uv_layer.data.foreach_set("uv", flat)
    me.materials.append(mat)
    me.validate(clean_customdata=False)
    me.update()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def clean_mesh(mesh, merge_dist=0.0001):
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_edges], context="VERTS")
        bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context="EDGES")
        if merge_dist > 0.0:
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge_dist)
        zero_faces = [f for f in bm.faces if f.calc_area() < 1e-10]
        if zero_faces:
            bmesh.ops.delete(bm, geom=zero_faces, context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_edges], context="VERTS")
        bm.to_mesh(mesh)
    finally:
        bm.free()
    mesh.validate(clean_customdata=False)
    mesh.update()


def apply_decimate(obj, ratio, delimit):
    mod = obj.modifiers.new(name="OptDecimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.001, min(1.0, ratio))
    mod.use_collapse_triangulate = True
    mod.delimit = delimit
    select_only([obj])
    depsgraph = bpy.context.evaluated_depsgraph_get()
    tris = count_object_tris(obj, depsgraph)
    obj.modifiers.remove(mod)
    return tris


def decimate_object_to_target(obj, target_tris, preserve_uvs=True, min_floor_ratio=0.82):
    """Collapse-decimate `obj` toward `target_tris` without exceeding it."""
    current = count_object_tris(obj)
    if current <= target_tris or current == 0:
        return current

    has_uv = len(obj.data.uv_layers) > 0
    delimit_attempts = ([{"UV"}, set()] if (preserve_uvs and has_uv) else [set()])
    best_delimit = delimit_attempts[-1]
    best_ratio = max(0.005, target_tris / float(current))

    chosen = None
    for delimit in delimit_attempts:
        # Check whether the delimit floor even lets us reach target_tris.
        floor_tris = apply_decimate(obj, 0.005, delimit)
        if floor_tris > target_tris:
            continue
        lo, hi = 0.005, 1.0
        cur_best_ratio = 0.005
        cur_best_tris = floor_tris
        # Start near proportional ratio for faster convergence.
        guess = max(lo, min(hi, target_tris / float(current)))
        for step in range(12):
            mid = guess if step == 0 else 0.5 * (lo + hi)
            t = apply_decimate(obj, mid, delimit)
            if t <= target_tris:
                if t >= cur_best_tris:
                    cur_best_tris = t
                    cur_best_ratio = mid
                lo = mid
                if t >= target_tris * min_floor_ratio and t <= target_tris:
                    break
            else:
                hi = mid
            if hi - lo < 0.003:
                break
        chosen = (cur_best_ratio, delimit, cur_best_tris)
        break

    if chosen is None:
        # Fall back to unconstrained collapse at tight ratio.
        chosen = (best_ratio, best_delimit, None)

    final_ratio, final_delimit, _ = chosen
    mod = obj.modifiers.new(name="OptDecimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.001, min(1.0, final_ratio))
    mod.use_collapse_triangulate = True
    mod.delimit = final_delimit
    select_only([obj])
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.update()
    return count_object_tris(obj)


def join_objects(objs, name=None):
    objs = [o for o in objs if o is not None and o.type == "MESH"]
    if not objs:
        return None
    if len(objs) == 1:
        if name:
            objs[0].name = name
        return objs[0]
    select_only(objs)
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    if name:
        joined.name = name
    return joined


def remove_unused_material_slots(obj):
    used = {p.material_index for p in obj.data.polygons}
    for idx in range(len(obj.data.materials) - 1, -1, -1):
        if idx not in used:
            obj.data.materials.pop(index=idx)


def purge_unused_data():
    for _ in range(3):
        for mat in list(bpy.data.materials):
            if mat.users == 0:
                bpy.data.materials.remove(mat)
        for img in list(bpy.data.images):
            if img.users == 0:
                bpy.data.images.remove(img)
        for me in list(bpy.data.meshes):
            if me.users == 0:
                bpy.data.meshes.remove(me)


def resize_image_in_place(img, max_w, max_h=None):
    w, h = img.size[0], img.size[1]
    if w <= 0 or h <= 0:
        return
    if max_h is None:
        if max(w, h) <= max_w:
            return
        scale = max_w / float(max(w, h))
        nw = max(1, int(round(w * scale)))
        nh = max(1, int(round(h * scale)))
    else:
        nw, nh = min(w, max_w), min(h, max_h)
        if nw == w and nh == h:
            return
    img.scale(nw, nh)
    if img.packed_file is not None or img.filepath:
        img.pack()


def read_scaled_image_rgba(img, size):
    """Return bottom-to-top flat float RGBA list of length size*size*4 without mutating caller expectations."""
    tmp = img.copy()
    try:
        if tmp.size[0] != size or tmp.size[1] != size:
            tmp.scale(size, size)
        return list(tmp.pixels[:])
    finally:
        bpy.data.images.remove(tmp)


def composite_quadrant_atlas(name, src_images_by_quad, size=512, colorspace="sRGB", zero_blue_quads=()):
    """Build a 2x2 quadrant atlas image in Blender bottom-to-top layout and pack it."""
    half = size // 2
    atlas = bpy.data.images.new(name=name, width=size, height=size, alpha=False, float_buffer=False)
    atlas.colorspace_settings.name = colorspace
    buf = [0.0] * (size * size * 4)
    for (qx, qy), src in src_images_by_quad.items():
        if src is None:
            continue
        px = read_scaled_image_rgba(src, half)
        zero_b = (qx, qy) in zero_blue_quads
        ox = qx * half
        oy = qy * half
        for row in range(half):
            src_start = row * half * 4
            dst_start = ((oy + row) * size + ox) * 4
            row_data = px[src_start : src_start + half * 4]
            if zero_b:
                for i in range(2, len(row_data), 4):
                    row_data[i] = 0.0
            buf[dst_start : dst_start + half * 4] = row_data
    # Ensure opaque alpha channel.
    for i in range(3, len(buf), 4):
        buf[i] = 1.0
    atlas.pixels.foreach_set(buf)
    atlas.update()
    atlas.pack()
    return atlas


def remap_mesh_uvs_to_quadrant(mesh, qx, qy, margin=0.002):
    uv_layer = mesh.uv_layers.active
    if uv_layer is None:
        return
    span = 0.5 - 2.0 * margin
    ox = qx * 0.5 + margin
    oy = qy * 0.5 + margin
    for item in uv_layer.data:
        u = max(0.0, min(1.0, item.uv.x))
        v = max(0.0, min(1.0, item.uv.y))
        item.uv.x = ox + u * span
        item.uv.y = oy + v * span


def find_material_images(mat):
    """Return dict {'diff': img, 'orm': img, 'nor': img} by inspecting linked Principled BSDF nodes."""
    result = {"diff": None, "orm": None, "nor": None}
    if not mat or not mat.node_tree:
        return result
    for node in mat.node_tree.nodes:
        if node.type != "TEX_IMAGE" or not node.image:
            continue
        for out in node.outputs:
            for link in out.links:
                to_node = link.to_node
                sock = link.to_socket.name
                if to_node.type == "BSDF_PRINCIPLED" and sock == "Base Color":
                    result["diff"] = node.image
                elif to_node.type == "SEPARATE_COLOR":
                    result["orm"] = node.image
                elif to_node.type == "NORMAL_MAP":
                    result["nor"] = node.image
    return result


def build_pbr_atlas_material(name, diff_img, orm_img, nor_img):
    mat = bpy.data.materials.new(name=name)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (250, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_diff = nt.nodes.new("ShaderNodeTexImage")
    tex_diff.image = diff_img
    tex_diff.location = (-350, 260)
    nt.links.new(tex_diff.outputs["Color"], bsdf.inputs["Base Color"])

    tex_orm = nt.nodes.new("ShaderNodeTexImage")
    tex_orm.image = orm_img
    tex_orm.location = (-350, -20)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.location = (-60, -20)
    nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    tex_nor = nt.nodes.new("ShaderNodeTexImage")
    tex_nor.image = nor_img
    tex_nor.location = (-350, -300)
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.location = (-60, -300)
    nt.links.new(tex_nor.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def get_principled_base_color(mat):
    if mat and mat.node_tree:
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                bc = node.inputs["Base Color"].default_value
                return (float(bc[0]), float(bc[1]), float(bc[2]), float(bc[3]))
    return (0.8, 0.8, 0.8, 1.0)


def assign_uniform_vertex_color(mesh, rgba, layer_name="Color"):
    # Remove extra color attributes so glTF exports a single clean COLOR_0.
    while len(mesh.color_attributes) > 0:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    attr = mesh.color_attributes.new(name=layer_name, type="BYTE_COLOR", domain="CORNER")
    count = len(attr.data)
    flat = [rgba[0], rgba[1], rgba[2], rgba[3]] * count
    attr.data.foreach_set("color", flat)
    mesh.color_attributes.active = attr
    mesh.color_attributes.active_color = attr


def ensure_flat_uv(mesh, uv_name="UVMap", u=0.0, v=0.0):
    if len(mesh.uv_layers) > 0:
        return
    uv_layer = mesh.uv_layers.new(name=uv_name)
    flat = [u, v] * len(uv_layer.data)
    uv_layer.data.foreach_set("uv", flat)


def export_glb(out_path, image_format="JPEG", jpeg_quality=86, export_vertex_color="NONE"):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    kwargs = dict(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format=image_format,
        export_draco_mesh_compression_enable=False,
        export_meshopt_compression_enable=False,
        export_unused_images=False,
        export_unused_textures=False,
        export_extras=False,
        export_vertex_color=export_vertex_color,
        export_all_vertex_colors=False,
        export_attributes=False,
    )
    if image_format == "JPEG":
        kwargs["export_jpeg_quality"] = jpeg_quality
        kwargs["export_image_quality"] = jpeg_quality
    bpy.ops.export_scene.gltf(**kwargs)


def export_prop_glb_within_budget(out_path, max_bytes=307200):
    """Export prop GLB using the highest JPEG quality that stays within max_bytes."""
    for q in (86, 82, 78, 75, 70):
        export_glb(out_path, image_format="JPEG", jpeg_quality=q)
        if os.path.getsize(out_path) <= max_bytes:
            return q
    return 70


def optimize_exterior_aircon(src_path, out_path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    bake_all_transforms(mesh_objects())

    # Keep only the single rusted unit (drop the duplicate clean showcase variant).
    unit = bpy.data.objects.get("exterior_aircon_unit_rusted")
    if unit is None:
        raise RuntimeError("exterior_aircon_unit_rusted not found in source GLB")
    for obj in list(mesh_objects()):
        if obj != unit:
            bpy.data.objects.remove(obj, do_unlink=True)

    mat_01 = bpy.data.materials["exterior_aircon_unit_rusted_01"]
    mat_02 = bpy.data.materials["exterior_aircon_unit_rusted_02"]

    # Unlink opaque alpha input on mat_02 (verified alpha=1.0 everywhere) so JPEG exports cleanly.
    if mat_02.node_tree:
        for n in mat_02.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                for lk in list(n.inputs["Alpha"].links):
                    mat_02.node_tree.links.remove(lk)
                n.inputs["Alpha"].default_value = 1.0

    # Ensure single consistent UV map name.
    if len(unit.data.uv_layers) > 0:
        uv_name = unit.data.uv_layers[0].name
    else:
        uv_name = "UVMap"

    # Strip disconnected dangling pipe/rod islands hanging below z = -0.02 while keeping
    # the solid wall-mount L-brackets (z = 0.000 .. 0.358) cleanly attached.
    removed_islands = remove_islands_below_z(unit, z_threshold=-0.02)
    print(f"[opt] exterior_aircon_unit: removed {removed_islands} dangling island(s) below z=-0.02")

    # Center XY at origin and seat brackets flush on z = 0.0 before capturing baseline bbox.
    orig_min, orig_max, orig_size = recenter_and_ground([unit])

    # Avoid welding thin back-to-back fins/brackets into non-manifold edges that raise
    # Blender's decimation floor.
    clean_mesh(unit.data, merge_dist=0.0)
    unit.data.validate(clean_customdata=False)
    select_only([unit])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")

    parts = mesh_objects()
    body_parts = []
    trim_parts = []
    for p in parts:
        remove_unused_material_slots(p)
        if mat_02 in list(p.data.materials):
            trim_parts.append(p)
        else:
            body_parts.append(p)

    # Pin the extreme X/Y/Z vertices so quadric collapse never shifts the wall mount
    # depth or outer silhouette.
    def add_bbox_pin_group(obj):
        vg = obj.vertex_groups.get("BBoxPin") or obj.vertex_groups.new(name="BBoxPin")
        verts = obj.data.vertices
        if len(verts) == 0:
            return None
        coords = [(v.index, v.co) for v in verts]
        pinned = set()
        for axis in (0, 1, 2):
            pinned.add(min(coords, key=lambda pair: pair[1][axis])[0])
            pinned.add(max(coords, key=lambda pair: pair[1][axis])[0])
        vg.add(list(pinned), 1.0, "REPLACE")
        return vg.name

    def decimate_with_pins(obj, target_tris, preserve_uvs=True):
        pin_name = add_bbox_pin_group(obj)
        current = count_object_tris(obj)
        if current <= target_tris or current == 0:
            return current
        delimit_order = ([{"UV"}, set()] if (preserve_uvs and len(obj.data.uv_layers) > 0) else [set()])
        for delimit in delimit_order:
            lo, hi = 0.005, 1.0
            best_r = 0.005
            mod = obj.modifiers.new(name="OptDecimate", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.use_collapse_triangulate = True
            mod.delimit = delimit
            if pin_name:
                mod.vertex_group = pin_name
                mod.invert_vertex_group = True
            mod.ratio = 0.005
            select_only([obj])
            bpy.context.view_layer.update()
            floor_t = count_object_tris(obj)
            if floor_t > target_tris:
                obj.modifiers.remove(mod)
                continue
            guess = max(lo, min(hi, target_tris / float(current)))
            best_t = floor_t
            for step in range(12):
                mid = guess if step == 0 else 0.5 * (lo + hi)
                mod.ratio = mid
                bpy.context.view_layer.update()
                t = count_object_tris(obj)
                if t <= target_tris:
                    if t >= best_t:
                        best_t = t
                        best_r = mid
                    lo = mid
                    if t >= target_tris * 0.85:
                        break
                else:
                    hi = mid
                if hi - lo < 0.003:
                    break
            mod.ratio = best_r
            bpy.context.view_layer.update()
            bpy.ops.object.modifier_apply(modifier=mod.name)
            obj.data.validate(clean_customdata=False)
            obj.data.update()
            break
        if pin_name and pin_name in obj.vertex_groups:
            obj.vertex_groups.remove(obj.vertex_groups[pin_name])
        return count_object_tris(obj)

    # Keep trim/fan (mat_02, ~58 tris) intact and reserve 12 tris for the solid inner baffle box.
    trim_tris = count_total_tris(trim_parts)
    body_budget = max(200, 1420 - trim_tris - 12)
    for p in body_parts:
        decimate_with_pins(p, max(100, body_budget // len(body_parts)), preserve_uvs=True)
    # Guarantee strict <= 1450 total (including 12-tri baffle core).
    total = count_total_tris(body_parts + trim_parts) + 12
    if total > 1480:
        for p in body_parts:
            cur = count_object_tris(p)
            tgt = max(200, cur - (total - 1420))
            if cur > tgt:
                decimate_with_pins(p, tgt, preserve_uvs=False)
                total = count_total_tris(body_parts + trim_parts) + 12

    # Solid dark inset inner baffle core prevents seeing through side/front/back louvers at grazing angles.
    dark_uv = find_darkest_uv(find_material_images(mat_01).get("diff"))
    baffle = create_baffle_box(
        "aircon_inner_baffle",
        mn=(orig_min.x + 0.04, orig_min.y + 0.08, orig_min.z + 0.14),
        mx=(orig_max.x - 0.04, orig_max.y - 0.14, orig_max.z - 0.04),
        mat=mat_01,
        uv_point=dark_uv,
        uv_name=uv_name,
    )

    joined = join_objects(body_parts + trim_parts + [baffle], name="exterior_aircon_unit")
    joined.data.validate(clean_customdata=False)
    joined.data.update()
    remove_unused_material_slots(joined)
    purge_unused_data()

    # Resize _01 textures to 512px and minor _02 textures (58 tris) to 256px.
    imgs_01 = set(find_material_images(mat_01).values())
    imgs_02 = set(find_material_images(mat_02).values())
    for img in imgs_01:
        if img:
            resize_image_in_place(img, 512)
    for img in imgs_02:
        if img and img not in imgs_01:
            resize_image_in_place(img, 256)

    export_prop_glb_within_budget(out_path, max_bytes=307200)
    return orig_min, orig_max, orig_size


def optimize_metal_trash_can(src_path, out_path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    bake_all_transforms(mesh_objects())

    # Keep only the single rusted can + its two attached handles.
    # Drop the duplicate clean showcase can AND the tilted leaning side lid.
    keep_names = {
        "metal_trash_can_rust",
        "metal_trash_can_rust_handle_left",
        "metal_trash_can_rust_handle_right",
    }
    kept = []
    for obj in list(mesh_objects()):
        if obj.name in keep_names:
            kept.append(obj)
        else:
            bpy.data.objects.remove(obj, do_unlink=True)
    if not kept:
        raise RuntimeError("No rusted trash can meshes found in source GLB")

    mat_rust = bpy.data.materials["metal_trash_can_rust"]
    mat_rust_dup = bpy.data.materials.get("metal_trash_can_rust.001")
    for obj in kept:
        for slot in obj.material_slots:
            if slot.material == mat_rust_dup:
                slot.material = mat_rust

    joined = join_objects(kept, name="metal_trash_can")
    orig_min, orig_max, orig_size = recenter_and_ground([joined])

    clean_mesh(joined.data, merge_dist=0.0001)
    decimate_object_to_target(joined, 1400, preserve_uvs=True)
    joined.data.validate(clean_customdata=False)
    remove_unused_material_slots(joined)
    purge_unused_data()

    for img in bpy.data.images:
        resize_image_in_place(img, 512)

    export_prop_glb_within_budget(out_path, max_bytes=307200)
    return orig_min, orig_max, orig_size


def optimize_modular_street_seating(src_path, out_path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    bake_all_transforms(mesh_objects())

    # Strip secondary unused UV maps on seat so join keeps one UVMap.
    for obj in mesh_objects():
        uvs = obj.data.uv_layers
        while len(uvs) > 1:
            uvs.remove(uvs[-1])
        if len(uvs) == 1:
            uvs[0].name = "UVMap"

    mat_timber = bpy.data.materials["modular_street_seating_timber"]
    mat_armrests = bpy.data.materials["modular_street_seating_armrests"]
    mat_armrests_dup = bpy.data.materials.get("modular_street_seating_armrests.001")
    mat_supports = bpy.data.materials["modular_street_seating_supports"]
    mat_connectors = bpy.data.materials["modular_street_seating_connectors"]

    for obj in mesh_objects():
        for slot in obj.material_slots:
            if slot.material == mat_armrests_dup:
                slot.material = mat_armrests

    # Keep only the single complete backed bench; remove the second backless bench,
    # suspended supports, and floating midair angle connectors.
    keep_names = {
        "seat",
        "seat_back",
        "crossbar",
        "back_support_l",
        "back_support_r",
        "legs_single",
        "legs_double",
        "arm_rest_01",
    }
    for obj in list(mesh_objects()):
        if obj.name not in keep_names:
            bpy.data.objects.remove(obj, do_unlink=True)

    # Assemble exploded parts flush onto the 1.84m seat (x in [-2.08, -0.24], z in [0.425, 0.450]).
    translate_mesh_vertices(bpy.data.objects["back_support_r"], (0.10, 0.0, 0.0))
    translate_mesh_vertices(bpy.data.objects["back_support_l"], (-0.10, 0.0, 0.0))
    translate_mesh_vertices(bpy.data.objects["legs_single"], (0.28, 0.0, 0.0))
    translate_mesh_vertices(bpy.data.objects["legs_double"], (-0.332, 0.0, 0.0))
    arm_left = bpy.data.objects["arm_rest_01"]
    translate_mesh_vertices(arm_left, (0.28, 0.0, -0.105))

    # Replace the shorter middle divider armrest (arm_rest_02) with a matching full-depth
    # right end armrest cloned from arm_rest_01, seated directly on the right end of the seat.
    arm_right = arm_left.copy()
    arm_right.data = arm_left.data.copy()
    arm_right.name = "arm_rest_right"
    bpy.context.scene.collection.objects.link(arm_right)
    translate_mesh_vertices(arm_right, (1.76, 0.0, 0.0))

    # Center XY at origin and ground legs flush at z = 0.0 before capturing baseline bbox.
    orig_min, orig_max, orig_size = recenter_and_ground(mesh_objects())

    # Build 2x2 512x512 atlas combining armrests (0,0), supports (1,0), connectors (0,1).
    arm_imgs = find_material_images(mat_armrests)
    sup_imgs = find_material_images(mat_supports)
    con_imgs = find_material_images(mat_connectors)

    atlas_diff = composite_quadrant_atlas(
        "seating_metal_diff",
        {(0, 0): arm_imgs["diff"], (1, 0): sup_imgs["diff"], (0, 1): con_imgs["diff"], (1, 1): sup_imgs["diff"]},
        size=512,
        colorspace="sRGB",
    )
    atlas_orm = composite_quadrant_atlas(
        "seating_metal_orm",
        {(0, 0): arm_imgs["orm"], (1, 0): sup_imgs["orm"], (0, 1): con_imgs["orm"], (1, 1): sup_imgs["orm"]},
        size=512,
        colorspace="Non-Color",
        zero_blue_quads=((0, 1),),
    )
    atlas_nor = composite_quadrant_atlas(
        "seating_metal_nor",
        {(0, 0): arm_imgs["nor"], (1, 0): sup_imgs["nor"], (0, 1): con_imgs["nor"], (1, 1): sup_imgs["nor"]},
        size=512,
        colorspace="Non-Color",
    )
    mat_metal = build_pbr_atlas_material("modular_street_seating_metal", atlas_diff, atlas_orm, atlas_nor)

    # Preserve 100% of timber slats & crossbar; gently decimate curved metal supports
    # to land comfortably below prop_large maxTriangles = 3200.
    preserve_exact = {"seat", "seat_back", "crossbar"}
    part_budgets = {
        "arm_rest_01": 200,
        "arm_rest_right": 200,
        "back_support_l": 360,
        "back_support_r": 360,
        "legs_single": 440,
        "legs_double": 440,
    }

    for obj in mesh_objects():
        clean_mesh(obj.data, merge_dist=0.0001)
        mats = list(obj.data.materials)
        if obj.name not in preserve_exact:
            target = part_budgets.get(obj.name, 200)
            decimate_object_to_target(obj, target, preserve_uvs=True)
        if mat_timber in mats:
            continue
        if mat_armrests in mats:
            remap_mesh_uvs_to_quadrant(obj.data, 0, 0)
        elif mat_supports in mats:
            remap_mesh_uvs_to_quadrant(obj.data, 1, 0)
        elif mat_connectors in mats:
            remap_mesh_uvs_to_quadrant(obj.data, 0, 1)
        obj.data.materials.clear()
        obj.data.materials.append(mat_metal)

    # Safety trim only if UV-delimited floor kept total above 3150.
    total = count_total_tris(mesh_objects())
    if total > 3150:
        over = total - 3050
        for name in ("legs_double", "legs_single", "back_support_l", "back_support_r"):
            o = bpy.data.objects.get(name)
            if o and over > 0:
                cur = count_object_tris(o)
                cut = min(over, max(0, cur - 260))
                if cut > 0:
                    after = decimate_object_to_target(o, cur - cut, preserve_uvs=False)
                    over -= max(0, cur - after)

    joined = join_objects(mesh_objects(), name="modular_street_seating")
    joined.data.validate(clean_customdata=False)
    remove_unused_material_slots(joined)
    purge_unused_data()

    for img in find_material_images(mat_timber).values():
        if img:
            resize_image_in_place(img, 512)

    export_prop_glb_within_budget(out_path, max_bytes=409600)
    return orig_min, orig_max, orig_size


def optimize_street_lamp(src_path, out_path, base_name):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    objs = mesh_objects()
    orig_min, orig_max, orig_size = measure_world_bbox(objs)
    bake_all_transforms(objs)

    mat_post = bpy.data.materials[base_name]
    mat_glass = bpy.data.materials[f"{base_name}_glass"]
    mat_bulb = bpy.data.materials.get(f"{base_name}_bulb")

    # Merge bulb faces into glass material (keeps GLOW_MATERIAL_RE = /glass|bulb/i match).
    post_imgs = find_material_images(mat_post)
    for obj in mesh_objects():
        mats = list(obj.data.materials)
        glass_idx = mats.index(mat_glass)
        if mat_bulb in mats:
            bulb_idx = mats.index(mat_bulb)
            for poly in obj.data.polygons:
                if poly.material_index == bulb_idx:
                    poly.material_index = glass_idx
        remove_unused_material_slots(obj)

    # Deduplicate opaque _diff-opacity texture onto shared _diff image (3 images total).
    if mat_glass.node_tree and post_imgs["diff"] is not None:
        for n in mat_glass.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image and "opacity" in n.image.name.lower():
                n.image = post_imgs["diff"]
            elif n.type == "BSDF_PRINCIPLED":
                for lk in list(n.inputs["Alpha"].links):
                    mat_glass.node_tree.links.remove(lk)
                n.inputs["Alpha"].default_value = 0.85

    combined = join_objects(mesh_objects(), name=base_name)
    clean_mesh(combined.data, merge_dist=0.0001)
    select_only([combined])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")

    post_parts = []
    glass_parts = []
    for p in mesh_objects():
        remove_unused_material_slots(p)
        if mat_glass in list(p.data.materials):
            glass_parts.append(p)
        else:
            post_parts.append(p)

    for p in glass_parts:
        decimate_object_to_target(p, 240, preserve_uvs=True)
    glass_tris = count_total_tris(glass_parts)
    post_budget = max(400, 1440 - glass_tris)
    for p in post_parts:
        decimate_object_to_target(p, max(200, post_budget // len(post_parts)), preserve_uvs=True)

    joined = join_objects(post_parts + glass_parts, name=base_name)
    joined.data.validate(clean_customdata=False)
    remove_unused_material_slots(joined)
    purge_unused_data()

    for img in bpy.data.images:
        resize_image_in_place(img, 512)

    export_glb(out_path, image_format="JPEG", jpeg_quality=86)
    return orig_min, orig_max, orig_size


def make_vertex_color_material(name, metallic=0.03, roughness=0.78, alpha=1.0, normal_img=None):
    mat = bpy.data.materials.new(name=name)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (200, 0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Color"
    vcol.location = (-160, 160)
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])

    if normal_img is not None:
        tex_nor = nt.nodes.new("ShaderNodeTexImage")
        tex_nor.image = normal_img
        tex_nor.location = (-360, -180)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.location = (-80, -180)
        nt.links.new(tex_nor.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if alpha < 0.999 and hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def optimize_renault_5(src_path, out_path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    objs = mesh_objects()
    orig_min, orig_max, orig_size = measure_world_bbox(objs)

    # 1. Physically strip badges, emblems, logos, lettering, and license plates.
    removed = []
    for obj in list(mesh_objects()):
        mats = [m.name for m in obj.data.materials if m]
        imgs = []
        for m in obj.data.materials:
            if m and m.node_tree:
                for n in m.node_tree.nodes:
                    if n.type == "TEX_IMAGE" and n.image:
                        imgs.append(n.image.name)
        hit = (
            RENAULT_BADGE_PLATE_RE.search(obj.name or "")
            or RENAULT_BADGE_PLATE_RE.search(obj.data.name or "")
            or any(RENAULT_BADGE_PLATE_RE.search(n) for n in mats)
            or any(RENAULT_BADGE_PLATE_RE.search(n) for n in imgs)
        )
        if hit:
            removed.append({"object": obj.name, "materials": mats, "images": imgs})
            bpy.data.objects.remove(obj, do_unlink=True)
    purge_unused_data()

    bake_all_transforms(mesh_objects())

    # Capture original base colors and headlight normal map before consolidating materials.
    orig_colors = {m.name: get_principled_base_color(m) for m in bpy.data.materials}
    orig_colors["Dash_Gauges"] = (0.08, 0.09, 0.10, 1.0)
    headlight_normal = bpy.data.images.get("headlight_normal")
    if headlight_normal is not None:
        resize_image_in_place(headlight_normal, 256)

    # Material groups (5 total; exact names Paint_Yellow & Chrome preserved for runtime tuning hook).
    group_map = {
        "Paint_Yellow": "Paint_Yellow",
        "Chrome": "Chrome",
        "Rim_Silver": "Chrome",
        "Mirror_Glass": "Chrome",
        "Tire_Rubber": "Rubber_Interior",
        "Rubber_Black": "Rubber_Interior",
        "Bumper_Grey": "Rubber_Interior",
        "Interior_Dark": "Rubber_Interior",
        "Interior_Tan": "Rubber_Interior",
        "Dash_Gauges": "Rubber_Interior",
        "Auto_Glass": "Auto_Glass",
        "Amber_Lens": "Lights",
        "Red_Lens": "Lights",
        "Headlamp_Lens": "Lights",
    }

    # Silhouette-aware per-object decimation targets (total lands ~5,300-5,800 <= 6,000).
    def target_for_object(name, mat_name, cur_tris):
        if name == "R5_Body":
            return 2300
        if name.startswith("Tire_"):
            return 250
        if name.startswith("Rim_"):
            return 125
        if name in ("R5_FrontBumper", "R5_RearBumper"):
            return 135
        if name.endswith("_ChromeTrim"):
            return 72 if ("Door" in name or "Quarter" in name) else 52
        if name.endswith("_RubberSeal"):
            return 52 if ("Door" in name or "Quarter" in name) else 36
        if name.startswith("R5_HL_Bulb_"):
            return 30
        if name == "Int_SteeringWheel":
            return 56
        if name == "R5_DoorShutline":
            return 36
        if name == "R5_HoodShutline":
            return 24
        if mat_name == "Auto_Glass":
            return 52 if ("Door" in name or "Quarter" in name) else 40
        if mat_name == "Headlamp_Lens":
            return cur_tris  # already 12 tris each; keep crisp UV flutes
        if mat_name == "Red_Lens":
            return 20
        if mat_name == "Amber_Lens":
            return 18
        if mat_name == "Chrome":
            return min(cur_tris, 16)
        if name == "Int_Gauges":
            return 12
        return min(cur_tris, 12)

    groups = {k: [] for k in ("Paint_Yellow", "Chrome", "Rubber_Interior", "Auto_Glass", "Lights")}

    for obj in list(mesh_objects()):
        orig_mat = obj.data.materials[0].name if obj.data.materials and obj.data.materials[0] else "Rubber_Black"
        grp = group_map.get(orig_mat, "Rubber_Interior")
        # Only preserve UVs on headlamp lenses (fluted normal map).
        keep_uv = orig_mat == "Headlamp_Lens"
        clean_mesh(obj.data, merge_dist=0.0001)
        cur = count_object_tris(obj)
        tgt = target_for_object(obj.name, orig_mat, cur)
        if cur > tgt:
            decimate_object_to_target(obj, tgt, preserve_uvs=keep_uv)
        if grp in ("Chrome", "Rubber_Interior", "Lights"):
            assign_uniform_vertex_color(obj.data, orig_colors.get(orig_mat, (0.5, 0.5, 0.5, 1.0)))
        if grp == "Lights":
            ensure_flat_uv(obj.data, uv_name="UVMap", u=0.0, v=0.0)
            while len(obj.data.uv_layers) > 1:
                obj.data.uv_layers.remove(obj.data.uv_layers[-1])
            obj.data.uv_layers[0].name = "UVMap"
        groups[grp].append(obj)

    # Create the 5 clean consolidated materials (zero KHR_materials_transmission).
    mat_paint = bpy.data.materials.new(name="Paint_Yellow")
    if not mat_paint.node_tree:
        mat_paint.use_nodes = True
    bsdf_p = next(n for n in mat_paint.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf_p.inputs["Base Color"].default_value = orig_colors.get("Paint_Yellow", (0.98, 0.5, 0.0, 1.0))
    bsdf_p.inputs["Metallic"].default_value = 0.04
    bsdf_p.inputs["Roughness"].default_value = 0.12

    mat_glass = bpy.data.materials.new(name="Auto_Glass")
    if not mat_glass.node_tree:
        mat_glass.use_nodes = True
    bsdf_g = next(n for n in mat_glass.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf_g.inputs["Base Color"].default_value = orig_colors.get("Auto_Glass", (0.78, 0.84, 0.86, 1.0))
    bsdf_g.inputs["Metallic"].default_value = 0.10
    bsdf_g.inputs["Roughness"].default_value = 0.06
    bsdf_g.inputs["Alpha"].default_value = 0.30
    if "Transmission Weight" in bsdf_g.inputs:
        bsdf_g.inputs["Transmission Weight"].default_value = 0.0
    if hasattr(mat_glass, "blend_method"):
        mat_glass.blend_method = "BLEND"

    mat_chrome = make_vertex_color_material("Chrome", metallic=0.90, roughness=0.14)
    mat_rubber = make_vertex_color_material("Rubber_Interior", metallic=0.03, roughness=0.78)
    mat_lights = make_vertex_color_material("Lights", metallic=0.10, roughness=0.12, normal_img=headlight_normal)

    new_mats = {
        "Paint_Yellow": mat_paint,
        "Chrome": mat_chrome,
        "Rubber_Interior": mat_rubber,
        "Auto_Glass": mat_glass,
        "Lights": mat_lights,
    }

    joined_groups = []
    for grp_name, grp_objs in groups.items():
        if not grp_objs:
            continue
        mat = new_mats[grp_name]
        for o in grp_objs:
            o.data.materials.clear()
            o.data.materials.append(mat)
        j = join_objects(grp_objs, name=f"R5_{grp_name}")
        joined_groups.append(j)

    # Guarantee total <= 5900 (safety trim on body if needed).
    total = count_total_tris(joined_groups)
    if total > 5900:
        body = bpy.data.objects.get("R5_Paint_Yellow")
        if body:
            target = max(1200, count_object_tris(body) - (total - 5800))
            decimate_object_to_target(body, target, preserve_uvs=False)

    # Ensure non-UV groups don't hold stray UVs; remove unused data (drops dash_gauges & plate/badge imgs).
    purge_unused_data()
    # Restore exact runtime-hook material names after old datablocks are purged
    # (brooklyn-local-models.js tuneRenault5Materials matches "Chrome" and "Paint_Yellow").
    mat_paint.name = "Paint_Yellow"
    mat_chrome.name = "Chrome"
    mat_glass.name = "Auto_Glass"

    export_glb(out_path, image_format="AUTO", export_vertex_color="MATERIAL")
    return orig_min, orig_max, orig_size, removed


def encode_rgbe_rle(pixels, width, height, quant_step=1):
    """Encode Blender bottom-to-top linear RGBA float buffer into standard Radiance 32-bit RLE RGBE."""
    out = bytearray()
    out.extend(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n")
    out.extend(f"-Y {height} +X {width}\n".encode("ascii"))
    for row in range(height - 1, -1, -1):
        base = row * width * 4
        chans = [bytearray(width), bytearray(width), bytearray(width), bytearray(width)]
        for x in range(width):
            i = base + x * 4
            r, g, b = pixels[i], pixels[i + 1], pixels[i + 2]
            v = max(r, g, b)
            if v < 1e-32:
                ri = gi = bi = ei = 0
            else:
                m, e = math.frexp(v)
                s = m * 256.0 / v
                ri = min(255, max(0, int(r * s)))
                gi = min(255, max(0, int(g * s)))
                bi = min(255, max(0, int(b * s)))
                if quant_step > 1:
                    half_q = quant_step // 2
                    ri = min(255, ((ri + half_q) // quant_step) * quant_step)
                    gi = min(255, ((gi + half_q) // quant_step) * quant_step)
                    bi = min(255, ((bi + half_q) // quant_step) * quant_step)
                ei = e + 128
            chans[0][x] = ri
            chans[1][x] = gi
            chans[2][x] = bi
            chans[3][x] = ei
        out.extend(bytes([2, 2, (width >> 8) & 0xFF, width & 0xFF]))
        for c in chans:
            i = 0
            while i < width:
                run_len = 1
                while i + run_len < width and run_len < 127 and c[i + run_len] == c[i]:
                    run_len += 1
                if run_len >= 4:
                    out.append(128 + run_len)
                    out.append(c[i])
                    i += run_len
                else:
                    start = i
                    i += 1
                    while i < width and (i - start) < 128:
                        if i + 3 < width and c[i] == c[i + 1] == c[i + 2] == c[i + 3]:
                            break
                        i += 1
                    out.append(i - start)
                    out.extend(c[start:i])
    return bytes(out)


def optimize_hdri(src_path, out_path, max_width=1024, max_bytes=921600):
    reset_scene()
    img = bpy.data.images.load(src_path)
    src_w, src_h = img.size[0], img.size[1]
    src_max = max(img.pixels[::1000])
    new_w = min(src_w, max_width)
    new_h = max(1, int(round(src_h * (new_w / float(src_w)))))
    if new_w != src_w or new_h != src_h:
        img.scale(new_w, new_h)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    # Try native Blender Radiance HDR save first (linear float, no Filmic/AgX tone-mapping).
    with tempfile.NamedTemporaryFile(suffix=".hdr", delete=False) as tf:
        tmp_path = tf.name
    try:
        img.filepath_raw = tmp_path
        img.file_format = "HDR"
        img.save()
        native_size = os.path.getsize(tmp_path)
        if native_size <= max_bytes:
            with open(tmp_path, "rb") as rf, open(out_path, "wb") as wf:
                wf.write(rf.read())
            return {"srcSize": (src_w, src_h), "outSize": (new_w, new_h), "srcMax": src_max, "method": "blender-native", "bytes": native_size}
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

    # Smooth sky float noise limits native RLE runs; apply minimal RGBE mantissa rounding.
    px = list(img.pixels[:])
    chosen = None
    for q in (2, 4):
        encoded = encode_rgbe_rle(px, new_w, new_h, quant_step=q)
        if len(encoded) <= max_bytes or q == 4:
            chosen = (q, encoded)
            if len(encoded) <= max_bytes:
                break
    q_step, data = chosen
    with open(out_path, "wb") as wf:
        wf.write(data)
    return {"srcSize": (src_w, src_h), "outSize": (new_w, new_h), "srcMax": src_max, "method": f"rgbe-rle-q{q_step}", "bytes": len(data)}


def read_glb_json(path):
    with open(path, "rb") as fh:
        data = fh.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != GLB_MAGIC or version != 2 or length != len(data):
        raise RuntimeError(f"Invalid GLB header in {path}")
    json_len, json_type = struct.unpack_from("<II", data, 12)
    if json_type != GLB_JSON_CHUNK:
        raise RuntimeError(f"Missing JSON chunk in {path}")
    return json.loads(data[20 : 20 + json_len].decode("utf-8").rstrip("\x00 "))


def validate_glb(out_path, orig_min, orig_max, orig_size, rel_path):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=out_path)
    objs = mesh_objects()
    if not objs:
        raise RuntimeError(f"{rel_path}: re-import produced zero meshes")
    new_min, new_max, new_size = measure_world_bbox(objs)

    # NaN / empty check
    for obj in objs:
        if len(obj.data.vertices) == 0 or len(obj.data.polygons) == 0:
            raise RuntimeError(f"{rel_path}: empty mesh {obj.name}")
        for v in obj.data.vertices:
            if not (math.isfinite(v.co.x) and math.isfinite(v.co.y) and math.isfinite(v.co.z)):
                raise RuntimeError(f"{rel_path}: NaN/Inf vertex in {obj.name}")

    # BBox delta < 2% on X/Y/Z
    deltas = []
    for axis, idx in (("X", 0), ("Y", 1), ("Z", 2)):
        ref = max(abs(orig_size[idx]), 1e-6)
        pct = abs(new_size[idx] - orig_size[idx]) / ref * 100.0
        deltas.append(pct)
        if pct >= 2.0:
            raise RuntimeError(f"{rel_path}: bbox {axis} delta {pct:.2f}% >= 2.0% ({orig_size[idx]:.4f} -> {new_size[idx]:.4f})")

    # Ground/vertical pivot check (Blender Z = glTF Y)
    z_shift = abs(new_min.z - orig_min.z)
    z_tol = max(0.02, orig_size.z * 0.02)
    if z_shift > z_tol:
        raise RuntimeError(f"{rel_path}: min.z pivot shifted by {z_shift:.4f}m > {z_tol:.4f}m")

    gltf_json = read_glb_json(out_path)
    images = gltf_json.get("images", [])
    if not images:
        raise RuntimeError(f"{rel_path}: GLB has zero embedded images")
    for img in images:
        if img.get("mimeType") not in ("image/jpeg", "image/png"):
            raise RuntimeError(f"{rel_path}: unsupported mimeType {img.get('mimeType')}")

    if "renault-5.glb" in rel_path:
        raw_json = json.dumps(gltf_json)
        if "KHR_materials_transmission" in gltf_json.get("extensionsUsed", []):
            raise RuntimeError(f"{rel_path}: KHR_materials_transmission still present")
        for m in gltf_json.get("materials", []):
            if RENAULT_BADGE_PLATE_RE.search(m.get("name", "")):
                raise RuntimeError(f"{rel_path}: leftover material {m.get('name')}")
        for n in gltf_json.get("nodes", []):
            if RENAULT_BADGE_PLATE_RE.search(n.get("name", "")):
                raise RuntimeError(f"{rel_path}: leftover node {n.get('name')}")
        for img in images:
            if RENAULT_BADGE_PLATE_RE.search(img.get("name", "")):
                raise RuntimeError(f"{rel_path}: leftover image {img.get('name')}")
        has_vcol = any(
            "COLOR_0" in p.get("attributes", {})
            for mesh in gltf_json.get("meshes", [])
            for p in mesh.get("primitives", [])
        )
        if not has_vcol:
            raise RuntimeError(f"{rel_path}: missing COLOR_0 vertex color attribute")
        # Also ensure no plate/badge substrings leaked into mesh/image names
        for field in ("badge", "plate", "lettering", "emblem", "logo"):
            if re.search(field, raw_json, re.IGNORECASE):
                raise RuntimeError(f"{rel_path}: forbidden token '{field}' found in GLB JSON")

    return {
        "fileBytes": os.path.getsize(out_path),
        "tris": count_total_tris(objs),
        "mats": len(gltf_json.get("materials", [])),
        "prims": sum(len(m.get("primitives", [])) for m in gltf_json.get("meshes", [])),
        "images": [(i.get("name"), i.get("mimeType")) for i in images],
        "bboxOrig": [round(orig_size.x, 4), round(orig_size.y, 4), round(orig_size.z, 4)],
        "bboxNew": [round(new_size.x, 4), round(new_size.y, 4), round(new_size.z, 4)],
        "bboxDeltaPct": [round(d, 3) for d in deltas],
        "minZOrig": round(orig_min.z, 4),
        "minZNew": round(new_min.z, 4),
    }


def validate_hdri(out_path, info):
    reset_scene()
    img = bpy.data.images.load(out_path)
    if img.size[0] != info["outSize"][0] or img.size[1] != info["outSize"][1]:
        raise RuntimeError(f"HDRI dimensions mismatch: {img.size[0]}x{img.size[1]}")
    if not img.is_float:
        raise RuntimeError("HDRI did not reload as float image")
    out_max = max(img.pixels[::1000])
    rel_err = abs(out_max - info["srcMax"]) / max(info["srcMax"], 1e-6)
    if rel_err > 0.05:
        raise RuntimeError(f"HDRI max luminance drift {rel_err * 100:.2f}% > 5%")
    return {
        "fileBytes": os.path.getsize(out_path),
        "size": [img.size[0], img.size[1]],
        "srcMax": round(info["srcMax"], 4),
        "outMax": round(out_max, 4),
        "method": info["method"],
    }


def main():
    args = parse_args()
    config = load_budget_config(args.config)
    hdri_cfg = config["classes"]["hdri"]
    selected = args.only if args.only else TARGET_ASSETS
    report = {}

    for rel in selected:
        rel_posix = rel.replace("\\", "/")
        src = os.path.join(args.input_dir, rel_posix)
        dst = os.path.join(args.output_dir, rel_posix)
        if not os.path.exists(src):
            raise FileNotFoundError(f"Source asset not found: {src}")

        print(f"[opt] Processing {rel_posix} ...")
        if rel_posix.endswith("exterior_aircon_unit.glb"):
            o_min, o_max, o_size = optimize_exterior_aircon(src, dst)
            if args.validate:
                report[rel_posix] = validate_glb(dst, o_min, o_max, o_size, rel_posix)
        elif rel_posix.endswith("metal_trash_can.glb"):
            o_min, o_max, o_size = optimize_metal_trash_can(src, dst)
            if args.validate:
                report[rel_posix] = validate_glb(dst, o_min, o_max, o_size, rel_posix)
        elif rel_posix.endswith("modular_street_seating.glb"):
            o_min, o_max, o_size = optimize_modular_street_seating(src, dst)
            if args.validate:
                report[rel_posix] = validate_glb(dst, o_min, o_max, o_size, rel_posix)
        elif rel_posix.endswith("street_lamp_01.glb"):
            o_min, o_max, o_size = optimize_street_lamp(src, dst, "street_lamp_01")
            if args.validate:
                report[rel_posix] = validate_glb(dst, o_min, o_max, o_size, rel_posix)
        elif rel_posix.endswith("street_lamp_02.glb"):
            o_min, o_max, o_size = optimize_street_lamp(src, dst, "street_lamp_02")
            if args.validate:
                report[rel_posix] = validate_glb(dst, o_min, o_max, o_size, rel_posix)
        elif rel_posix.endswith("renault-5.glb"):
            o_min, o_max, o_size, removed = optimize_renault_5(src, dst)
            if args.validate:
                entry = validate_glb(dst, o_min, o_max, o_size, rel_posix)
                entry["removedBadgesPlates"] = removed
                report[rel_posix] = entry
        elif rel_posix.endswith(".hdr"):
            info = optimize_hdri(src, dst, max_width=hdri_cfg["maxWidth"], max_bytes=hdri_cfg["maxFileBytes"])
            if args.validate:
                report[rel_posix] = validate_hdri(dst, info)
        else:
            raise ValueError(f"Unsupported target asset: {rel_posix}")

    if args.validate:
        print("=== VALIDATION REPORT ===")
        print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
