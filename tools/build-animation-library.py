#!/usr/bin/env python3
"""Headless Blender 5.3 animation-library generator for Mul-Yon Brooklyn rigs.

Retargets external Mixamo FBX clips (kept strictly outside Git) onto the
canonical 137-bone MakeHuman Brooklyn character skeleton and exports ONE
animation-only glTF 2.0 binary library (`animations.glb`) with zero meshes,
zero materials, and zero textures.

Usage (headless Blender 5.3):

  blender --background --python tools/build-animation-library.py -- ^
    --input-dir E:/mul-yon-project/humans-and-animations/fbx ^
    --target-rig public/assets/models/brooklyn/characters/man_worker.glb ^
    --output public/assets/models/brooklyn/characters/animations.glb ^
    --fps 30
"""

import bpy
import json
import math
import os
import re
import struct
import sys
from mathutils import Matrix, Quaternion, Vector

# Stable canonical clip mapping. Never rename existing entries so adding new
# FBX files later stays strictly additive.
CANONICAL_CLIP_MAP = {
    "Standard Walk.fbx": "walk_neutral",
    "Standing Idle.fbx": "standing_idle",
    "Female Walk.fbx": "walk_female",
    "Strut Walking.fbx": "walk_strut",
    "Sad Walk.fbx": "walk_sad",
    "feer_Walking.fbx": "walk_fear",
    "Bored.fbx": "bored",
    "Laughing.fbx": "laughing",
    "Sitting.fbx": "sitting",
    "Sitting (2).fbx": "sitting_2",
    "Stand To Sit.fbx": "stand_to_sit",
    "Stand Up.fbx": "stand_up",
    "from_floor_Standing Up.fbx": "stand_up_from_floor",
    "sleep_to_Standing Up.fbx": "sleep_to_stand_up",
    "Hip Hop Dancing.fbx": "hip_hop_dancing",
    "Wheelbarrow Dump.fbx": "wheelbarrow_dump",
    "Right Turn.fbx": "turn_right",
    "Left Turn.fbx": "turn_left",
    "soft_Right Turn.fbx": "turn_right_soft",
    "soft_Left Turn.fbx": "turn_left_soft",
    "Drinking.fbx": "drinking",
    "Old Man Walk.fbx": "walk_old_man",
    "Walk W_ Briefcase.fbx": "walk_briefcase",
    "weight shift.fbx": "weight_shift",
    "relieved sigh.fbx": "relieved_sigh",
    "head nod yes.fbx": "head_nod_yes",
    "shaking head no.fbx": "shaking_head_no",
    "look away gesture.fbx": "look_away_gesture",
    "acknowledging.fbx": "acknowledging",
    "thoughtful head shake.fbx": "thoughtful_head_shake",
    "happy hand gesture.fbx": "happy_hand_gesture",
    "dismissing gesture.fbx": "dismissing_gesture",
    "annoyed head shake.fbx": "annoyed_head_shake",
    "Piano Playing.fbx": "piano_playing",
}

# Non-animation rig files and multi-clip slicing specs (1-based Mixamo frame numbers).
SKIP_FBX_FILES = frozenset({"X Bot.fbx"})

def _build_smoking_loop_indices():
    # Exact frame 282 = index 281 (lit cigarette lowered at chest, left hand down).
    # Seamless loop starting and ending on index 281 to match smoking_intro end.
    chest_hold = list(range(281, 300)) + list(range(298, 280, -1))
    raise_to_mouth = list(range(281, 256, -1))
    inhale_hold = list(range(257, 262)) + list(range(260, 256, -1)) + list(range(257, 262))
    lower_from_mouth = list(range(261, 282))
    return chest_hold + chest_hold + raise_to_mouth + inhale_hold + lower_from_mouth

MULTI_CLIP_FBX = {
    "Smoking.fbx": [
        ("smoking_intro", list(range(0, 282))),
        ("smoking_loop", _build_smoking_loop_indices()),
    ],
}

# Looping locomotion clips whose horizontal root drift (X/Y in Blender) is
# stripped linearly while keeping natural sway and vertical bobbing.
DRIFT_STRIP_CLIPS = frozenset({
    "walk_neutral",
    "walk_female",
    "walk_strut",
    "walk_sad",
    "walk_fear",
    "walk_old_man",
    "walk_briefcase",
})

# Stationary standing/gesture clips whose horizontal pelvis drift is clamped
# tightly so standing characters stay planted with subtle natural weight shift.
PLANTED_CLIPS = frozenset({
    "standing_idle",
    "bored",
    "laughing",
    "smoking_intro",
    "smoking_loop",
    "drinking",
    "weight_shift",
    "relieved_sigh",
    "head_nod_yes",
    "shaking_head_no",
    "look_away_gesture",
    "acknowledging",
    "thoughtful_head_shake",
    "happy_hand_gesture",
    "dismissing_gesture",
    "annoyed_head_shake",
})

# Seated clips centered horizontally on frame 0 while keeping vertical seating.
CENTERED_SEAT_CLIPS = frozenset({
    "sitting",
    "sitting_2",
    "piano_playing",
})

# Grounding policy per clip:
#   "per_frame_shoe"  -> stance shoe sole rests at Z=0 on every frame
#   "clip_min_shoe"   -> constant offset from clip's lowest shoe vertex (keeps jumps)
#   "clip_min_body"   -> constant offset from clip's lowest body/shoe vertex (keeps floor transitions)
#   "seated_clamp"    -> preserve scaled seated hip height; lift only if shoes dip below Z=0
GROUNDING_POLICY = {
    "walk_neutral": "per_frame_shoe",
    "walk_female": "per_frame_shoe",
    "walk_strut": "per_frame_shoe",
    "walk_sad": "per_frame_shoe",
    "walk_fear": "per_frame_shoe",
    "standing_idle": "per_frame_shoe",
    "bored": "per_frame_shoe",
    "laughing": "per_frame_shoe",
    "wheelbarrow_dump": "per_frame_shoe",
    "hip_hop_dancing": "clip_min_shoe",
    "stand_to_sit": "clip_min_body",
    "stand_up": "clip_min_body",
    "stand_up_from_floor": "clip_min_body",
    "sleep_to_stand_up": "clip_min_body",
    "sitting": "seated_clamp",
    "sitting_2": "seated_clamp",
    "piano_playing": "seated_clamp",
    # Turning clips: keep full body yaw and allow natural step/pivot drift.
    "turn_right": "per_frame_shoe",
    "turn_left": "per_frame_shoe",
    "turn_right_soft": "per_frame_shoe",
    "turn_left_soft": "per_frame_shoe",
    "smoking_intro": "per_frame_shoe",
    "smoking_loop": "per_frame_shoe",
    "drinking": "per_frame_shoe",
    "walk_old_man": "per_frame_shoe",
    "walk_briefcase": "per_frame_shoe",
    "weight_shift": "per_frame_shoe",
    "relieved_sigh": "per_frame_shoe",
    "head_nod_yes": "per_frame_shoe",
    "shaking_head_no": "per_frame_shoe",
    "look_away_gesture": "per_frame_shoe",
    "acknowledging": "per_frame_shoe",
    "thoughtful_head_shake": "per_frame_shoe",
    "happy_hand_gesture": "per_frame_shoe",
    "dismissing_gesture": "per_frame_shoe",
    "annoyed_head_shake": "per_frame_shoe",
}

# Direct 1:1 bone mapping: MakeHuman target bone -> Mixamo source bone
DIRECT_BONE_MAP = {
    "root": "mixamorig:Hips",
    "spine04": "mixamorig:Spine",
    "spine03": "mixamorig:Spine1",
    "spine01": "mixamorig:Spine2",
    "neck02": "mixamorig:Neck",
    "head": "mixamorig:Head",
    "clavicle.L": "mixamorig:LeftShoulder",
    "upperarm01.L": "mixamorig:LeftArm",
    "lowerarm01.L": "mixamorig:LeftForeArm",
    "wrist.L": "mixamorig:LeftHand",
    "clavicle.R": "mixamorig:RightShoulder",
    "upperarm01.R": "mixamorig:RightArm",
    "lowerarm01.R": "mixamorig:RightForeArm",
    "wrist.R": "mixamorig:RightHand",
    "upperleg01.L": "mixamorig:LeftUpLeg",
    "lowerleg01.L": "mixamorig:LeftLeg",
    "foot.L": "mixamorig:LeftFoot",
    "toe1-1.L": "mixamorig:LeftToeBase",
    "upperleg01.R": "mixamorig:RightUpLeg",
    "lowerleg01.R": "mixamorig:RightLeg",
    "foot.R": "mixamorig:RightFoot",
    "toe1-1.R": "mixamorig:RightToeBase",
}

# Fingers: MakeHuman finger{1..5}-{1,2,3}.{L,R} <- Mixamo {Thumb,Index,Middle,Ring,Pinky}{1,2,3}
for _side, _mx_side in (("L", "Left"), ("R", "Right")):
    for _idx, _mx_name in (
        (1, "Thumb"),
        (2, "Index"),
        (3, "Middle"),
        (4, "Ring"),
        (5, "Pinky"),
    ):
        for _seg in (1, 2, 3):
            DIRECT_BONE_MAP[f"finger{_idx}-{_seg}.{_side}"] = f"mixamorig:{_mx_side}Hand{_mx_name}{_seg}"

# Smoothly blended intermediate spine/neck bones: target -> (src_a, src_b, factor)
BLEND_BONE_MAP = {
    "spine05": ("mixamorig:Hips", "mixamorig:Spine", 0.5),
    "spine02": ("mixamorig:Spine1", "mixamorig:Spine2", 0.5),
    "neck01": ("mixamorig:Spine2", "mixamorig:Neck", 0.5),
}

ALL_MAPPED_TARGETS = set(DIRECT_BONE_MAP.keys()) | set(BLEND_BONE_MAP.keys())

# Mixamo FBX faces -Y in Blender Z-up (+Z in glTF Y-up).
# Detect target rig facing dynamically so both legacy +Y rigs and v11 MPFB -Y
# rigs align cleanly without twisting arms, legs, or torso deltas.
def detect_target_facing(target_arm):
    bone_l = target_arm.data.bones.get("upperarm01.L")
    bone_r = target_arm.data.bones.get("upperarm01.R")
    if bone_l is not None and bone_r is not None:
        lx = (target_arm.matrix_world @ bone_l.head_local).x
        rx = (target_arm.matrix_world @ bone_r.head_local).x
        if lx > rx:
            return {
                "label": "-Y (glTF +Z, matches Mixamo)",
                "r_face": Matrix.Identity(3),
                "left_arm_dir": (1.0, 0.0, 0.0),
                "right_arm_dir": (-1.0, 0.0, 0.0),
                "toe_dir": (0.0, -1.0, 0.0),
            }
    return {
        "label": "+Y (glTF -Z, legacy 180deg rotated)",
        "r_face": Matrix.Rotation(math.pi, 3, "Z"),
        "left_arm_dir": (-1.0, 0.0, 0.0),
        "right_arm_dir": (1.0, 0.0, 0.0),
        "toe_dir": (0.0, 1.0, 0.0),
    }


def log(*args):
    print("[build-anim-lib]", *args)


def parse_args(argv):
    opts = {
        "input-dir": r"E:\mul-yon-project\humans-and-animations\fbx",
        "target-rig": os.path.join("public", "assets", "models", "brooklyn", "characters", "man_worker.glb"),
        "output": os.path.join("public", "assets", "models", "brooklyn", "characters", "animations.glb"),
        "fps": 30,
    }
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in ("--input-dir", "--target-rig", "--output", "--fps"):
            if i + 1 >= len(argv):
                raise SystemExit("missing value for " + arg)
            key = arg[2:]
            val = argv[i + 1]
            if key == "fps":
                val = int(val)
            opts[key] = val
            i += 2
        else:
            raise SystemExit("unknown argument: " + arg)
    return opts


def clip_name_for_file(filename):
    if filename in CANONICAL_CLIP_MAP:
        return CANONICAL_CLIP_MAP[filename]
    stem = os.path.splitext(filename)[0]
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", stem).strip("_").lower()
    return slug or "clip"


def shortest_arc_matrix(v_from, v_to):
    a = v_from.normalized()
    b = v_to.normalized()
    if a.length < 1e-6 or b.length < 1e-6:
        return Matrix.Identity(3)
    q = a.rotation_difference(b)
    return q.to_matrix()


def topo_sort_bones(armature):
    ordered = []
    visited = set()

    def visit(bone):
        if bone.name in visited:
            return
        if bone.parent is not None:
            visit(bone.parent)
        visited.add(bone.name)
        ordered.append(bone)

    for bone in armature.data.bones:
        visit(bone)
    return ordered


def bone_world_dir(armature, bone_name, face_rot=None):
    bone = armature.data.bones.get(bone_name)
    if bone is None:
        return None
    mw = armature.matrix_world
    d = (mw @ bone.tail_local) - (mw @ bone.head_local)
    if face_rot is not None:
        d = face_rot @ d
    if d.length < 1e-6:
        return None
    return d.normalized()


def compute_tpose_alignments(target_arm, src_arm, facing):
    """Build chained world-space alignment matrices taking MakeHuman A-pose to Mixamo T-pose."""
    align = {bone.name: Matrix.Identity(3) for bone in target_arm.data.bones}
    r_face = facing["r_face"]
    left_arm_dir = facing["left_arm_dir"]
    right_arm_dir = facing["right_arm_dir"]
    toe_dir = facing["toe_dir"]

    def align_chain(chain_pairs):
        prev = Matrix.Identity(3)
        for mh_name, mx_name, fixed_dir in chain_pairs:
            mh_dir = bone_world_dir(target_arm, mh_name)
            if mh_dir is None:
                align[mh_name] = prev.copy()
                continue
            if fixed_dir is not None:
                dst_dir = Vector(fixed_dir).normalized()
            else:
                dst_dir = bone_world_dir(src_arm, mx_name, face_rot=r_face)
                if dst_dir is None:
                    align[mh_name] = prev.copy()
                    continue
            cur = shortest_arc_matrix(prev @ mh_dir, dst_dir) @ prev
            align[mh_name] = cur
            prev = cur
        return prev

    # Left arm
    w_l = align_chain([
        ("upperarm01.L", "mixamorig:LeftArm", left_arm_dir),
        ("lowerarm01.L", "mixamorig:LeftForeArm", left_arm_dir),
        ("wrist.L", "mixamorig:LeftHand", left_arm_dir),
    ])
    # Right arm
    w_r = align_chain([
        ("upperarm01.R", "mixamorig:RightArm", right_arm_dir),
        ("lowerarm01.R", "mixamorig:RightForeArm", right_arm_dir),
        ("wrist.R", "mixamorig:RightHand", right_arm_dir),
    ])

    # Fingers inherit wrist T-pose alignment so natural palm curls & thumb spread stay intact.
    for bone in target_arm.data.bones:
        if bone.name.startswith("finger") and bone.name.endswith(".L"):
            align[bone.name] = w_l.copy()
        elif bone.name.startswith("finger") and bone.name.endswith(".R"):
            align[bone.name] = w_r.copy()

    # Legs (chain from thigh -> shin -> foot -> toe to keep knees/ankles straight)
    align_chain([
        ("upperleg01.L", "mixamorig:LeftUpLeg", None),
        ("lowerleg01.L", "mixamorig:LeftLeg", None),
        ("foot.L", "mixamorig:LeftFoot", None),
        ("toe1-1.L", "mixamorig:LeftToeBase", toe_dir),
    ])
    align_chain([
        ("upperleg01.R", "mixamorig:RightUpLeg", None),
        ("lowerleg01.R", "mixamorig:RightLeg", None),
        ("foot.R", "mixamorig:RightFoot", None),
        ("toe1-1.R", "mixamorig:RightToeBase", toe_dir),
    ])

    return align


def reset_pose_bones(armature):
    for pb in armature.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.scale = (1.0, 1.0, 1.0)


def measure_lowest_z(objs, depsgraph):
    min_z = 1e9
    for obj in objs:
        ev = obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices:
            z = (mw @ v.co).z
            if z < min_z:
                min_z = z
        ev.to_mesh_clear()
    return min_z if min_z < 1e8 else 0.0


def find_source_clip_range(src_arm, src_action):
    if src_action is not None:
        f0 = int(round(src_action.frame_range[0]))
        f1 = int(round(src_action.frame_range[1]))
        if f1 > f0:
            return f0, f1
    return int(bpy.context.scene.frame_start), int(bpy.context.scene.frame_end)


def retarget_single_clip(
    clip_name,
    fbx_path,
    target_arm,
    target_bones_ordered,
    target_shoe_objs,
    target_body_objs,
    target_rest_world_mats,
    target_root_rest_world,
    target_pelvis_rest_world,
    fps,
    facing,
    frame_indices=None,
):
    scene = bpy.context.scene
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    r_face = facing["r_face"]

    bpy.ops.import_scene.fbx(filepath=fbx_path)
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]

    src_arm = next((o for o in new_objs if o.type == "ARMATURE"), None)
    if src_arm is None:
        raise SystemExit(f"no armature in Mixamo FBX: {fbx_path}")

    src_action = new_acts[0] if new_acts else (src_arm.animation_data.action if src_arm.animation_data else None)
    f0, f1 = find_source_clip_range(src_arm, src_action)
    num_frames = f1 - f0 + 1

    # Capture Mixamo rest world matrices (rotated only if target rig faces +Y).
    src_m3 = src_arm.matrix_world.to_3x3().normalized()
    src_rest_world = {}
    for sb in src_arm.data.bones:
        src_rest_world[sb.name] = r_face @ src_m3 @ sb.matrix_local.to_3x3().normalized()

    src_hips_bone = src_arm.data.bones.get("mixamorig:Hips")
    src_hips_pb = src_arm.pose.bones.get("mixamorig:Hips")
    if src_hips_bone is None or src_hips_pb is None:
        raise SystemExit(f"missing mixamorig:Hips in {fbx_path}")

    src_hips_rest_world = r_face @ (src_arm.matrix_world @ src_hips_bone.head_local)
    hips_scale = (target_pelvis_rest_world.z / src_hips_rest_world.z) if src_hips_rest_world.z > 1e-4 else 1.0

    # Precompute T-pose alignment matrices for this clip's source armature.
    align_mats = compute_tpose_alignments(target_arm, src_arm, facing)

    # First pass: sample all Mixamo bone world deltas & hips translations at each frame.
    src_deltas = []
    raw_hips_deltas = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        frame_d = {}
        for spb in src_arm.pose.bones:
            s_name = spb.name
            if s_name not in src_rest_world:
                continue
            cur_w = r_face @ src_m3 @ spb.matrix.to_3x3().normalized()
            frame_d[s_name] = cur_w @ src_rest_world[s_name].inverted()
        src_deltas.append(frame_d)

        hips_w = r_face @ (src_arm.matrix_world @ src_hips_pb.head)
        raw_hips_deltas.append(hips_w - src_hips_rest_world)

    # Optional frame slicing / seamless loop stitching using cached poses.
    if frame_indices is not None:
        max_i = max(0, len(src_deltas) - 1)
        safe_idx = [max(0, min(max_i, int(k))) for k in frame_indices]
        src_deltas = [src_deltas[k] for k in safe_idx]
        raw_hips_deltas = [raw_hips_deltas[k] for k in safe_idx]
        num_frames = len(src_deltas)

    # Remove source Mixamo objects & actions immediately (pure math cached above).
    for obj in new_objs:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    for act in new_acts:
        if act.name in bpy.data.actions:
            bpy.data.actions.remove(act, do_unlink=True)

    # Measure raw horizontal drift (in scaled target meters).
    raw_dx = (raw_hips_deltas[-1].x - raw_hips_deltas[0].x) * hips_scale
    raw_dy = (raw_hips_deltas[-1].y - raw_hips_deltas[0].y) * hips_scale
    raw_dz = (raw_hips_deltas[-1].z - raw_hips_deltas[0].z) * hips_scale
    strip_drift = clip_name in DRIFT_STRIP_CLIPS
    is_planted = clip_name in PLANTED_CLIPS
    is_centered_seat = clip_name in CENTERED_SEAT_CLIPS

    # Build scaled desired pelvis (spine05) world positions before grounding.
    start_x = raw_hips_deltas[0].x * hips_scale
    start_y = raw_hips_deltas[0].y * hips_scale
    raw_xy = []
    for idx, d_raw in enumerate(raw_hips_deltas):
        dx = d_raw.x * hips_scale
        dy = d_raw.y * hips_scale
        if strip_drift and num_frames > 1:
            u = idx / (num_frames - 1)
            dx -= start_x + raw_dx * u
            dy -= start_y + raw_dy * u
        elif is_planted or is_centered_seat:
            dx -= start_x
            dy -= start_y
        raw_xy.append((dx, dy))

    if strip_drift and raw_xy:
        mean_x = sum(p[0] for p in raw_xy) / len(raw_xy)
        mean_y = sum(p[1] for p in raw_xy) / len(raw_xy)
        raw_xy = [
            (max(-0.018, min(0.018, p[0] - mean_x)), max(-0.025, min(0.025, p[1] - mean_y)))
            for p in raw_xy
        ]
    elif is_planted and raw_xy:
        raw_xy = [
            (max(-0.008, min(0.008, p[0])), max(-0.008, min(0.008, p[1])))
            for p in raw_xy
        ]

    desired_pelvis_worlds = []
    for idx, d_raw in enumerate(raw_hips_deltas):
        dx, dy = raw_xy[idx]
        dz = d_raw.z * hips_scale
        desired_pelvis_worlds.append(Vector((
            target_pelvis_rest_world.x + dx,
            target_pelvis_rest_world.y + dy,
            target_pelvis_rest_world.z + dz,
        )))

    # Solve local bone quaternions top-down across all frames with sign continuity.
    target_m3 = target_arm.matrix_world.to_3x3().normalized()
    target_m3_inv = target_m3.inverted()
    target_mw_inv = target_arm.matrix_world.inverted()
    root_bone = target_arm.data.bones["root"]
    root_rest_inv = root_bone.matrix_local.inverted()

    prev_quats = {}
    baked_quats = []  # list[frame_idx] -> dict[bone_name, Quaternion]
    # Vector from root.head to pelvis (spine05.head) in rest world space.
    # Compensating for root's rotation prevents the ~0.91m MakeHuman root
    # offset from swinging the pelvis through the floor during pitching clips.
    pelvis_from_root_rest = target_pelvis_rest_world - target_root_rest_world
    root_rest_world_r_inv = target_rest_world_mats["root"].inverted()
    desired_root_worlds = []

    for idx in range(num_frames):
        d_map = src_deltas[idx]
        # Track evaluated world 3x3 orientation for each bone in topological order.
        eval_world_r = {}
        frame_q = {}

        for bone in target_bones_ordered:
            bname = bone.name
            parent = bone.parent
            p_world_r = eval_world_r[parent.name] if parent is not None else target_m3

            if bname in ALL_MAPPED_TARGETS:
                if bname in DIRECT_BONE_MAP:
                    src_name = DIRECT_BONE_MAP[bname]
                    dr = d_map.get(src_name, Matrix.Identity(3))
                else:
                    src_a, src_b, factor = BLEND_BONE_MAP[bname]
                    qa = d_map.get(src_a, Matrix.Identity(3)).to_quaternion()
                    qb = d_map.get(src_b, Matrix.Identity(3)).to_quaternion()
                    if qa.dot(qb) < 0.0:
                        qb = -qb
                    dr = qa.slerp(qb, factor).to_matrix()

                desired_world_r = dr @ align_mats[bname] @ target_rest_world_mats[bname]
                # Convert desired world orientation into bone-local rotation relative to parent.
                desired_arm_r = target_m3_inv @ desired_world_r
                parent_arm_r = target_m3_inv @ p_world_r
                parent_rel_r = (parent.matrix_local.to_3x3().inverted() @ bone.matrix_local.to_3x3()) if parent is not None else bone.matrix_local.to_3x3()
                local_basis_r = (parent_arm_r @ parent_rel_r).inverted() @ desired_arm_r
                q = local_basis_r.to_quaternion().normalized()
                prev_q = prev_quats.get(bname)
                if prev_q is not None and q.dot(prev_q) < 0.0:
                    q = -q
                prev_quats[bname] = q
                frame_q[bname] = q
                eval_world_r[bname] = desired_world_r
            else:
                # Unkeyed bone remains at rest relative to parent.
                parent_rel_r = (parent.matrix_local.to_3x3().inverted() @ bone.matrix_local.to_3x3()) if parent is not None else bone.matrix_local.to_3x3()
                eval_world_r[bname] = p_world_r @ parent_rel_r

        baked_quats.append(frame_q)
        root_delta_world_r = eval_world_r["root"] @ root_rest_world_r_inv
        desired_root_worlds.append(desired_pelvis_worlds[idx] - (root_delta_world_r @ pelvis_from_root_rest))

    # Create target Action and assign to target armature temporarily for grounding eval.
    action = bpy.data.actions.new(name=clip_name)
    action.use_fake_user = True
    if target_arm.animation_data is None:
        target_arm.animation_data_create()
    target_arm.animation_data.action = action

    # Grounding pass: evaluate deformed meshes to measure exact floor contact Z.
    reset_pose_bones(target_arm)
    policy = GROUNDING_POLICY.get(clip_name, "per_frame_shoe")
    measure_objs = target_body_objs if policy == "clip_min_body" else target_shoe_objs
    if not measure_objs:
        measure_objs = target_body_objs

    frame_min_zs = []
    for idx in range(num_frames):
        frame_q = baked_quats[idx]
        for bname, q in frame_q.items():
            pb = target_arm.pose.bones[bname]
            pb.rotation_quaternion = q
        root_pb = target_arm.pose.bones["root"]
        root_arm_pos = target_mw_inv @ desired_root_worlds[idx]
        root_pb.location = root_rest_inv @ root_arm_pos
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        frame_min_zs.append(measure_lowest_z(measure_objs, dg))

    clip_min_z = min(frame_min_zs) if frame_min_zs else 0.0
    final_hips_zs = []

    # Final keyframe write pass (frames 0 .. num_frames - 1 at 30 FPS).
    scene.render.fps = fps
    for idx in range(num_frames):
        frame = idx
        if policy == "per_frame_shoe":
            z_shift = -frame_min_zs[idx]
        elif policy in ("clip_min_shoe", "clip_min_body"):
            z_shift = -clip_min_z
        elif policy == "seated_clamp":
            z_shift = -min(0.0, clip_min_z)
        else:
            z_shift = 0.0

        rw = desired_root_worlds[idx].copy()
        rw.z += z_shift
        final_hips_zs.append(desired_pelvis_worlds[idx].z + z_shift)

        root_pb = target_arm.pose.bones["root"]
        root_arm_pos = target_mw_inv @ rw
        root_pb.location = root_rest_inv @ root_arm_pos
        root_pb.keyframe_insert(data_path="location", frame=frame, group="root")

        frame_q = baked_quats[idx]
        for bname, q in frame_q.items():
            pb = target_arm.pose.bones[bname]
            pb.rotation_quaternion = q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame, group=bname)

    action.use_frame_range = True
    action.frame_start = 0
    action.frame_end = num_frames - 1

    # Detach active action and stash it onto its own muted NLA track named identically.
    target_arm.animation_data.action = None
    track = target_arm.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 0, action)
    strip.name = clip_name
    strip.frame_start = 0
    strip.frame_end = num_frames - 1
    track.mute = True

    return {
        "clip": clip_name,
        "file": os.path.basename(fbx_path),
        "frames": num_frames,
        "duration_s": round((num_frames - 1) / float(fps), 4),
        "drift_stripped": strip_drift,
        "raw_drift_xy_m": [round(raw_dx, 4), round(raw_dy, 4)],
        "raw_dz_m": round(raw_dz, 4),
        "policy": policy,
        "hips_z_min": round(min(final_hips_zs), 4),
        "hips_z_max": round(max(final_hips_zs), 4),
        "clip_min_z_raw": round(clip_min_z, 4),
    }


def export_animation_library_glb(target_arm, output_path):
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    target_arm.select_set(True)
    bpy.context.view_layer.objects.active = target_arm

    props = {
        "export_format": "GLB",
        "filepath": output_path,
        "use_selection": True,
        "export_yup": True,
        "export_apply": False,
        "export_skins": False,
        "export_animations": True,
        "export_animation_mode": "NLA_TRACKS",
        "export_nla_strips_merged_animation_name": "",
        "export_force_sampling": True,
        "export_frame_step": 1,
        "export_anim_slide_to_zero": True,
        "export_optimize_animation_size": True,
        "export_anim_single_armature": True,
        "export_reset_pose_bones": True,
        "export_materials": "NONE",
        "export_texcoords": False,
        "export_normals": False,
        "export_tangents": False,
        "export_cameras": False,
        "export_lights": False,
        "export_extras": False,
    }
    supported = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    filtered = {k: v for k, v in props.items() if k in supported}
    bpy.ops.export_scene.gltf(**filtered)


def inspect_exported_glb(filepath):
    with open(filepath, "rb") as handle:
        buf = handle.read()
    magic, version, total = struct.unpack("<III", buf[:12])
    assert magic == 0x46546C67 and version == 2, "invalid GLB header"
    json_len = struct.unpack("<I", buf[12:16])[0]
    gltf = json.loads(buf[20:20 + json_len].decode("utf8").rstrip("\0"))
    accessors = gltf.get("accessors", [])

    anims = []
    for anim in gltf.get("animations", []):
        mins, maxs = [], []
        for s in anim.get("samplers", []):
            acc = accessors[s["input"]]
            if acc.get("min"):
                mins.append(float(acc["min"][0]))
            if acc.get("max"):
                maxs.append(float(acc["max"][0]))
        dur = (max(maxs) - min(mins)) if mins and maxs else 0.0
        anims.append({
            "name": anim.get("name"),
            "duration": round(dur, 4),
            "channels": len(anim.get("channels", [])),
        })

    return {
        "bytes": total,
        "meshes": len(gltf.get("meshes", [])),
        "materials": len(gltf.get("materials", [])),
        "textures": len(gltf.get("textures", [])),
        "images": len(gltf.get("images", [])),
        "nodes": len(gltf.get("nodes", [])),
        "animations": anims,
    }


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = parse_args(argv)
    input_dir = opts["input-dir"]
    target_rig_path = opts["target-rig"]
    output_path = opts["output"]
    fps = opts["fps"]

    if not os.path.isdir(input_dir):
        raise SystemExit("input-dir does not exist: " + input_dir)
    if not os.path.isfile(target_rig_path):
        raise SystemExit("target-rig does not exist: " + target_rig_path)

    fbx_files = sorted(f for f in os.listdir(input_dir) if f.lower().endswith(".fbx"))
    if not fbx_files:
        raise SystemExit("no .fbx files found in: " + input_dir)

    log(f"Found {len(fbx_files)} FBX files in {input_dir}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = fps
    bpy.ops.import_scene.gltf(filepath=target_rig_path)

    target_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if target_arm is None:
        raise SystemExit("target-rig contains no armature: " + target_rig_path)

    # Clear any existing animation data on the canonical target rig.
    if target_arm.animation_data is not None:
        target_arm.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act, do_unlink=True)
    reset_pose_bones(target_arm)
    bpy.context.view_layer.update()

    # Exclude Blender glTF importer's unweighted Icosphere bone-shape helper.
    target_body_objs = [o for o in bpy.data.objects if o.type == "MESH" and len(o.vertex_groups) > 0]
    target_shoe_objs = [o for o in target_body_objs if any(k in o.name.lower() for k in ("shoe", "boot"))]
    if not target_shoe_objs:
        target_shoe_objs = list(target_body_objs)

    target_bones_ordered = topo_sort_bones(target_arm)
    target_m3 = target_arm.matrix_world.to_3x3().normalized()
    target_rest_world_mats = {
        b.name: (target_m3 @ b.matrix_local.to_3x3().normalized())
        for b in target_bones_ordered
    }
    target_root_rest_world = target_arm.matrix_world @ target_arm.data.bones["root"].head_local
    pelvis_bone = target_arm.data.bones.get("spine05") or target_arm.data.bones.get("pelvis.L") or target_arm.data.bones["root"]
    target_pelvis_rest_world = target_arm.matrix_world @ pelvis_bone.head_local

    facing = detect_target_facing(target_arm)
    log(f"Canonical target rig: {target_arm.name} ({len(target_bones_ordered)} bones, scale={tuple(round(v, 5) for v in target_arm.scale)}, pelvis_z={round(target_pelvis_rest_world.z, 4)}, facing={facing['label']})")

    reports = []
    skipped = []
    for fbx_name in fbx_files:
        if fbx_name in SKIP_FBX_FILES:
            skipped.append(f"{fbx_name} (rig-only)")
            continue
        fbx_path = os.path.join(input_dir, fbx_name)
        if fbx_name in MULTI_CLIP_FBX:
            jobs = MULTI_CLIP_FBX[fbx_name]
        elif fbx_name in CANONICAL_CLIP_MAP:
            # Smart keyframe stride on long piano_playing clip keeps animations.glb compact
            # while preserving smooth wrist/finger motion via glTF SLERP interpolation.
            if fbx_name == "Piano Playing.fbx":
                jobs = [(CANONICAL_CLIP_MAP[fbx_name], list(range(0, 285, 2)))]
            else:
                jobs = [(CANONICAL_CLIP_MAP[fbx_name], None)]
        else:
            skipped.append(f"{fbx_name} (unmapped)")
            continue
        for clip_name, frame_indices in jobs:
            log(f"Retargeting {fbx_name} -> {clip_name} ...")
            rep = retarget_single_clip(
                clip_name=clip_name,
                fbx_path=fbx_path,
                target_arm=target_arm,
                target_bones_ordered=target_bones_ordered,
                target_shoe_objs=target_shoe_objs,
                target_body_objs=target_body_objs,
                target_rest_world_mats=target_rest_world_mats,
                target_root_rest_world=target_root_rest_world,
                target_pelvis_rest_world=target_pelvis_rest_world,
                fps=fps,
                facing=facing,
                frame_indices=frame_indices,
            )
            reports.append(rep)
            log(f"  done: {rep['frames']}f ({rep['duration_s']}s) drift_stripped={rep['drift_stripped']} raw_xy={rep['raw_drift_xy_m']} hips_z=[{rep['hips_z_min']},{rep['hips_z_max']}]")
    if skipped:
        log(f"Skipped {len(skipped)} non-canonical files: {', '.join(skipped)}")

    # Delete all temporary meshes, materials, images, and textures so animations.glb is animation-only.
    for obj in list(bpy.data.objects):
        if obj is not target_arm:
            bpy.data.objects.remove(obj, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me, do_unlink=True)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img, do_unlink=True)
    for tex in list(bpy.data.textures):
        bpy.data.textures.remove(tex, do_unlink=True)

    reset_pose_bones(target_arm)
    bpy.context.view_layer.update()

    export_animation_library_glb(target_arm, output_path)
    summary = inspect_exported_glb(output_path)

    print("ANIM_LIB_REPORT_START")
    print(json.dumps({"clips": reports, "glb": summary}, indent=2))
    print("ANIM_LIB_REPORT_END")


if __name__ == "__main__":
    main()
