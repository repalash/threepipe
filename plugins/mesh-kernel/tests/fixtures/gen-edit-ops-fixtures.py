"""
Ground truth for the editing operators' data handling, written by Blender itself: what each element of the result
carries (UVs, material slots, flat faces, sharp edges, seams), not only its geometry.

    blender --background --factory-startup --python plugins/mesh-kernel/tests/fixtures/gen-edit-ops-fixtures.py

(or `python` with the `bpy` module installed). Each input is built in a BMesh with a UV map that differs per face,
faces on three material slots, every third face flat, and some sharp edges and seams; the operator runs as the edit
mode operator calls it; the result is written through a Mesh, in the same format as modifiers-array-solidify.json
(plus `seams`). Checked by tests/edit-ops-parity.test.ts.
"""
import bpy, bmesh, json, os
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)


def grid(nx=3, ny=2):  # nx x ny quads, uneven spacing, one lifted vertex
    xs = [0.0, 1.0, 1.6, 3.0, 3.7][:nx + 1]
    ys = [0.0, 0.7, 2.0, 2.6][:ny + 1]
    co = [[x, y, 0.4 if (i, j) == (1, 1) else 0.0] for j, y in enumerate(ys) for i, x in enumerate(xs)]
    faces = [[j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i]
             for j in range(ny) for i in range(nx)]
    return co, faces


def build(co, faces, sharp=(), seams=()):
    bm = bmesh.new()
    vs = [bm.verts.new(c) for c in co]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.faces.index_update()  # `f.index` is -1 until then
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        f.material_index = f.index % 3
        f.smooth = f.index % 3 != 2
        for l in f.loops:
            l[uv].uv = (0.25 * l.vert.co.x + 0.01 * f.index, 0.25 * l.vert.co.y + 0.02 * f.index)
    for a, b in sharp:
        bm.edges.get((vs[a], vs[b])).smooth = False
    for a, b in seams:
        bm.edges.get((vs[a], vs[b])).seam = True
    bm.normal_update()
    return bm


def dump(bm):
    me = bpy.data.meshes.new('dump')
    for i in range(3):
        me.materials.append(bpy.data.materials.get(f'M{i}') or bpy.data.materials.new(f'M{i}'))
    bm.to_mesh(me)
    uv = me.uv_layers.get('UVMap')
    out = {
        'positions': [[round(c, 6) for c in v.co] for v in me.vertices],
        'faces': [list(p.vertices) for p in me.polygons],
        'edges': [list(e.vertices) for e in me.edges],
        'uvs': [[[round(c, 6) for c in uv.data[li].uv] for li in p.loop_indices] for p in me.polygons],
        'materials': [p.material_index for p in me.polygons],
        'sharpFaces': [not p.use_smooth for p in me.polygons],
        'sharpEdges': [list(e.vertices) for e in me.edges if e.use_edge_sharp],
        'seams': [list(e.vertices) for e in me.edges if e.use_seam],
    }
    bpy.data.meshes.remove(me)
    return out


cases = []


def extrude(name, co, faces, subset, move=(0, 0, 0.5), **marks):
    bm = build(co, faces, **marks)
    inp = dump(bm)
    sel = [bm.faces[i] for i in subset]
    # MESH_OT_extrude_region hands the operator `geom=%hvef`: the selected faces, their edges and vertices
    geom = sel + list({e for f in sel for e in f.edges}) + list({v for f in sel for v in f.verts})
    out = bmesh.ops.extrude_face_region(bm, geom=geom)
    verts = [e for e in out['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=verts, vec=Vector(move))
    cases.append({'name': name, 'op': 'extrudeFaceRegion', 'faces': subset, 'move': list(move),
                  'input': inp, 'output': dump(bm)})
    bm.free()


co, faces = grid()
# one face inside the grid: every edge has a neighbour, so the original goes (delorig) and each side copies the
# neighbour across its base edge; a sharp edge and a seam on its border and one on an edge at its corner
extrude('ExtrudeInnerFace', co, faces, [1], sharp=[(1, 2), (2, 6)], seams=[(5, 6), (6, 10)])
# two faces with an edge between them (interior to the region) and the rest bordering the grid
extrude('ExtrudeTwoFaces', co, faces, [1, 4], sharp=[(5, 6), (1, 5)], seams=[(6, 10), (2, 6)])
# the whole grid: no neighbours, so the original stays, flipped, and the sides copy it
extrude('ExtrudeWholeGrid', co, faces, list(range(len(faces))), sharp=[(0, 1)], seams=[(4, 5), (1, 5)])
# a corner face of the grid: two edges on the grid's border (no neighbour there: the side copies the original)
extrude('ExtrudeCornerFace', co, faces, [0], move=(0.1, 0.2, 0.6), sharp=[(0, 4)], seams=[(1, 5)])

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'edit-ops.json')
with open(path, 'w') as fh:
    json.dump({'blender': bpy.app.version_string, 'cases': cases}, fh, indent=1)
print(len(cases), 'cases ->', path)
