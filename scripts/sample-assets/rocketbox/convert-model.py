"""Converts one Microsoft Rocketbox avatar or animal from FBX to a raw GLB, in Blender without its window.

    Blender -b --factory-startup --python-exit-code 1 -P scripts/sample-assets/rocketbox/convert-model.py -- \
        --input  <upstream>/Assets/Avatars/Adults/Female_Adult_01/Export \
        --name   Female_Adult_01 --kind avatar \
        --output <work>/raw/Female_Adult_01.glb --report <work>/raw/Female_Adult_01.json

Ported from ch-bas/rocketbox-threejs pipeline/convert.py (MIT, https://github.com/ch-bas/rocketbox-threejs), which
solved the avatars; its docs/wiki/How-the-conversion-works.md explains every step. Added here: the animals (`--kind
animal`: its `_bump` map is checked to be a normal map) and the rig measures the catalog's
clips need (hip height, leg length).

What it does to the 3ds Max export:

* materials are rebuilt from the textures on disk (the FBX points at `D:/temp/...` paths; the file names it gives are
  looked up in `Textures/`, then `<material>_<map>[_<variant>].tga`): colour, normal map, and the specular map turned
  into a roughness map (`clamp(0.85 - 1.1 * specular, 0.3, 0.9)`, ch-bas' heuristic); the base colour factor is white,
  so the texture is not multiplied by the diffuse colour Max stored;
* the hair and eyelash material (`*_opacity`) and any material whose colour map is an `*_opacity_color` map (glasses)
  take their alpha from it and are double-sided (hair is fully rough); body and head are opaque with alpha 1;
* an animal's `*_bump` map (in the FBX's NormalMap slot) is a tangent-space normal map, used as one (checked: a grey
  height map stops the conversion);
* the armature object's 0.01 scale and -90 degree turn and the mesh's parent offset are applied, so the root is an
  identity node in metres, the model stands on the origin and faces +Z in glTF. The rest pose is the bind pose (the 3ds
  Max Biped pose); the take in the file and the footsteps helper are dropped;
* loose vertices are removed; skin weights are limited to 4 per vertex and normalised; the unused vertex colour layers
  are removed;
* an avatar's shape keys (the facial FBX: 175 face shapes) are exported as morph targets with normals. The catalog
  build (rocketbox.mjs) keeps the sets each file needs.
"""

import argparse
import json
import math
import os
import re
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, kdtree


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="convert-model.py")
    p.add_argument("--input", required=True, help="the model's Export folder")
    p.add_argument("--name", required=True, help="the upstream name, e.g. Female_Adult_01")
    p.add_argument("--kind", choices=("avatar", "animal"), required=True)
    p.add_argument("--output", required=True, help="GLB to write")
    p.add_argument("--report", required=True, help="JSON with what was found and done")
    return p.parse_args(argv)


def log(*a):
    print("[convert-model]", *a, flush=True)


# ------------------------------------------------------------------ import

def import_fbx(folder, name, kind):
    """An avatar's facial FBX (the same mesh as the plain one, plus the face shapes), else the plain FBX."""
    facial = os.path.join(folder, f"{name}_facial.fbx")
    plain = os.path.join(folder, f"{name}.fbx")
    src = facial if kind == "avatar" and os.path.exists(facial) else plain
    if not os.path.exists(src):
        raise SystemExit(f"no FBX for {name} in {folder}")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # The Biped's own bone axes (no automatic orientation): the skeleton then matches the Rocketbox animation files
    # bone for bone.
    bpy.ops.import_scene.fbx(filepath=src, use_anim=False, automatic_bone_orientation=False,
                             ignore_leaf_bones=False, use_image_search=False)
    return src


def describe(arm, meshes, src):
    info = {"source": os.path.basename(src), "objects": [], "meshes": [], "materials": []}
    for o in bpy.data.objects:
        info["objects"].append({"name": o.name, "type": o.type})
    for o in meshes:
        m = o.data
        info["meshes"].append({
            "name": o.name,
            "vertices": len(m.vertices),
            "triangles": sum(len(p.vertices) - 2 for p in m.polygons),
            "materials": [s.material.name for s in o.material_slots if s.material],
            "uvLayers": [u.name for u in m.uv_layers],
            "shapeKeys": [k.name for k in m.shape_keys.key_blocks[1:]] if m.shape_keys else [],
        })
    for mat in bpy.data.materials:
        info["materials"].append({"name": mat.name, "textures": referenced_textures(mat)})
    info["bones"] = [b.name for b in arm.data.bones]
    return info


# ------------------------------------------------------------------ rig

def rest_vertices(o):
    deps = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(deps)
    me = ev.to_mesh()
    mw = np.array(o.matrix_world)
    co = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get("co", co)
    ev.to_mesh_clear()
    co = co.reshape(-1, 3)
    return co @ mw[:3, :3].T + mw[:3, 3]


def clean_rig(arm, meshes):
    """Applies the object transforms so the armature root is identity, in metres; the rest pose is the bind pose."""
    for o in list(bpy.data.objects):
        o.animation_data_clear()
        if o.type == "EMPTY":  # the "Bip01 Footsteps" helper
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)

    before = {o.name: rest_vertices(o) for o in meshes}
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.ops.object.select_all(action="DESELECT")
    for o in [arm, *meshes]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in meshes:
        o.parent = arm
        o.matrix_parent_inverse = Matrix.Identity(4)
        mods = [m for m in o.modifiers if m.type == "ARMATURE"] or [o.modifiers.new("Armature", "ARMATURE")]
        mods[0].object = arm
    worst = max(float(np.abs(rest_vertices(o) - before[o.name]).max()) for o in meshes)
    log(f"rest pose check: deformed vertices moved at most {worst:.2e} m")
    return worst


def rig_facts(arm, meshes, kind):
    """Numbers to compare rest poses: what the clips' skeleton choice and the root scaling read."""
    b = arm.data.bones

    def head(n):
        return arm.matrix_world @ b[n].head_local

    pts = np.concatenate([rest_vertices(o) for o in meshes])
    facts = {
        "bones": len(b),
        "height": round(float(pts[:, 2].max()), 4),
        "minZ": round(float(pts[:, 2].min()), 4),
        # Blender -Y is glTF +Z: the extent towards the front, and back
        "frontY": round(float(-pts[:, 1].max()), 4),
        "backY": round(float(-pts[:, 1].min()), 4),
        "widthX": round(float(pts[:, 0].max() - pts[:, 0].min()), 4),
    }
    # an avatar's bones are `Bip01 <part>`, an animal's `<species> <part>` (`beagle Pelvis`)
    named = lambda part: next((x.name for x in b if x.name.endswith(f" {part}")), None)
    facts["pelvisHeight"] = round(head(named("Pelvis")).z, 4)
    if kind == "avatar":
        ua, fa = head("Bip01 L UpperArm"), head("Bip01 L Forearm")
        facts["upperArmBelowHorizontalDeg"] = round(math.degrees(math.atan2(ua.z - fa.z, math.hypot(fa.x - ua.x, fa.y - ua.y))), 1)
        # what ch-bas' clipSkeletonFor and the pelvis scaling read: the pelvis to the left ankle (leg length), and the
        # pelvis above the left toe (hip height)
        p, foot, toe = head("Bip01 Pelvis"), head("Bip01 L Foot"), head("Bip01 L Toe0")
        facts["legLength"] = round((p - foot).length, 4)
        facts["hipHeight"] = round(p.z - toe.z, 4)
        # the facing, from the nose; three rigs have no nose bone (Female_Adult_16, Police_Female_01, Police_Male_02)
        front, back, facing = (head("Bip01 MNose"), head("Bip01 Neck"), "nose") if "Bip01 MNose" in b else \
            (head("Bip01 L Toe0"), head("Bip01 L Foot"), "toe")
    else:
        # an animal faces along its head: from the pelvis to the head
        front, back, facing = head(named("Head")), head(named("Pelvis")), "head"
    facts["facingFrom"] = facing
    # Blender -Y is glTF +Z: a negative value means it faces +Z
    facts["forwardBlenderY"] = round(front.y - back.y, 4)
    return facts


def fix_unweighted(meshes):
    """Loose vertices (outside any face, 2 to 5 on a few avatars) are deleted: the glTF exporter would give them a
    `neutral_bone`. An unweighted vertex on a face takes the weights of its nearest weighted neighbour."""
    removed = copied = 0
    for o in meshes:
        m = o.data
        bm = bmesh.new()
        bm.from_mesh(m)  # keeps the shape keys
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")
            bm.to_mesh(m)
            removed += len(loose)
        bm.free()
        weighted = [v for v in m.vertices if any(g.weight > 0 for g in v.groups)]
        bare = [v for v in m.vertices if not any(g.weight > 0 for g in v.groups)]
        if bare and weighted:
            tree = kdtree.KDTree(len(weighted))
            for i, v in enumerate(weighted):
                tree.insert(v.co, i)
            tree.balance()
            for v in bare:
                _, i, _ = tree.find(v.co)
                for g in weighted[i].groups:
                    o.vertex_groups[g.group].add([v.index], g.weight, "REPLACE")
            copied += len(bare)
    if removed or copied:
        log(f"removed {removed} loose vertices, copied weights to {copied} unweighted vertices")
    return {"looseVerticesRemoved": removed, "unweightedVerticesFixed": copied}


def limit_weights(meshes):
    worst = 0
    for o in meshes:
        m = o.data
        while m.color_attributes:  # Max exports unused vertex colour layers; no material reads them
            m.color_attributes.remove(m.color_attributes[0])
        worst = max([worst, *[len(v.groups) for v in m.vertices]])
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    return worst


# ------------------------------------------------------------------ textures

def read_pixels(path):
    """RGBA floats (h, w, 4) of an image file, bottom row first as Blender keeps them, and the image (to remove)."""
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)


def new_image(name, rgba, tmpdir, colorspace="Non-Color"):
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.ascontiguousarray(rgba, dtype=np.float32).ravel())
    img.filepath_raw = os.path.join(tmpdir, f"{name}.png")
    img.file_format = "PNG"
    img.save()
    return img


def roughness_from_specular(spec_path, name, tmpdir):
    """The specular map holds specular reflectance (mean ~0.04, like F0): matte where it is dark, glossier where it is
    bright (lips, eyes, nails). Roughness in G of a metallicRoughness texture (B, metalness, is 0)."""
    spec = read_pixels(spec_path)[:, :, 0]
    rgba = np.zeros(spec.shape + (4,), dtype=np.float32)
    rgba[:, :, 0] = 1.0
    rgba[:, :, 1] = np.clip(0.85 - spec * 1.1, 0.3, 0.9)
    rgba[:, :, 3] = 1.0
    return new_image(f"{name}_roughness", rgba, tmpdir)


def is_normal_map(rgba):
    """A tangent-space normal map is bluish (B near 1, R and G around 0.5) and its channels differ; a height map is grey."""
    r, g, b = rgba[:, :, 0].mean(), rgba[:, :, 1].mean(), rgba[:, :, 2].mean()
    spread = float(np.abs(rgba[:, :, 0] - rgba[:, :, 2]).mean())
    return bool(b > 0.75 and abs(r - 0.5) < 0.15 and abs(g - 0.5) < 0.15 and spread > 0.1), {
        "meanRGB": [round(float(v), 3) for v in (r, g, b)], "channelSpread": round(spread, 3)}


MAP_KINDS = ("color", "normal", "specular")
WRINKLE = re.compile(r"wrinkle|- wr", re.I)


def map_kind(fname):
    """color, normal or specular from a texture file name (an animal's bump map is its normal map); None for wrinkle maps."""
    stem = os.path.splitext(fname)[0].lower()
    if WRINKLE.search(stem):
        return None
    for kind, words in (("normal", ("_normal", "_bump")), ("specular", ("_specular",)), ("color", ("_color",))):
        if any(w in stem for w in words):
            return kind
    return None


def referenced_textures(mat):
    """The texture file names the FBX material points at (its paths are the author's disk)."""
    names = []
    if mat.node_tree:
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                names.append(n.image.filepath.replace("\\", "/").split("/")[-1])
    return names


def find_textures(mat, texdir):
    """Each of colour, normal and specular to a file in Textures/: first the files the FBX names, then
    <material>_<map>.tga, then <material>_<map>_<variant>.tga (Military *_color_acu, Medical *_color_blue, Chef *_color_a)
    and <material>_opacity_color.tga (glasses). Wrinkle normal maps are never used. Names are compared without case."""
    on_disk = {f.lower(): f for f in os.listdir(texdir)} if os.path.isdir(texdir) else {}
    found = {}
    for ref in referenced_textures(mat):
        kind = map_kind(ref)
        if kind and kind not in found and ref.lower() in on_disk:
            found[kind] = on_disk[ref.lower()]
    base = mat.name.lower()
    for kind in MAP_KINDS:
        if kind in found:
            continue
        exact = f"{base}_{kind}.tga"
        if exact in on_disk:
            found[kind] = on_disk[exact]
            continue
        pattern = re.compile(rf"^{re.escape(base)}_(opacity_)?{kind}(_[\w ]+)?\.tga$")
        matches = sorted(f for f in on_disk if pattern.match(f) and not WRINKLE.search(f))
        if matches:
            found[kind] = on_disk[matches[0]]
    return found


def rebuild_material(mat, texdir, tmpdir):
    """<id>_body / <id>_head (and helmets, tools, an animal's one material): opaque; <id>_opacity (hair, lashes) and a
    material whose colour map is an *_opacity_color map (glasses): colour plus alpha, blended, double-sided."""
    base = mat.name
    refs = sorted(set(referenced_textures(mat)))  # before the nodes are cleared
    files = find_textures(mat, texdir)
    transparent = base.lower().endswith("_opacity") or "opacity" in files.get("color", "").lower()
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)  # never tint the texture
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Alpha"].default_value = 1.0
    bsdf.inputs["Specular IOR Level"].default_value = 0.5  # glTF's default F0 of 0.04
    bsdf.inputs["Emission Strength"].default_value = 0.0
    used, notes = {}, {}

    def image_node(img, kind, fname):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        used[kind] = fname
        return node

    if files.get("color"):
        img = bpy.data.images.load(os.path.join(texdir, files["color"]), check_existing=True)
        img.colorspace_settings.name = "sRGB"
        img.name = os.path.splitext(files["color"])[0]  # the glTF image name
        color = image_node(img, "color", files["color"])
        nt.links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
        if transparent:
            nt.links.new(color.outputs["Alpha"], bsdf.inputs["Alpha"])
    if transparent:
        mat.use_backface_culling = False
        mat.surface_render_method = "BLENDED"
    else:
        mat.use_backface_culling = True
        mat.surface_render_method = "DITHERED"

    if files.get("normal"):
        path = os.path.join(texdir, files["normal"])
        if "_bump" in files["normal"].lower():
            # the animals' maps are named bump but are tangent-space normal maps (checked on all 25: mean RGB about
            # 0.5, 0.5, 1.0); a grey height map would need converting, so it stops the conversion instead
            normal_map, stats = is_normal_map(read_pixels(path))
            notes["bump"] = {"file": files["normal"], "isNormalMap": normal_map, **stats}
            if not normal_map:
                raise SystemExit(f"{files['normal']} is not a normal map ({stats}): a height map needs converting first")
        img = bpy.data.images.load(path, check_existing=True)
        img.name = os.path.splitext(files["normal"])[0]
        img.colorspace_settings.name = "Non-Color"
        normal = image_node(img, "normal", files["normal"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(normal.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if files.get("specular"):
        node = image_node(roughness_from_specular(os.path.join(texdir, files["specular"]), base, tmpdir), "specular",
                          f"{files['specular']} -> roughness")
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(node.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    else:
        # hair cards (no specular map) are fully rough, so they do not shine like glass
        bsdf.inputs["Roughness"].default_value = 1.0 if transparent else 0.7

    # hair cards carry colour and alpha only; anything else should have all three maps
    expected = ("color",) if transparent and base.lower().endswith("_opacity") else MAP_KINDS
    missing = [k for k in expected if k not in files]
    for k in missing:
        log(f"warning: material {base} has no {k} texture")
    return {"transparent": transparent, "used": used, "missing": missing, "fbxReferences": refs, **notes}


# ------------------------------------------------------------------ export

def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    have = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    opts = dict(
        filepath=path, export_format="GLB", export_yup=True,
        export_apply=False,  # the armature modifier stays: it becomes the skin
        export_skins=True, export_influence_nb=4, export_all_influences=False,
        export_def_bones=False, export_leaf_bone=False,
        export_rest_position_armature=True, export_reset_pose_bones=True,
        export_morph=True, export_morph_normal=True, export_morph_tangent=False, export_morph_animation=False,
        export_animations=False, export_tangents=False,
        export_materials="EXPORT", export_image_format="AUTO",
        export_cameras=False, export_lights=False, export_extras=False,
    )
    bpy.ops.export_scene.gltf(**{k: v for k, v in opts.items() if k in have})


def main():
    args = parse_args()
    folder = os.path.abspath(args.input)
    texdir = os.path.join(os.path.dirname(folder), "Textures")
    tmpdir = os.path.join(os.path.dirname(os.path.abspath(args.output)), f"{args.name}.tex")
    os.makedirs(tmpdir, exist_ok=True)

    src = import_fbx(folder, args.name, args.kind)
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if len(arms) != 1 or not meshes:
        raise SystemExit(f"expected one armature and some meshes, got {len(arms)} and {len(meshes)}")
    arm = arms[0]
    report = describe(arm, meshes, src)
    report["kind"] = args.kind
    report["importedArmatureTransform"] = {
        "location": [round(v, 4) for v in arm.location],
        "rotationDeg": [round(math.degrees(v), 2) for v in arm.rotation_euler],
        "scale": [round(v, 4) for v in arm.scale],
    }
    report["restPoseMaxError"] = clean_rig(arm, meshes)
    report["rig"] = rig_facts(arm, meshes, args.kind)
    report["skinFixes"] = fix_unweighted(meshes)
    report["maxInfluencesBefore"] = limit_weights(meshes)
    # the materials faces use (a horse with a saddle has an empty third slot in Max, which the glTF leaves out)
    used = {o.material_slots[i].material for o in meshes for i in {p.material_index for p in o.data.polygons}
            if i < len(o.material_slots) and o.material_slots[i].material}
    mats = sorted(used, key=lambda m: m.name)
    report["materialTextures"] = {mat.name: rebuild_material(mat, texdir, tmpdir) for mat in mats}
    # a material without a colour map would render white: rocketbox.mjs fails the model
    report["missingColor"] = [n for n, m in report["materialTextures"].items() if "color" in m["missing"]]
    report["missingMaps"] = {n: m["missing"] for n, m in report["materialTextures"].items() if m["missing"]}
    export(args.output)
    log(f"wrote {args.output}")
    with open(args.report, "w") as f:
        json.dump(report, f, indent=2)


main()
