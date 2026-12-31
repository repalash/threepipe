/**
 * Polygon footprints (threepipe's, not symbios-shape's): a lot drawn as a polygon (`scopeFromFootprint`, the
 * `footprint` parameter of the grammar modules) and what the ops make of it (footprint.ts, interpreter.ts): the
 * prism of `Extrude`, the faces of `Comp(Faces)` (a side per edge), the clipped pieces of `Split` and `Repeat`, the
 * straight-skeleton inset of `Offset`, the roofs of roof-footprint.ts, the meshes of `buildFootprintMesh`; on an
 * L-shaped lot, a non-convex octagon with 45° edges and a 40-point island with filleted corners.
 */
import {describe, expect, test} from 'vitest'
import {
    buildFootprintMesh, cleanPolygon, clipHalfPlane, footprintSkeleton, insetBySkeleton, grammarInterpreter, Interpreter, isSimplePolygon, offsetOutward,
    type P2, parseGrammarText, parseOps, pointInPolygon, polygonAreaXZ, type Quat, quatMulVec3, type Scope, scopeFromFootprint,
    scopeNew, ShapeMeshCache, ShapeRegistry, signedArea2, spawnModel, straightSkeleton, type Terminal, type Vec3, vec3Add,
} from '../../../generators/src/lib/grammar/index.js'
import {grammarModule} from '../../../generators/src/model-grammar.js'
import {errorKind} from './helpers.js'

const L: P2[] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]]
/** Non-convex, with two 45° chamfers */
const OCT: P2[] = [[2, 0], [8, 0], [10, 2], [10, 6], [6, 6], [6, 10], [0, 10], [0, 2]]

/** An island as the drawing tool makes it: an octilinear outline, each corner filleted by an arc of `k` points */
function island(k = 3): P2[] {
    const base: P2[] = [[0, 0], [12, 0], [16, 4], [16, 10], [10, 10], [10, 16], [4, 16], [0, 12], [-4, 12], [-4, 4]]
    const out: P2[] = []
    const r = 1.2
    for (let i = 0; i < base.length; i++) {
        const a = base[(i + base.length - 1) % base.length], b = base[i], c = base[(i + 1) % base.length]
        const d1 = norm2([b[0] - a[0], b[1] - a[1]]), d2 = norm2([c[0] - b[0], c[1] - b[1]])
        // a quadratic Bézier from r before the corner to r after it
        const p0: P2 = [b[0] - d1[0] * r, b[1] - d1[1] * r], p2: P2 = [b[0] + d2[0] * r, b[1] + d2[1] * r]
        for (let j = 0; j <= k; j++) {
            const t = j / k
            out.push([(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * b[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * b[1] + t * t * p2[1]])
        }
    }
    return out
}

function norm2(v: P2): P2 {
    const l = Math.hypot(v[0], v[1])
    return [v[0] / l, v[1] / l]
}

const ISLAND = island(3)

/** A terminal's world point at normalized face coordinates (u, v) of its XY plane */
const facePoint = (t: Terminal, u: number, v: number): Vec3 =>
    vec3Add(t.scope.position, quatMulVec3(t.scope.rotation, [u * t.scope.size[0], v * t.scope.size[1], 0]))

/** A footprint scope's polygon in world XZ (no rotation) */
function worldFootprint(s: Scope): P2[] {
    return s.footprint!.map(([u, w]) => [s.position[0] + u * s.size[0], s.position[2] + w * s.size[2]])
}

/** The world outline of a roof panel (its Polygon profile, or Triangle) */
function panelOutline(t: Terminal): Vec3[] {
    const p = t.face_profile
    if (typeof p !== 'string' && 'Polygon' in p) return p.Polygon.map(([u, v]) => facePoint(t, u, v))
    if (typeof p !== 'string' && 'Triangle' in p) return [facePoint(t, 0, 0), facePoint(t, 1, 0), facePoint(t, p.Triangle.peak_offset, 1)]
    return [facePoint(t, 0, 0), facePoint(t, 1, 0), facePoint(t, 1, 1), facePoint(t, 0, 1)]
}

function derive(points: P2[], ops: string, rules: Record<string, string> = {}, height = 0): Terminal[] {
    const interp = new Interpreter()
    interp.addRule('Lot', parseOps(ops))
    for (const [k, v] of Object.entries(rules)) interp.addRule(k, parseOps(v))
    return interp.derive(scopeFromFootprint(points, height), 'Lot').terminals
}

const quatEq = (a: Quat, b: Quat) => a.every((x, i) => Math.abs(x - b[i]) < 1e-12) || a.every((x, i) => Math.abs(x + b[i]) < 1e-12)

describe('a lot drawn as a polygon', () => {
    test('scopeFromFootprint: the bounds, normalized points, either winding, edge 0 from the first point', () => {
        const s = scopeFromFootprint(L)
        expect(s.position).toEqual([0, 0, 0])
        expect(s.size).toEqual([10, 0, 10])
        // L is clockwise seen from above in (x, z): reversed, its first point kept
        expect(s.footprint![0]).toEqual([0, 0])
        expect(signedArea2(s.footprint!)).toBeLessThan(0)
        const r = scopeFromFootprint(L.slice().reverse())
        expect(polygonAreaXZ(worldFootprint(r))).toBeCloseTo(64, 12)
        // repeated and collinear points go
        expect(scopeFromFootprint([[0, 0], [5, 0], [10, 0], [10, 0], [10, 10], [0, 10], [0, 0]]).footprint).toHaveLength(4)
        // moved: the bounds' corner is the position
        expect(scopeFromFootprint(OCT.map(([x, z]) => [x - 20, z + 3])).position).toEqual([-20, 0, 3])
    })

    test('bad polygons throw InvalidNumericValue', () => {
        expect(errorKind(() => scopeFromFootprint([[0, 0], [1, 0]]))).toBe('InvalidNumericValue')
        expect(errorKind(() => scopeFromFootprint([[0, 0], [10, 10], [10, 0], [0, 10]]))).toBe('InvalidNumericValue')
        expect(errorKind(() => scopeFromFootprint([[0, 0], [NaN, 0], [1, 1]]))).toBe('InvalidNumericValue')
    })

    test('Extrude makes the prism: the terminal keeps the polygon, its mass is the prism\'s', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Extrude(3) Mat("Stone", 2000) I("Mass")'))
        const [t] = interp.derive(scopeFromFootprint(L), 'Lot').terminals
        expect(t.scope.size).toEqual([10, 3, 10])
        expect(t.scope.footprint).toHaveLength(6)
        expect(t.mass_properties!.mass).toBeCloseTo(64 * 3 * 2000, 6)
        // the L's centroid: (16·5·… ) by parts: [0,10]×[0,4] (40, at 5, 2) and [0,4]×[4,10] (24, at 2, 7)
        expect(t.mass_properties!.centroid[0]).toBeCloseTo((40 * 5 + 24 * 2) / 64, 9)
        expect(t.mass_properties!.centroid[2]).toBeCloseTo((40 * 2 + 24 * 7) / 64, 9)
    })
})

describe('Comp(Faces) on a footprint', () => {
    test('L: Top and Bottom footprints, a side per edge, each X along its edge, Z outward, Y up', () => {
        const t = derive(L, 'Extrude(3) Comp(Faces) { Bottom: B | Top: T | Side: S }')
        expect(t.map(x => x.mesh_id)).toEqual(['B', 'T', 'S', 'S', 'S', 'S', 'S', 'S'])
        const [bottom, top, ...sides] = t
        expect(top.scope.position).toEqual([0, 3, 0])
        expect(top.scope.size).toEqual([10, 0, 10])
        expect(polygonAreaXZ(worldFootprint(top.scope))).toBeCloseTo(64, 12)
        // the bottom faces down; its polygon, mirrored into its own frame, covers the same ground
        expect(quatMulVec3(bottom.scope.rotation, [0, 1, 0])[1]).toBeCloseTo(-1, 12)
        const bw = bottom.scope.footprint!.map(([u, w]) => {
            const p = vec3Add(bottom.scope.position, quatMulVec3(bottom.scope.rotation, [u * 10, 0, w * 10]))
            return [p[0], p[2]] as P2
        })
        for (const [x, z] of [[2, 2], [8, 2], [2, 8]]) expect(pointInPolygon(x, z, bw)).toBe(true)
        expect(pointInPolygon(8, 8, bw)).toBe(false)
        expect(signedArea2(bottom.scope.footprint!)).toBeLessThan(0)
        // the sides: lengths the edges', height 3, outward normals, an edge index each
        // reversed from (0, 0): up the left side, then round
        expect(sides.map(s => s.scope.size[0])).toEqual([10, 4, 6, 6, 4, 10])
        for (const s of sides) {
            expect(s.scope.size[1]).toBe(3)
            expect(s.scope.size[2]).toBe(0)
            const c = facePoint(s, 0.5, 0.5)
            const out = quatMulVec3(s.scope.rotation, [0, 0, 1])
            const y = quatMulVec3(s.scope.rotation, [0, 1, 0])
            expect(y[1]).toBeCloseTo(1, 12)
            expect(pointInPolygon(c[0] + out[0] * 0.01, c[2] + out[2] * 0.01, L)).toBe(false)
            expect(pointInPolygon(c[0] - out[0] * 0.01, c[2] - out[2] * 0.01, L)).toBe(true)
        }
    })

    test('selectors: Front/Back/Left/Right by the nearest side, 45° edges to Front/Back; split.i is the edge', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Extrude(3) Comp(Faces) { Front: F | Back: B | Left: L | Right: R }'))
        const t = interp.derive(scopeFromFootprint(OCT), 'Lot').terminals
        // OCT is clockwise in (x, z): from (2, 0) it runs (0, 2), (0, 10), (6, 10), (6, 6), (10, 6), (10, 2), (8, 0)
        expect(t.map(x => x.mesh_id)).toEqual(['F', 'L', 'B', 'R', 'B', 'R', 'F', 'F'])
        // split.i and split.n of a side: its edge and the edge count
        const interp2 = new Interpreter()
        interp2.addRule('Lot', parseOps('Extrude(3) Comp(Faces) { Side: S }'))
        interp2.addRule('S', parseOps('Size(split.i + 1, split.n, 0) I("S")'))
        const s = interp2.derive(scopeFromFootprint(OCT), 'Lot').terminals
        expect(s.map(x => x.scope.size[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
        expect(s.every(x => x.scope.size[1] === 8)).toBe(true)
    })

    test('a rectangle footprint\'s sides are the box\'s (same frames, same rotations)', () => {
        const box = new Interpreter()
        box.addRule('Lot', parseOps('Extrude(3) Comp(Faces) { Front: F | Back: B | Left: L | Right: R }'))
        const boxSides = box.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [8, 0, 5]), 'Lot').terminals
        const poly = box.derive(scopeFromFootprint([[0, 0], [8, 0], [8, 5], [0, 5]]), 'Lot').terminals
        for (const id of ['F', 'B', 'L', 'R']) {
            const a = boxSides.find(x => x.mesh_id === id)!, b = poly.find(x => x.mesh_id === id)!
            expect(b.scope.size).toEqual(a.scope.size)
            for (let i = 0; i < 3; i++) expect(b.scope.position[i]).toBeCloseTo(a.scope.position[i], 12)
            expect(quatEq(b.scope.rotation, a.scope.rotation)).toBe(true)
        }
    })

    test('Comp(Edges): a post per vertex, a bottom and a top ring', () => {
        const t = derive(OCT, 'Extrude(3) Comp(Edges) { Vertical: V | Top: T | Bottom: B }')
        expect(t.filter(x => x.mesh_id === 'V')).toHaveLength(8)
        expect(t.filter(x => x.mesh_id === 'T')).toHaveLength(8)
        expect(t.filter(x => x.mesh_id === 'B').reduce((s, x) => s + x.scope.size[0], 0)).toBeCloseTo(32 + 4 * Math.SQRT2, 9)
    })
})

describe('Split, Repeat and Offset on a footprint', () => {
    test('Split(X): each slot the polygon clipped to its slab, tightened; the areas add up', () => {
        const t = derive(L, 'Split(X) { 3: A | ~1: B | 2.5: C }')
        expect(t.map(x => x.mesh_id)).toEqual(['A', 'B', 'C'])
        expect(t.reduce((s, x) => s + polygonAreaXZ(worldFootprint(x.scope)), 0)).toBeCloseTo(64, 9)
        // B is [3, 7.5]: an L itself, its scope from x = 3; C [7.5, 10] × [0, 4]
        expect(t[1].scope.position[0]).toBe(3)
        expect(t[2].scope.size).toEqual([2.5, 0, 4])
        // Split(Y) keeps the polygon
        const y = derive(L, 'Extrude(6) Split(Y) { 3: A | ~1: B }')
        expect(y.every(x => x.scope.footprint?.length === 6)).toBe(true)
    })

    test('a slab through both arms of a U: two pieces, both the slot\'s', () => {
        const U: P2[] = [[0, 0], [9, 0], [9, 8], [6, 8], [6, 3], [3, 3], [3, 8], [0, 8]]
        const t = derive(U, 'Split(Z) { 4: A | ~1: B }')
        expect(t.map(x => x.mesh_id)).toEqual(['A', 'B', 'B'])
        expect(t.reduce((s, x) => s + polygonAreaXZ(worldFootprint(x.scope)), 0)).toBeCloseTo(polygonAreaXZ(U), 9)
        expect(t.filter(x => x.mesh_id === 'B').map(x => x.scope.size)).toEqual([[3, 0, 4], [3, 0, 4]])
    })

    test('clipHalfPlane: concave pieces come out separate, the input\'s winding kept', () => {
        const comb: P2[] = [[0, 0], [0, 6], [1, 6], [1, 1], [2, 1], [2, 6], [3, 6], [3, 1], [4, 1], [4, 6], [5, 6], [5, 0]]
        const pieces = clipHalfPlane(comb, 0, 1, 2)
        expect(pieces).toHaveLength(3)
        for (const p of pieces) {
            expect(isSimplePolygon(p)).toBe(true)
            expect(Math.sign(signedArea2(p))).toBe(Math.sign(signedArea2(comb)))
        }
        expect(pieces.reduce((s, p) => s + polygonAreaXZ(p), 0)).toBeCloseTo(3 * 4, 12)
        // an edge on the line, a vertex touching it
        expect(clipHalfPlane([[0, 0], [4, 0], [4, 2], [0, 2]], 0, -1, -2).map(polygonAreaXZ)).toEqual([8])
        expect(clipHalfPlane([[0, 0], [4, 0], [2, 2]], 0, 1, 2)).toEqual([])
    })

    test('Repeat(Z) on the island: tiles off the polygon are dropped, the area is kept', () => {
        const t = derive(ISLAND, 'Repeat(Z, 1.5) { Row }')
        expect(t.reduce((s, x) => s + polygonAreaXZ(worldFootprint(x.scope)), 0)).toBeCloseTo(polygonAreaXZ(ISLAND), 6)
        for (const x of t) expect(isSimplePolygon(worldFootprint(x.scope))).toBe(true)
    })

    test('Offset(-1) on the L: the skeleton inset (an L of arms 2) and its border; Offset(-3) collapses it', () => {
        const t = derive(L, 'Offset(-1) { Inside: I | Border: B }')
        const inside = t.filter(x => x.mesh_id === 'I'), border = t.filter(x => x.mesh_id === 'B')
        expect(inside).toHaveLength(1)
        expect(polygonAreaXZ(worldFootprint(inside[0].scope))).toBeCloseTo(28, 9)
        expect(worldFootprint(inside[0].scope)).toHaveLength(6)
        expect(border).toHaveLength(6)
        expect(border.reduce((s, x) => s + polygonAreaXZ(worldFootprint(x.scope)), 0)).toBeCloseTo(36, 9)
        // the border's split.i: its edge
        const deep = derive(L, 'Offset(-3) { Inside: I | Border: B }')
        expect(deep.filter(x => x.mesh_id === 'I')).toHaveLength(0)
        expect(deep.reduce((s, x) => s + polygonAreaXZ(worldFootprint(x.scope)), 0)).toBeCloseTo(64, 9)
    })

    test('Offset(-0.8) on the octagon and the island: each inside edge 0.8 from the outline, simple, inside it', () => {
        for (const poly of [OCT, ISLAND]) {
            const s = scopeFromFootprint(poly)
            const outline = worldFootprint(s)
            const t = derive(poly, 'Offset(-0.8) { Inside: I | Border: B }')
            const inside = t.filter(x => x.mesh_id === 'I').map(x => worldFootprint(x.scope))
            expect(inside.length).toBeGreaterThan(0)
            const distToOutline = (p: P2) => Math.min(...outline.map((a, i) => segDist(p, a, outline[(i + 1) % outline.length])))
            for (const q of inside) {
                expect(isSimplePolygon(q)).toBe(true)
                for (let i = 0; i < q.length; i++) {
                    const m: P2 = [(q[i][0] + q[(i + 1) % q.length][0]) / 2, (q[i][1] + q[(i + 1) % q.length][1]) / 2]
                    expect(distToOutline(m)).toBeCloseTo(0.8, 6)
                    expect(pointInPolygon(m[0], m[1], outline)).toBe(true)
                }
            }
            const total = t.reduce((a, x) => a + polygonAreaXZ(worldFootprint(x.scope)), 0)
            expect(total).toBeCloseTo(polygonAreaXZ(poly), 6)
        }
    })

    test('Offset(+1): the miter outset and a quadrilateral per edge', () => {
        const t = derive(OCT, 'Offset(1) { Inside: I | Border: B }')
        const inside = t.filter(x => x.mesh_id === 'I')
        expect(inside).toHaveLength(1)
        const ring = t.filter(x => x.mesh_id === 'B').reduce((s, x) => s + polygonAreaXZ(worldFootprint(x.scope)), 0)
        expect(polygonAreaXZ(worldFootprint(inside[0].scope)) - ring).toBeCloseTo(80, 9)
    })
})

/** The distance from p to the segment a–b */
function segDist(p: P2, a: P2, b: P2): number {
    const ex = b[0] - a[0], ez = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez)))
    return Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ez * t)
}

/** Checks a roof: each panel planar at the pitch from its eave, the panels' edges shared (closed), its plan area */
function checkRoof(panels: Terminal[], pitch: number, planArea: number, closed = true) {
    const tan = Math.tan(pitch * Math.PI / 180)
    const segs = new Map<string, number>()
    const key = (p: Vec3) => p.map(v => (Math.round(v * 1e5) / 1e5).toFixed(5)).join(',')
    let area = 0
    for (const t of panels) {
        const pts = panelOutline(t)
        const ys = pts.map(p => p[1])
        const eave = Math.min(...ys)
        // on its plane: the rise from the eave is the run in from the eave line times tan(pitch)
        const x = quatMulVec3(t.scope.rotation, [1, 0, 0])
        const inward: Vec3 = [x[2], 0, -x[0]]
        for (const p of pts) {
            const run = (p[0] - t.scope.position[0]) * inward[0] + (p[2] - t.scope.position[2]) * inward[2]
            expect(p[1] - eave).toBeCloseTo(run * tan, 6)
        }
        area += polygonAreaXZ(pts.map(p => [p[0], p[2]] as P2))
        for (let i = 0; i < pts.length; i++) {
            const a = key(pts[i]), b = key(pts[(i + 1) % pts.length])
            if (Math.abs(pts[i][1] - eave) < 1e-9 && Math.abs(pts[(i + 1) % pts.length][1] - eave) < 1e-9) continue
            const k = a < b ? a + '|' + b : b + '|' + a
            segs.set(k, (segs.get(k) ?? 0) + 1)
        }
    }
    expect(area).toBeCloseTo(planArea, 6)
    // every hip, valley and ridge segment is on two panels
    if (!closed) return
    const open = [...segs].filter(([, c]) => c !== 2)
    if (open.length) console.log(JSON.stringify(open), panels.map(t => JSON.stringify(panelOutline(t).map(p => p.map(v => +v.toFixed(4))))).join('\n'))
    expect(open).toEqual([])
}

describe('Roof on a footprint', () => {
    test('Hip on the L, the octagon and the island: a slope per edge, closed, at the pitch, over the polygon', () => {
        for (const poly of [L, OCT, ISLAND]) {
            const t = derive(poly, 'Roof(Hip, 30) { Slope: S }')
            expect(t).toHaveLength(scopeFromFootprint(poly).footprint!.length)
            checkRoof(t, 30, polygonAreaXZ(poly))
            for (const x of t) for (const p of panelOutline(x)) expect(p[1]).toBeGreaterThanOrEqual(-1e-9)
        }
    })

    test('the overhang: the eaves out by it and down by it · tan(pitch), the slopes over the wall tops', () => {
        const o = 0.5, tan = Math.tan(Math.PI / 6)
        const t = derive(OCT, 'Roof(Hip, 30, overhang=0.5) { Slope: S }')
        const outset = offsetOutward(worldFootprint(scopeFromFootprint(OCT)), o)!
        checkRoof(t, 30, polygonAreaXZ(outset))
        const eaves = t.flatMap(panelOutline).filter(p => Math.abs(p[1] + o * tan) < 1e-9)
        expect(eaves.length).toBeGreaterThan(0)
        for (const p of eaves) expect(pointInPolygon(p[0], p[2], OCT)).toBe(false)
        // height= gives the ridge's height: the deepest run's
        const h = derive(L, 'Roof(Hip, height=3) { Slope: S }')
        expect(Math.max(...h.flatMap(panelOutline).map(p => p[1]))).toBeCloseTo(3, 9)
    })

    test('Gable on the L: its two wing ends gable, the slopes stay closed; GableEnd on the walls', () => {
        const t = derive(L, 'Roof(Gable, 35, overhang=0.3) { Slope: S | GableEnd: G }')
        const slopes = t.filter(x => x.mesh_id === 'S'), ends = t.filter(x => x.mesh_id === 'G')
        expect(slopes).toHaveLength(4)
        expect(ends).toHaveLength(2)
        // planar at the pitch, covering the eaves' outline (the verges are open: no closing check)
        checkRoof(slopes, 35, polygonAreaXZ(offsetOutward(worldFootprint(scopeFromFootprint(L)), 0.3)!), false)
        for (const g of ends) {
            expect(g.scope.size[0]).toBe(4)
            expect(g.scope.size[1]).toBeCloseTo(2 * Math.tan(35 * Math.PI / 180), 9)
            expect(g.scope.position[1]).toBe(0)
        }
        // the ridges reach the gable walls' planes + overhang: x = 10.3 and z = 10.3
        const pts = slopes.flatMap(panelOutline)
        expect(Math.max(...pts.map(p => p[0]))).toBeCloseTo(10.3, 9)
        expect(Math.max(...pts.map(p => p[2]))).toBeCloseTo(10.3, 9)
        // on the octagon the chamfered ends stay hipped
        expect(derive(OCT, 'Roof(Gable, 35) { GableEnd: G }')).toHaveLength(1)
    })

    test('a rectangle footprint takes the box\'s roofs exactly; Flat is the footprint itself', () => {
        const rect: P2[] = [[0, 0], [10, 0], [10, 6], [0, 6]]
        for (const type of ['Hip', 'Gable', 'Mansard', 'Saltbox']) {
            const ops = `Roof(${type}, 30, overhang=0.4) { All: X }`
            const a = new Interpreter()
            a.addRule('Lot', parseOps(ops))
            expect(a.derive(scopeFromFootprint(rect), 'Lot').terminals).toEqual(a.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [10, 0, 6]), 'Lot').terminals)
        }
        const [flat] = derive(OCT, 'Extrude(2) Roof(Flat, 30) { Slope: F }')
        expect(flat.scope.footprint).toHaveLength(8)
        expect(flat.scope.size[1]).toBe(0)
    })

    test('Mansard and Shed on the island; Butterfly says it has no polygon form', () => {
        const m = derive(ISLAND, 'Roof(Mansard, 60, secondary=20, overhang=0.2) { LowerSlope: Lo | UpperSlope: Up }')
        expect(m.filter(x => x.mesh_id === 'Lo').length).toBe(ISLAND.length)
        expect(m.filter(x => x.mesh_id === 'Up').length).toBeGreaterThan(0)
        const lower = m.filter(x => x.mesh_id === 'Lo').flatMap(panelOutline), upper = m.filter(x => x.mesh_id === 'Up').flatMap(panelOutline)
        expect(Math.min(...upper.map(p => p[1]))).toBeCloseTo(Math.max(...lower.map(p => p[1])), 6)
        const s = derive(OCT, 'Roof(Shed, 20) { Slope: S | Back: B | GableEnd: G }')
        expect(s.filter(x => x.mesh_id === 'S')).toHaveLength(1)
        expect(s.filter(x => x.mesh_id === 'B').length + s.filter(x => x.mesh_id === 'G').length).toBe(7)
        expect(errorKind(() => derive(OCT, 'Roof(Butterfly, 20) { All: X }'))).toBe('Internal')
    })

    test('the skeleton (straight-skeleton 1.x port): the faces tile the polygon, one per edge', () => {
        for (const poly of [L, OCT, ISLAND]) {
            const s = scopeFromFootprint(poly)
            const local = worldFootprint(s)
            const faces = footprintSkeleton(local)
            expect(faces.map(f => f.edge).sort((a, b) => a - b)).toEqual(local.map((_, i) => i))
            expect(faces.reduce((a, f) => a + polygonAreaXZ(f.points), 0)).toBeCloseTo(polygonAreaXZ(local), 9)
        }
        // a square: four triangles to the centre
        const sq = straightSkeleton([[0, 0], [6, 0], [6, 6], [0, 6]])
        expect(sq.every(f => f.points.length === 3 && f.distances.includes(3))).toBe(true)
    })
})

describe('meshing and the module', () => {
    test('buildFootprintMesh: a closed prism of the volume, normals outward; flat: both sides', () => {
        const fp = scopeFromFootprint(OCT).footprint!
        const m = buildFootprintMesh(fp, 0, [10, 3, 10], false)
        const n = fp.length
        expect(m.indices.length / 3).toBe(2 * (n - 2) + 2 * n)
        // the volume (divergence theorem) in the unit box, scaled: area · height
        let vol = 0
        const p = (i: number): Vec3 => [m.positions[3 * i] * 10, m.positions[3 * i + 1] * 3, m.positions[3 * i + 2] * 10]
        for (let i = 0; i < m.indices.length; i += 3) {
            const a = p(m.indices[i]), b = p(m.indices[i + 1]), c = p(m.indices[i + 2])
            vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
        }
        expect(vol).toBeCloseTo(80 * 3, 3)
        // each triangle's winding agrees with its vertices' normals
        for (let i = 0; i < m.indices.length; i += 3) {
            const [ia, ib, ic] = [m.indices[i], m.indices[i + 1], m.indices[i + 2]]
            const a = p(ia), b = p(ib), c = p(ic)
            const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
            const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
            const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            expect(nx * m.normals[3 * ia] + ny * m.normals[3 * ia + 1] + nz * m.normals[3 * ia + 2]).toBeGreaterThan(0)
        }
        const flat = buildFootprintMesh(fp, 0, [10, 0, 10], false)
        expect(flat.indices.length / 3).toBe(2 * (n - 2))
        // a pyramid: no top, triangular sides
        expect(buildFootprintMesh(fp, 1, [10, 3, 10], false).indices.length / 3).toBe((n - 2) + n)
    })

    const HOUSE = `// @lot 12 x 10
attr WallH = 3
Lot    --> Offset(-1.5) { Inside: House | Border: Yard }
House  --> Extrude(WallH) Comp(Faces) { Side: Wall | Top: RoofTop }
Wall   --> Repeat(X, 2.2) { Bay }
Bay    --> Split(X) { ~1: Pier | 0.9: Win | ~1: Pier }
RoofTop --> Roof(Hip, 32, overhang=0.4) { Slope: Cover }
Yard   --> Extrude(0.05) I("Grass")
`

    test('a grammar derives on a polygon lot through the module\'s footprint parameter; derive + mesh timing', async() => {
        const tp = await import('threepipe')
        const {generator, generate} = grammarModule(HOUSE, '{}', {name: 'poly-house'})
        expect(generator.params.footprint).toMatchObject({type: 'string', default: ''})
        const params = Object.fromEntries(Object.entries(generator.params).map(([k, p]) => [k, p.default]))
        const run = (footprint: string) => generate({params: {...params, footprint}, seed: 0, viewer: undefined, provided: {threepipe: tp}} as any)
        const {object, extras} = await run(JSON.stringify(ISLAND))
        expect(object.position.toArray()).toEqual([0, 0, 0])
        const bounds = new tp.Box3().setFromObject(object)
        const [x0, z0, x1, z1] = [Math.min(...ISLAND.map(p => p[0])), Math.min(...ISLAND.map(p => p[1])), Math.max(...ISLAND.map(p => p[0])), Math.max(...ISLAND.map(p => p[1]))]
        expect(bounds.min.x).toBeCloseTo(x0, 3)
        expect(bounds.max.z).toBeCloseTo(z1, 3)
        expect(bounds.max.x).toBeCloseTo(x1, 3)
        expect(bounds.min.z).toBeCloseTo(z0, 3)
        expect(extras.lot).toEqual({width: x1 - x0, depth: z1 - z0, points: ISLAND.length})
        // determinism: the same build twice
        const again = await run(JSON.stringify(ISLAND))
        expect(again.extras.terminals).toBe(extras.terminals)
        // the empty footprint is the rectangle, centred (a box lot has no Offset in its plane: a module of Extrude)
        const box = grammarModule('// @lot 12 x 10\nLot --> Extrude(3) I("Mass")', '{}', {name: 'box'})
        const rect = await box.generate({params: {width: 12, depth: 10, footprint: ''}, seed: 0, viewer: undefined, provided: {threepipe: tp}} as any)
        expect(rect.object.position.toArray()).toEqual([-6, 0, -5])
        // derive + mesh on the 40-point island: timed
        const grammar = parseGrammarText(HOUSE)
        const interp = grammarInterpreter(grammar)
        let model = interp.derive(scopeFromFootprint(ISLAND), 'Lot')
        let spawned = spawnModel(model, new ShapeRegistry(), new ShapeMeshCache())
        let dt = Infinity, mt = Infinity
        for (let i = 0; i < 5; i++) {
            const t0 = performance.now()
            model = interp.derive(scopeFromFootprint(ISLAND), 'Lot')
            const t1 = performance.now()
            spawned = spawnModel(model, new ShapeRegistry(), new ShapeMeshCache())
            const t2 = performance.now()
            dt = Math.min(dt, t1 - t0)
            mt = Math.min(mt, t2 - t1)
        }
        expect(JSON.stringify(interp.derive(scopeFromFootprint(ISLAND), 'Lot'))).toBe(JSON.stringify(model))
        const ids = new Map<string, number>()
        for (const t of model.terminals) ids.set(t.mesh_id, (ids.get(t.mesh_id) ?? 0) + 1)
        console.log(`island (${ISLAND.length} points): ${model.terminals.length} terminals ${JSON.stringify(Object.fromEntries(ids))}; derive ${dt.toFixed(2)} ms, mesh ${mt.toFixed(2)} ms (best of 5)`)
        expect(ids.get('Cover')).toBeGreaterThan(0)
        expect(ids.get('Grass')).toBe(ISLAND.length)
        expect(spawned.terminals.every(t => t.mesh!.indices.length > 0)).toBe(true)
    })

    test('boxes are unchanged: no footprint field on a box\'s scopes', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Extrude(3) Split(X) { ~1: A | ~1: B }'))
        const t = interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [8, 0, 5]), 'Lot').terminals
        expect(t.every(x => !('footprint' in x.scope))).toBe(true)
    })
})

// ── Drawn islands at random: a polyomino's outline on a 4 m grid, half its corners chamfered at 45°, every corner
// filleted (or left sharp), as the drawing tool makes them (12 to 105 points)

/** A small seeded generator */
function rng(seed: number) {
    let s = seed >>> 0
    return () => (s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32
}
/** a random polyomino's boundary (no holes), its corners chamfered and filleted */
function shape(seed: number, k: number): P2[] | undefined {
    const r = rng(seed)
    const N = 6
    const cells = new Set<string>(['3,3'])
    const want = 4 + Math.floor(r() * 12)
    for (let g = 0; cells.size < want && g < 500; g++) {
        const all = [...cells]; const [x, y] = all[Math.floor(r() * all.length)].split(',').map(Number)
        const d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)]
        const nx = x + d[0], ny = y + d[1]
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue
        cells.add(nx + ',' + ny)
    }
    // boundary edges (directed, cell CCW)
    const edges = new Map<string, string>()
    for (const c of cells) {
        const [x, y] = c.split(',').map(Number)
        const sides: [number, number, number, number, string][] = [[x, y, x + 1, y, (x) + ',' + (y - 1)], [x + 1, y, x + 1, y + 1, (x + 1) + ',' + y], [x + 1, y + 1, x, y + 1, x + ',' + (y + 1)], [x, y + 1, x, y, (x - 1) + ',' + y]]
        for (const [ax, ay, bx, by, nb] of sides) if (!cells.has(nb)) edges.set(ax + ',' + ay, bx + ',' + by)
    }
    // must be one loop with unique starts (no pinch vertex)
    const start = edges.keys().next().value!
    const loop: P2[] = []
    let cur = start
    for (let g = 0; g < 1000; g++) { const [x, y] = cur.split(',').map(Number); loop.push([x * 4, y * 4]); cur = edges.get(cur)!; if (!cur) return undefined; if (cur === start) break }
    if (loop.length !== edges.size) return undefined
    let poly = cleanPolygon(loop)
    // chamfer some corners by 1, fillet all by 0.6
    const out: P2[] = []
    for (let i = 0; i < poly.length; i++) {
        const a = poly[(i + poly.length - 1) % poly.length], b = poly[i], c = poly[(i + 1) % poly.length]
        const d1 = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])], d2 = [Math.sign(c[0] - b[0]), Math.sign(c[1] - b[1])]
        const ch = r() < 0.5 ? 1 : 0
        if (ch) { out.push([b[0] - d1[0] * ch, b[1] - d1[1] * ch], [b[0] + d2[0] * ch, b[1] + d2[1] * ch]) } else out.push(b)
    }
    poly = out
    const f: P2[] = []
    for (let i = 0; i < poly.length; i++) {
        const a = poly[(i + poly.length - 1) % poly.length], b = poly[i], c = poly[(i + 1) % poly.length]
        const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1])
        const rr = Math.min(0.6, l1 / 3, l2 / 3)
        const p0: P2 = [b[0] - (b[0] - a[0]) / l1 * rr, b[1] - (b[1] - a[1]) / l1 * rr], p2: P2 = [b[0] + (c[0] - b[0]) / l2 * rr, b[1] + (c[1] - b[1]) / l2 * rr]
        for (let j = 0; j <= k; j++) { const t = j / k; f.push([(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * b[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * b[1] + t * t * p2[1]]) }
    }
    return isSimplePolygon(cleanPolygon(f)) ? f : undefined
}


describe('random drawn islands', () => {
    test('the skeleton tiles each; insets keep the area; the hip roof is closed; every roof type derives', () => {
        let n = 0
        const bad: string[] = []
        for (let seed = 1; seed <= 160; seed++) {
            const poly = shape(seed, seed % 2 ? 2 : 0)
            if (!poly) continue
            n++
            const s = scopeFromFootprint(poly)
            const local = worldFootprint(s)
            const faces = footprintSkeleton(local)
            const area = polygonAreaXZ(local)
            if (faces.length !== local.length || Math.abs(faces.reduce((a, f) => a + polygonAreaXZ(f.points), 0) - area) > 1e-6) bad.push(`${seed}: skeleton`)
            for (const t of [0.3, 0.9, 1.7]) {
                const ins = insetBySkeleton(local, t, faces)
                const sum = ins.inside.reduce((x, p) => x + polygonAreaXZ(p), 0) + ins.border.reduce((x, b) => x + polygonAreaXZ(b.polygon), 0)
                if (Math.abs(sum - area) > 1e-6 || !ins.inside.every(isSimplePolygon)) bad.push(`${seed}: inset ${t}`)
            }
            checkRoof(derive(poly, 'Roof(Hip, 30) { All: X }'), 30, area)
            for (const type of ['Gable', 'Mansard', 'Shed']) derive(poly, 'Extrude(3) Comp(Faces) { Top: R | Side: W }', {R: `Roof(${type}, 30, overhang=0.3) { All: X }`})
        }
        expect(n).toBeGreaterThan(60)
        expect(bad).toEqual([])
    })
})
