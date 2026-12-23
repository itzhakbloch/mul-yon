#!/usr/bin/env python3
"""Headless Blender 5.3 building generator for the Three.js Brooklyn block.

Builds ONE building from its world-JSON contract as a connected wall shell with
true recessed apertures, storefront framing, striped awning, signboard backing,
cornice, and plinth, then exports a single-root GLB.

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

def load_image(path, color_space="sRGB"):
    image = bpy.data.images.load(str(path), check_existing=True)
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

def build_building(world, building, home, project_root, out_path):
    width, height, depth = (float(v) for v in building["size"][:3])
    side = building.get("side", "right")
    direction = 1.0 if side == "left" else -1.0  # facade normal, toward the street
    facade_x = direction * width * 0.5
    back_x = facade_x - direction * width
    wall_t = 0.25
    # Small clearance keeps nested vestibule/trim from sitting coplanar with the
    # brick shell (z-fighting shows as a flickering dotted outline on the facade).
    wall_clearance = 0.02
    door_z = float(home.get("doorCenterZ", building["position"][1])) - float(building["position"][1])
    door_w = float(home.get("doorwayWidth", 1.6))
    door_h = 2.35
    floors = max(2, int(building.get("floors", 3)))
    identity = world.get("streetIdentity", {})
    awning_rgb = identity.get("awningAccent", [151, 59, 43])

    tex_dir = project_root / "public/assets/textures/brooklyn"
    brick_diff = load_image(tex_dir / "red_brick_diff_512.jpg", "sRGB")
    brick_rough = load_image(tex_dir / "red_brick_rough_512.jpg", "Non-Color")
    brick_nor = load_image(tex_dir / "red_brick_nor_gl_512.jpg", "Non-Color")
    stone_diff = load_image(tex_dir / "plastered_stone_wall_diff_512.jpg", "sRGB")
    stone_rough = load_image(tex_dir / "plastered_stone_wall_rough_512.jpg", "Non-Color")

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
    interior_mat = make_pbr_material(
        "pharmacy-interior-dark", base_color=(0.10, 0.08, 0.06, 1.0), roughness=0.95
    )
    vestibule_mat = make_pbr_material(
        "pharmacy-vestibule-warm", base_color=(0.34, 0.23, 0.13, 1.0), roughness=0.9
    )
    vest_bsdf = vestibule_mat.node_tree.nodes.get("Principled BSDF")
    if "Emission Color" in vest_bsdf.inputs:
        vest_bsdf.inputs["Emission Color"].default_value = (1.0, 0.72, 0.38, 1.0)
    if "Emission Strength" in vest_bsdf.inputs:
        vest_bsdf.inputs["Emission Strength"].default_value = 0.55
    glass_mat = make_pbr_material(
        "pharmacy-storefront-glass", base_color=(0.52, 0.66, 0.68, 1.0),
        roughness=0.06, metallic=0.1, alpha=0.32
    )
    upper_glass_mat = make_pbr_material(
        "pharmacy-window-glass", base_color=(0.16, 0.20, 0.22, 1.0),
        roughness=0.12, metallic=0.35
    )
    stripe_img = make_stripe_image("pharmacy-awning-stripes", awning_rgb)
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

    # Cutters: door + two storefront windows + upper window bays.
    cutters = []

    def cutter_box(name, y0, y1, z0, z1):
        cy = (y0 + y1) * 0.5
        cz = (z0 + z1) * 0.5
        cutters.append(box_object(
            name,
            (facade_x, cy, cz),
            (wall_t + 0.8, abs(y1 - y0), abs(z1 - z0))
        ))

    cutter_box("cut-door", door_z - door_w * 0.5, door_z + door_w * 0.5, 0.0, door_h)
    storefront = {
        "near": (door_z - 0.95, door_z - 3.65),
        "far": (door_z + 0.95, door_z + 3.65)
    }
    for key, (y0, y1) in storefront.items():
        cutter_box(f"cut-shop-{key}", y0, y1, 0.55, 2.5)

    window_w, window_h = 1.15, 1.52
    window_columns = [-depth * 0.3, 0.0, depth * 0.3]
    window_rows = []
    for floor in range(1, floors):
        wy = 4.65 + (floor - 1) * ((height - 5.2) / max(1, floors - 1))
        window_rows.append(wy)
        for wz in window_columns:
            cutter_box(f"cut-win-{floor}-{wz:.1f}", wz - window_w * 0.5, wz + window_w * 0.5,
                       wy - window_h * 0.5, wy + window_h * 0.5)

    cutter = join_objects(cutters, "aperture-cutters")
    apply_boolean(front, cutter)
    shell = join_objects(shell_parts + [front], "pharmacy-shell")
    clean_mesh(shell)
    shade_flat(shell)
    cube_project(shell, 2.0)

    # --- stone trim: plinth, belt course, cornice, upper window surrounds --
    trim_parts = []

    def add_trim(name, center, size):
        trim_parts.append(box_object(name, center, size, stone_mat))

    # Plinth ring (facade + both exposed sides). Nudge 1cm inward so the trim's
    # back face is buried in the brick shell instead of coplanar with it.
    trim_in = 0.01
    add_trim("plinth-front", (facade_x + direction * (0.06 - trim_in), 0, 0.45), (0.12, depth + 0.06, 0.9))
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

    trim = join_objects(trim_parts, "pharmacy-stone-trim")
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

    for key, (y0, y1) in storefront.items():
        cy = (y0 + y1) * 0.5
        span = abs(y1 - y0)
        # perimeter frame + transom + centre mullion. The 1cm inward nudge buries
        # each frame's back face inside the brick shell (no coplanar z-fighting).
        frame_in = 0.01
        add_metal("shop-head", (facade_x + direction * (0.09 - frame_in), cy, 2.5), (0.18, span + 0.16, 0.16))
        add_metal("shop-sill", (facade_x + direction * (0.09 - frame_in), cy, 0.52), (0.18, span + 0.16, 0.18))
        add_metal("shop-jamb-a", (facade_x + direction * (0.09 - frame_in), y0, 1.5), (0.18, 0.12, 2.1))
        add_metal("shop-jamb-b", (facade_x + direction * (0.09 - frame_in), y1, 1.5), (0.18, 0.12, 2.1))
        add_metal("shop-transom", (facade_x + direction * (0.07 - frame_in), cy, 2.12), (0.12, span, 0.07))
        add_metal("shop-mullion", (facade_x + direction * (0.07 - frame_in), cy, 1.4), (0.12, 0.07, 1.7))
        add_metal("shop-kick", (facade_x + direction * (0.05 - frame_in), cy, 0.22), (0.1, span, 0.44))
        add_glass(glass_parts, "shop-glass", (facade_x - direction * 0.06, cy, 1.42), (0.03, span - 0.1, 1.86), glass_mat)

    # Door surround + threshold (doorway stays open).
    add_metal("door-jamb-a", (facade_x + direction * 0.07, door_z - door_w * 0.5 - 0.05, door_h * 0.5), (0.16, 0.1, door_h))
    add_metal("door-jamb-b", (facade_x + direction * 0.07, door_z + door_w * 0.5 + 0.05, door_h * 0.5), (0.16, 0.1, door_h))
    add_metal("door-head", (facade_x + direction * 0.07, door_z, door_h + 0.07), (0.16, door_w + 0.2, 0.14))
    add_metal("door-threshold", (facade_x + direction * 0.02, door_z, 0.06), (0.2, door_w, 0.12))

    # Signboard backing slab (the legible text overlay stays a Three.js canvas
    # texture parented under the same root, so it hides with the building).
    # 1cm inward nudge buries the back face inside the brick shell.
    metal_parts.append(box_object(
        "signboard-backing",
        (facade_x + direction * (0.07 - frame_in), 0, 3.18),
        (0.14, depth * 0.64, 0.5),
        sign_mat
    ))

    # Upper window glass + dark interior backing so no hole shows the void.
    for wy in window_rows:
        for wz in window_columns:
            add_glass(upper_glass_parts, "win-glass", (facade_x - direction * 0.08, wz, wy), (0.025, window_w - 0.02, window_h - 0.02), upper_glass_mat)
            interior_parts.append(box_object(
                "win-backing",
                (facade_x - direction * (wall_t + 0.14), wz, wy),
                (0.28, window_w + 0.06, window_h + 0.06),
                interior_mat
            ))
            # Thin sash cross attached to the glass plane.
            add_metal("win-mullion-v", (facade_x - direction * 0.045, wz, wy), (0.06, 0.05, window_h - 0.04))
            add_metal("win-mullion-h", (facade_x - direction * 0.045, wz, wy), (0.06, window_w - 0.04, 0.05))

    # Vestibule behind the storefront and open door. Recessed inside the wall
    # shell (clearance from inner wall faces) so no vestibule face is coplanar
    # with the brick facade or side walls (which caused a flickering outline).
    vest_front_x = facade_x - direction * (wall_t + wall_clearance)
    vest_x = facade_x - direction * 2.0
    vest_cx = (vest_front_x + vest_x) * 0.5
    vest_sx = abs(vest_x - vest_front_x)
    vest_depth = depth - 2 * wall_t - 2 * wall_clearance
    vest_side_y = depth * 0.5 - wall_t - wall_clearance - 0.03  # 0.03 = half side thickness
    vest_floor_z = 0.03  # lift above street plane to avoid ground z-fighting
    interior_parts += [
        box_object("vest-floor", (vest_cx, 0, vest_floor_z), (vest_sx, vest_depth, 0.02), vestibule_mat),
        box_object("vest-ceiling", (vest_cx, 0, 2.62), (vest_sx, vest_depth, 0.06), vestibule_mat),
        box_object("vest-back", (vest_x, 0, 1.3), (0.08, vest_depth, 2.6), vestibule_mat),
        box_object("vest-side-a", (vest_cx, -vest_side_y, 1.3), (vest_sx, 0.06, 2.6), vestibule_mat),
        box_object("vest-side-b", (vest_cx, vest_side_y, 1.3), (vest_sx, 0.06, 2.6), vestibule_mat)
    ]
    # Warm shelf silhouettes so the shop window reads as a pharmacy, not a hole.
    for index, sz in enumerate([-2.4, -1.2, 1.4, 2.6]):
        interior_parts.append(box_object(
            "vest-shelf", (vest_x + direction * 0.35, sz, 0.9), (0.35, 0.7, 1.5), interior_mat
        ))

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
            elif abs(nx) > abs(ny):
                u, v = co.y, co.z
            else:
                u, v = co.y, co.z
            uv_layer.data[loop_index].uv = (u / 3.2, v)

    # --- hierarchy + export ----------------------------------------------
    root = bpy.data.objects.new("corner-pharmacy", None)
    root.empty_display_type = 'PLAIN_AXES'
    link_object(root)
    for child in [shell, trim, metal, storefront_glass, upper_glass, interior, awning]:
        if child is not None:
            parent_keep_local(child, root)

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
    build_building(world, building, home, project_root, out_path)


if __name__ == "__main__":
    main()
