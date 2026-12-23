#!/usr/bin/env python3
"""Convert a MakeHuman FBX (.fbx) into a Brooklyn-style GLB.

Run inside Blender 5.3 (headless):

  blender --background --python tools/convert-makehuman-glb.py -- ^
    --input E:/mul-yon-project/persons/man1/man1.fbx ^
    --output public/assets/models/brooklyn/man1.glb

Arguments after ``--``:
  --input PATH          (required) source FBX
  --output PATH         (required) destination GLB
  --target-height       character height in meters (default 1.75)
  --target-tris         total triangle budget (default 8000)
  --max-tex             primary texture cap (default 512; the alpha hair PNG
                        is capped at 256 so the GLB stays under 1 MB)
  --small-tex           secondary texture cap (default 256)
  --keep-teeth          keep teeth_baseMesh (default off)
  --walk-action NAME    use this existing action instead of creating WalkCycle

The converter:
  * keeps man1Mesh, female_casualsuit01Mesh, shoes05Mesh, afro01Mesh,
    eyebrow001Mesh, eyelashes01Mesh, low-polyMesh and drops only
    teeth_baseMesh (unless --keep-teeth)
  * removes duplicate Non-Color diffuse image nodes created by the
    MakeHuman FBX import
  * downscales textures and embeds all of them (zero external URIs)
  * decimates the heavier body/clothes/shoes meshes so the total
    triangle count stays under --target-tris
  * grounds the character (lowest vertex at y=0 in the exported glTF
    space) and yaws the glTF root node so it faces -Z (the forward axis
    used by the Brooklyn actors)
  * uses an existing walk/locomotion action when present (or
    --walk-action), otherwise creates one clean looping WalkCycle
    action keyed relative to the rest pose with lateral pitch axes
    computed from each bone's matrix_local
"""

import bpy
import json
import math
import os
import re
import shutil
import struct
import sys
import tempfile
from mathutils import Quaternion, Vector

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
HEAVY_OBJECTS = ("man1Mesh", "female_casualsuit01Mesh", "shoes05Mesh")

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
        "roughness": 0.9,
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

SYNTH_WALK_USED = False


def parse_args(argv):
    opts = {
        "input": None,
        "output": None,
        "target-height": 1.75,
        "target-tris": 8000,
        "max-tex": 512,
        "small-tex": 256,
        "keep-teeth": False,
        "walk-action": None,
    }
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in ("--input", "--output", "--target-height", "--target-tris",
                   "--max-tex", "--small-tex", "--walk-action"):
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


def processTextures(opts, tmpDir):
    """Scale, re-encode, and pack the textures used by the kept materials."""
    processed = {}
    for stem, spec in TEXTURE_SPECS.items():
        img = imagesByStem().get(stem)
        if img is None:
            log("warning: texture not found:", stem)
            continue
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
        mat.surface_render_method = "BLENDED" if spec.get("alphaFromTexture") else "DITHERED"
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


def pruneUnusedData():
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img, do_unlink=True)


def decimateMeshes(opts, keepNames):
    """Collapse-decimate the heavy meshes to fit the global triangle budget."""
    objs = [bpy.data.objects[name] for name in keepNames if bpy.data.objects.get(name)]
    fixed = sum(triangleCount(o) for o in objs if o.name not in HEAVY_OBJECTS)
    heavy = [o for o in objs if o.name in HEAVY_OBJECTS]
    heavyTotal = sum(triangleCount(o) for o in heavy)
    budget = max(0.0, float(opts["target-tris"]) - fixed)
    if heavyTotal <= 0 or heavyTotal <= budget:
        return {o.name: triangleCount(o) for o in objs}, 1.0
    ratio = max(0.05, min(1.0, budget / heavyTotal))
    for obj in heavy:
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
    counts = {o.name: triangleCount(o) for o in objs}
    return counts, ratio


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

    Armature space is exported 1:1 into glTF space, so height and ground are
    measured on the Blender world Y axis. The armature object rotation must
    stay identity for a correct export; forward facing is fixed on the glTF
    root node after export (see rotateGlbRootY180).
    """
    armature.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    eyes = objectCentroid(bpy.data.objects.get("low-polyMesh"))
    hair = objectCentroid(bpy.data.objects.get("afro01Mesh"))

    minv, maxv = worldBounds()
    span = maxv.y - minv.y
    if span > 1e-6:
        factor = targetHeight / span
        armature.scale = tuple(component * factor for component in armature.scale)
    bpy.context.view_layer.update()

    minv, _maxv = worldBounds()
    armature.location.y -= minv.y
    bpy.context.view_layer.update()
    bounds = worldBounds()
    # Blender world Z maps to glTF Z before the post-export 180 degree yaw,
    # so face-forward means eyes.z > hair.z here.
    facing = bool(eyes is not None and hair is not None and eyes.z > hair.z)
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


def lateralAxis(armature, boneName):
    """World lateral (X) axis expressed in the bone's local rotation space."""
    bone = armature.data.bones.get(boneName)
    if bone is None:
        return Vector((1.0, 0.0, 0.0))
    worldToBone = (armature.matrix_world.to_3x3() @ bone.matrix_local.to_3x3()).inverted()
    axis = worldToBone @ Vector((1.0, 0.0, 0.0))
    return axis.normalized()


def walkAngle(kind, sign, phase):
    swing = math.sin(phase)
    if kind == "thigh":
        return sign * 0.35 * swing
    if kind == "knee":
        return -0.5 * max(0.0, sign * math.cos(phase))
    if kind == "arm":
        return sign * 0.18 * swing
    if kind == "elbow":
        return 0.08 + 0.06 * max(0.0, sign * math.cos(phase))
    if kind == "spine":
        return 0.02 * swing
    return 0.0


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

    axes = {name: lateralAxis(armature, name) for name, _kind, _sign in WALK_BONES}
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
            angle = walkAngle(kind, sign, phase)
            poseBone.rotation_quaternion = Quaternion(axes[name], angle)
            poseBone.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=name)

    action.use_frame_range = True
    action.frame_start = 0
    action.frame_end = WALK_FRAME_COUNT
    SYNTH_WALK_USED = True
    scene.frame_set(0)
    return action


def setupWalk(armature, walkActionName):
    global SYNTH_WALK_USED
    existing = findWalkAction(walkActionName)
    if existing is not None:
        armature.animation_data_create()
        armature.animation_data.action = existing
        SYNTH_WALK_USED = False
        log("SYNTH_WALK_USED=false (existing action: %s)" % existing.name)
        return existing
    if armature is None:
        log("SYNTH_WALK_USED=true (no armature, no clip)")
        return None
    action = createWalkCycle(armature)
    log("SYNTH_WALK_USED=true (WalkCycle action created)")
    return action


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
    }


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=opts["input"])

    keepNames = list(KEEP_OBJECTS)
    if opts["keep-teeth"]:
        keepNames.append("teeth_baseMesh")
    else:
        for name in DROP_OBJECTS:
            obj = bpy.data.objects.get(name)
            if obj is not None:
                bpy.data.objects.remove(obj, do_unlink=True)

    dedupeImages()

    # Keep glTF mesh names aligned with the source object names.
    for name in keepNames:
        obj = bpy.data.objects.get(name)
        if obj is not None and obj.data is not None:
            obj.data.name = name

    tmpDir = tempfile.mkdtemp(prefix="mulyon-makehuman-")
    try:
        images = processTextures(opts, tmpDir)
        rebuildMaterials(images)
        pruneUnusedData()

        counts, ratio = decimateMeshes(opts, keepNames)
        log("decimate ratio %.3f -> %s (total %d tris)"
            % (ratio, ", ".join("%s=%d" % (k, v) for k, v in sorted(counts.items())), sum(counts.values())))

        armature = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
        (minv, maxv), facing = orientAndGround(armature, opts["target-height"])
        log("export bounds min=(%.4f, %.4f, %.4f) max=(%.4f, %.4f, %.4f) faces_gltf_minus_z=%s"
            % (minv.x, minv.y, minv.z, maxv.x, maxv.y, maxv.z, facing))

        setupWalk(armature, opts["walk-action"])
        selectForExport(keepNames)
        exportGlb(opts["output"])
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
    log("final bbox height=%.4f min_y=%.4f faces_gltf_minus_z=%s"
        % (maxv.y - minv.y, minv.y, facing))


if __name__ == "__main__":
    main()
