"""Converts one Microsoft Rocketbox animation FBX to a raw glTF clip on a reference avatar's rig, in Blender without its window.

    Blender -b --factory-startup --python-exit-code 1 -P scripts/sample-assets/rocketbox/convert-clip.py -- \
        --input  <upstream>/Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx \
        --rig    <upstream>/Assets/Avatars/Adults/Female_Adult_01/Export/Female_Adult_01.fbx \
        --name   f_walk_neutral_01 --output <work>/clips/raw/f_walk_neutral_01.glb --report <work>/clips/raw/f_walk_neutral_01.json

Ported from ch-bas/rocketbox-threejs pipeline/convert-anim.py (MIT, https://github.com/ch-bas/rocketbox-threejs; its
docs/phase3.md has the reasoning). The animation FBX is not read with three's FBXLoader, which loses rotation tracks
with missing axes (three.js r168).

1. The reference avatar's FBX (Female_Adult_01 for the f_ clips, Male_Adult_01 for the m_ clips) is imported without
   animation, its meshes deleted, and the armature's import transform (0.01 scale, -90 degree turn, pelvis height)
   applied: `Bip01` is an identity node in metres, as convert-model.py leaves the avatars.
2. The animation FBX is imported as a second armature. Its `Bip01` armature object carries the Biped's centre of mass
   (location and heading, in centimetres under the 0.01 scale); the bones carry the rest.
3. Every bone of the reference rig copies the world rotation of the bone of the same name, and `Bip01 Pelvis` its world
   location too. World to world, each bone's local rotation is the animation's whatever the two rest poses, and the
   pelvis position comes out in metres in the avatar's frame.
4. The constraints are baked to one key per frame at 30 fps and the rig with this one action is exported (sampled).
   rocketbox.mjs keeps the tracks the catalog's clip file needs.
"""

import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Matrix

FPS = 30


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="convert-clip.py")
    p.add_argument("--input", required=True, help="the animation FBX")
    p.add_argument("--rig", required=True, help="the reference avatar's FBX, whose rig receives the clip")
    p.add_argument("--name", required=True, help="the clip's name in the glTF")
    p.add_argument("--output", required=True, help="GLB to write")
    p.add_argument("--report", required=True, help="JSON with facts about the clip")
    return p.parse_args(argv)


def log(*a):
    print("[convert-clip]", *a, flush=True)


def import_fbx(path, anim):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, use_anim=anim, automatic_bone_orientation=False,
                             ignore_leaf_bones=False, use_image_search=False)
    return [o for o in bpy.data.objects if o not in before]


def reference_rig(path):
    """The avatar's armature as convert-model.py leaves it: identity root, metres."""
    objs = import_fbx(path, anim=False)
    arms = [o for o in objs if o.type == "ARMATURE"]
    if len(arms) != 1:
        raise SystemExit(f"expected one armature in {path}, got {len(arms)}")
    arm = arms[0]
    for o in objs:
        if o is not arm:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    arm.animation_data_clear()
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    arm.name = arm.data.name = "Bip01"
    return arm


def animation_rig(path):
    objs = import_fbx(path, anim=True)
    arms = [o for o in objs if o.type == "ARMATURE"]
    if len(arms) != 1:
        raise SystemExit(f"expected one armature in {path}, got {len(arms)}")
    src = arms[0]
    src.name = "Source"
    action = src.animation_data.action if src.animation_data else None
    if action is None:
        raise SystemExit(f"no action on the armature of {path}")
    lo, hi = (int(round(v)) for v in action.frame_range)
    return src, objs, lo, hi, len(src.data.bones)


def constrain(dst, src):
    """dst's bones follow src's bones of the same name in world space; → the bones src lacks."""
    missing = []
    for pb in dst.pose.bones:
        if pb.name not in src.pose.bones:
            missing.append(pb.name)
            continue
        c = pb.constraints.new("COPY_ROTATION")
        c.target, c.subtarget = src, pb.name
        c.target_space = c.owner_space = "WORLD"
        c.mix_mode = "REPLACE"
        if pb.parent is None:  # Bip01 Pelvis: the travel
            c = pb.constraints.new("COPY_LOCATION")
            c.target, c.subtarget = src, pb.name
            c.target_space = c.owner_space = "WORLD"
    return missing


def bake(dst, lo, hi):
    bpy.ops.object.select_all(action="DESELECT")
    dst.select_set(True)
    bpy.context.view_layer.objects.active = dst
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.nla.bake(frame_start=lo, frame_end=hi, step=1, only_selected=True, visual_keying=True,
                     clear_constraints=True, use_current_action=False, clean_curves=False,
                     bake_types={"POSE"}, channel_types={"LOCATION", "ROTATION"})
    bpy.ops.object.mode_set(mode="OBJECT")
    return dst.animation_data.action


def paths(dst, lo, hi):
    """World positions of the pelvis and of the lowest foot joint per frame, and the pelvis' world rotation at both ends."""
    sc = bpy.context.scene
    pelvis, feet, ends = [], [], []
    feet_bones = [n for n in ("Bip01 L Toe0", "Bip01 R Toe0", "Bip01 L Foot", "Bip01 R Foot") if n in dst.pose.bones]
    for f in range(lo, hi + 1):
        sc.frame_set(f)
        m = dst.matrix_world @ dst.pose.bones["Bip01 Pelvis"].matrix
        pelvis.append(tuple(m.translation))
        feet.append(min((dst.matrix_world @ dst.pose.bones[n].head).z for n in feet_bones))
        if f in (lo, hi):
            ends.append(m.to_3x3())
    return pelvis, feet, ends


def turn_degrees(start, end):
    """The turn about the up axis (Blender Z) from one rotation to another: the yaw of end @ start^-1. A clip that turns
    90 degrees ends with the pelvis turned by it; a walk cycle ends where it began."""
    r = end @ start.transposed()
    return math.degrees(math.atan2(r[1][0] - r[0][1], r[0][0] + r[1][1]))


def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    have = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    opts = dict(
        filepath=path, export_format="GLB", export_yup=True, export_skins=True,
        export_def_bones=False, export_leaf_bone=False,
        export_rest_position_armature=True, export_reset_pose_bones=True,
        export_animations=True, export_animation_mode="ACTIONS", export_frame_range=True, export_frame_step=1,
        export_force_sampling=True, export_optimize_animation_size=False, export_anim_slide_to_zero=True,
        export_anim_single_armature=True, export_morph=False, export_materials="NONE",
        export_cameras=False, export_lights=False, export_extras=False,
    )
    bpy.ops.export_scene.gltf(**{k: v for k, v in opts.items() if k in have})


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = FPS, 1.0

    dst = reference_rig(os.path.abspath(args.rig))
    rest_pelvis = (dst.matrix_world @ dst.data.bones["Bip01 Pelvis"].head_local).z
    src, src_objs, lo, hi, src_bones = animation_rig(os.path.abspath(args.input))
    sc.frame_start, sc.frame_end = lo, hi
    missing = constrain(dst, src)
    if missing:
        log(f"warning: {len(missing)} bones not in the animation: {missing[:6]}")
    action = bake(dst, lo, hi)
    action.name = args.name
    for o in src_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a is not action:
            bpy.data.actions.remove(a)

    pelvis, feet, ends = paths(dst, lo, hi)
    export(args.output)
    log(f"wrote {args.output}: frames {lo}-{hi}")

    # Blender -Y is glTF +Z (forward); Blender X is glTF X; Blender Z is glTF Y
    to_gltf = lambda p: [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]
    start, end = pelvis[0], pelvis[-1]
    report = {
        "source": os.path.basename(args.input),
        "rig": os.path.basename(args.rig),
        "name": args.name,
        "sourceBones": src_bones,
        "frames": hi - lo + 1,
        "fps": FPS,
        "duration": round((hi - lo) / FPS, 4),
        "restPelvisHeight": round(rest_pelvis, 4),
        "pelvisStart": to_gltf(start),
        "pelvisEnd": to_gltf(end),
        "pelvisMinHeight": round(min(p[2] for p in pelvis), 4),
        "pelvisMaxHeight": round(max(p[2] for p in pelvis), 4),
        "travel": round(math.hypot(end[0] - start[0], end[1] - start[1]), 4),
        "turnDeg": round(turn_degrees(ends[0], ends[-1]), 2),
        "lowestFoot": round(min(feet), 4),
        "highestLowFoot": round(max(feet), 4),
        "missingBones": missing,
    }
    with open(args.report, "w") as f:
        json.dump(report, f, indent=2)


main()
