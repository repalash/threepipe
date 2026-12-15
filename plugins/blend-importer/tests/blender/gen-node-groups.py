"""
Materials whose surface comes out of a node group, and what Blender's glTF exporter makes of each: writes
tmp/blend-fixtures/node-groups-5.3.blend and node-groups-5.3.json beside this file (the exporter's material per
material name). Checked by tests/node-groups.test.ts.

    python tests/blender/gen-node-groups.py   (with the `bpy` module, Blender 5.3)

- GroupTex: an image -> Brightness/Contrast -> the group's Color input; inside, Color -> Reroute -> Mix (A) ->
  Principled Base Color, the group's Roughness input (unlinked outside, 0.75) -> Principled Roughness, and the
  Principled added to a Translucent BSDF into the Group Output. (The shader ball's "Basic Material_New" in small.)
- GroupPlain: the same group, no image: Color red, Roughness 0.3 on the Group node.
- GroupNested: a group whose Group Output is fed by another group (the first one), the image through both.
- GroupPassthrough: a group whose Roughness input goes straight to its Roughness output, and an unlinked Metallic
  output (default 0.4), both into a Principled BSDF outside the group; the Group node's Roughness is 0.2.
- GroupColorToFloat: a group whose Color input (unlinked, (0.2, 0.5, 0.8)) feeds a Principled BSDF's Roughness
  inside: Blender converts the colour to a float.
- GroupStray: as GroupTex, with a Principled BSDF (green) in the material that feeds nothing: the shader is the one
  reaching the output through the group, not the first Principled in the tree.
"""
import bpy, json, os

bpy.ops.wm.read_factory_settings(use_empty=True)
here = os.path.dirname(os.path.abspath(__file__))
fixtures = os.path.normpath(os.path.join(here, '..', '..', '..', '..', 'tmp', 'blend-fixtures'))
os.makedirs(fixtures, exist_ok=True)
blend_path = os.path.join(fixtures, 'node-groups-5.3.blend')

# a small external image next to the .blend, //tex/check.png
tex_dir = os.path.join(fixtures, 'tex'); os.makedirs(tex_dir, exist_ok=True)
img = bpy.data.images.new('check.png', 4, 4)
img.pixels = [((i // 4 + i % 4) % 2) * 1.0 if c < 3 else 1.0 for i in range(16) for c in range(4)]
img.filepath_raw = os.path.join(tex_dir, 'check.png'); img.file_format = 'PNG'; img.save()

# the group: Color, Roughness in; Shader out
g = bpy.data.node_groups.new('BasicMaterial', 'ShaderNodeTree')
g.interface.new_socket('Color', in_out='INPUT', socket_type='NodeSocketColor')
rs = g.interface.new_socket('Roughness', in_out='INPUT', socket_type='NodeSocketFloat'); rs.default_value = 0.5
g.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
gi = g.nodes.new('NodeGroupInput'); go = g.nodes.new('NodeGroupOutput')
rr = g.nodes.new('NodeReroute')
mix = g.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.inputs['Factor'].default_value = 0.0
p = g.nodes.new('ShaderNodeBsdfPrincipled'); tl = g.nodes.new('ShaderNodeBsdfTranslucent'); add = g.nodes.new('ShaderNodeAddShader')
g.links.new(gi.outputs['Color'], rr.inputs[0]); g.links.new(rr.outputs[0], mix.inputs[6])  # Mix A (RGBA)
g.links.new(mix.outputs[2], p.inputs['Base Color']); g.links.new(gi.outputs['Roughness'], p.inputs['Roughness'])
g.links.new(p.outputs['BSDF'], add.inputs[0]); g.links.new(tl.outputs['BSDF'], add.inputs[1]); g.links.new(add.outputs[0], go.inputs['Shader'])

# a group that only relays the first one
outer = bpy.data.node_groups.new('Wrapper', 'ShaderNodeTree')
outer.interface.new_socket('Color', in_out='INPUT', socket_type='NodeSocketColor')
outer.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
ogi = outer.nodes.new('NodeGroupInput'); ogo = outer.nodes.new('NodeGroupOutput')
inner = outer.nodes.new('ShaderNodeGroup'); inner.node_tree = g; inner.inputs['Roughness'].default_value = 0.6
outer.links.new(ogi.outputs['Color'], inner.inputs['Color']); outer.links.new(inner.outputs['Shader'], ogo.inputs['Shader'])


# a group that passes a value straight through, and has an output linked to nothing inside
passg = bpy.data.node_groups.new('PassThrough', 'ShaderNodeTree')
passg.interface.new_socket('Roughness', in_out='INPUT', socket_type='NodeSocketFloat')
passg.interface.new_socket('Roughness', in_out='OUTPUT', socket_type='NodeSocketFloat')
mo = passg.interface.new_socket('Metallic', in_out='OUTPUT', socket_type='NodeSocketFloat'); mo.default_value = 0.4
pgi = passg.nodes.new('NodeGroupInput'); pgo = passg.nodes.new('NodeGroupOutput')
passg.links.new(pgi.outputs[0], pgo.inputs[0])
pgo.inputs[1].default_value = 0.4


# a colour input feeding a float socket inside
c2f = bpy.data.node_groups.new('ColorToFloat', 'ShaderNodeTree')
c2f.interface.new_socket('Color', in_out='INPUT', socket_type='NodeSocketColor')
c2f.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
cgi = c2f.nodes.new('NodeGroupInput'); cgo = c2f.nodes.new('NodeGroupOutput'); cp = c2f.nodes.new('ShaderNodeBsdfPrincipled')
c2f.links.new(cgi.outputs['Color'], cp.inputs['Roughness']); c2f.links.new(cp.outputs['BSDF'], cgo.inputs['Shader'])


def color_to_float_material():
    m = bpy.data.materials.new('GroupColorToFloat'); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = c2f; gn.inputs['Color'].default_value = (0.2, 0.5, 0.8, 1)
    nt.links.new(gn.outputs['Shader'], nt.nodes['Material Output'].inputs['Surface'])
    bpy.ops.mesh.primitive_plane_add(location=(len(bpy.data.materials) * 3, 0, 0))
    ob = bpy.context.object; ob.name = 'GroupColorToFloat'; ob.data.materials.append(m)


def passthrough_material():
    m = bpy.data.materials.new('GroupPassthrough'); m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']; p.inputs['Roughness'].default_value = 0.9; p.inputs['Metallic'].default_value = 0.0
    gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = passg; gn.inputs[0].default_value = 0.2
    nt.links.new(gn.outputs[0], p.inputs['Roughness']); nt.links.new(gn.outputs[1], p.inputs['Metallic'])
    bpy.ops.mesh.primitive_plane_add(location=(len(bpy.data.materials) * 3, 0, 0))
    ob = bpy.context.object; ob.name = 'GroupPassthrough'; ob.data.materials.append(m)


def material(name, group, color=None, rough=None, image=False, stray=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
    if stray:
        sp = nt.nodes.new('ShaderNodeBsdfPrincipled'); sp.inputs['Base Color'].default_value = (0, 1, 0, 1); sp.inputs['Roughness'].default_value = 0.1
    gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = group
    if color: gn.inputs['Color'].default_value = color
    if rough is not None: gn.inputs['Roughness'].default_value = rough
    if image:
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load('//tex/check.png' if bpy.data.filepath else os.path.join(tex_dir, 'check.png'))
        bc = nt.nodes.new('ShaderNodeBrightContrast')
        nt.links.new(tex.outputs['Color'], bc.inputs['Color']); nt.links.new(bc.outputs['Color'], gn.inputs['Color'])
    nt.links.new(gn.outputs['Shader'], out.inputs['Surface'])
    bpy.ops.mesh.primitive_plane_add(location=(len(bpy.data.materials) * 3, 0, 0))
    ob = bpy.context.object; ob.name = name; ob.data.materials.append(m)
    return m


bpy.ops.wm.save_as_mainfile(filepath=blend_path)  # so the image path is relative (//tex/check.png)
material('GroupTex', g, rough=0.75, image=True)
material('GroupPlain', g, color=(0.8, 0.05, 0.05, 1), rough=0.3)
material('GroupNested', outer, image=True)
material('GroupStray', g, rough=0.75, image=True, stray=True)
passthrough_material()
color_to_float_material()
for im in bpy.data.images:
    if im.filepath and not im.filepath.startswith('//'): im.filepath = bpy.path.relpath(im.filepath)
bpy.ops.wm.save_as_mainfile(filepath=blend_path)

gltf = os.path.join(fixtures, 'node-groups-export', 'node-groups.gltf'); os.makedirs(os.path.dirname(gltf), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=gltf, export_format='GLTF_SEPARATE', export_image_format='AUTO')
g2 = json.load(open(gltf))
images = [i.get('uri') or i.get('name') for i in g2.get('images', [])]
truth = {}
for m in g2['materials']:
    pbr = m.get('pbrMetallicRoughness', {})
    tex = pbr.get('baseColorTexture')
    truth[m['name']] = {
        'baseColorTexture': images[g2['textures'][tex['index']]['source']] if tex else None,
        'baseColorFactor': pbr.get('baseColorFactor', [1, 1, 1, 1]),
        'roughnessFactor': pbr.get('roughnessFactor', 1), 'metallicFactor': pbr.get('metallicFactor', 1),
    }
with open(os.path.join(here, 'node-groups-5.3.json'), 'w') as fh:
    json.dump({'blender': bpy.app.version_string, 'materials': truth}, fh, indent=1)
print(json.dumps(truth, indent=1))
