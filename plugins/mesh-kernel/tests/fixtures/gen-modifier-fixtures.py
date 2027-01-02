"""
Ground truth for the Array and Solidify (Simple) ports, written by Blender itself: each case is an object at the
origin with an identity transform and one modifier; the input mesh, the settings (named as the kernel's options) and
the evaluated mesh are written to modifiers-array-solidify.json.

    blender --background --factory-startup --python plugins/mesh-kernel/tests/fixtures/gen-modifier-fixtures.py

(or `python` with the `bpy` module installed). Checked by tests/modifier-parity.test.ts.
"""
import bpy, bmesh, json, math, os
from mathutils import Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def mesh_obj(name, build):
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
            uv.data[li].uv = (0.25 * co.x + 0.07 * co.z + 0.01 * poly.index, 0.25 * co.y + 0.02 * poly.index)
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


def zigzag(bm, n=6, rows=2):  # n quads along x folding up and down (short edges, sharp folds), rows deep along y
    vs = {(i, j): bm.verts.new((0.1 * i, 0.5 * j, 0.12 * (-1) ** i)) for j in range(rows + 1) for i in range(n + 1)}
    for j in range(rows):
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


cases = []


def array(name, build, **s):
    ob = mesh_obj(name, build)
    m = ob.modifiers.new('Array', 'ARRAY')
    m.fit_type = s.get('fit_type', 'FIXED_COUNT')
    m.count = s.get('count', 3)
    m.fit_length = s.get('fit_length', 0)
    m.use_relative_offset = s.get('use_relative_offset', True)
    m.relative_offset_displace = s.get('relative', (1, 0, 0))
    m.use_constant_offset = s.get('use_constant_offset', False)
    m.constant_offset_displace = s.get('constant', (0, 0, 0))
    m.use_merge_vertices = s.get('merge', False)
    m.use_merge_vertices_cap = s.get('merge_cap', False)
    m.merge_threshold = s.get('merge_threshold', 0.01)
    m.offset_u, m.offset_v = s.get('uv_offset', (0, 0))
    offset_matrix = None
    if s.get('object_offset'):
        e = bpy.data.objects.new(name + '_offset', None)
        sc.collection.objects.link(e)
        e.matrix_world = s['object_offset']
        m.use_object_offset = True
        m.offset_object = e
        # the modifier composes inverse(object) * offset_object; the object is at the origin
        offset_matrix = ob.matrix_world.inverted() @ e.matrix_world
    cases.append((ob, 'array', {
        'fitType': {'FIXED_COUNT': 'fixedCount', 'FIT_LENGTH': 'fitLength'}[m.fit_type],
        'count': m.count, 'length': m.fit_length,
        'useRelativeOffset': m.use_relative_offset, 'relativeOffset': list(m.relative_offset_displace),
        'useConstantOffset': m.use_constant_offset, 'constantOffset': list(m.constant_offset_displace),
        'useObjectOffset': offset_matrix is not None,
        'objectOffset': [offset_matrix[r][c] for c in range(4) for r in range(4)] if offset_matrix else None,
        'useMerge': m.use_merge_vertices, 'useMergeFirstLast': m.use_merge_vertices_cap,
        'mergeThreshold': m.merge_threshold, 'uvOffset': [m.offset_u, m.offset_v],
    }))


def solidify(name, build, **s):
    ob = mesh_obj(name, build)
    m = ob.modifiers.new('Solidify', 'SOLIDIFY')
    m.solidify_mode = 'EXTRUDE'
    m.thickness = s.get('thickness', 0.2)
    m.offset = s.get('offset', -1)
    m.use_even_offset = s.get('even', False)
    m.use_quality_normals = s.get('quality', False)
    m.use_rim = s.get('rim', True)
    m.use_rim_only = s.get('rim_only', False)
    m.use_flip_normals = s.get('flip', False)
    m.thickness_clamp = s.get('clamp', 0)
    m.use_thickness_angle_clamp = s.get('angle_clamp', False)
    m.material_offset = s.get('mat_offset', 0)
    m.material_offset_rim = s.get('mat_offset_rim', 0)
    m.edge_crease_inner = s.get('crease_inner', 0)
    m.edge_crease_outer = s.get('crease_outer', 0)
    m.edge_crease_rim = s.get('crease_rim', 0)
    m.bevel_convex = s.get('bevel_convex', 0)
    if s.get('weights'):
        # creases and bevel weights already on the input, which Solidify adds to (edges) or carries over (vertices)
        me = ob.data
        crease = me.attributes.new('crease_edge', 'FLOAT', 'EDGE')
        bevel = me.attributes.new('bevel_weight_edge', 'FLOAT', 'EDGE')
        bevel_v = me.attributes.new('bevel_weight_vert', 'FLOAT', 'POINT')
        for i in range(len(me.edges)):
            crease.data[i].value = 0.5 if i % 3 == 0 else 0
            bevel.data[i].value = 0.3 if i % 5 == 0 else 0
        for i in range(len(me.vertices)):
            bevel_v.data[i].value = 0.1 * (i % 4)
    cases.append((ob, 'solidify', {
        'thickness': m.thickness, 'offset': m.offset, 'useEvenOffset': m.use_even_offset,
        'useHighQualityNormals': m.use_quality_normals, 'useRim': m.use_rim, 'useRimOnly': m.use_rim_only,
        'flipNormals': m.use_flip_normals, 'offsetClamp': m.thickness_clamp, 'useAngleClamp': m.use_thickness_angle_clamp,
        'materialOffset': m.material_offset, 'materialOffsetRim': m.material_offset_rim,
        'creaseInner': m.edge_crease_inner, 'creaseOuter': m.edge_crease_outer, 'creaseRim': m.edge_crease_rim,
        'bevelConvex': m.bevel_convex,
    }))


array('ArrRelative', strip, count=4)
array('ArrRelativeMerge', strip, count=4, merge=True)
array('ArrConstantGapMerge', strip, count=4, use_relative_offset=False, use_constant_offset=True, constant=(3.005, 0, 0), merge=True)
array('ArrConstantNoMerge', strip, count=3, use_relative_offset=False, use_constant_offset=True, constant=(0, 1.5, 0.25))
array('ArrBoth', cube, count=3, relative=(0.5, 0, 0), use_constant_offset=True, constant=(0.5, 0, 0), merge=True)
array('ArrFitLength', strip, fit_type='FIT_LENGTH', fit_length=10.5)
array('ArrUvOffset', strip, count=3, uv_offset=(0.5, 0.25))
array('ArrNgon', ngon_fan, count=3, relative=(0, 1, 0), merge=True)
array('ArrRing', sector, count=8, use_relative_offset=False, merge=True, merge_cap=True,
      object_offset=Matrix.Rotation(math.radians(45), 4, 'Z'))
array('ArrRingNoCap', sector, count=8, use_relative_offset=False, merge=True, merge_cap=False,
      object_offset=Matrix.Rotation(math.radians(45), 4, 'Z'))

solidify('SolGrid', grid)
solidify('SolGridCentered', grid, offset=0)
solidify('SolWavyEven', lambda bm: grid(bm, 3, True), even=True, thickness=0.15)
solidify('SolWavyQuality', lambda bm: grid(bm, 3, True), quality=True, thickness=0.15)
solidify('SolNoRim', grid, rim=False)
solidify('SolFlip', grid, flip=True, offset=1)
solidify('SolOpenBox', lambda bm: cube(bm, True), thickness=0.1)
solidify('SolRimOnly', grid, rim_only=True)
solidify('SolNgon', ngon_fan, thickness=0.3, offset=-0.5)
solidify('SolClosedCube', cube, thickness=0.1)
solidify('SolMaterialOffsets', grid, mat_offset=1, mat_offset_rim=2)
solidify('SolClamp', lambda bm: grid(bm, 3, True), thickness=0.6, clamp=0.5)
solidify('SolClampAngle', lambda bm: grid(bm, 3, True), thickness=0.6, clamp=0.5, angle_clamp=True)
# the clamps only act where an offset is long against the edges (and angle clamp at folds): the cases above do not
# reach them (Blender's output is the same with and without), these do
solidify('SolZigClamp', zigzag, thickness=0.3, clamp=1.0)
# non-even, angle clamp scales an offset only where sqrt(shortest edge) < thickness * clamp * cos(angle / 2), at most
# 0.707: a thick shell
solidify('SolZigClampAngle', zigzag, thickness=1.0, clamp=1.0, angle_clamp=True)
solidify('SolZigEvenClamp', zigzag, thickness=0.3, clamp=1.0, even=True)
solidify('SolZigEvenClampAngle', zigzag, thickness=0.3, clamp=1.0, even=True, angle_clamp=True)
solidify('SolZigRimOnlyClampAngle', zigzag, thickness=1.0, clamp=1.0, angle_clamp=True, rim_only=True)
solidify('SolCreases', lambda bm: grid(bm, 3, True), crease_inner=0.25, crease_outer=0.75, crease_rim=0.4, weights=True)
solidify('SolCreasesRimOnly', lambda bm: grid(bm, 3, True), crease_inner=0.25, crease_outer=0.75, crease_rim=0.4, rim_only=True, weights=True)
solidify('SolBevelConvex', zigzag, bevel_convex=0.6, weights=True)
solidify('SolBevelConcave', zigzag, bevel_convex=-0.6, even=True, weights=True)
solidify('SolZigFlipClampAngle', zigzag, thickness=1.0, offset=0.5, clamp=1.0, angle_clamp=True, flip=True)

dg = bpy.context.evaluated_depsgraph_get()


def dump(me):
    uv = me.uv_layers.get('UVMap')
    return {
        'positions': [[round(c, 6) for c in v.co] for v in me.vertices],
        'faces': [list(p.vertices) for p in me.polygons],
        # the edges in Blender's order (Solidify's rim faces follow it; a port that keeps Blender's layout is checked on it)
        'edges': [list(e.vertices) for e in me.edges],
        # per face, the UV of each corner in the face's vertex order, and the face's material slot
        'uvs': [[[round(c, 6) for c in uv.data[li].uv] for li in p.loop_indices] for p in me.polygons],
        'materials': [p.material_index for p in me.polygons],
        # shading: flat faces (sharp_face) and sharp edges (sharp_edge, as vertex pairs)
        'sharpFaces': [not p.use_smooth for p in me.polygons],
        'sharpEdges': [list(e.vertices) for e in me.edges if e.use_edge_sharp],
        # per edge (in `edges` order) when the mesh has them, and per vertex
        **({'creases': [round(d.value, 6) for d in me.attributes['crease_edge'].data]} if 'crease_edge' in me.attributes else {}),
        **({'bevelWeights': [round(d.value, 6) for d in me.attributes['bevel_weight_edge'].data]} if 'bevel_weight_edge' in me.attributes else {}),
        **({'vertBevelWeights': [round(d.value, 6) for d in me.attributes['bevel_weight_vert'].data]} if 'bevel_weight_vert' in me.attributes else {}),
    }


result = []
for ob, kind, settings in cases:
    ev = ob.evaluated_get(dg)
    em = ev.to_mesh()
    result.append({'name': ob.name, 'op': kind, 'params': settings, 'input': dump(ob.data), 'output': dump(em)})
    ev.to_mesh_clear()

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modifiers-array-solidify.json')
with open(path, 'w') as fh:
    json.dump({'blender': bpy.app.version_string, 'cases': result}, fh, indent=1)
print(len(result), 'cases ->', path)
