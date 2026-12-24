# A .blend's active scene as a GLB that looks like the scene renders, written by Blender's own glTF exporter
# (io_scene_gltf2), for the sample catalog (the blender set: lists/blender-demos.json, lists/preview-objects.json).
# Run it headless on a Mac or Linux box (Cycles bakes on the CPU):
#
#   Blender -b <file.blend> --python-exit-code 1 --python scripts/sample-assets/blender-export-glb.py -- \
#       --out <file.glb> [--report <file.json>] [--world <file.hdr>] [--hair-strands N] [--bake-scale 1|0.5|0.25]
#       [--lighting COMPAT|SPEC]
#       [--steps render,meshes,hair,modifiers,lights,materials] [--no-prepare] [--no-export]
#
# Before the export, in memory (the .blend is never saved), blender_glb_prepare.py turns what the exporter can't write
# into forms it maps (see its header for each step): the viewport at render settings (modifiers on or off as they
# render, every particle and child, hair steps), curves and text as meshes, hair strands as ribbon meshes,
# modifiers applied once per distinct result and shared (the exporter copies the mesh per instance otherwise), area
# lights as spot lights (and emissive planes where Cycles shows them to the camera), emitters the camera doesn't see
# as spot lights, every material as a Principled BSDF with its procedural parts baked by Cycles. --world renders the
# world, which glTF can't hold, to an equirectangular HDR next to the GLB (and <name>-background.hdr when the world
# shows the camera another background than it lights the scene with).
#
# The export:
#   - glTF Binary, textures embedded. PNG and JPEG files keep their bytes (AUTO), unless the exporter packs channels of
#     several images into one (metallic and roughness); any other image (EXR, HDR, TGA, TIFF, generated) is written as
#     an 8-bit PNG by the exporter (the report lists them).
#   - The active scene in its view layer that renders (a file saved showing another layer opens in that one), objects
#     that render only: the camera icon of the object
#     and its collections (use_renderable), and the view layer: the exporter doesn't check it, so objects of collections
#     excluded from the view layer (an asset shelf, the sources of Geometry Nodes instances) are marked hide_render in
#     memory before the export, unless a particle or collection instance uses them (the exporter drops the instances of
#     a source it doesn't export). The report lists them (outside_view_layer).
#   - Geometry Nodes instances (export_gn_mesh) when a Geometry Nodes modifier of the scene makes instances: the
#     exporter's loop for them visits every instance of the scene for every node, so with it on, a scene of thousands
#     of particle instances and no such modifier takes hours for nothing. Particle, collection and vertex/face
#     instances are always exported.
#   - Cameras and punctual lights (KHR_lights_punctual) in the exporter's Unitless mode by default (COMPAT: a point
#     light of P watts is P / 4 pi, a sun its W/m2): the scale three.js and threepipe light with when an emission of
#     strength S shows as S, as in Blender. The Standard mode (SPEC) multiplies lights by 683 lm/W, for viewers that
#     work in photometric units.
#   - The scene as it is at the file's current frame (export_current_frame): by default the exporter moves to frame 0
#     first, where particles emitted at frame 1 don't exist yet and objects stand in other poses.
#   - Animations as the exporter's defaults (actions, sampled); no Draco, no meshopt, no quantization, no gltfpack.
#   - A mesh with UV maps but none active for render gets one in memory (the active, else the first), or the exporter
#     writes texCoord -1 for its textures (KhronosGroup/glTF-Blender-IO#2816); the report lists them (render_uv_map_set).
#     A mesh with no UV map at all gets its textures baked onto a new one (blender_glb_prepare.py).
#   - The scene's active camera is exported like every camera; its name is in the report (glTF has no active camera).
#
# The report (--report, JSON): Blender and exporter versions, the file's version, scenes, the active camera, objects by
# type, lights by type, images (packed, external, missing), libraries, text blocks (where some demo files keep their
# licence), modifiers, the triangles the scene renders, what the preparation did (prepare, prepare_notes), and the
# export's time and size. --no-export: the report of the file as it is, nothing changed.
# Blender writes the exporter's own log to stdout.
import json
import os
import sys
import time

import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = arg('--out')
REPORT = arg('--report')
EXPORT = '--no-export' not in argv
PREPARE = '--no-prepare' not in argv
STEPS = (arg('--steps') or 'render,meshes,modifiers,hair,materials,lights').split(',')
LIGHTING = arg('--lighting', 'COMPAT')
WORLD = arg('--world')
if EXPORT and not OUT:
    raise SystemExit('--out <file.glb> is required (or --no-export)')

# Texture nodes with a glTF form; every other texture node is procedural, computed by the renderer
IMAGE_TEXTURES = {'ShaderNodeTexImage'}
# Shader nodes the exporter maps to glTF materials; other shaders (Glass, Glossy, Diffuse, Subsurface, Toon, Hair,
# Volume, ...) are dropped or approximated by the exporter's fallback
MAPPED_SHADERS = {'ShaderNodeBsdfPrincipled', 'ShaderNodeEmission', 'ShaderNodeBsdfTransparent', 'ShaderNodeMixShader',
                  'ShaderNodeBackground'}


def nodes_of(tree, seen=None):
    """Every node of a node tree and of the groups it uses."""
    seen = seen if seen is not None else set()
    for n in tree.nodes:
        yield n
        if n.bl_idname == 'ShaderNodeGroup' and n.node_tree and n.node_tree.name not in seen:
            seen.add(n.node_tree.name)
            yield from nodes_of(n.node_tree, seen)


def linked_input(node, name):
    s = node.inputs.get(name)
    return bool(s and s.is_linked)


def material_report(mat):
    if not mat.use_nodes or not mat.node_tree:
        return {'nodes': False}
    procedural, shaders, images = set(), set(), set()
    displacement = volume = False
    for n in nodes_of(mat.node_tree):
        if not n.bl_idname.startswith('ShaderNode'):  # group inputs and outputs, reroutes, frames
            continue
        if n.bl_idname.startswith('ShaderNodeTex') and n.bl_idname not in IMAGE_TEXTURES | {'ShaderNodeTexCoord'}:
            procedural.add(n.bl_idname[len('ShaderNodeTex'):])
        elif n.bl_idname != 'ShaderNodeGroup' and any(s.type == 'SHADER' for s in n.outputs):  # a shader node
            if n.bl_idname not in MAPPED_SHADERS:
                shaders.add(n.bl_idname[len('ShaderNode'):])
        elif n.bl_idname == 'ShaderNodeTexImage' and n.image:
            images.add(n.image.name)
        if n.bl_idname == 'ShaderNodeOutputMaterial' and n.is_active_output:
            displacement = linked_input(n, 'Displacement')
            volume = linked_input(n, 'Volume')
    r = {}
    if procedural: r['procedural_textures'] = sorted(procedural)
    if shaders: r['other_shaders'] = sorted(shaders)
    if displacement: r['displacement'] = True
    if volume: r['volume'] = True
    r['images'] = len(images)
    return r


def image_report(img):
    r = {'name': img.name, 'source': img.source, 'packed': bool(img.packed_file), 'format': img.file_format,
         'size': list(img.size), 'float': img.is_float, 'users': img.users}
    if img.library: r['library'] = img.library.filepath
    if img.source in ('FILE', 'SEQUENCE', 'TILED') and not img.packed_file:
        path = bpy.path.abspath(img.filepath, library=img.library)
        r['filepath'] = img.filepath
        r['missing'] = not os.path.exists(path)
    # the exporter keeps PNG and JPEG files as they are (unless it packs channels); anything else becomes an 8-bit PNG
    r['kept_as_is'] = img.file_format in ('PNG', 'JPEG') and not img.is_dirty
    return r


def scene_report(scene):
    view_layer = bpy.context.view_layer
    depsgraph = bpy.context.evaluated_depsgraph_get()
    objects = list(scene.objects)

    def renders(o):  # use_renderable's test
        return not o.hide_render and not all(c.hide_render for c in o.users_collection)

    by_type, renderable = {}, {}
    for o in objects:
        by_type[o.type] = by_type.get(o.type, 0) + 1
        if renders(o):
            renderable[o.type] = renderable.get(o.type, 0) + 1

    lights = {}
    for o in objects:
        if o.type == 'LIGHT' and renders(o):
            lights.setdefault(o.data.type, []).append(o.name)

    particles, modifiers, render_differs = [], {}, []
    for o in objects:
        if not renders(o): continue
        for ps in getattr(o, 'particle_systems', []):
            s = ps.settings
            particles.append({'object': o.name, 'name': ps.name, 'type': s.type, 'render_type': s.render_type,
                              'count': s.count, 'children': s.child_type,
                              # the viewport (what the exporter reads) shows display_percentage % of them, and
                              # (child_percent) children per particle where the render has rendered_child_count
                              'viewport_percent': s.display_percentage,
                              'children_viewport_render': [s.child_percent, s.rendered_child_count] if s.child_type != 'NONE' else None,
                              'instance': (s.instance_object.name if s.render_type == 'OBJECT' and s.instance_object else
                                           s.instance_collection.name if s.render_type == 'COLLECTION' and s.instance_collection else None)})
        for m in o.modifiers:
            modifiers[m.type] = modifiers.get(m.type, 0) + 1
            if m.show_render and not m.show_viewport:
                render_differs.append(f'{o.name}: {m.type} "{m.name}" renders but is off in the viewport (not applied)')
            elif m.type in ('SUBSURF', 'MULTIRES') and m.show_viewport and getattr(m, 'render_levels', None) is not None:
                vl = m.levels
                if m.render_levels != vl:
                    render_differs.append(f'{o.name}: {m.type} viewport level {vl}, render level {m.render_levels}')

    # triangles as the viewport depsgraph evaluates the scene (what the exporter reads), instances included;
    # the objects whose Geometry Nodes modifier makes instances
    triangles, meshes_counted, gn_instancers = 0, {}, set()
    for inst in depsgraph.object_instances:
        # not a particle, collection or vertex/face instance, and the instancer has a Geometry Nodes modifier
        if inst.is_instance and inst.parent and inst.particle_system is None and inst.parent.original.instance_type == 'NONE' \
                and any(m.type == 'NODES' and m.show_viewport for m in inst.parent.original.modifiers):
            gn_instancers.add(inst.parent.original.name)
        ob = inst.object
        if ob.type != 'MESH': continue
        # an instance renders when its instancer does; an object on its own when it does
        if not renders(inst.parent.original if inst.is_instance and inst.parent else ob.original): continue
        key = ob.data.as_pointer()
        if key not in meshes_counted:
            mesh = ob.data
            mesh.calc_loop_triangles()
            meshes_counted[key] = len(mesh.loop_triangles)
        triangles += meshes_counted[key]

    world = scene.world
    world_r = None
    if world:
        world_r = {'name': world.name}
        if world.use_nodes and world.node_tree:
            world_r['nodes'] = sorted({n.bl_idname[len('ShaderNode'):] for n in nodes_of(world.node_tree)
                                       if n.bl_idname.startswith('ShaderNodeTex') or n.bl_idname == 'ShaderNodeBackground'})
        else:
            world_r['color'] = list(world.color)

    mats = {}
    for o in objects:
        if not renders(o): continue
        for slot in getattr(o, 'material_slots', []):
            if slot.material and slot.material.name not in mats:
                mats[slot.material.name] = material_report(slot.material)

    excluded = []

    def walk(lc):
        for c in lc.children:
            if c.exclude: excluded.append(c.name)
            else: walk(c)
    walk(view_layer.layer_collection)

    cam = scene.camera
    return {
        'scene': scene.name, 'render_engine': scene.render.engine,
        'active_camera': cam.name if cam else None,
        'active_camera_type': cam.data.type if cam and cam.type == 'CAMERA' else None,
        'frame_range': [scene.frame_start, scene.frame_end], 'frame_current': scene.frame_current,
        'objects': by_type, 'objects_renderable': renderable,
        'excluded_collections': excluded,
        'lights': {t: len(n) for t, n in lights.items()}, 'light_names': lights,
        'world': world_r,
        'particle_systems': particles,
        'modifiers': modifiers,
        'render_differs': render_differs,
        'triangles_viewport': triangles,
        'gn_instancers': sorted(gn_instancers),
        'materials': mats,
    }


def report():
    import addon_utils
    gltf_version = None
    for m in addon_utils.modules():
        if m.__name__ == 'io_scene_gltf2': gltf_version = '.'.join(map(str, m.bl_info.get('version', ())))
    scene = bpy.context.scene
    imgs = [image_report(i) for i in bpy.data.images if i.users and i.type == 'IMAGE']
    return {
        'blender': bpy.app.version_string,
        'gltf_exporter': gltf_version,
        'file': os.path.basename(bpy.data.filepath),
        'file_version': '.'.join(map(str, bpy.data.version)),
        'scenes': [s.name for s in bpy.data.scenes],
        'libraries': [{'filepath': l.filepath, 'packed': bool(l.packed_file),
                       'missing': not l.packed_file and not os.path.exists(bpy.path.abspath(l.filepath))} for l in bpy.data.libraries],
        'images': imgs,
        'images_missing': [i['name'] for i in imgs if i.get('missing')],
        'images_external': [i['name'] for i in imgs if 'filepath' in i and not i.get('missing')],
        'images_converted_to_png': [i['name'] for i in imgs if not i['kept_as_is']],
        'texts': {t.name: t.as_string()[:4000] for t in bpy.data.texts},
        **scene_report(scene),
    }


def export(out, gn_instances):
    bpy.ops.export_scene.gltf(
        filepath=out,
        check_existing=False,
        export_format='GLB',
        use_active_scene=True,
        use_renderable=True,
        export_apply=True,
        export_gn_mesh=gn_instances,
        export_current_frame=True,
        export_cameras=True,
        export_lights=True,
        export_import_convert_lighting_mode=LIGHTING,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_draco_mesh_compression_enable=False,
        export_meshopt_compression_enable=False,
        export_use_gltfpack=False,
        export_extras=False,
        export_yup=True,
    )


def outside_view_layer():
    """Objects of the scene outside the active view layer (their collection is excluded) that the exporter would export,
    and that no particle, collection or vertex/face instance uses."""
    scene, view_layer = bpy.context.scene, bpy.context.view_layer
    in_layer = {o.name for o in view_layer.objects}
    sources = set()
    for inst in bpy.context.evaluated_depsgraph_get().object_instances:
        if inst.is_instance and inst.parent and (inst.particle_system is not None or inst.parent.original.instance_type != 'NONE'):
            sources.add(inst.object.original.name)
    return [o for o in scene.objects if o.name not in in_layer and o.name not in sources
            and not o.hide_render and not all(c.hide_render for c in o.users_collection)]


def set_render_uv_maps():
    """Meshes with UV maps but none active for render get one, in memory only (the .blend is not saved): the active
    UV map, else the first. Without it the exporter writes texCoord -1, an invalid glTF, for their textures
    (KhronosGroup/glTF-Blender-IO#2816: it reads uv_layers.active_render_index, -1 there, e.g. after a join)."""
    changed = []
    for mesh in bpy.data.meshes:
        if mesh.library or not mesh.uv_layers or mesh.uv_layers.active_render_index >= 0:
            continue
        uv = mesh.uv_layers.active or mesh.uv_layers[0]
        uv.active_render = True
        changed.append(f'{mesh.name}: {uv.name}')
        print(f'blender-export-glb: no render UV map on mesh {mesh.name!r}, using {uv.name!r} (in memory)')
    return changed


def use_render_view_layer(scene):
    """The view layer that renders (a file saved while showing another, like the Barcelona Pavillion's clay layer with
    a material override and rendering off, opens in that one)."""
    if bpy.context.view_layer.use:
        return bpy.context.view_layer.name
    layer = next((v for v in scene.view_layers if v.use), None)
    if layer is None:  # no layer renders (the Cube Diorama, an asset file): the open one
        return bpy.context.view_layer.name
    for w in bpy.context.window_manager.windows:
        if w.scene == scene:
            w.view_layer = layer
    return bpy.context.view_layer.name


VIEW_LAYER = use_render_view_layer(bpy.context.scene)
r = report()
r['view_layer'] = VIEW_LAYER
if EXPORT:
    r['render_uv_map_set'] = set_render_uv_maps()
    hidden = outside_view_layer()
    for o in hidden:
        o.hide_render = True  # in memory only: the .blend is not saved
    r['outside_view_layer'] = [o.name for o in hidden]
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import blender_glb_prepare as prep
    if WORLD:  # the world, which glTF can't hold, as an HDR next to the GLB
        r['world_hdr'] = prep.world_hdrs(bpy.context.scene, WORLD)
    if PREPARE:  # the scene as it renders, in forms the exporter maps (blender_glb_prepare.py)
        t = time.time()
        r['prepare'] = prep.prepare(bpy.context.scene, keep=set(r['gn_instancers']), steps=STEPS,
                                    hair_strands=int(arg('--hair-strands')) if arg('--hair-strands') else None,
                                    bake_scale=float(arg('--bake-scale', '1')))
        r['prepare_notes'] = prep.NOTES
        r['prepare_seconds'] = round(time.time() - t, 1)
    t = time.time()
    export(OUT, bool(r['gn_instancers']))
    r['export_seconds'] = round(time.time() - t, 1)
    r['glb_size'] = os.path.getsize(OUT)
if REPORT:
    with open(REPORT, 'w') as f:
        json.dump(r, f, indent=1)
print('blender-export-glb:', json.dumps({k: r.get(k) for k in ('file', 'scene', 'active_camera', 'lights', 'triangles_viewport', 'glb_size', 'export_seconds')}))
