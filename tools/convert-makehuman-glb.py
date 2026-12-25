#!/usr/bin/env python3
"""Convert a MakeHuman FBX (.fbx) into a Brooklyn-style GLB.

Run inside Blender 5.3 (headless):

  blender --background --python tools/convert-makehuman-glb.py -- ^
    --input E:/mul-yon-project/humans-and-animations/legacy/man1/man1.fbx ^
    --output public/assets/models/brooklyn/characters/man1.glb

Arguments after ``--``:
  --input PATH          (required) source FBX
  --output PATH         (required) destination GLB
  --target-height       character height in meters (default 1.75)
  --target-tris         total triangle budget (default 8460)
  --max-tex             primary texture cap (default 512; the alpha hair PNG
                        is capped at 256 so the GLB stays under 1 MB)
  --small-tex           secondary texture cap (default 256)
  --keep-teeth          keep teeth_baseMesh (default off)
  --walk-action NAME    use this existing action instead of creating WalkCycle
  --rig-from PATH       rig a static FBX onto a donor MakeHuman FBX armature
  --no-synth-walk       do not synthesize a WalkCycle when no action exists

The converter:
  * keeps man1Mesh, female_casualsuit01Mesh, shoes05Mesh, afro01Mesh,
    eyebrow001Mesh, eyelashes01Mesh, low-polyMesh and drops only
    teeth_baseMesh (unless --keep-teeth)
  * removes duplicate Non-Color diffuse image nodes created by the
    MakeHuman FBX import
  * downscales textures and embeds all of them (zero external URIs)
  * decimates the heavy body/clothes/shoes meshes with per-mesh triangle
    shares (man1Mesh gets 75% so facial loops/arms stay intact) while
    staying strictly under --target-tris; clears imported custom split
    normals and recalculates clean smooth shading
  * grounds the character (lowest vertex at y=0 in the exported glTF
    space) and yaws the glTF root node so it faces -Z (the forward axis
    used by the Brooklyn actors)
  * uses an existing walk/locomotion action when present (or
    --walk-action), otherwise creates one clean looping WalkCycle
    action whose frame 0 is a relaxed standing base pose (arms adducted
    down beside the torso, relaxed elbows, hip-width legs) so paused
    walkers never hold the FBX wide A-pose; bone axes are computed from
    each bone's matrix_local
"""

import bpy
import bmesh
import json
import math
import os
import re
import shutil
import struct
import sys
import tempfile
from mathutils import Matrix, Quaternion, Vector

WALK_RE = re.compile(r"walk|stride|locomotion|stroll|run", re.IGNORECASE)

# Mesh objects kept from the MakeHuman FBX import.
KEEP_OBJECTS = [
    "man1Mesh",
    "female_casualsuit01Mesh",
    "shoes05Mesh",
    "afro01Mesh",
    "eyebrow001Mesh",
    "eyelashes01Mesh",
    "low-polyMesh",
]
DROP_OBJECTS = ["teeth_baseMesh"]
# Meshes that are MakeHuman helper geometry, never part of a visible character.
HELPER_NAME_TOKENS = ("teeth_base", "helper")
HEAVY_OBJECTS = ("man1Mesh", "female_casualsuit01Mesh", "shoes05Mesh")
# Per-mesh share of the heavy-mesh triangle budget pending on --target-tris.
# man1Mesh carries the head, face, neck and arms, so it gets the bulk of the
# collapse budget instead of being crushed equally with clothes and shoes.
HEAVY_MESH_SHARES = {
    "man1Mesh": 0.75,
    "female_casualsuit01Mesh": 0.16,
    "shoes05Mesh": 0.09,
}

# Generic (non-man1) characters get role weights instead of name-specific shares.
GENERIC_ROLE_WEIGHTS = {
    "body": 5.0,
    "cloth": 2.0,
    "hair": 2.0,
    "shoe": 1.5,
    "face": 0.5,
    "other": 1.0,
}
GENERIC_HEAVY_MIN_TRIS = 600

# Source texture stem -> {size: "max"|"small", format: "png"|"jpg", colorspace}
TEXTURE_SPECS = {
    "afro_diffuse": {"size": "max", "format": "png", "cap": 256},
    "brown_eye": {"size": "small", "format": "jpg"},
    "eyebrow001": {"size": "small", "format": "png"},
    "eyelashes01": {"size": "small", "format": "png"},
    "female_casualsuit01_diffuse": {"size": "max", "format": "jpg"},
    "female_casualsuit01_normal": {"size": "small", "format": "png", "colorspace": "Non-Color"},
    "shoes05_diffuse": {"size": "small", "format": "jpg"},
    "teeth": {"size": "small", "format": "png"},
}

# Kept object -> declarative material description.
MATERIAL_SPECS = {
    "man1Mesh": {
        "baseColor": (0.75, 0.563, 0.451, 1.0),
        "roughness": 0.72,
        "metallic": 0.0,
    },
    "female_casualsuit01Mesh": {
        "baseColorTexture": "female_casualsuit01_diffuse",
        "normalTexture": "female_casualsuit01_normal",
        "roughness": 0.9,
        "metallic": 0.0,
    },
    "shoes05Mesh": {
        "baseColorTexture": "shoes05_diffuse",
        "roughness": 0.7,
        "metallic": 0.0,
    },
    "afro01Mesh": {
        "baseColorTexture": "afro_diffuse",
        "alphaFromTexture": True,
        "doubleSided": True,
        "roughness": 0.92,
        "metallic": 0.0,
    },
    "eyebrow001Mesh": {
        "baseColorTexture": "eyebrow001",
        "alphaFromTexture": True,
        "doubleSided": True,
        "roughness": 0.92,
        "metallic": 0.0,
    },
    "eyelashes01Mesh": {
        "baseColorTexture": "eyelashes01",
        "alphaFromTexture": True,
        "doubleSided": True,
        "roughness": 0.92,
        "metallic": 0.0,
    },
    "low-polyMesh": {
        "baseColorTexture": "brown_eye",
        "roughness": 0.4,
        "metallic": 0.0,
    },
    "teeth_baseMesh": {
        "baseColorTexture": "teeth",
        "alphaFromTexture": True,
        "roughness": 0.6,
        "metallic": 0.0,
    },
}

# Walk-cycle bone plan: bone name -> (kind, phase sign)
WALK_BONES = (
    ("upperleg01.L", "thigh", 1.0),
    ("upperleg01.R", "thigh", -1.0),
    ("lowerleg01.L", "knee", 1.0),
    ("lowerleg01.R", "knee", -1.0),
    ("upperarm01.L", "arm", -1.0),
    ("upperarm01.R", "arm", 1.0),
    ("lowerarm01.L", "elbow", 1.0),
    ("lowerarm01.R", "elbow", -1.0),
    ("spine01", "spine", 1.0),
)
WALK_FPS = 24
WALK_FRAME_COUNT = 24  # one-second loop at 24 fps: frame 0 == frame 24

# Relaxed standing base pose baked into every synthesized WalkCycle frame.
# World axes here are Blender world axes after orientAndGround(): X lateral,
# Y depth (face looks toward -Y), Z up.
ARM_ADDUCTION = 0.62   # rad (~35.5 deg) upper arms brought down beside torso
# MakeHuman's FBX rest pose already holds the forearms ~43 deg forward in the
# bind stroke; counter-rotating +0.55 rad around X relaxes them to a ~12 deg
# forward elbow bend with the hands hanging beside the thighs.
ELBOW_RELAX = 0.55
LEG_ADDUCTION = 0.07   # rad (~4 deg) legs brought to natural hip-width stance
ARM_SWING = 0.18
THIGH_SWING = 0.34
KNEE_FLEX = 0.45
ELBOW_SWING = 0.08
SPINE_SWAY = 0.02

SYNTH_WALK_USED = False


def parse_args(argv):
    opts = {
        "input": None,
        "output": None,
        "target-height": 1.75,
        "target-tris": 8460,
        "max-tex": 512,
        "small-tex": 256,
        "keep-teeth": False,
        "walk-action": None,
        "rig-from": None,
        "no-synth-walk": False,
    }
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in ("--input", "--output", "--target-height", "--target-tris",
                   "--max-tex", "--small-tex", "--walk-action", "--rig-from"):
            if i + 1 >= len(argv):
                raise SystemExit("missing value for " + arg)
            key = arg[2:]
            value = argv[i + 1]
            if key in ("target-height", "target-tris"):
                value = float(value)
            elif key in ("max-tex", "small-tex"):
                value = int(value)
            opts[key] = value
            i += 2
        elif arg == "--keep-teeth":
            opts["keep-teeth"] = True
            i += 1
        elif arg == "--no-synth-walk":
            opts["no-synth-walk"] = True
            i += 1
        else:
            raise SystemExit("unknown argument: " + arg)
    if not opts["input"] or not opts["output"]:
        raise SystemExit("--input and --output are required")
    return opts


def log(*args):
    print("[convert-makehuman]", *args)


def imageStem(img):
    if img.filepath:
        return os.path.splitext(os.path.basename(img.filepath))[0]
    return img.name.split(".")[0]


def meshObjects():
    return [o for o in bpy.data.objects if o.type == "MESH"]


def findArmature():
    """Primary armature object, or None for fully static FBX exports."""
    return next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)


def isHelperMesh(obj):
    name = obj.name.lower()
    return any(token in name for token in HELPER_NAME_TOKENS)


def meshRole(name):
    """Rough visual role used for generic triangle-budget weighting."""
    lowered = name.lower()
    if any(token in lowered for token in ("eyelash", "eyebrow", "eye", "low-poly", "high-poly")):
        return "face"
    if any(token in lowered for token in ("hair", "braid", "afro", "mhair")):
        return "hair"
    if any(token in lowered for token in ("shoe", "boot")):
        return "shoe"
    if any(token in lowered for token in ("suit", "casual", "cloth", "shirt", "pants", "dress")):
        return "cloth"
    if any(token in lowered for token in ("muscle", "body", "skin", "head", "man", "female", "male")):
        return "body"
    return "other"


def findEyeMesh():
    """Best eye/eyeball mesh for facing detection, skipping brows and lashes."""
    candidates = [o for o in meshObjects()
                  if "eyebrow" not in o.name.lower() and "eyelash" not in o.name.lower()]
    for preferred in ("low-poly", "high-poly"):
        for obj in candidates:
            if preferred in obj.name.lower():
                return obj
    for obj in candidates:
        if "eye" in obj.name.lower():
            return obj
    return None


def findHairMesh():
    for obj in meshObjects():
        lowered = obj.name.lower()
        if any(token in lowered for token in ("hair", "afro", "braid", "mhair")):
            return obj
    return None


def triangleCount(obj):
    mesh = obj.data
    if mesh is None:
        return 0
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def dedupeImages():
    """Keep one image datablock per source file and remap node references."""
    canonical = {}
    for img in list(bpy.data.images):
        key = os.path.normcase(os.path.normpath(img.filepath)) if img.filepath else img.name
        if key in canonical:
            keep = canonical[key]
            for mat in bpy.data.materials:
                if not mat.use_nodes or not mat.node_tree:
                    continue
                for node in mat.node_tree.nodes:
                    if node.type == "TEX_IMAGE" and node.image is img:
                        node.image = keep
            bpy.data.images.remove(img, do_unlink=True)
        else:
            canonical[key] = img


def imagesByStem():
    return {imageStem(img): img for img in bpy.data.images}


def imageSourcePath(img):
    if not img.filepath:
        return None
    return bpy.path.abspath(img.filepath)


def imageSourceExists(img):
    if img.packed_file is not None:
        return True
    path = imageSourcePath(img)
    return bool(path and os.path.exists(path))


def unlinkImage(img):
    """Detach a missing/broken image while preserving material and UV data."""
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        for node in list(mat.node_tree.nodes):
            if node.type == "TEX_IMAGE" and node.image is img:
                mat.node_tree.nodes.remove(node)


def processTextures(opts, tmpDir):
    """Scale, re-encode, and pack the textures used by the kept materials."""
    processed = {}
    for stem, spec in TEXTURE_SPECS.items():
        img = imagesByStem().get(stem)
        if img is None:
            log("warning: texture not found:", stem)
            continue
        if not imageSourceExists(img):
            log("warning: texture file missing, unlinking:", stem)
            unlinkImage(img)
            continue
        try:
            width, height = img.size
            maxDim = opts["max-tex"] if spec["size"] == "max" else opts["small-tex"]
            if spec.get("cap"):
                # The alpha hair PNG dominates the byte budget; cap it so the
                # final GLB stays inside character_facial maxFileBytes.
                maxDim = min(maxDim, spec["cap"])
            if maxDim > 0 and max(width, height) > maxDim:
                factor = maxDim / max(width, height)
                img.scale(max(1, round(width * factor)), max(1, round(height * factor)))
            ext = "jpg" if spec["format"] == "jpg" else "png"
            target = os.path.join(tmpDir, stem + "." + ext)
            img.file_format = "JPEG" if ext == "jpg" else "PNG"
            img.filepath_raw = target
            img.save(filepath=target, quality=85)
            img.filepath_raw = target
            img.pack()
            img.filepath_raw = ""
            img.colorspace_settings.name = spec.get("colorspace", "sRGB")
            processed[stem] = img
        except Exception as exc:  # keep the material/UVs even if one texture fails
            log("warning: texture processing failed, keeping material:", stem, exc)
            unlinkImage(img)
    return processed


def processGenericTextures(opts, tmpDir):
    """Cap and pack every image used by the imported materials."""
    processed = {}
    counter = 0
    for img in list(bpy.data.images):
        if img.users == 0 or img.source == "GENERATED" or img.name in ("Render Result", "Viewer Node"):
            continue
        if not imageSourceExists(img):
            log("warning: texture file missing, unlinking:", img.name)
            unlinkImage(img)
            continue
        try:
            width, height = img.size
            maxDim = opts["max-tex"]
            stemLower = (imageStem(img) or img.name or "").lower()
            isNonColorMap = any(token in stemLower for token in ("normal", "norm", "spec", "rough", "metal", "ao"))
            isCutoutOrEye = isAlphaCutoutMaterial(stemLower) or ("eye" in stemLower) or ("cornea" in stemLower)
            # Keep normal/spec maps smaller than albedo to preserve quality budget.
            if isNonColorMap:
                maxDim = min(maxDim, opts["small-tex"])
            if maxDim > 0 and max(width, height) > maxDim:
                factor = maxDim / max(width, height)
                img.scale(max(1, round(width * factor)), max(1, round(height * factor)))
            source = imageSourcePath(img) or img.name
            stem = re.sub(r"[^A-Za-z0-9_.-]+", "_", os.path.splitext(os.path.basename(source))[0]) or "image"
            # Encode opaque diffuse maps as JPEG to keep 512px GLBs compact (<3 MB),
            # while keeping PNG for alpha cutouts, eyes (transparent cornea), and data maps.
            jpeg = (os.path.splitext(source)[1].lower() in (".jpg", ".jpeg")) or (not isNonColorMap and not isCutoutOrEye)
            ext = "jpg" if jpeg else "png"
            target = os.path.join(tmpDir, "%03d-%s.%s" % (counter, stem, ext))
            counter += 1
            img.file_format = "JPEG" if jpeg else "PNG"
            img.filepath_raw = target
            img.save(filepath=target, quality=85)
            img.filepath_raw = target
            img.pack()
            img.filepath_raw = ""
            processed[img.name] = img
        except Exception as exc:
            log("warning: texture processing failed, keeping material:", img.name, exc)
            unlinkImage(img)
    return processed


def rebuildMaterial(mat, spec, images):
    """Replace the imported node soup with one clean Principled setup."""
    if not mat.use_nodes or not mat.node_tree:
        mat.use_nodes = True
    tree = mat.node_tree
    for node in list(tree.nodes):
        tree.nodes.remove(node)
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    out.location = (320, 0)
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (0, 0)
    tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Alpha"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = spec.get("roughness", 0.8)
    bsdf.inputs["Metallic"].default_value = spec.get("metallic", 0.0)

    base = spec.get("baseColor")
    if base:
        bsdf.inputs["Base Color"].default_value = base

    baseImage = images.get(spec.get("baseColorTexture"))
    if baseImage is not None:
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.location = (-320, 120)
        tex.image = baseImage
        tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if spec.get("alphaFromTexture"):
            tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])

    normalImage = images.get(spec.get("normalTexture"))
    if normalImage is not None:
        texn = tree.nodes.new("ShaderNodeTexImage")
        texn.location = (-320, -200)
        texn.image = normalImage
        normalMap = tree.nodes.new("ShaderNodeNormalMap")
        normalMap.location = (-80, -200)
        normalMap.inputs["Strength"].default_value = 0.8
        tree.links.new(texn.outputs["Color"], normalMap.inputs["Color"])
        tree.links.new(normalMap.outputs["Normal"], bsdf.inputs["Normal"])

    mat.use_backface_culling = not spec.get("doubleSided", False)
    if hasattr(mat, "surface_render_method"):
        # Use MASK/CLIP for real alpha cutouts (hair/brows/lashes) so exporters
        # emit alphaMode MASK with depthWrite, never BLEND which breaks depth sort.
        mat.surface_render_method = "DITHERED" if spec.get("alphaFromTexture") else "DITHERED"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.45 if spec.get("alphaFromTexture") else 0.5
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP" if spec.get("alphaFromTexture") else "OPAQUE"
    if hasattr(mat, "use_transparent_shadow"):
        mat.use_transparent_shadow = bool(spec.get("alphaFromTexture"))


def rebuildMaterials(images):
    for objName, spec in MATERIAL_SPECS.items():
        obj = bpy.data.objects.get(objName)
        if obj is None:
            continue
        if not obj.material_slots or obj.material_slots[0].material is None:
            log("warning: no material slot on", objName)
            continue
        rebuildMaterial(obj.material_slots[0].material, spec, images)


ALPHA_CUTOUT_TOKENS = ("hair", "afro", "braid", "mhair", "brow", "lash", "eyelash", "eyebrow")


def isAlphaCutoutMaterial(name):
    lowered = (name or "").lower()
    return any(token in lowered for token in ALPHA_CUTOUT_TOKENS)


def normalizeGenericMaterials(meshes):
    """Force solid materials to OPAQUE and hair/brow/lash cutouts to MASK/CLIP.

    Generic MakeHuman FBX imports often arrive as BLEND + double-sided on every
    material, which breaks depth sorting (transparent road decals render over the
    character, inner backfaces show through). We keep alpha cutouts only where
    they are actually needed.
    """
    seen = set()
    for obj in meshes:
        for slot in obj.material_slots:
            mat = slot.material
            if mat is None or mat.name in seen:
                continue
            seen.add(mat.name)
            cutout = isAlphaCutoutMaterial(mat.name) or isAlphaCutoutMaterial(obj.name)
            # Ensure nodes exist so glTF exporter sees a coherent setup.
            if not mat.use_nodes:
                mat.use_nodes = True
            # For cutout materials, make sure an image alpha is wired if present.
            if mat.use_nodes and mat.node_tree:
                tree = mat.node_tree
                bsdf = next((n for n in tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                tex = next((n for n in tree.nodes if n.type == "TEX_IMAGE" and n.image), None)
                if bsdf and "Alpha" in bsdf.inputs:
                    # Remove any existing alpha link first for deterministic control.
                    for link in list(tree.links):
                        if link.to_socket == bsdf.inputs["Alpha"]:
                            tree.links.remove(link)
                    bsdf.inputs["Alpha"].default_value = 1.0
                    if cutout and tex and "Alpha" in tex.outputs:
                        tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat.use_backface_culling = not cutout
            # Blender 4/5 glTF exporter: CLIP + alpha_threshold -> alphaMode MASK.
            # OPAQUE -> alphaMode OPAQUE. Avoid BLEND for character parts.
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP" if cutout else "OPAQUE"
            if hasattr(mat, "surface_render_method"):
                # EEVEE Next: DITHERED is the non-BLENDED mode; CLIP is driven by blend_method/threshold.
                mat.surface_render_method = "DITHERED"
            if hasattr(mat, "alpha_threshold"):
                mat.alpha_threshold = 0.45 if cutout else 0.5
            if hasattr(mat, "use_transparency_overlap"):
                mat.use_transparency_overlap = False
            if hasattr(mat, "use_transparent_shadow"):
                mat.use_transparent_shadow = bool(cutout)
            log("material %s cutout=%s blend=%s alpha=%.2f" % (
                mat.name, cutout, getattr(mat, "blend_method", "?"),
                0.45 if cutout else 1.0))


def pruneUnusedData():
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img, do_unlink=True)


def clearCustomNormalsSmooth(obj):
    """Drop imported custom split normals and sharp-edge flags, then shade smoothly.

    MakeHuman FBX meshes carry custom split normals and thousands of sharp_edge
    attributes (Blender 4/5 does not clear sharp_edge when setting use_smooth=True
    or clearing custom split normals), causing faceted shading and bloated split
    vertices in the exported glTF.
    """
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    me = obj.data
    if me is not None:
        if me.has_custom_normals:
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        for attrName in ("sharp_edge", "sharp_face"):
            attr = me.attributes.get(attrName)
            if attr is not None:
                me.attributes.remove(attr)
        for edge in me.edges:
            edge.use_edge_sharp = False
        for poly in me.polygons:
            poly.use_smooth = True
        bpy.ops.object.shade_smooth()
        me.update()


def decimateObject(obj, ratio):
    """Collapse-decimate one mesh to ratio while keeping its armature modifier."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    armatureModifiers = [m for m in obj.modifiers if m.type == "ARMATURE"]
    for mod in armatureModifiers:
        mod.show_viewport = False
    decimate = obj.modifiers.new(name="Decimate", type="DECIMATE")
    decimate.ratio = ratio
    decimate.use_collapse_triangulate = True
    bpy.ops.object.modifier_move_to_index(modifier=decimate.name, index=0)
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    for mod in armatureModifiers:
        mod.show_viewport = True
    if obj.name == "man1Mesh" or (obj.name != "female_casualsuit01Mesh" and obj.name != "shoes05Mesh" and meshRole(obj.name) in ("body", "cloth", "shoe")):
        clearCustomNormalsSmooth(obj)


def weldMesh(obj, threshold):
    """Merge near-coincident vertices so card-based hair/lashes can collapse."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=threshold)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.validate(verbose=False)
    obj.data.update()


def weldAndSmoothMesh(obj, relThreshold=5e-5):
    """Weld split-edge duplicate vertices while preserving loop UVs, clear custom
    split normals, and apply smooth shading so faceted silhouettes become smooth.
    """
    me = obj.data
    if me is None or len(me.vertices) == 0:
        return
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
    dist = max(1e-5, span * relThreshold)
    beforeVerts = len(me.vertices)
    weldMesh(obj, dist)
    clearCustomNormalsSmooth(obj)
    afterVerts = len(obj.data.vertices)
    log("weldAndSmooth %s: dist=%.6f verts %d -> %d" % (obj.name, dist, beforeVerts, afterVerts))


def decimateMeshes(opts, keepNames):
    """Collapse-decimate the heavy meshes with per-mesh shares of the budget."""
    objs = [bpy.data.objects[name] for name in keepNames if bpy.data.objects.get(name)]
    # Only the bare skin mesh gets its imported split normals cleared; the
    # textured hair/clothes/shoes keep their FBX normals and UV seam layout.
    skin = bpy.data.objects.get("man1Mesh")
    if skin is not None:
        clearCustomNormalsSmooth(skin)
    fixed = sum(triangleCount(o) for o in objs if o.name not in HEAVY_OBJECTS)
    heavy = [o for o in objs if o.name in HEAVY_OBJECTS]
    heavyTotal = sum(triangleCount(o) for o in heavy)
    budget = max(0.0, float(opts["target-tris"]) - fixed)
    if heavyTotal <= 0 or heavyTotal <= budget:
        return {o.name: triangleCount(o) for o in objs}, {o.name: 1.0 for o in heavy}
    shareTotal = sum(HEAVY_MESH_SHARES.get(o.name, 1.0 / len(heavy)) for o in heavy) or 1.0
    ratios = {}
    for obj in heavy:
        share = HEAVY_MESH_SHARES.get(obj.name, 1.0 / len(heavy)) / shareTotal
        source = triangleCount(obj)
        ratio = max(0.05, min(1.0, (budget * share) / max(1, source)))
        ratios[obj.name] = ratio
        decimateObject(obj, ratio)
    counts = {o.name: triangleCount(o) for o in objs}
    return counts, ratios


def decimateGenericMeshes(opts, meshes):
    """Fit any MakeHuman mesh set into the triangle budget by visual role."""
    objs = [o for o in meshes if o is not None]
    # Always weld split-edge duplicate vertices and smooth skin/cloth/shoe meshes
    # even when the mesh already fits under --target-tris (e.g. static exports).
    for obj in objs:
        if meshRole(obj.name) in ("body", "cloth", "shoe"):
            weldAndSmoothMesh(obj)
    heavy = [o for o in objs if triangleCount(o) > GENERIC_HEAVY_MIN_TRIS]
    fixed = sum(triangleCount(o) for o in objs if o not in heavy)
    heavyTotal = sum(triangleCount(o) for o in heavy)
    target = float(opts["target-tris"])
    budget = max(0.0, target - fixed)
    if heavyTotal <= 0 or heavyTotal <= budget:
        return {o.name: triangleCount(o) for o in objs}, {o.name: 1.0 for o in heavy}
    bounds = worldBounds()
    weldThreshold = max(1e-5, max(bounds[1][i] - bounds[0][i] for i in range(3)) * 0.003)
    weights = {o.name: GENERIC_ROLE_WEIGHTS.get(meshRole(o.name), 1.0) for o in heavy}
    weightTotal = sum(weights.values()) or 1.0
    ratios = {}
    for obj in heavy:
        source = triangleCount(obj)
        share = weights[obj.name] / weightTotal
        desired = budget * share
        ratio = max(0.02, min(1.0, desired / max(1, source)))
        ratios[obj.name] = ratio
        decimateObject(obj, ratio)
        # Card-based lashes/hair can hit a topological floor far above the
        # requested ratio; weld their duplicate rims and try once more.
        if triangleCount(obj) > max(64.0, desired * 2.0):
            weldMesh(obj, weldThreshold)
            remaining = triangleCount(obj)
            if remaining > 0:
                retry = max(0.02, min(1.0, desired / remaining))
                ratios[obj.name] = retry
                decimateObject(obj, retry)
    # One corrective pass if topology floors pushed the total over budget.
    for _ in range(3):
        total = sum(triangleCount(o) for o in objs)
        if total <= target:
            break
        improved = False
        for obj in sorted(heavy, key=triangleCount, reverse=True):
            total = sum(triangleCount(o) for o in objs)
            if total <= target:
                break
            current = triangleCount(obj)
            if current <= 64:
                continue
            desired = max(32.0, current - (total - target))
            decimateObject(obj, max(0.02, min(1.0, desired / current)))
            if triangleCount(obj) < current:
                improved = True
        if not improved:
            break
    counts = {o.name: triangleCount(o) for o in objs}
    return counts, ratios


def objectCentroid(obj):
    if obj is None:
        return None
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    mesh = ev.to_mesh()
    if not mesh.vertices:
        ev.to_mesh_clear()
        return None
    center = Vector((0.0, 0.0, 0.0))
    for vertex in mesh.vertices:
        center += ev.matrix_world @ vertex.co
    center /= len(mesh.vertices)
    ev.to_mesh_clear()
    return center


def worldBounds():
    dg = bpy.context.evaluated_depsgraph_get()
    minv = Vector((1e9, 1e9, 1e9))
    maxv = Vector((-1e9, -1e9, -1e9))
    for obj in meshObjects():
        ev = obj.evaluated_get(dg)
        mesh = ev.to_mesh()
        for vertex in mesh.vertices:
            co = ev.matrix_world @ vertex.co
            for i in range(3):
                minv[i] = min(minv[i], co[i])
                maxv[i] = max(maxv[i], co[i])
        ev.to_mesh_clear()
    return minv, maxv


def orientAndGround(armature, targetHeight):
    """Scale to targetHeight and put the lowest vertex at y=0.

    When an armature exists its object rotation is reset first: armature space
    is exported 1:1 into glTF space, so height and ground are measured on the
    Blender world Y axis. Static FBX exports (no armature) go through the
    standard Z-up to Y-up conversion, so they are measured on world Z instead.
    Forward facing is fixed on the glTF root node after export (see
    rotateGlbRootY180).
    """
    hasArmature = armature is not None
    if hasArmature:
        armature.rotation_euler = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()
    heightAxis = 1 if hasArmature else 2
    roots = [armature] if hasArmature else [o for o in meshObjects() if o.parent is None]
    if not roots:
        roots = meshObjects()
    eyes = objectCentroid(findEyeMesh())
    hair = objectCentroid(findHairMesh())

    minv, maxv = worldBounds()
    span = maxv[heightAxis] - minv[heightAxis]
    if span > 1e-6:
        factor = targetHeight / span
        for root in roots:
            if not hasArmature:
                root.location = tuple(component * factor for component in root.location)
            root.scale = tuple(component * factor for component in root.scale)
    bpy.context.view_layer.update()

    minv, _maxv = worldBounds()
    for root in roots:
        root.location[heightAxis] -= minv[heightAxis]
    bpy.context.view_layer.update()
    bounds = worldBounds()
    # With an armature, Blender world Z maps to glTF Z before the post-export
    # yaw, so face-forward means eyes.z > hair.z. Static meshes use the standard
    # Y-up conversion (glTF Z = -Blender Y), which flips that comparison.
    if eyes is not None and hair is not None:
        facing = bool(eyes.z > hair.z) if hasArmature else bool(eyes.y < hair.y)
    else:
        facing = False
    return bounds, facing


def quaternionMultiply(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def rotateGlbRootY180(filepath):
    """Yaw the glTF scene root 180 degrees so the character faces -Z.

    The Blender armature exporter writes armature space 1:1 into glTF space
    and mishandles armature object rotations, so the forward correction is
    applied to the exported root node instead of the Blender object.
    """
    with open(filepath, "rb") as handle:
        buf = handle.read()
    magic, version, _total = struct.unpack("<III", buf[:12])
    jsonLen = struct.unpack("<I", buf[12:16])[0]
    gltf = json.loads(buf[20:20 + jsonLen].decode("utf8").rstrip("\0"))
    rest = buf[20 + jsonLen:]
    scenes = gltf.get("scenes", [])
    scene = scenes[gltf.get("scene", 0)] if scenes else {}
    nodes = gltf.get("nodes", [])
    for index in scene.get("nodes", []):
        node = nodes[index]
        node["rotation"] = list(quaternionMultiply((0.0, 1.0, 0.0, 0.0), tuple(node.get("rotation", (0.0, 0.0, 0.0, 1.0)))))
    encoded = json.dumps(gltf, separators=(",", ":")).encode("utf8")
    encoded += b" " * ((4 - len(encoded) % 4) % 4)
    total = 12 + 8 + len(encoded) + len(rest)
    with open(filepath, "wb") as handle:
        handle.write(struct.pack("<III", magic, version, total))
        handle.write(struct.pack("<II", len(encoded), 0x4E4F534A))
        handle.write(encoded)
        handle.write(rest)


def patchGlbMaterialAlphaModes(filepath):
    """Force solid character materials to OPAQUE and hair/brow/lash to MASK.

    Blender 5.x exporter can emit alphaMode BLEND for materials that should be
    OPAQUE or MASK, which breaks depth sorting (transparent decals render over
    the character). This post-export patch makes the GLB deterministic.
    """
    with open(filepath, "rb") as handle:
        buf = handle.read()
    magic, version, _total = struct.unpack("<III", buf[:12])
    jsonLen = struct.unpack("<I", buf[12:16])[0]
    gltf = json.loads(buf[20:20 + jsonLen].decode("utf8").rstrip("\0"))
    rest = buf[20 + jsonLen:]
    changed = False
    for mat in gltf.get("materials", []):
        name = (mat.get("name") or "").lower()
        cutout = any(token in name for token in ALPHA_CUTOUT_TOKENS)
        if cutout:
            if mat.get("alphaMode") != "MASK":
                mat["alphaMode"] = "MASK"
                changed = True
            if not isinstance(mat.get("alphaCutoff"), (int, float)):
                mat["alphaCutoff"] = 0.45
                changed = True
            mat["doubleSided"] = True
        else:
            if mat.get("alphaMode") in ("BLEND", "MASK"):
                mat.pop("alphaMode", None)
                changed = True
            mat.pop("alphaCutoff", None)
            # Solid character parts should not be double-sided.
            if mat.get("doubleSided"):
                mat["doubleSided"] = False
                changed = True
    if not changed:
        return
    encoded = json.dumps(gltf, separators=(",", ":")).encode("utf8")
    encoded += b" " * ((4 - len(encoded) % 4) % 4)
    total = 12 + 8 + len(encoded) + len(rest)
    with open(filepath, "wb") as handle:
        handle.write(struct.pack("<III", magic, version, total))
        handle.write(struct.pack("<II", len(encoded), 0x4E4F534A))
        handle.write(encoded)
        handle.write(rest)


def findWalkAction(explicitName=None):
    if explicitName:
        action = bpy.data.actions.get(explicitName)
        if action is None:
            raise SystemExit("--walk-action not found: " + explicitName)
        return action
    for action in bpy.data.actions:
        if WALK_RE.search(action.name or ""):
            return action
    for obj in bpy.data.objects:
        if obj.animation_data and obj.animation_data.nla_tracks:
            for track in obj.animation_data.nla_tracks:
                if WALK_RE.search(track.name or ""):
                    for strip in track.strips:
                        if strip.action is not None:
                            return strip.action
    return None


def boneWorldAxis(armature, boneName, worldAxis):
    """World axis expressed in a bone's local rotation space."""
    bone = armature.data.bones.get(boneName)
    if bone is None:
        return Vector(worldAxis).normalized()
    worldToBone = (armature.matrix_world.to_3x3() @ bone.matrix_local.to_3x3()).inverted()
    return (worldToBone @ Vector(worldAxis)).normalized()


def walkBoneRotation(kind, sign, phase, swingAxis, adductionAxis):
    """Pose rotation for one WalkCycle bone at phase.

    Frame 0 (phase 0) resolves to the relaxed standing base pose: arms down
    beside the torso with relaxed elbow flexion, legs at natural hip width.
    """
    swing = math.sin(phase)
    if kind == "thigh":
        return (Quaternion(swingAxis, sign * THIGH_SWING * swing)
                @ Quaternion(adductionAxis, sign * LEG_ADDUCTION))
    if kind == "knee":
        # Positive X rotation flexes the shin naturally backward; flex only
        # while the leg swings forward (sin < 0 for the left leg, > 0 right).
        flex = max(0.0, -sign * swing)
        return Quaternion(swingAxis, KNEE_FLEX * flex)
    if kind == "arm":
        # sign is -1 for .L and +1 for .R, so -sign * ARM_ADDUCTION is a
        # positive world-Y rotation on the left arm and negative on the right:
        # both upper arms move down alongside the torso.
        return (Quaternion(swingAxis, sign * ARM_SWING * swing)
                @ Quaternion(adductionAxis, -sign * ARM_ADDUCTION))
    if kind == "elbow":
        # Counter-rotate the forward-bent MakeHuman bind forearm to a relaxed
        # ~12 deg bend, and flex it slightly more while the arm swings forward.
        extra = max(0.0, sign * swing)
        return Quaternion(swingAxis, ELBOW_RELAX - ELBOW_SWING * extra)
    if kind == "spine":
        return Quaternion(swingAxis, SPINE_SWAY * swing)
    return Quaternion((1.0, 0.0, 0.0, 0.0))


def createWalkCycle(armature):
    global SYNTH_WALK_USED
    scene = bpy.context.scene
    scene.render.fps = WALK_FPS
    scene.frame_start = 0
    scene.frame_end = WALK_FRAME_COUNT

    action = bpy.data.actions.new("WalkCycle")
    action.use_fake_user = True
    armature.animation_data_create()
    armature.animation_data.action = action

    # Lateral (pitch) swing is world X; adduction lowering arms/legs toward
    # the torso is world Y (depth axis) in the grounded Blender rest frame.
    axes = {
        name: (boneWorldAxis(armature, name, (1.0, 0.0, 0.0)),
               boneWorldAxis(armature, name, (0.0, 1.0, 0.0)))
        for name, _kind, _sign in WALK_BONES
    }
    # The FBX import stores its bind pose as pose-bone offsets. Clear them so
    # sampled, unkeyed bones match the exported rest transforms.
    for poseBone in armature.pose.bones:
        poseBone.location = (0.0, 0.0, 0.0)
        poseBone.scale = (1.0, 1.0, 1.0)
        poseBone.rotation_mode = "QUATERNION"
        poseBone.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))

    for frame in range(0, WALK_FRAME_COUNT + 1, 2):
        phase = (frame / WALK_FRAME_COUNT) * math.tau
        for name, kind, sign in WALK_BONES:
            poseBone = armature.pose.bones.get(name)
            if poseBone is None:
                continue
            swingAxis, adductionAxis = axes[name]
            poseBone.rotation_quaternion = walkBoneRotation(kind, sign, phase, swingAxis, adductionAxis)
            poseBone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=name)

    action.use_frame_range = True
    action.frame_start = 0
    action.frame_end = WALK_FRAME_COUNT
    SYNTH_WALK_USED = True
    scene.frame_set(0)
    return action


def setupWalk(armature, walkActionName, noSynthWalk=False):
    global SYNTH_WALK_USED
    existing = findWalkAction(walkActionName)
    if existing is not None:
        armature.animation_data_create()
        armature.animation_data.action = existing
        SYNTH_WALK_USED = False
        log("SYNTH_WALK_USED=false (existing action: %s)" % existing.name)
        return existing
    if armature is None:
        log("SYNTH_WALK_USED=false (no armature, no clip)")
        return None
    if noSynthWalk:
        if armature.animation_data is not None:
            armature.animation_data_clear()
        SYNTH_WALK_USED = False
        log("SYNTH_WALK_USED=false (--no-synth-walk)")
        return None
    action = createWalkCycle(armature)
    log("SYNTH_WALK_USED=true (WalkCycle action created)")
    return action


def objectsWorldBounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    minv = Vector((1e9, 1e9, 1e9))
    maxv = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        ev = obj.evaluated_get(dg)
        mesh = ev.to_mesh()
        for vertex in mesh.vertices:
            co = ev.matrix_world @ vertex.co
            for i in range(3):
                minv[i] = min(minv[i], co[i])
                maxv[i] = max(maxv[i], co[i])
        ev.to_mesh_clear()
    return minv, maxv


def rigStaticFromDonor(targetMeshes, donorPath, targetHeight=1.75):
    """Rig static MakeHuman meshes onto the canonical MakeHuman GLB skeleton.

    When ``donorPath`` is a ``.glb`` (recommended: ``1984_man2.glb``), the donor
    armature already has clean identity pose bones, stands Z-up facing +Y at
    ``targetHeight`` grounded at Z=0 (which exports straight to glTF Y-up -Z
    forward without needing a post-export root yaw). Static MakeHuman FBX
    meshes stand Z-up facing -Y, so they are rotated 180 deg around Z, scaled
    to ``targetHeight``, and grounded to overlap the canonical donor directly
    before weight transfer.
    """
    targetNames = {obj.name for obj in targetMeshes}
    beforeObjs = set(bpy.data.objects)
    beforeActions = set(bpy.data.actions)

    isGlbDonor = donorPath.lower().endswith((".glb", ".gltf"))
    if isGlbDonor:
        bpy.ops.import_scene.gltf(filepath=donorPath)
    else:
        bpy.ops.import_scene.fbx(filepath=donorPath)

    newObjs = [o for o in bpy.data.objects if o not in beforeObjs]
    donorArm = next((o for o in newObjs if o.type == "ARMATURE"), None)
    allNewMeshes = [o for o in newObjs if o.type == "MESH"]
    # Blender's glTF importer creates an unweighted Icosphere helper object for
    # custom bone display shapes; exclude it from bounds and weight transfer.
    donorMeshes = [o for o in allNewMeshes if len(o.vertex_groups) > 0]
    if donorArm is None or not donorMeshes:
        raise SystemExit("donor lacks armature or meshes: " + donorPath)

    # Clear donor animations and ensure clean identity pose bones.
    if donorArm.animation_data is not None:
        donorArm.animation_data_clear()
    for act in list(bpy.data.actions):
        if act not in beforeActions:
            bpy.data.actions.remove(act, do_unlink=True)
    if isGlbDonor:
        for pb in donorArm.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
            pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    # Align target meshes (Z-up, facing -Y) onto the donor GLB frame (Z-up, facing +Y, grounded at Z=0).
    if isGlbDonor:
        rotZ180 = Matrix.Rotation(math.pi, 4, "Z")
        for obj in targetMeshes:
            obj.matrix_world = rotZ180 @ obj.matrix_world
        bpy.context.view_layer.update()

        tMin, tMax = objectsWorldBounds(targetMeshes)
        dMin, dMax = objectsWorldBounds(donorMeshes)
        tHeight = tMax.z - tMin.z
        dHeight = dMax.z - dMin.z
        fitScale = (dHeight / tHeight) if tHeight > 1e-6 else 1.0
        for obj in targetMeshes:
            obj.location = tuple(c * fitScale for c in obj.location)
            obj.scale = tuple(c * fitScale for c in obj.scale)
        bpy.context.view_layer.update()

        tMin, tMax = objectsWorldBounds(targetMeshes)
        tCenterX = 0.5 * (tMin.x + tMax.x)
        dCenterX = 0.5 * (dMin.x + dMax.x)
        tEye = next((o for o in targetMeshes if "low-poly" in o.name.lower() or "high-poly" in o.name.lower()), None)
        dEye = next((o for o in donorMeshes if "high-poly" in o.name.lower() or "low-poly" in o.name.lower()), None)
        tEyeC = objectCentroid(tEye) if tEye else None
        dEyeC = objectCentroid(dEye) if dEye else None
        deltaY = (dEyeC.y - tEyeC.y) if (tEyeC is not None and dEyeC is not None) else (0.5 * (dMin.y + dMax.y) - 0.5 * (tMin.y + tMax.y))
        deltaX = dCenterX - tCenterX
        deltaZ = dMin.z - tMin.z
        for obj in targetMeshes:
            obj.location.x += deltaX
            obj.location.y += deltaY
            obj.location.z += deltaZ
        bpy.context.view_layer.update()

        tMin, tMax = objectsWorldBounds(targetMeshes)
        log("rig-from GLB align: fitScale=%.4f target_z=[%.4f,%.4f] donor_z=[%.4f,%.4f] delta=(%.4f,%.4f,%.4f)"
            % (fitScale, tMin.z, tMax.z, dMin.z, dMax.z, deltaX, deltaY, deltaZ))
    else:
        tMin, tMax = objectsWorldBounds(targetMeshes)
        dMin, dMax = objectsWorldBounds(donorMeshes)
        tHeight = tMax.z - tMin.z
        dHeight = dMax.z - dMin.z
        scaleFactor = (tHeight / dHeight) if dHeight > 1e-6 else 1.0
        donorArm.scale = tuple(c * scaleFactor for c in donorArm.scale)
        bpy.context.view_layer.update()
        dMin, dMax = objectsWorldBounds(donorMeshes)
        tCenterX = 0.5 * (tMin.x + tMax.x)
        dCenterX = 0.5 * (dMin.x + dMax.x)
        tEye = next((o for o in targetMeshes if "low-poly" in o.name.lower() or "high-poly" in o.name.lower()), None)
        dEye = next((o for o in donorMeshes if "high-poly" in o.name.lower() or "low-poly" in o.name.lower()), None)
        tEyeC = objectCentroid(tEye) if tEye else None
        dEyeC = objectCentroid(dEye) if dEye else None
        deltaY = (tEyeC.y - dEyeC.y) if (tEyeC is not None and dEyeC is not None) else (0.5 * (tMin.y + tMax.y) - 0.5 * (dMin.y + dMax.y))
        donorArm.location.x += (tCenterX - dCenterX)
        donorArm.location.y += deltaY
        donorArm.location.z += (tMin.z - dMin.z)
        bpy.context.view_layer.update()
        dMin, dMax = objectsWorldBounds(donorMeshes)
        log("rig-from FBX align: scale=%.4f target_z=[%.4f,%.4f] donor_z=[%.4f,%.4f]"
            % (scaleFactor, tMin.z, tMax.z, dMin.z, dMax.z))

    # Build a single joined donor source mesh from body/suit/shoes (excluding
    # hair cards, eyes, brows, lashes) for clean weight transfer.
    transferSources = []
    for obj in donorMeshes:
        role = meshRole(obj.name)
        if role in ("body", "cloth", "shoe") and len(obj.vertex_groups) > 0:
            dup = obj.copy()
            dup.data = obj.data.copy()
            bpy.context.collection.objects.link(dup)
            transferSources.append(dup)
    if not transferSources:
        raise SystemExit("no weighted donor body/cloth/shoe meshes found in " + donorPath)

    bpy.ops.object.select_all(action="DESELECT")
    for dup in transferSources:
        dup.select_set(True)
    bpy.context.view_layer.objects.active = transferSources[0]
    if len(transferSources) > 1:
        bpy.ops.object.join()
    joinedDonor = bpy.context.view_layer.objects.active
    for mod in list(joinedDonor.modifiers):
        if mod.type == "ARMATURE":
            joinedDonor.modifiers.remove(mod)
    # Apply world transform onto temp donor mesh only when it's safe (keeps world vertices aligned).
    if isGlbDonor:
        mw = joinedDonor.matrix_world.copy()
        joinedDonor.parent = None
        joinedDonor.matrix_world = mw
    bpy.context.view_layer.update()

    boneNames = {b.name for b in donorArm.data.bones}
    headBoneName = "head" if "head" in boneNames else next(iter(boneNames))
    headBone = donorArm.data.bones.get(headBoneName)
    headWorldZ = (donorArm.matrix_world @ headBone.head_local).z if headBone else (tMin.z + 0.85 * (tMax.z - tMin.z))
    neckBone = donorArm.data.bones.get("neck01")
    neckWorldZ = (donorArm.matrix_world @ neckBone.head_local).z if neckBone else (headWorldZ - 0.10)
    boneWorldHeads = {b.name: (donorArm.matrix_world @ b.head_local) for b in donorArm.data.bones}

    for obj in targetMeshes:
        role = meshRole(obj.name)
        obj.vertex_groups.clear()

        isFaceRig = role == "face"
        isHair = role == "hair"

        if isFaceRig:
            vg = obj.vertex_groups.new(name=headBoneName)
            vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        else:
            bpy.ops.object.select_all(action="DESELECT")
            joinedDonor.select_set(True)
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            dt = obj.modifiers.new(name="WeightTransfer", type="DATA_TRANSFER")
            dt.object = joinedDonor
            dt.use_vert_data = True
            dt.data_types_verts = {"VGROUP_WEIGHTS"}
            dt.vert_mapping = "POLYINTERP_NEAREST"
            bpy.ops.object.datalayout_transfer(modifier=dt.name, data_type="VGROUP_WEIGHTS")
            bpy.ops.object.modifier_apply(modifier=dt.name)

            for vg in list(obj.vertex_groups):
                if vg.name not in boneNames:
                    obj.vertex_groups.remove(vg)

            if isHair:
                # Lock upper hair/braid to head; smoothly blend lower braid to torso weights.
                headVg = obj.vertex_groups.get(headBoneName) or obj.vertex_groups.new(name=headBoneName)
                blendTop = neckWorldZ + 0.04
                blendBot = neckWorldZ - 0.14
                for v in obj.data.vertices:
                    wz = (obj.matrix_world @ v.co).z
                    if wz >= blendTop:
                        for vg in obj.vertex_groups:
                            vg.remove([v.index])
                        headVg.add([v.index], 1.0, "REPLACE")
                    elif wz > blendBot:
                        t = (wz - blendBot) / max(1e-5, blendTop - blendBot)
                        prev = 0.0
                        for g in list(v.groups):
                            vg = obj.vertex_groups[g.group]
                            if vg.name == headBoneName:
                                prev = g.weight
                            else:
                                vg.add([v.index], g.weight * (1.0 - t), "REPLACE")
                        headVg.add([v.index], prev * (1.0 - t) + t, "REPLACE")

        fallbackCount = 0
        for v in obj.data.vertices:
            totalW = sum(g.weight for g in v.groups)
            if totalW < 1e-4:
                wp = obj.matrix_world @ v.co
                nearest = min(boneWorldHeads.items(), key=lambda kv: (kv[1] - wp).length_squared)[0]
                vg = obj.vertex_groups.get(nearest) or obj.vertex_groups.new(name=nearest)
                vg.add([v.index], 1.0, "REPLACE")
                fallbackCount += 1

        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode="OBJECT")
        if len(obj.vertex_groups) > 0:
            bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)

        worldMat = obj.matrix_world.copy()
        obj.parent = donorArm
        obj.matrix_parent_inverse = donorArm.matrix_world.inverted()
        obj.matrix_world = worldMat
        armMod = obj.modifiers.new(name="Armature", type="ARMATURE")
        armMod.object = donorArm
        log("rigged %s: vgroups=%d fallback_verts=%d" % (obj.name, len(obj.vertex_groups), fallbackCount))

    if joinedDonor and joinedDonor.name in bpy.data.objects:
        bpy.data.objects.remove(joinedDonor, do_unlink=True)
    for obj in allNewMeshes:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    pruneUnusedData()
    bpy.context.view_layer.update()
    remaining = [o.name for o in bpy.data.objects if o.type == "MESH"]
    extra = [n for n in remaining if n not in targetNames]
    if extra:
        raise SystemExit("unexpected donor meshes remained: " + ",".join(extra))
    return donorArm, isGlbDonor


def selectForExport(keepNames):
    bpy.ops.object.select_all(action="DESELECT")
    selected = []
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE" or obj.name in keepNames:
            obj.select_set(True)
            selected.append(obj)
    armature = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if armature is not None:
        bpy.context.view_layer.objects.active = armature
    return selected


def exportGlb(filepath):
    props = {
        "export_format": "GLB",
        "filepath": filepath,
        "use_selection": True,
        "export_yup": True,
        "export_apply": True,
        "export_skins": True,
        "export_animations": True,
        "export_animation_mode": "ACTIONS",
        "export_image_format": "AUTO",
        "export_jpeg_quality": 85,
        "export_texcoords": True,
        "export_normals": True,
        "export_tangents": False,
        "export_materials": "EXPORT",
        "export_cameras": False,
        "export_lights": False,
        "export_extras": False,
        "export_optimize_animation_size": True,
        "export_anim_single_armature": True,
        "export_reset_pose_bones": True,
    }
    supported = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    filtered = {key: value for key, value in props.items() if key in supported}
    bpy.ops.export_scene.gltf(**filtered)


def imageDimensions(data):
    if data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR":
        return struct.unpack(">II", data[16:24])
    if data[:2] == b"\xff\xd8":
        offset = 2
        while offset + 1 < len(data):
            if data[offset] != 0xFF:
                offset += 1
                continue
            while offset < len(data) and data[offset] == 0xFF:
                offset += 1
            if offset >= len(data):
                break
            marker = data[offset]
            offset += 1
            if marker in (0xD9, 0xDA):
                break
            if marker == 0x01 or 0xD0 <= marker <= 0xD7:
                continue
            if offset + 1 >= len(data):
                break
            segLen = struct.unpack(">H", data[offset:offset + 2])[0]
            if marker in (0xC0, 0xC1, 0xC2) and offset + 7 <= len(data):
                height, width = struct.unpack(">HH", data[offset + 3:offset + 7])
                return width, height
            offset += segLen
    return None


def parseGlb(filepath):
    with open(filepath, "rb") as handle:
        buf = handle.read()
    magic, version, total = struct.unpack("<III", buf[:12])
    assert magic == 0x46546C67, "bad GLB magic"
    assert version == 2, "unexpected GLB version"
    jsonLen = struct.unpack("<I", buf[12:16])[0]
    gltf = json.loads(buf[20:20 + jsonLen].decode("utf8").rstrip("\0"))
    binOffset = 20 + jsonLen + 8
    binChunk = buf[binOffset:]
    accessors = gltf.get("accessors", [])
    bufferViews = gltf.get("bufferViews", [])

    triangles = 0
    primitives = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            primitives += 1
            count = 0
            if "indices" in prim:
                count = accessors[prim["indices"]].get("count", 0)
            elif "POSITION" in prim.get("attributes", {}):
                count = accessors[prim["attributes"]["POSITION"]].get("count", 0)
            if prim.get("mode", 4) == 4:
                triangles += count // 3

    images = gltf.get("images", [])
    textureInfo = []
    for image in images:
        data = b""
        if "bufferView" in image:
            view = bufferViews[image["bufferView"]]
            start = view.get("byteOffset", 0)
            data = binChunk[start:start + view.get("byteLength", 0)]
        dims = imageDimensions(data) if data else None
        textureInfo.append({
            "name": image.get("name"),
            "mimeType": image.get("mimeType"),
            "width": dims[0] if dims else None,
            "height": dims[1] if dims else None,
            "external": "uri" in image,
        })

    animationInfo = []
    for animation in gltf.get("animations", []):
        starts = []
        ends = []
        for sampler in animation.get("samplers", []):
            acc = accessors[sampler["input"]]
            if acc.get("min"):
                starts.append(float(acc["min"][0]))
            if acc.get("max"):
                ends.append(float(acc["max"][0]))
        duration = (max(ends) - min(starts)) if starts and ends else 0.0
        animationInfo.append({"name": animation.get("name"), "duration": round(duration, 4)})

    skins = gltf.get("skins", [])
    joints = max((len(skin.get("joints", [])) for skin in skins), default=0)

    bboxMin = [1e9, 1e9, 1e9]
    bboxMax = [-1e9, -1e9, -1e9]
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            attributes = prim.get("attributes", {})
            if "POSITION" not in attributes:
                continue
            position = accessors[attributes["POSITION"]]
            if position.get("min") and position.get("max"):
                for i in range(3):
                    bboxMin[i] = min(bboxMin[i], position["min"][i])
                    bboxMax[i] = max(bboxMax[i], position["max"][i])

    return {
        "bytes": total,
        "triangles": triangles,
        "meshes": [mesh.get("name") for mesh in gltf.get("meshes", [])],
        "primitives": primitives,
        "materials": [mat.get("name") for mat in gltf.get("materials", [])],
        "textures": textureInfo,
        "joints": joints,
        "animations": animationInfo,
        "externalImages": sum(1 for tex in textureInfo if tex["external"]),
        "extensionsUsed": gltf.get("extensionsUsed", []),
        "minY": bboxMin[1] if bboxMin[1] < 1e9 else None,
        "maxY": bboxMax[1] if bboxMax[1] > -1e9 else None,
    }


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=opts["input"])

    man1Mode = bpy.data.objects.get("man1Mesh") is not None
    if man1Mode:
        keepNames = list(KEEP_OBJECTS)
        if opts["keep-teeth"]:
            keepNames.append("teeth_baseMesh")
        else:
            for name in DROP_OBJECTS:
                obj = bpy.data.objects.get(name)
                if obj is not None:
                    bpy.data.objects.remove(obj, do_unlink=True)
    else:
        keepMeshes = []
        for obj in list(bpy.data.objects):
            if obj.type != "MESH":
                continue
            keepTeeth = opts["keep-teeth"] and "teeth_base" in obj.name.lower()
            if isHelperMesh(obj) and not keepTeeth:
                bpy.data.objects.remove(obj, do_unlink=True)
                continue
            keepMeshes.append(obj)
        if not keepMeshes:
            raise SystemExit("no character meshes remained after filtering: " + opts["input"])
        keepNames = [obj.name for obj in keepMeshes]

    log("mode=%s keepMeshes=%s" % ("man1" if man1Mode else "generic", ",".join(keepNames)))
    dedupeImages()

    # Keep glTF mesh names aligned with the source object names.
    for name in keepNames:
        obj = bpy.data.objects.get(name)
        if obj is not None and obj.data is not None:
            obj.data.name = name

    tmpDir = tempfile.mkdtemp(prefix="mulyon-makehuman-")
    try:
        if man1Mode:
            images = processTextures(opts, tmpDir)
            rebuildMaterials(images)
        else:
            processGenericTextures(opts, tmpDir)
            normalizeGenericMaterials(keepMeshes)
        pruneUnusedData()

        if man1Mode:
            counts, ratios = decimateMeshes(opts, keepNames)
        else:
            counts, ratios = decimateGenericMeshes(opts, keepMeshes)
        log("decimate ratios %s -> %s (total %d tris)"
            % (", ".join("%s=%.3f" % (k, v) for k, v in sorted(ratios.items())),
               ", ".join("%s=%d" % (k, v) for k, v in sorted(counts.items())), sum(counts.values())))

        armature = findArmature()
        glbRigged = False
        if armature is None and opts.get("rig-from"):
            targetObjs = [bpy.data.objects[name] for name in keepNames if bpy.data.objects.get(name)]
            armature, glbRigged = rigStaticFromDonor(targetObjs, opts["rig-from"], opts["target-height"])
        if glbRigged:
            # Already scaled to targetHeight, grounded at Z=0, facing +Y (glTF -Z).
            minv, maxv = worldBounds()
            facing = False
        else:
            (minv, maxv), facing = orientAndGround(armature, opts["target-height"])
        log("export bounds min=(%.4f, %.4f, %.4f) max=(%.4f, %.4f, %.4f) faces_gltf_minus_z=%s"
            % (minv.x, minv.y, minv.z, maxv.x, maxv.y, maxv.z, facing))

        setupWalk(armature, opts["walk-action"], noSynthWalk=opts.get("no-synth-walk", False))
        selectForExport(keepNames)
        exportGlb(opts["output"])
        patchGlbMaterialAlphaModes(opts["output"])
        if facing:
            rotateGlbRootY180(opts["output"])
    finally:
        shutil.rmtree(tmpDir, ignore_errors=True)

    info = parseGlb(opts["output"])
    log("exported", opts["output"])
    log("bytes=%d triangles=%d primitives=%d materials=%d joints=%d"
        % (info["bytes"], info["triangles"], info["primitives"], len(info["materials"]), info["joints"]))
    log("meshes=" + ",".join(str(name) for name in info["meshes"]))
    log("materials=" + ",".join(str(name) for name in info["materials"]))
    log("textures=" + ",".join(
        "%s(%s%s)" % (tex["name"], tex["mimeType"], "" if not tex["width"] else " %dx%d" % (tex["width"], tex["height"]))
        for tex in info["textures"]))
    log("externalImageUris=%d extensionsUsed=%s" % (info["externalImages"], info["extensionsUsed"]))
    log("animations=" + ",".join("%s(%.3fs)" % (a["name"], a["duration"]) for a in info["animations"]))
    log("SYNTH_WALK_USED=%s" % ("true" if SYNTH_WALK_USED else "false"))
    heightAxis = 2 if glbRigged else (1 if armature is not None else 2)
    height = maxv[heightAxis] - minv[heightAxis]
    minY = 0.0 if abs(minv[heightAxis]) < 1e-4 else minv[heightAxis]
    log("final bbox height=%.4f min_y=%.4f faces_gltf_minus_z=%s"
        % (height, minY, True if glbRigged else facing))


if __name__ == "__main__":
    main()
