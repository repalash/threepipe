import {AttrDomain, AttrName, MeshData} from '@threepipe/mesh-kernel'
import {UV_MAP} from './meshStack'

// Catmull-Clark subdivision of a polygon cage — a faithful port of gl-catmull-clark (the Wikipedia scheme),
// with gl-vec3 / es6-set / gl-quads-to-tris inlined, plus boundary handling matching Blender's Subsurf
// default. Operates on `positions` (number[][] of xyz) and `cells` (number[][] of n-gon vertex indices).
// This is what Blender's Subsurf actually uses (OSD_SCHEME_CATMARK); the existing Loop subdivider is only
// an approximation on a triangulated cage.
//
// Interior rule (closed mesh): face points (face vertex average), edge points (avg of the edge's endpoints +
// adjacent face points), and repositioned vertex points ((F + 2R + (n-3)P)/n, F = avg adjacent face points,
// R = avg adjacent edge midpoints). Each n-gon face becomes n quads.
//
// Boundary rule (open edges — mesh borders, and later UV seams): a boundary is treated as a cubic B-spline
// curve, independent of the interior, so a flat plane stays flat instead of shrinking inward:
//   - boundary edge point  = midpoint of its two endpoints (no face-point pull)
//   - boundary vertex point = 1/8 prev + 6/8 self + 1/8 next along the boundary run (the 0.75 self + 0.25
//     midpoint form), EXCEPT a sharp corner (the two boundary edges meet at < ~150°, or a non-manifold
//     boundary vertex) is PINNED. This is the same "Keep Corners" rule the Loop subdivider uses, so a square
//     plane keeps its four right-angle corners (Blender's rendered output keeps them).

type V3 = number[]

interface PointObj {point: V3; faces: FaceObj[]; edges: Set<EdgeObj>; newPoint?: V3; _i?: number}
interface FaceObj {points: PointObj[]; edges: EdgeObj[]; facePoint: V3}
interface EdgeObj {points: [PointObj, PointObj]; faces: FaceObj[]; edgePoint?: V3; midPoint?: V3; boundary?: boolean; _i?: number}

/**
 * How a boundary vertex is moved (OpenSubdiv's `VtxBoundaryInterpolation`, as Blender's `subdiv.cc` picks it from the
 * Subsurf modifier's Boundary Smooth): `'edge'` (All, the default) smooths every boundary vertex along its boundary;
 * `'corner'` (Keep Corners) also pins the corners, the boundary vertices of a single face. A non-manifold boundary vertex
 * (not two boundary edges) is pinned in both. `'angle'` pins boundary vertices where the boundary turns sharper than
 * ~150°: the face-varying UV mesh's approximation of Blender's UV smoothing.
 */
export type BoundaryRule = 'edge' | 'corner' | 'angle'

/** One level's result: the new points and quads, and where each old vertex and each old edge's point went. */
interface Level {
    positions: V3[]
    cells: number[][]
    /** The new index of each old vertex's point (-1 for a vertex in no face). */
    vertNew: Int32Array
    /** The new index of each old edge's point, by the edge's end vertices (`a,b` with a < b). */
    edgeNew: Map<string, number>
}

/**
 * One level of subdivision. `linear`: Blender's Simple (OpenSubdiv's bilinear scheme), where the vertices stay, edge
 * points are the midpoints and face points the centroids; otherwise Catmull-Clark.
 */
function catmullClarkOnce(positions: V3[], cells: number[][], boundary: BoundaryRule, linear = false): Level {
    const originalPoints: PointObj[] = []
    const faces: FaceObj[] = []
    const edges = new Map<string, EdgeObj>()
    const ekey = (a: number, b: number) => (a < b ? a + ',' + b : b + ',' + a)

    // Topology + face points.
    for (let ci = 0; ci < cells.length; ci++) {
        const cp = cells[ci]
        const face: FaceObj = {points: [], edges: [], facePoint: [0, 0, 0]}
        faces[ci] = face
        const fp: V3 = [0, 0, 0]
        for (const pi of cp) {
            let po = originalPoints[pi]
            if (!po) { po = originalPoints[pi] = {point: positions[pi], faces: [], edges: new Set()} }
            po.faces.push(face)
            face.points.push(po)
            fp[0] += po.point[0]; fp[1] += po.point[1]; fp[2] += po.point[2]
        }
        face.facePoint = [fp[0] / cp.length, fp[1] / cp.length, fp[2] / cp.length]
        for (let j = 0; j < cp.length; j++) {
            const a = cp[j], b = cp[(j + 1) % cp.length]
            const k = ekey(a, b)
            let eo = edges.get(k)
            if (!eo) { eo = {points: [originalPoints[a], originalPoints[b]], faces: []}; edges.set(k, eo) }
            eo.faces.push(face)
            eo.points[0].edges.add(eo); eo.points[1].edges.add(eo)
            face.edges.push(eo)
        }
    }

    // Edge points + midpoints. A boundary edge (one adjacent face) uses its midpoint (cubic B-spline boundary);
    // an interior edge uses the smooth (facePoints + endpoints)/count rule.
    for (const eo of edges.values()) {
        eo.boundary = eo.faces.length === 1
        eo.midPoint = [(eo.points[0].point[0] + eo.points[1].point[0]) / 2, (eo.points[0].point[1] + eo.points[1].point[1]) / 2, (eo.points[0].point[2] + eo.points[1].point[2]) / 2]
        if (eo.boundary || linear) {
            eo.edgePoint = [eo.midPoint[0], eo.midPoint[1], eo.midPoint[2]]
        } else {
            const avg: V3 = [0, 0, 0]; let cnt = 0
            for (const f of eo.faces) { avg[0] += f.facePoint[0]; avg[1] += f.facePoint[1]; avg[2] += f.facePoint[2]; cnt++ }
            for (const p of eo.points) { avg[0] += p.point[0]; avg[1] += p.point[1]; avg[2] += p.point[2]; cnt++ }
            eo.edgePoint = [avg[0] / cnt, avg[1] / cnt, avg[2] / cnt]
        }
    }

    // Vertex points. Interior verts use (F + 2R + (n-3)P)/n. Boundary verts follow the boundary curve only
    // (1/8,6/8,1/8), corners pinned per `boundary`, independent of the interior so flat borders stay put.
    for (let i = 0; i < positions.length; i++) {
        const po = originalPoints[i]; if (!po) continue
        if (linear) { po.newPoint = [po.point[0], po.point[1], po.point[2]]; continue }
        // Boundary neighbours: the far endpoint of each boundary edge incident to this vertex.
        const bn: PointObj[] = []
        for (const e of po.edges) if (e.boundary) bn.push(e.points[0] === po ? e.points[1] : e.points[0])
        if (bn.length) {
            let corner = bn.length !== 2 // non-manifold boundary vertex: pin it
            if (bn.length === 2 && boundary === 'corner') corner = po.faces.length === 1
            else if (bn.length === 2 && boundary === 'angle') {
                const e1x = bn[0].point[0] - po.point[0], e1y = bn[0].point[1] - po.point[1], e1z = bn[0].point[2] - po.point[2]
                const e2x = bn[1].point[0] - po.point[0], e2y = bn[1].point[1] - po.point[1], e2z = bn[1].point[2] - po.point[2]
                const denom = (Math.hypot(e1x, e1y, e1z) * Math.hypot(e2x, e2y, e2z)) || 1
                const cos = (e1x * e2x + e1y * e2y + e1z * e2z) / denom // straight ≈ -1, right-angle = 0
                corner = cos > -0.866 // sharper than ~150° between the two boundary edges
            }
            if (corner) {
                po.newPoint = [po.point[0], po.point[1], po.point[2]]
            } else {
                const mx = (bn[0].point[0] + bn[1].point[0]) / 2, my = (bn[0].point[1] + bn[1].point[1]) / 2, mz = (bn[0].point[2] + bn[1].point[2]) / 2
                po.newPoint = [po.point[0] * 0.75 + mx * 0.25, po.point[1] * 0.75 + my * 0.25, po.point[2] * 0.75 + mz * 0.25]
            }
            continue
        }
        const n = po.faces.length
        const np: V3 = [0, 0, 0]
        for (const f of po.faces) { np[0] += f.facePoint[0]; np[1] += f.facePoint[1]; np[2] += f.facePoint[2] }
        for (const e of po.edges) { np[0] += 2 * e.midPoint![0]; np[1] += 2 * e.midPoint![1]; np[2] += 2 * e.midPoint![2] }
        np[0] /= n; np[1] /= n; np[2] /= n
        np[0] += (n - 3) * po.point[0]; np[1] += (n - 3) * po.point[1]; np[2] += (n - 3) * po.point[2]
        np[0] /= n; np[1] /= n; np[2] /= n
        po.newPoint = np
    }

    // New faces — every original face vertex spawns a quad [prevEdgePt, vertexPt, nextEdgePt, facePt].
    const newPositions: V3[] = []; const newCells: number[][] = []; let idx = 0
    const getIndex = (p: any): number => { if (p._i === undefined) { p._i = idx++; newPositions.push([p[0], p[1], p[2]]) } return p._i }
    for (const face of faces) {
        const m = face.edges.length
        for (let ip = 0; ip < face.points.length; ip++) {
            const a = face.points[ip].newPoint as any
            const b = face.edges[ip].edgePoint as any
            const c = face.facePoint as any
            const d = face.edges[(ip + m - 1) % m].edgePoint as any
            newCells.push([getIndex(d), getIndex(a), getIndex(b), getIndex(c)])
        }
    }
    const vertNew = new Int32Array(positions.length).fill(-1)
    for (let i = 0; i < positions.length; i++) { const np = originalPoints[i]?.newPoint as any; if (np && np._i !== undefined) vertNew[i] = np._i }
    const edgeNew = new Map<string, number>()
    for (const [k, eo] of edges) { const ep = eo.edgePoint as any; if (ep && ep._i !== undefined) edgeNew.set(k, ep._i) }
    return {positions: newPositions, cells: newCells, vertNew, edgeNew}
}

/** Apply `levels` of Catmull-Clark subdivision to a polygon cage. Returns subdivided positions + quad cells. */
export function catmullClark(positions: V3[], cells: number[][], levels: number, boundary: BoundaryRule = 'edge'): {positions: V3[]; cells: number[][]} {
    let obj: {positions: V3[]; cells: number[][]} = {positions, cells}
    for (let i = 0; i < levels; i++) obj = catmullClarkOnce(obj.positions, obj.cells, boundary)
    return {positions: obj.positions, cells: obj.cells}
}

/**
 * Subdivision Surface on a polygon mesh (`MeshData`, Blender's space), MeshData in and out, so later modifiers and the
 * geometry builder see Blender's subdivided faces (normals are computed on them by the builder, as Blender computes
 * them on the subdivided mesh). Catmull-Clark (`boundary`: Boundary Smooth) or, with `simple`, Blender's Simple
 * (OpenSubdiv's bilinear scheme). Carried to the sub-faces: the material slot and flat shading of their face, the UVs
 * (a parallel face-varying mesh: corners of one vertex and one UV are one point, so a UV seam is a boundary and each
 * side's UVs stay on their side); to the sub-edges: an edge's sharpness, on both halves (as
 * subdiv_mesh.cc copies a coarse edge's data to the edges it splits into). Edge creases are not read.
 *
 * Returns null when even one level would be over `maxTriangles` (the caller keeps the mesh as it is); fewer levels
 * than asked when all of them would be (warned).
 */
export function subdivideMesh(mesh: MeshData, levels: number, opts: {simple?: boolean, boundary?: 'edge' | 'corner', maxTriangles?: number} = {}): MeshData | null {
    const maxTriangles = opts.maxTriangles ?? 400000
    const simple = !!opts.simple
    const F = mesh.facesNum
    const fo = mesh.faceOffsets
    let baseQuads = 0
    for (let f = 0; f < F; f++) baseQuads += fo[f + 1] - fo[f]
    let lv = Math.max(1, levels)
    while (lv > 0 && baseQuads * (4 ** (lv - 1)) * 2 > maxTriangles) lv--
    if (lv < levels) console.warn(`BlendLoader - Subdivision capped at ${lv} level(s) (from ${levels}) to stay within the triangle budget.`)
    if (lv === 0 || !F) return null
    levels = lv

    const p = mesh.positions
    const ekey = (a: number, b: number) => (a < b ? a + ',' + b : b + ',' + a)
    let pos: {positions: V3[]; cells: number[][]} = {
        positions: Array.from({length: mesh.vertsNum}, (_, v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]] as V3),
        cells: Array.from({length: F}, (_, f) => mesh.faceVerts(f)),
    }
    // sharp edges as vertex pairs, followed down the levels: an edge's point splits it in two
    const sharpAttr = mesh.attributes.get(AttrName.sharpEdge)
    let sharp: [number, number][] = []
    if (sharpAttr) {
        const ev = mesh.edgeVerts
        for (let e = 0; e < mesh.edgesNum; e++) if (sharpAttr.data[e]) sharp.push([ev[e * 2], ev[e * 2 + 1]])
    }
    for (let l = 0; l < levels; l++) {
        const r = catmullClarkOnce(pos.positions, pos.cells, opts.boundary ?? 'edge', simple)
        const next: [number, number][] = []
        for (const [a, b] of sharp) {
            const va = r.vertNew[a], vb = r.vertNew[b], e = r.edgeNew.get(ekey(a, b))
            if (va >= 0 && vb >= 0 && e !== undefined) next.push([va, e], [e, vb])
        }
        pos = r
        sharp = next
    }

    // per sub-face: the slot and shading of its face (each face of n corners gives n quads, then 4 per level)
    const expand = <T>(perFace: (f: number) => T): T[] => {
        let out: T[] = []
        for (let f = 0; f < F; f++) { const v = perFace(f); for (let j = fo[f + 1] - fo[f]; j > 0; j--) out.push(v) }
        for (let l = 1; l < levels; l++) { const n: T[] = []; for (const v of out) n.push(v, v, v, v); out = n }
        return out
    }
    const matAttr = mesh.attributes.get(AttrName.materialIndex)
    const flatAttr = mesh.attributes.get(AttrName.sharpFace)

    const out = MeshData.fromFaces({
        positions: Float32Array.from(pos.positions.flat()),
        faces: pos.cells,
        materialIndices: matAttr ? expand(f => matAttr.data[f]) : undefined,
    })
    out.materials = [...mesh.materials]
    if (flatAttr) {
        const flat = expand(f => flatAttr.data[f])
        out.attributes.add({name: AttrName.sharpFace, domain: AttrDomain.Face, type: 'bool'}).data.set(flat)
    }

    // the UVs: a parallel mesh of (vertex, uv) corners, subdivided the same way (its seams are boundaries, so each
    // side's UVs stay on their side); same faces in the same order, so its quads zip with the position quads
    const uvAttr = mesh.attributes.get(UV_MAP)
    if (uvAttr) {
        const uvPoints: V3[] = [], uvCells: number[][] = []
        const uvIndexOf = new Map<string, number>()
        const cv = mesh.cornerVerts
        for (let f = 0; f < F; f++) {
            const cell: number[] = []
            for (let c = fo[f]; c < fo[f + 1]; c++) {
                const u = uvAttr.data[c * 2], w = uvAttr.data[c * 2 + 1]
                const key = cv[c] + '|' + Math.round(u * 1e6) + ',' + Math.round(w * 1e6)
                let idx = uvIndexOf.get(key)
                if (idx === undefined) { idx = uvPoints.length; uvPoints.push([u, w, 0]); uvIndexOf.set(key, idx) }
                cell.push(idx)
            }
            uvCells.push(cell)
        }
        let uv: {positions: V3[]; cells: number[][]} = {positions: uvPoints, cells: uvCells}
        for (let l = 0; l < levels; l++) uv = catmullClarkOnce(uv.positions, uv.cells, 'angle', simple)
        const data = out.attributes.add({name: UV_MAP, domain: AttrDomain.Corner, type: 'float2'}).data
        let c = 0
        for (const cell of uv.cells) for (const i of cell) { data[c * 2] = uv.positions[i][0]; data[c * 2 + 1] = uv.positions[i][1]; c++ }
    }

    if (sharp.length) {
        const index = new Map<string, number>()
        const ev = out.edgeVerts
        for (let e = 0; e < out.edgesNum; e++) index.set(ekey(ev[e * 2], ev[e * 2 + 1]), e)
        const data = out.attributes.add({name: AttrName.sharpEdge, domain: AttrDomain.Edge, type: 'bool'}).data
        for (const [a, b] of sharp) { const e = index.get(ekey(a, b)); if (e !== undefined) data[e] = 1 }
    }
    return out
}
