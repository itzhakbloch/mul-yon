"""Shared Blender 5.3 scene, camera, lighting, UV, textured-material, and M-geometry helpers (v2)."""

import math
import bpy
import bmesh
from mathutils import Vector, Euler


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
    """Remove all objects and orphan datablocks (including packed images) for isolated builds."""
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
        bpy.data.images,
    ):
        for block in list(col):
            if block.users == 0:
                col.remove(block)


def _setup_alpha_bloom_compositor(scene, threshold=0.80, strength=0.40, size=0.55, floor=0.012, alpha_gain=0.56):
    """Configure Blender 5.3 compositor bloom while preserving straight transparent alpha."""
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


def configure_scene(res_x, res_y, samples=16, use_bloom=True, world_color=(0.042, 0.046, 0.090), world_strength=0.25, exposure=-0.06, bloom_strength=0.40, bloom_threshold=0.80):
    """Configure Blender 5.3 EEVEE for dramatic, richly textured transparent RGBA Hub emblem rendering."""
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
    scene.view_settings.exposure = exposure
    scene.view_settings.gamma = 1.0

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
    bg.inputs["Color"].default_value = (*world_color, 1.0)
    bg.inputs["Strength"].default_value = world_strength

    bloom_ok = False
    if use_bloom:
        try:
            bloom_ok = _setup_alpha_bloom_compositor(
                scene,
                threshold=bloom_threshold,
                strength=bloom_strength,
                size=0.55,
                floor=0.012,
                alpha_gain=0.56,
            )
        except Exception as exc:
            print(f"[WARN] Bloom compositor skipped cleanly: {exc}", flush=True)
            if hasattr(scene, "compositing_node_group"):
                scene.compositing_node_group = None
    return bloom_ok


def setup_camera(target=(0.0, 0.0, 1.28), distance=8.6, azim_deg=23.0, elev_deg=18.0, lens=54.0):
    """Place a heroic 3/4 camera at front-right (+X, -Y, +Z) matching reference perspective."""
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


def add_area_light(name, location, target, color, energy, size=2.4, size_y=None, use_shadow=False):
    """Create a directed AREA light. Default use_shadow=False to prevent EEVEE shadow buffer overflow."""
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.color = color
    ldata.energy = energy
    ldata.use_shadow = bool(use_shadow)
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


def add_point_light(name, location, color, energy, radius=0.35, use_shadow=False, parent=None):
    """Create a non-shadow accent point light for warm/neon bounce glow."""
    ldata = bpy.data.lights.new(name=name, type="POINT")
    ldata.color = color
    ldata.energy = energy
    ldata.shadow_soft_size = radius
    ldata.use_shadow = bool(use_shadow)
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = Vector(location)
    if parent is not None:
        lobj.parent = parent
    return lobj


def setup_three_point_rim_lights(
    key_color=(1.0, 0.95, 0.90),
    rim_left_color=(0.30, 0.85, 1.0),
    rim_right_color=(1.0, 0.40, 0.78),
    fill_color=(0.55, 0.65, 1.0),
    key_energy=230.0,
    rim_energy=310.0,
    fill_energy=68.0,
    top_energy=145.0,
    target=(0.0, 0.0, 1.28),
):
    """ONLY KeyLight casts shadows (1 shadow light total) -> eliminates 'Shadow buffer full'."""
    add_area_light("KeyLight", (3.6, -5.2, 5.4), target, key_color, key_energy, size=3.4, use_shadow=True)
    add_area_light("RimLeft", (-4.8, 2.8, 2.8), target, rim_left_color, rim_energy, size=2.6, size_y=4.2, use_shadow=False)
    add_area_light("RimRight", (4.8, 2.6, 2.6), target, rim_right_color, rim_energy, size=2.6, size_y=4.2, use_shadow=False)
    add_area_light("FillLight", (-3.4, -4.8, 0.7), target, fill_color, fill_energy, size=4.2, use_shadow=False)
    add_area_light("TopStrip", (0.2, -1.2, 5.9), target, (0.98, 0.98, 1.0), top_energy, size=5.2, size_y=0.9, use_shadow=False)


def set_object_shadow(obj, enabled=False):
    if hasattr(obj, "visible_shadow"):
        obj.visible_shadow = bool(enabled)


def _enable_alpha_blend(mat):
    if hasattr(mat, "blend_method"):
        try:
            mat.blend_method = "BLEND"
        except Exception:
            pass
    if hasattr(mat, "surface_render_method"):
        try:
            mat.surface_render_method = "BLENDED"
        except Exception:
            pass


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
    if alpha < 0.999:
        _enable_alpha_blend(mat)
    return mat


def make_textured_pbr_mat(
    name,
    albedo_img=None,
    base_color=(0.8, 0.8, 0.8),
    rough_img=None,
    roughness=0.5,
    bump_img=None,
    bump_strength=0.35,
    bump_distance=0.04,
    emit_img=None,
    emission_color=None,
    emission_strength=0.0,
    metal_img=None,
    metallic=0.0,
    coat=0.0,
    coat_roughness=0.10,
    alpha=1.0,
    uv_scale=(1.0, 1.0),
    uv_offset=(0.0, 0.0),
    uv_rotation=0.0,
    extension="REPEAT",
    return_controls=False,
):
    """Create a rich UV-mapped Principled BSDF material wired with numpy-generated textures."""
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.0
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 0.999:
        _enable_alpha_blend(mat)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    mp.inputs["Location"].default_value = (uv_offset[0], uv_offset[1], 0.0)
    mp.inputs["Rotation"].default_value = (0.0, 0.0, uv_rotation)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    def _add_tex(img, node_name):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.name = node_name
        tex.image = img
        tex.extension = extension
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        return tex

    if albedo_img is not None:
        t_alb = _add_tex(albedo_img, "TexAlbedo")
        nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
    if rough_img is not None:
        t_rgh = _add_tex(rough_img, "TexRough")
        nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    if metal_img is not None:
        t_met = _add_tex(metal_img, "TexMetal")
        nt.links.new(t_met.outputs["Color"], bsdf.inputs["Metallic"])
    if bump_img is not None:
        t_bmp = _add_tex(bump_img, "TexBump")
        bmp = nt.nodes.new("ShaderNodeBump")
        bmp.inputs["Strength"].default_value = bump_strength
        bmp.inputs["Distance"].default_value = bump_distance
        nt.links.new(t_bmp.outputs["Color"], bmp.inputs["Height"])
        nt.links.new(bmp.outputs["Normal"], bsdf.inputs["Normal"])
    if emit_img is not None:
        t_em = _add_tex(emit_img, "TexEmit")
        if "Emission Color" in bsdf.inputs:
            nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    elif emission_color is not None and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    if return_controls:
        return mat, mp, bsdf
    return mat


def make_alpha_glow_mat(
    name,
    rgba_img,
    emission_strength=2.4,
    opacity=1.0,
    uv_scale=(1.0, 1.0),
    uv_offset=(0.0, 0.0),
    extension="CLIP",
    return_controls=False,
):
    """Pure Transparent+Emission alpha-masked shader for halos, galaxies, streaks & dust wisps."""
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = emission_strength

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    mp.inputs["Location"].default_value = (uv_offset[0], uv_offset[1], 0.0)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = rgba_img
    tex.extension = extension

    mul_a = nt.nodes.new("ShaderNodeMath")
    mul_a.operation = "MULTIPLY"
    mul_a.inputs[1].default_value = float(opacity)
    mul_a.use_clamp = True

    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
    nt.links.new(tex.outputs["Alpha"], mul_a.inputs[0])
    nt.links.new(mul_a.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

    _enable_alpha_blend(mat)
    if return_controls:
        return mat, mp, emit, mul_a
    return mat


def make_alpha_dust_mat(name, rgba_img, base_tint=(1.0, 0.90, 0.65), opacity=0.72, return_controls=False):
    """Soft alpha-blended translucent dust/sandstorm shader (non-emissive warm matte)."""
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.85
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*base_tint, 1.0)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.48

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = rgba_img
    tex.extension = "CLIP"

    mul_a = nt.nodes.new("ShaderNodeMath")
    mul_a.operation = "MULTIPLY"
    mul_a.inputs[1].default_value = float(opacity)
    mul_a.use_clamp = True

    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], mul_a.inputs[0])
    nt.links.new(mul_a.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix.inputs[1])
    nt.links.new(bsdf.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

    _enable_alpha_blend(mat)
    if return_controls:
        return mat, mp, mul_a
    return mat


def _apply_box_uv(bm, scale=0.6):
    """Apply clean triplanar box-projection UVs whenever a mesh has no custom UV layer."""
    uv_layer = bm.loops.layers.uv.active
    if uv_layer is None:
        uv_layer = bm.loops.layers.uv.new("UVMap")
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if ay >= ax and ay >= az:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.z * scale)
            elif ax >= ay and ax >= az:
                loop[uv_layer].uv = (co.y * scale + 0.5, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.y * scale + 0.5)


def _finalize_mesh(name, bm, mat=None, smooth=True, edge_split_deg=38.0, parent=None, location=(0, 0, 0), rotation=(0, 0, 0), uv_scale=0.6, auto_uv=True, visible_shadow=True):
    """Create a mesh object from bmesh with guaranteed UVs, normals, and material."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if auto_uv and len(bm.loops.layers.uv) == 0:
        _apply_box_uv(bm, scale=uv_scale)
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
    set_object_shadow(obj, visible_shadow)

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


def add_textured_quad(name, width=1.0, height=1.0, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, parent=None, visible_shadow=False):
    """Flat quad facing -Y with exact upright (0,0)->(1,1) UVs for signs, CRT screens & windows."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    hw, hh = width * 0.5, height * 0.5
    v0 = bm.verts.new((-hw, 0.0, -hh))
    v1 = bm.verts.new((hw, 0.0, -hh))
    v2 = bm.verts.new((hw, 0.0, hh))
    v3 = bm.verts.new((-hw, 0.0, hh))
    face = bm.faces.new((v0, v1, v2, v3))
    uvs = ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))
    for loop, uv in zip(face.loops, uvs):
        loop[uv_layer].uv = uv
    return _finalize_mesh(name, bm, mat=mat, smooth=False, edge_split_deg=None, parent=parent, location=location, rotation=rotation, auto_uv=False, visible_shadow=visible_shadow)


def add_textured_disc(name, radius=0.5, segs=48, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1), mat=None, parent=None, visible_shadow=False):
    """Flat circular disc in XZ facing -Y with radial UVs [0..1]x[0..1] centered at (0.5, 0.5)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    vc = bm.verts.new((0.0, 0.0, 0.0))
    ring = []
    for i in range(segs):
        ang = 2.0 * math.pi * i / segs
        ring.append(bm.verts.new((radius * math.cos(ang), 0.0, radius * math.sin(ang))))
    for i in range(segs):
        v1 = ring[i]
        v2 = ring[(i + 1) % segs]
        face = bm.faces.new((vc, v1, v2))
        for loop in face.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (0.5 + co.x / (2.0 * radius), 0.5 + co.z / (2.0 * radius))
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=None, parent=parent, location=location, rotation=rotation, auto_uv=False, visible_shadow=visible_shadow)


def add_energy_ring_ribbon(name, major_r=1.8, band_w=0.32, segs=72, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1), mat=None, parent=None, flat=True):
    """Ring ribbon with seamless circular U (0..1) and radial/width V (0..1) UVs (shadow-off)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    inner_r = max(0.05, major_r - band_w * 0.5)
    outer_r = major_r + band_w * 0.5
    v_in = []
    v_out = []
    for i in range(segs + 1):
        ang = 2.0 * math.pi * (i / segs)
        ca, sa = math.cos(ang), math.sin(ang)
        if flat:
            v_in.append(bm.verts.new((inner_r * ca, inner_r * sa, 0.0)))
            v_out.append(bm.verts.new((outer_r * ca, outer_r * sa, 0.0)))
        else:
            v_in.append(bm.verts.new((major_r * ca, major_r * sa, -band_w * 0.5)))
            v_out.append(bm.verts.new((major_r * ca, major_r * sa, band_w * 0.5)))
    for i in range(segs):
        u0 = i / segs
        u1 = (i + 1) / segs
        f = bm.faces.new((v_in[i], v_in[i + 1], v_out[i + 1], v_out[i]))
        for loop, uv in zip(f.loops, ((u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0))):
            loop[uv_layer].uv = uv
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=None, parent=parent, location=location, rotation=rotation, auto_uv=False, visible_shadow=False)


def add_beveled_box(name, size=(1.0, 1.0, 1.0), location=(0, 0, 0), rotation=(0, 0, 0), mat=None, bevel=0.03, segments=2, parent=None, edge_split_deg=42.0, uv_scale=0.65, visible_shadow=True):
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
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, location=location, rotation=rotation, uv_scale=uv_scale, visible_shadow=visible_shadow)


def add_cylinder(name, radius=0.5, depth=1.0, segs=24, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, bevel=0.015, bevel_segs=2, parent=None, edge_split_deg=42.0, uv_scale=0.8, visible_shadow=True):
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
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, location=location, rotation=rotation, uv_scale=uv_scale, visible_shadow=visible_shadow)


def add_cone(name, r1=0.5, r2=0.05, depth=1.0, segs=24, location=(0, 0, 0), rotation=(0, 0, 0), mat=None, parent=None, edge_split_deg=42.0, visible_shadow=True):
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
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, location=location, rotation=rotation, visible_shadow=visible_shadow)


def add_sphere(name, radius=0.5, u_segs=28, v_segs=18, location=(0, 0, 0), scale=(1, 1, 1), rotation=(0, 0, 0), mat=None, parent=None, visible_shadow=True):
    """UV sphere with equirectangular spherical UVs for crisp planet bands & textures."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=radius)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    inv_r = 1.0 / max(radius, 1e-6)
    for f in bm.faces:
        # Handle seam wrap so no face spans 0..1 backwards
        us = []
        vs = []
        for loop in f.loops:
            co = loop.vert.co
            u = math.atan2(co.y, co.x) / (2.0 * math.pi) + 0.5
            v = math.asin(max(-1.0, min(1.0, co.z * inv_r))) / math.pi + 0.5
            us.append(u)
            vs.append(v)
        if max(us) - min(us) > 0.5:
            us = [u + 1.0 if u < 0.5 else u for u in us]
        for loop, u, v in zip(f.loops, us, vs):
            loop[uv_layer].uv = (u, v)
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=None, parent=parent, location=location, rotation=rotation, auto_uv=False, visible_shadow=visible_shadow)


def add_octahedron(name, radius=0.08, location=(0, 0, 0), scale=(1, 1, 1), mat=None, parent=None, visible_shadow=False):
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
    return _finalize_mesh(name, bm, mat=mat, smooth=False, edge_split_deg=None, parent=parent, location=location, visible_shadow=visible_shadow)


def add_torus(name, major_r=1.0, minor_r=0.06, major_segs=48, minor_segs=14, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1), mat=None, parent=None, visible_shadow=True):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings = []
    for i in range(major_segs):
        theta = 2.0 * math.pi * i / major_segs
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_segs):
            phi = 2.0 * math.pi * j / minor_segs
            cp, sp = math.cos(phi), math.sin(phi)
            ring.append(bm.verts.new(((major_r + minor_r * cp) * ct, (major_r + minor_r * cp) * st, minor_r * sp)))
        rings.append(ring)
    for i in range(major_segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % major_segs]
        u0 = i / major_segs
        u1 = (i + 1) / major_segs
        for j in range(minor_segs):
            jn = (j + 1) % minor_segs
            v0 = j / minor_segs
            v1 = (j + 1) / minor_segs
            f = bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
            for loop, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                loop[uv_layer].uv = uv
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=None, parent=parent, location=location, rotation=rotation, auto_uv=False, visible_shadow=visible_shadow)


def add_tube_along_points(name, points, radius=0.04, sides=10, closed=False, mat=None, parent=None, edge_split_deg=None, v_tile=1.0, visible_shadow=True):
    """Smooth cylindrical tube along a 3D polyline with continuous flowing (u, v) UVs."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    pts = [Vector(p) for p in points]
    n = len(pts)
    cum = [0.0]
    for i in range(1, n):
        cum.append(cum[-1] + (pts[i] - pts[i - 1]).length)
    if closed and n > 1:
        total_len = max(cum[-1] + (pts[0] - pts[-1]).length, 1e-5)
    else:
        total_len = max(cum[-1], 1e-5)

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
        v0 = (cum[i] / total_len) * v_tile
        v1 = (1.0 * v_tile) if (closed and i == n - 1) else ((cum[i + 1] / total_len) * v_tile)
        for s in range(sides):
            sn = (s + 1) % sides
            u0 = s / sides
            u1 = (s + 1) / sides
            f = bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))
            for loop, uv in zip(f.loops, ((u0, v0), (u0, v1), (u1, v1), (u1, v0))):
                loop[uv_layer].uv = uv

    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])

    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, auto_uv=False, visible_shadow=visible_shadow)


def add_curved_ribbon(name, points, width=0.22, mat=None, parent=None, normal_hint=(0, -1, 0), u_tile=1.0, visible_shadow=True):
    """Curved flat ribbon strip along 3D polyline with exact (u=along, v=across) UVs (for film strips & rivers)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    pts = [Vector(p) for p in points]
    n = len(pts)
    cum = [0.0]
    for i in range(1, n):
        cum.append(cum[-1] + (pts[i] - pts[i - 1]).length)
    total_len = max(cum[-1], 1e-5)
    nh = Vector(normal_hint).normalized()

    top_v = []
    bot_v = []
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        side = t.cross(nh)
        if side.length < 1e-4:
            side = Vector((0, 0, 1))
        side.normalize()
        bot_v.append(bm.verts.new(p - side * (width * 0.5)))
        top_v.append(bm.verts.new(p + side * (width * 0.5)))

    for i in range(n - 1):
        u0 = (cum[i] / total_len) * u_tile
        u1 = (cum[i + 1] / total_len) * u_tile
        f = bm.faces.new((bot_v[i], bot_v[i + 1], top_v[i + 1], top_v[i]))
        for loop, uv in zip(f.loops, ((u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0))):
            loop[uv_layer].uv = uv
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=None, parent=parent, auto_uv=False, visible_shadow=visible_shadow)


def add_play_triangle(name, radius=0.22, depth=0.08, location=(0, 0, 0), mat=None, parent=None, visible_shadow=False):
    """Explicit right-pointing Play prism (▶) in XZ facing -Y."""
    bm = bmesh.new()
    hy = depth * 0.5
    pts_2d = [(-radius * 0.62, -radius * 0.86), (radius * 0.96, 0.0), (-radius * 0.62, radius * 0.86)]
    front = [bm.verts.new((x, -hy, z)) for x, z in pts_2d]
    back = [bm.verts.new((x, hy, z)) for x, z in pts_2d]
    bm.faces.new(front)
    bm.faces.new(back[::-1])
    for i in range(3):
        inext = (i + 1) % 3
        bm.faces.new((front[i], back[i], back[inext], front[inext]))
    return _finalize_mesh(name, bm, mat=mat, smooth=False, edge_split_deg=None, parent=parent, location=location, visible_shadow=visible_shadow)


def _extrude_poly_2d(name, poly_xz, depth=0.9, y_offset=0.0, scale_x=1.0, scale_z=1.0, z_offset=0.0, bevel=0.05, segments=3, mat=None, parent=None, edge_split_deg=38.0, uv_scale=0.55):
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
        convex_faces = [
            (0, 1, 2, 11),
            (11, 2, 10),
            (2, 3, 9, 10),
            (3, 4, 8, 9),
            (4, 7, 8),
            (5, 6, 7, 4),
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

    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, uv_scale=uv_scale)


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
    uv_scale=0.55,
):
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
        uv_scale=uv_scale,
    )


def build_m_contour_points(y_pos=-0.46, scale_x=1.0, scale_z=1.0, z_offset=0.0, outset=0.0):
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


def build_m_contour_tube(name, y_pos=-0.48, radius=0.042, scale_x=1.0, scale_z=1.0, z_offset=0.0, outset=0.0, mat=None, parent=None, visible_shadow=False):
    pts = build_m_contour_points(y_pos=y_pos, scale_x=scale_x, scale_z=scale_z, z_offset=z_offset, outset=outset)
    return add_tube_along_points(name, pts, radius=radius, sides=10, closed=True, mat=mat, parent=parent, visible_shadow=visible_shadow)


def build_m_contour_segments(prefix, y_pos=-0.48, radius=0.042, outset=0.0, num_segs=24, mat_factory=None, parent=None):
    """Split the canonical M perimeter evenly into num_segs animated LED bar meshes."""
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
        sub_pts = [sample_at(s0 + (s1 - s0) * (k / 4.0)) for k in range(5)]
        mat = mat_factory(s) if mat_factory else None
        obj = add_tube_along_points(f"{prefix}_{s:02d}", sub_pts, radius=radius, sides=8, closed=False, mat=mat, parent=parent, visible_shadow=False)
        objs.append(obj)
        mats.append(mat)
    return objs, mats


def set_emission_strength(mat, strength, color=None):
    """Safely update Principled BSDF or Emission node strength (and optional color)."""
    if mat is None or mat.node_tree is None:
        return
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = float(strength)
        if color is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        return
    emit = mat.node_tree.nodes.get("Emission")
    if emit is not None:
        emit.inputs["Strength"].default_value = float(strength)
        if color is not None:
            emit.inputs["Color"].default_value = (*color, 1.0)
