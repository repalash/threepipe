"""
modifier-stacks-5.3.blend, and Blender's evaluated meshes of its objects (modifier-stacks-5.3.json), for
tests/modifier-stacks.test.ts: whole modifier stacks the importer evaluates on polygon meshes, one object for each of
blend-importer 0.4.0's known limitations:
- Subdivision after Mirror, Array and Solidify (0.4.0 subdivided their triangles with a Loop fallback);
- Simple Subdivision then Solidify on two faces that only touch (0.4.0 joined them by position);
- an Array merging a smooth curved strip (0.4.0 kept the copies' normals: creases at the joins);
- a Mirror of a roof whose ridge is on the plane, sharp and not (0.4.0 smoothed across the sharp ridge).
For each object: the face count, the vertex positions, and every corner's position and normal (Blender's corner
normals of the evaluated mesh).

    python plugins/blend-importer/tests/blender/gen-modifier-stacks.py <fixtures dir>   # with the `bpy` module
"""
import bpy, bmesh, json, math, os, sys

out_dir = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def obj(name, build, smooth=True):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    return ob


def grid(nx, ny, z=lambda x, y: 0, x0=0.0):
    def build(bm):
        v = {(i, j): bm.verts.new((x0 + i, j, z(x0 + i, j))) for j in range(ny + 1) for i in range(nx + 1)}
        for j in range(ny):
            for i in range(nx):
                bm.faces.new((v[i, j], v[i + 1, j], v[i + 1, j + 1], v[i, j + 1]))
    return build


def touching(bm):  # two quads that share an edge's position, not its vertices
    for x0 in (0, 1):
        v = [bm.verts.new(c) for c in ((x0, 0, 0), (x0 + 1, 0, 0), (x0 + 1, 1, 0), (x0, 1, 0))]
        bm.faces.new(v)


def subsurf(ob, levels=1, simple=False):
    m = ob.modifiers.new('Subdivision', 'SUBSURF')
    m.levels = m.render_levels = levels
    m.subdivision_type = 'SIMPLE' if simple else 'CATMULL_CLARK'
    m.use_limit_surface = False  # the importer doesn't project to the limit surface
    return m


def mirror(ob, merge=True):
    m = ob.modifiers.new('Mirror', 'MIRROR')
    m.use_mirror_merge = merge
    return m


def array(ob, count=3, merge=True):
    m = ob.modifiers.new('Array', 'ARRAY')
    m.count = count
    m.use_merge_vertices = merge
    return m


def solidify(ob, thickness=0.2):
    m = ob.modifiers.new('Solidify', 'SOLIDIFY')
    m.thickness = thickness
    return m


# Subdivision after Mirror, Array, Solidify
o = obj('StackMirrorSubsurf', grid(2, 2, lambda x, y: 0.2 * x * x))
mirror(o); subsurf(o, 2)
o = obj('StackArraySubsurf', grid(1, 2))
array(o); subsurf(o, 2)
o = obj('StackSolidifySubsurf', grid(2, 2))
solidify(o); subsurf(o, 1)
# Simple Subdivision, then Solidify, on faces that only touch
o = obj('StackSimpleSolidify', touching)
subsurf(o, 1, simple=True); solidify(o)
# an Array merging a smooth bumpy strip: the joins are smooth in Blender
o = obj('StackArrayCurved', grid(2, 1, lambda x, y: 0.4 if x == 1 else 0.0))
array(o, 4)
# a Mirror of a roof whose ridge is on the plane: sharp, and smooth
for name, sharp in (('StackMirrorRidgeSharp', True), ('StackMirrorRidgeSmooth', False)):
    o = obj(name, grid(2, 1, lambda x, y: 1 - 0.5 * x))
    if sharp:
        for e in o.data.edges:
            if all(abs(o.data.vertices[v].co.x) < 1e-6 for v in e.vertices):
                e.use_edge_sharp = True
    mirror(o)

dg = bpy.context.evaluated_depsgraph_get()
result = {}
for ob in sc.objects:
    if ob.type != 'MESH':
        continue
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    cn = me.corner_normals
    result[ob.name] = {
        'faces': len(me.polygons),
        'positions': [[round(c, 5) for c in v.co] for v in me.vertices],
        'corners': [[round(c, 5) for c in me.vertices[me.loops[li].vertex_index].co] + [round(c, 5) for c in cn[li].vector]
                    for p in me.polygons for li in p.loop_indices],
    }
    ev.to_mesh_clear()

os.makedirs(out_dir, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, 'modifier-stacks-5.3.blend'), compress=False)
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, 'modifier-stacks-5.3.json'), 'w') as fh:
    json.dump({'blender': bpy.app.version_string, 'objects': result}, fh, indent=1)
print({k: (v['faces'], len(v['positions'])) for k, v in result.items()})
