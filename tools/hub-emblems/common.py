"""Shared Blender 5.3 scene, camera, lighting, material, and M-geometry helpers."""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


# Canonical bold 12-vertex CCW "M" silhouette in (X, Z) plane.
# Width: 3.10 (-1.55 .. +1.55), Height: 2.55 (0.00 .. 2.55).
M_POLY_2D = [
    (-1.55, 0.00),
    (-0.82, 0.00),
    (-0.82, 1.56),
    (0.00, 0.50),
    (0.82, 1.56),
    (0.82, 0.00),
    (1.55, 0.00),
    (1.55, 2.55),
    (0.82, 2.55),
    (0.00, 1.28),
    (-0.82, 2.55),
    (-1.55, 2.55),
]


def clear_scene():
    """Remove all objects and orphan datablocks for deterministic isolated builds."""
    scene = bpy.context.scene
    if hasattr(scene, "compositing_node_group") and scene.compositing_node_group is not None:
        scene.compositing_node_group = None

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in (
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.materials,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.node_groups,
    ):
        for block in list(col):
            if block.users == 0:
                col.remove(block)


def _setup_alpha_bloom_compositor(scene, threshold=0.92, strength=0.34, size=0.46, floor=0.018, alpha_gain=0.48):
    """Configure Blender 5.3 compositor bloom while preserving transparent background alpha."""
    if not hasattr(scene, "compositing_node_group"):
        return False
    nt = bpy.data.node_groups.new("HubEmblemComp", "CompositorNodeTree")
    nt.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")

    rl = nt.nodes.new("CompositorNodeRLayers")
    gl = nt.nodes.new("CompositorNodeGlare")
    gl.inputs["Type"].default_value = "Bloom"
    gl.inputs["Threshold"].default_value = threshold
    gl.inputs["Strength"].default_value = strength
    gl.inputs["Size"].default_value = size

    sep_orig = nt.nodes.new("CompositorNodeSeparateColor")
    sep_glare = nt.nodes.new("CompositorNodeSeparateColor")
    sep_out = nt.nodes.new("CompositorNodeSeparateColor")
    comb = nt.nodes.new("CompositorNodeCombineColor")

    max_rg = nt.nodes.new("ShaderNodeMath")
    max_rg.operation = "MAXIMUM"
    max_rgb = nt.nodes.new("ShaderNodeMath")
    max_rgb.operation = "MAXIMUM"
    sub_floor = nt.nodes.new("ShaderNodeMath")
    sub_floor.operation = "SUBTRACT"
    sub_floor.inputs[1].default_value = floor
    sub_floor.use_clamp = True
    mul_gain = nt.nodes.new("ShaderNodeMath")
    mul_gain.operation = "MULTIPLY"
    mul_gain.inputs[1].default_value = alpha_gain
    add_alpha = nt.nodes.new("ShaderNodeMath")
    add_alpha.operation = "ADD"
    add_alpha.use_clamp = True

    out_node = nt.nodes.new("NodeGroupOutput")

    nt.links.new(rl.outputs["Image"], gl.inputs["Image"])
    nt.links.new(rl.outputs["Image"], sep_orig.inputs["Image"])
    nt.links.new(gl.outputs["Glare"], sep_glare.inputs["Image"])
    nt.links.new(gl.outputs["Image"], sep_out.inputs["Image"])

    nt.links.new(sep_glare.outputs["Red"], max_rg.inputs[0])
    nt.links.new(sep_glare.outputs["Green"], max_rg.inputs[1])
    nt.links.new(max_rg.outputs["Value"], max_rgb.inputs[0])
    nt.links.new(sep_glare.outputs["Blue"], max_rgb.inputs[1])
    nt.links.new(max_rgb.outputs["Value"], sub_floor.inputs[0])
    nt.links.new(sub_floor.outputs["Value"], mul_gain.inputs[0])
    nt.links.new(sep_orig.outputs["Alpha"], add_alpha.inputs[0])
    nt.links.new(mul_gain.outputs["Value"], add_alpha.inputs[1])

    nt.links.new(sep_out.outputs["Red"], comb.inputs["Red"])
    nt.links.new(sep_out.outputs["Green"], comb.inputs["Green"])
    nt.links.new(sep_out.outputs["Blue"], comb.inputs["Blue"])
    nt.links.new(add_alpha.outputs["Value"], comb.inputs["Alpha"])
    nt.links.new(comb.outputs["Image"], out_node.inputs["Image"])

    scene.compositing_node_group = nt
    return True


def configure_scene(res_x, res_y, samples=16, use_bloom=True):
    """Configure Blender 5.3 EEVEE for crisp transparent RGBA Hub emblem rendering."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    ee = scene.eevee
    if hasattr(ee, "taa_render_samples"):
        ee.taa_render_samples = int(samples)
    if hasattr(ee, "use_raytracing"):
        ee.use_raytracing = False
    if hasattr(ee, "use_shadows"):
        ee.use_shadows = True

    scene.render.film_transparent = True
    scene.render.resolution_x = int(res_x)
    scene.render.resolution_y = int(res_y)
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = 1.0
    scene.render.pixel_aspect_y = 1.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.15
    scene.view_settings.gamma = 1.0

    # Moody dark studio world for rich metallic reflections without washing shadows.
    if scene.world is None:
        scene.world = bpy.data.worlds.new("HubEmblemWorld")
    world = scene.world
    if world.node_tree is None:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is None:
        bg = world.node_tree.nodes.new("ShaderNodeBackground")
        out = world.node_tree.nodes.get("World Output") or world.node_tree.nodes.new("ShaderNodeOutputWorld")
        world.node_tree.links.new(bg.outputs["Background"], out.inputs["Surface"])
    bg.inputs["Color"].default_value = (0.055, 0.062, 0.105, 1.0)
    bg.inputs["Strength"].default_value = 0.30

    bloom_ok = False
    if use_bloom:
        try:
            bloom_ok = _setup_alpha_bloom_compositor(scene)
        except Exception as exc:
            print(f"[WARN] Bloom compositor skipped cleanly: {exc}", flush=True)
            if hasattr(scene, "compositing_node_group"):
                scene.compositing_node_group = None
    return bloom_ok


def setup_camera(target=(0.0, 0.0, 1.28), distance=7.9, azim_deg=-20.0, elev_deg=15.0, lens=52.0):
    """Place a heroic 3/4 camera pointing cleanly at target."""
    az = math.radians(azim_deg)
    el = math.radians(elev_deg)
    tgt = Vector(target)
    offset = Vector((
        distance * math.cos(el) * math.sin(az),
        -distance * math.cos(el) * math.cos(az),
        distance * math.sin(el),
    ))
    pos = tgt + offset
    cam_data = bpy.data.cameras.new("HubCamera")
    cam_data.lens = lens
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("HubCamera", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = pos
    direction = (tgt - pos).normalized()
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj
    return cam_obj


def add_area_light(name, location, target, color, energy, size=2.4, size_y=None):
    """Create a directed rectangular/square AREA light aimed at target."""
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.color = color
    ldata.energy = energy
    if size_y is not None:
        ldata.shape = "RECTANGLE"
        ldata.size = size
        ldata.size_y = size_y
    else:
        ldata.shape = "SQUARE"
        ldata.size = size
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = Vector(location)
    direction = (Vector(target) - lobj.location).normalized()
    lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return lobj


def setup_three_point_rim_lights(
    key_color=(1.0, 0.96, 0.92),
    rim_left_color=(0.35, 0.85, 1.0),
    rim_right_color=(1.0, 0.42, 0.78),
    fill_color=(0.55, 0.65, 1.0),
    key_energy=210.0,
    rim_energy=290.0,
    fill_energy=68.0,
    top_energy=150.0,
    target=(0.0, 0.0, 1.28),
):
    """Strong key + dual colored rims + subtle fill + top bevel specular strip."""
    add_area_light("KeyLight", (-3.8, -5.2, 5.2), target, key_color, key_energy, size=3.4)
    add_area_light("RimLeft", (-4.8, 3.2, 2.8), target, rim_left_color, rim_energy, size=2.6, size_y=4.2)
    add_area_light("RimRight", (4.8, 3.0, 2.6), target, rim_right_color, rim_energy, size=2.6, size_y=4.2)
    add_area_light("FillLight", (3.2, -5.0, 0.5), target, fill_color, fill_energy, size=4.0)
    add_area_light("TopStrip", (0.0, -1.0, 5.8), target, (0.96, 0.98, 1.0), top_energy, size=5.0, size_y=0.9)


def make_pbr_mat(
    name,
    base_color,
    metallic=0.0,
    roughness=0.35,
    coat=0.0,
    coat_roughness=0.08,
    emission_color=None,
    emission_strength=0.0,
    alpha=1.0,
    specular=0.5,
):
    """Create a Principled BSDF material with zero transmission (alpha-safe)."""
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.0
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Emission Color" in bsdf.inputs and emission_color is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 0.999 and hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def make_crt_wave_mat(name, color_a, color_b, color_c):
    """Animated synthwave CRT screen material returning (mat, phase_value_node)."""
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.04, 0.05, 0.10, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.08
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 3.2

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    phase = nt.nodes.new("ShaderNodeValue")
    phase.name = "Phase"
    phase.outputs[0].default_value = 0.0

    # Combine Z with animated phase using periodic sine wave for seamless looping
    mul_freq = nt.nodes.new("ShaderNodeMath")
    mul_freq.operation = "MULTIPLY"
    mul_freq.inputs[1].default_value = 2.0 * math.pi * 2.0
    add_p = nt.nodes.new("ShaderNodeMath")
    add_p.operation = "ADD"
    sin_n = nt.nodes.new("ShaderNodeMath")
    sin_n.operation = "SINE"
    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["From Min"].default_value = -1.0
    map_r.inputs["From Max"].default_value = 1.0
    map_r.inputs["To Min"].default_value = 0.0
    map_r.inputs["To Max"].default_value = 1.0

    # Scanlines modulation (fine static horizontal bars)
    mul_scan = nt.nodes.new("ShaderNodeMath")
    mul_scan.operation = "MULTIPLY"
    mul_scan.inputs[1].default_value = 2.0 * math.pi * 9.0
    sin_scan = nt.nodes.new("ShaderNodeMath")
    sin_scan.operation = "SINE"
    map_scan = nt.nodes.new("ShaderNodeMapRange")
    map_scan.inputs["From Min"].default_value = -1.0
    map_scan.inputs["From Max"].default_value = 1.0
    map_scan.inputs["To Min"].default_value = 0.58
    map_scan.inputs["To Max"].default_value = 1.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0
    cr.elements[0].color = (*color_a, 1.0)
    cr.elements[1].position = 1.0
    cr.elements[1].color = (*color_c, 1.0)
    mid = cr.elements.new(0.5)
    mid.color = (*color_b, 1.0)

    mul_col = nt.nodes.new("ShaderNodeMix")
    mul_col.data_type = "RGBA"
    mul_col.blend_type = "MULTIPLY"
    mul_col.inputs["Factor"].default_value = 1.0

    nt.links.new(texcoord.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], mul_freq.inputs[0])
    nt.links.new(mul_freq.outputs["Value"], add_p.inputs[0])
    nt.links.new(phase.outputs[0], add_p.inputs[1])
    nt.links.new(add_p.outputs["Value"], sin_n.inputs[0])
    nt.links.new(sin_n.outputs["Value"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], ramp.inputs["Fac"])

    nt.links.new(sep.outputs["Z"], mul_scan.inputs[0])
    nt.links.new(mul_scan.outputs["Value"], sin_scan.inputs[0])
    nt.links.new(sin_scan.outputs["Value"], map_scan.inputs["Value"])

    nt.links.new(ramp.outputs["Color"], mul_col.inputs[6])
    nt.links.new(map_scan.outputs["Result"], mul_col.inputs[7])
    nt.links.new(mul_col.outputs[2], bsdf.inputs["Emission Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, phase


def _finalize_mesh(name, bm, mat=None, smooth=True, edge_split_deg=38.0, parent=None, location=(0, 0, 0), rotation=(0, 0, 0)):
    """Create a mesh object from bmesh, assign material, normals, and optional edge-split."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    if len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [smooth] * len(mesh.polygons))
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    if parent is not None:
        obj.parent = parent

    if mat is not None:
        obj.data.materials.clear()
        obj.data.materials.append(mat)

    if smooth and edge_split_deg is not None:
        mod = obj.modifiers.new(name="EdgeSplit", type="EDGE_SPLIT")
        mod.split_angle = math.radians(edge_split_deg)
        mod.use_edge_angle = True
        mod.use_edge_sharp = False
    return obj


def add_empty(name, location=(0, 0, 0), rotation=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    if parent is not None:
        obj.parent = parent
    return obj


def add_beveled_box(name, size=(1.0, 1.0, 1.0), location=(0, 0, 0), rotation=(0, 0, 0), mat=None, bevel=0.03, segments=2, parent=None, edge_split_deg=42.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0.0 and segments > 0:
        max_b = min(size) * 0.42
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=min(bevel, max_b),
            segments=segments,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, location=location, rotation=rotation)


def add_cylinder(name, radius=0.5, depth=1.0, segs=24, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, bevel=0.015, bevel_segs=2, parent=None, edge_split_deg=42.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    if bevel > 0.0 and bevel_segs > 0:
        cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        if cap_edges:
            bmesh.ops.bevel(
                bm,
                geom=cap_edges,
                offset=min(bevel, radius * 0.35, depth * 0.35),
                segments=bevel_segs,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, location=location, rotation=rotation)


def add_cone(name, r1=0.5, r2=0.05, depth=1.0, segs=24, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, parent=None, edge_split_deg=42.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, location=location, rotation=rotation)


def add_sphere(name, radius=0.5, u_segs=24, v_segs=14, location=(0, 0, 0), scale=(1, 1, 1), rotation=(0, 0, 0), mat=None, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=radius)
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=None, parent=parent, location=location, rotation=rotation)


def add_octahedron(name, radius=0.08, location=(0, 0, 0), scale=(1, 1, 1), mat=None, parent=None):
    bm = bmesh.new()
    verts = [
        bm.verts.new((0, 0, radius)),
        bm.verts.new((0, 0, -radius)),
        bm.verts.new((radius, 0, 0)),
        bm.verts.new((-radius, 0, 0)),
        bm.verts.new((0, radius, 0)),
        bm.verts.new((0, -radius, 0)),
    ]
    faces = [
        (0, 2, 4), (0, 4, 3), (0, 3, 5), (0, 5, 2),
        (1, 4, 2), (1, 3, 4), (1, 5, 3), (1, 2, 5),
    ]
    for f in faces:
        bm.faces.new([verts[i] for i in f])
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finalize_mesh(name, bm, mat=mat, smooth=False, edge_split_deg=None, parent=parent, location=location)


def add_torus(name, major_r=1.0, minor_r=0.06, major_segs=48, minor_segs=14, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1), mat=None, parent=None):
    bm = bmesh.new()
    rings = []
    for i in range(major_segs):
        theta = 2.0 * math.pi * i / major_segs
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_segs):
            phi = 2.0 * math.pi * j / minor_segs
            cp, sp = math.cos(phi), math.sin(phi)
            x = (major_r + minor_r * cp) * ct
            y = (major_r + minor_r * cp) * st
            z = minor_r * sp
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(major_segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % major_segs]
        for j in range(minor_segs):
            jn = (j + 1) % minor_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=None, parent=parent, location=location, rotation=rotation)


def add_tube_along_points(name, points, radius=0.04, sides=10, closed=False, mat=None, parent=None, edge_split_deg=None):
    """Build a smooth cylindrical tube along a 3D polyline."""
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    n = len(pts)
    rings = []
    prev_normal = Vector((0, 1, 0))
    for i, p in enumerate(pts):
        if closed:
            t = (pts[(i + 1) % n] - pts[(i - 1) % n]).normalized()
        elif i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((1, 0, 0))
        ref = prev_normal if abs(t.dot(prev_normal)) < 0.92 else Vector((0, 0, 1))
        nrm = (ref - t * ref.dot(t)).normalized()
        binrm = t.cross(nrm).normalized()
        prev_normal = nrm
        ring = []
        for s in range(sides):
            ang = 2.0 * math.pi * s / sides
            v = p + (nrm * math.cos(ang) + binrm * math.sin(ang)) * radius
            ring.append(bm.verts.new(v))
        rings.append(ring)

    seg_count = n if closed else n - 1
    for i in range(seg_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))

    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])

    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent)


def _extrude_poly_2d(name, poly_xz, depth=0.9, y_offset=0.0, scale_x=1.0, scale_z=1.0, z_offset=0.0, bevel=0.05, segments=3, mat=None, parent=None, edge_split_deg=38.0):
    """Extrude the canonical concave M silhouette using 4 exact convex quads (zero bridging triangles)."""
    cx = 0.0
    cz = 1.275
    bm = bmesh.new()
    half_y = depth * 0.5
    front = []
    back = []
    for x, z in poly_xz:
        sx = cx + (x - cx) * scale_x
        sz = cz + (z - cz) * scale_z + z_offset
        front.append(bm.verts.new((sx, y_offset - half_y, sz)))
        back.append(bm.verts.new((sx, y_offset + half_y, sz)))

    n = len(poly_xz)
    if n == 12:
        # Exact convex decomposition of canonical 12-vertex CCW M_POLY_2D:
        # 0:(-1.55,0) 1:(-0.82,0) 2:(-0.82,1.56) 3:(0,0.50) 4:(0.82,1.56) 5:(0.82,0)
        # 6:(1.55,0)  7:(1.55,2.55) 8:(0.82,2.55) 9:(0,1.28) 10:(-0.82,2.55) 11:(-1.55,2.55)
        # Clean convex partition sharing exact boundary vertices (zero internal gaps/bridges):
        convex_faces = [
            (0, 1, 2, 11),      # lower-left leg
            (11, 2, 10),        # upper-left shoulder cap
            (2, 3, 9, 10),      # left diagonal V arm
            (3, 4, 8, 9),       # right diagonal V arm
            (4, 7, 8),          # upper-right shoulder cap
            (5, 6, 7, 4),       # lower-right leg
        ]
        for face_idx in convex_faces:
            bm.faces.new([front[i] for i in face_idx])
            bm.faces.new([back[i] for i in reversed(face_idx)])
    else:
        bm.faces.new(front)
        bm.faces.new(back[::-1])

    for i in range(n):
        inext = (i + 1) % n
        bm.faces.new((front[i], back[i], back[inext], front[inext]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    if bevel > 0.0 and segments > 0:
        # Bevel only perimeter & silhouette edges (coplanar internal partition edges have dot ~ 1.0)
        bevel_edges = []
        for e in bm.edges:
            if len(e.link_faces) == 2:
                dot = e.link_faces[0].normal.dot(e.link_faces[1].normal)
                if dot < 0.85:
                    bevel_edges.append(e)
        if bevel_edges:
            bmesh.ops.bevel(
                bm,
                geom=bevel_edges,
                offset=bevel,
                segments=segments,
                profile=0.55,
                affect="EDGES",
                clamp_overlap=True,
            )

    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent)


def build_m_solid(
    name,
    depth=0.92,
    y_offset=0.0,
    scale_x=1.0,
    scale_z=1.0,
    z_offset=0.0,
    bevel=0.055,
    segments=3,
    mat=None,
    parent=None,
    edge_split_deg=38.0,
):
    """Build the canonical sculpted, beveled 3D M silhouette."""
    return _extrude_poly_2d(
        name,
        M_POLY_2D,
        depth=depth,
        y_offset=y_offset,
        scale_x=scale_x,
        scale_z=scale_z,
        z_offset=z_offset,
        bevel=bevel,
        segments=segments,
        mat=mat,
        parent=parent,
        edge_split_deg=edge_split_deg,
    )


def build_m_contour_points(y_pos=-0.46, scale_x=1.0, scale_z=1.0, z_offset=0.0, outset=0.0):
    """Return 3D points tracing the canonical M polygon with optional uniform offset."""
    cx = 0.0
    cz = 1.275
    pts = []
    n = len(M_POLY_2D)
    for i in range(n):
        p_prev = Vector((M_POLY_2D[(i - 1) % n][0], 0.0, M_POLY_2D[(i - 1) % n][1]))
        p_curr = Vector((M_POLY_2D[i][0], 0.0, M_POLY_2D[i][1]))
        p_next = Vector((M_POLY_2D[(i + 1) % n][0], 0.0, M_POLY_2D[(i + 1) % n][1]))
        x = cx + (p_curr.x - cx) * scale_x
        z = cz + (p_curr.z - cz) * scale_z + z_offset
        if abs(outset) > 1e-6:
            d1 = (p_curr - p_prev).normalized()
            d2 = (p_next - p_curr).normalized()
            # Outward normal for CCW polygon in (X, Z) rotated around +Y: (dz, 0, -dx)
            n1 = Vector((d1.z, 0.0, -d1.x))
            n2 = Vector((d2.z, 0.0, -d2.x))
            bis = n1 + n2
            if bis.length > 1e-4:
                bis.normalize()
                denom = max(0.35, bis.dot(n1))
                miter = min(2.2, 1.0 / denom)
                x += bis.x * outset * miter
                z += bis.z * outset * miter
        pts.append((x, y_pos, z))
    return pts


def build_m_contour_tube(name, y_pos=-0.48, radius=0.042, scale_x=1.0, scale_z=1.0, z_offset=0.0, outset=0.0, mat=None, parent=None):
    pts = build_m_contour_points(y_pos=y_pos, scale_x=scale_x, scale_z=scale_z, z_offset=z_offset, outset=outset)
    return add_tube_along_points(name, pts, radius=radius, sides=10, closed=True, mat=mat, parent=parent)


def build_m_contour_segments(prefix, y_pos=-0.48, radius=0.042, outset=0.0, num_segs=16, mat_factory=None, parent=None):
    """Split the canonical M perimeter evenly into num_segs animated bar meshes."""
    pts = [Vector(p) for p in build_m_contour_points(y_pos=y_pos, outset=outset)]
    n = len(pts)
    cum = [0.0]
    for i in range(n):
        cum.append(cum[-1] + (pts[(i + 1) % n] - pts[i]).length)
    total = cum[-1]

    def sample_at(dist):
        d = dist % total
        for i in range(n):
            if cum[i] <= d <= cum[i + 1]:
                seg_len = max(1e-6, cum[i + 1] - cum[i])
                t = (d - cum[i]) / seg_len
                return pts[i].lerp(pts[(i + 1) % n], t)
        return pts[0]

    objs = []
    mats = []
    seg_len = total / num_segs
    gap = seg_len * 0.08
    for s in range(num_segs):
        s0 = s * seg_len + gap * 0.5
        s1 = (s + 1) * seg_len - gap * 0.5
        sub_pts = []
        for k in range(5):
            sub_pts.append(sample_at(s0 + (s1 - s0) * (k / 4.0)))
        mat = mat_factory(s) if mat_factory else None
        obj = add_tube_along_points(f"{prefix}_{s:02d}", sub_pts, radius=radius, sides=8, closed=False, mat=mat, parent=parent)
        objs.append(obj)
        mats.append(mat)
    return objs, mats


def set_emission_strength(mat, strength, color=None):
    """Safely update Principled BSDF emission strength (and optional color)."""
    if mat is None or mat.node_tree is None:
        return
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        return
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = float(strength)
    if color is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
