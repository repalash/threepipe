"""
Ground truth for the importer's Mirror modifier on polygon meshes (`src/loader/modifiers.ts`, `mirrorMesh`), written
by Blender itself: each case is an object at the origin with an identity transform and one Mirror modifier; the input
mesh, the modifier's DNA settings (as the importer reads them) and the evaluated mesh are written to
mirror-cases-5.3.json, with per face the UV of each corner, the material slot and flat shading, and the sharp edges.

    python plugins/blend-importer/tests/blender/gen-mirror-cases.py   # with the `bpy` module (or blender --python)

Checked by tests/mirror-mesh.test.ts.
"""
import bpy, bmesh, json, math, os

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def mesh_obj(name, build, uv_scale=0.25):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    # three material slots, faces alternating between the first two (Solidify's offsets add to them)
    for i in range(3):
        me.materials.append(bpy.data.materials.get(f'M{i}') or bpy.data.materials.new(f'M{i}'))
    for poly in me.polygons:
        poly.material_index = poly.index % 2
        poly.use_smooth = poly.index % 3 != 0  # every third face flat
    for e in me.edges:
        e.use_edge_sharp = e.index % 4 == 0  # every fourth edge sharp
    # a UV map that differs per face (a seam at every edge), so each corner has to be carried on its own
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (uv_scale * co.x + 0.07 * co.z + 0.01 * poly.index, uv_scale * co.y + 0.02 * poly.index)
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    return ob


def strip(bm, n=3):  # n quads in a row along x, 1 deep along y, z up
    vs = [bm.verts.new((x, y, 0)) for y in (0, 1) for x in range(n + 1)]
    for i in range(n):
        bm.faces.new((vs[i], vs[i + 1], vs[n + 2 + i], vs[n + 1 + i]))


def grid(bm, n=2, wavy=False):  # n x n quads, optionally not flat
    vs = {}
    for j in range(n + 1):
        for i in range(n + 1):
            z = 0.3 * math.sin(i * 1.3) * math.cos(j * 0.9) if wavy else 0
            vs[i, j] = bm.verts.new((i, j, z))
    for j in range(n):
        for i in range(n):
            bm.faces.new((vs[i, j], vs[i + 1, j], vs[i + 1, j + 1], vs[i, j + 1]))


def cube(bm, open_top=False):
    bmesh.ops.create_cube(bm, size=1.0)
    if open_top:
        top = [f for f in bm.faces if f.normal.z > 0.9]
        bmesh.ops.delete(bm, geom=top, context='FACES_ONLY')


def ngon_fan(bm):  # a pentagon and a triangle sharing an edge
    v = [bm.verts.new(c) for c in ((0, 0, 0), (1, 0, 0), (1.4, 0.8, 0), (0.5, 1.4, 0), (-0.4, 0.8, 0), (0.5, -0.9, 0))]
    bm.faces.new(v[:5])
    bm.faces.new((v[1], v[0], v[5]))


def sector(bm):  # a quad between radii 1 and 2 from 0 to 45 degrees: rotated copies share an edge
    c, sn = math.cos(math.radians(45)), math.sin(math.radians(45))
    v = [bm.verts.new(p) for p in ((1, 0, 0), (2, 0, 0), (2 * c, 2 * sn, 0), (c, sn, 0))]
    bm.faces.new(v)



def strip_at(x0, n=3):
    def build(bm):
        vs = [bm.verts.new((x0 + x, y, 0)) for y in (0, 1) for x in range(n + 1)]
        for i in range(n):
            bm.faces.new((vs[i], vs[i + 1], vs[n + 2 + i], vs[n + 1 + i]))
    return build


def box(bm):  # a box touching all three mirror planes at one corner, two faces in the planes x=0 and y=0
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.translate(bm, vec=(0.5, 0.5, 0.5), verts=bm.verts)


def near(bm):  # one vertex 0.0005 from the plane (merges at 0.001), one 0.002 (does not)
    v = [bm.verts.new(c) for c in ((0.0005, 0, 0), (1, 0, 0), (1, 1, 0), (0.002, 1, 0))]
    bm.faces.new(v)


def ngon(bm):
    v = [bm.verts.new(c) for c in ((0, 0, 0), (1, -0.5, 0), (1.6, 0.4, 0), (1, 1.3, 0), (0, 1, 0))]
    bm.faces.new(v)


cases = []


def mirror(name, build, uv_scale=0.25, **s):
    ob = mesh_obj(name, build, uv_scale)
    m = ob.modifiers.new('Mirror', 'MIRROR')
    m.use_axis = s.get('axes', (True, False, False))
    m.use_mirror_merge = s.get('merge', True)
    m.merge_threshold = s.get('tolerance', 0.001)
    m.use_mirror_u, m.use_mirror_v = s.get('flip', (False, False))
    m.use_mirror_udim = s.get('udim', False)
    m.mirror_offset_u, m.mirror_offset_v = s.get('offset', (0, 0))
    m.offset_u, m.offset_v = s.get('copy_offset', (0, 0))
    cases.append((ob, m, s))


mirror('MirX', strip_at(0))
mirror('MirXNoMerge', strip_at(0), merge=False)
mirror('MirXGap', strip_at(0.5))
mirror('MirXYZ', box, axes=(True, True, True))
mirror('MirUV', strip_at(0), flip=(True, True), offset=(0.1, -0.2), copy_offset=(1, 0.5))
mirror('MirUDIM', strip_at(0), uv_scale=0.6, flip=(True, False), udim=True, offset=(0.05, 0))
mirror('MirTolerance', near)
mirror('MirNgon', ngon, axes=(False, True, False))

MOD_MIR = {'X': 1 << 3, 'Y': 1 << 4, 'Z': 1 << 5}
dg = bpy.context.evaluated_depsgraph_get()


def dump(me):
    uv = me.uv_layers.get('UVMap')
    return {
        'positions': [[round(c, 6) for c in v.co] for v in me.vertices],
        'faces': [list(p.vertices) for p in me.polygons],
        'uvs': [[[round(c, 6) for c in uv.data[li].uv] for li in p.loop_indices] for p in me.polygons],
        'materials': [p.material_index for p in me.polygons],
        'sharpFaces': [not p.use_smooth for p in me.polygons],
        'sharpEdges': [list(e.vertices) for e in me.edges if e.use_edge_sharp],
    }


result = []
for ob, m, s in cases:
    flag = sum(MOD_MIR[a] for a, on in zip('XYZ', m.use_axis) if on)
    flag |= (1 << 1) if m.use_mirror_u else 0
    flag |= (1 << 2) if m.use_mirror_v else 0
    flag |= (1 << 7) if not m.use_mirror_merge else 0
    flag |= (1 << 14) if m.use_mirror_udim else 0
    dna = {'flag': flag, 'tolerance': m.merge_threshold, 'uv_offset': [m.mirror_offset_u, m.mirror_offset_v],
           'uv_offset_copy': [m.offset_u, m.offset_v], 'use_correct_order_on_merge': 1}
    ev = ob.evaluated_get(dg)
    em = ev.to_mesh()
    result.append({'name': ob.name, 'dna': dna, 'input': dump(ob.data), 'output': dump(em)})
    ev.to_mesh_clear()

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mirror-cases-5.3.json')
with open(path, 'w') as fh:
    json.dump({'blender': bpy.app.version_string, 'cases': result}, fh, indent=1)
print(len(result), 'cases ->', path)
