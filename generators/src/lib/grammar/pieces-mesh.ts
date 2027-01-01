// Procedural pieces (threepipe's own, not part of the port): the shared builder of their meshes.
//
// A generated piece is a MeshData (mesh.ts's: positions, normals, UVs, tangents, indices; Bevy's conventions: Y up,
// counter-clockwise front faces, UV (0, 0) at the texture's top-left, V growing down) made for one scope size, in
// metres, centred on the scope's centre: it fills the scope's box [−size/2, size/2] on each axis exactly, so it is
// placed with the terminal's translation and rotation and no stretch (pieces-gen.ts). An axis of size 0 (a face's
// depth) takes the piece's own thickness, outward: [0, depth] on that axis. UVs are metres, as Bevy's meshes, each
// face projected on its plane, `u` along the piece's grain axis where the face has it. Tangents are exact and per
// vertex: the UVs are planar (or a piece's own parametrisation), so each vertex knows the directions its `u` and `v`
// grow along: the tangent is the `u` direction orthogonalised against the normal, `w` from the `v` direction's side of
// `n × tangent` (in Bevy's sign, vertexTangent), no mikktspace pass (it cost most of a piece's time; Bevy's meshes keep
// theirs, mesh.ts).
//
// The base of most pieces is `addBox`: a box with bevelled edges, the Minkowski sum of an inner box and a ball of the
// bevel's radius. Each of its six faces is a grid whose rows are, along each of the face's two axes, the inner box's
// two sides with the bevel's directions from the face's normal to 45° (where the next face takes over). A round bevel
// (an L2 ball) puts the grid's points at the inner point + radius · normalize(direction); a chamfer (an L1 ball, an
// octahedron) at + radius · direction / |direction|₁, which lands on the chamfer's planes.

import type {MeshData} from './mesh.js'
import type {FaceProfile} from './model.js'

/**
 * A generated piece's mesh: mesh.ts's MeshData and, per vertex, `weather` (2 values): how far into a bevel the vertex is
 * (0 on a flat face, 1 at the bevel's middle: the edge band, for edge wear) and its height in the piece (0 at its
 * bottom, 1 at its top: soot from a chimney's top). Shaders read them as the attribute `weather` (weather.ts).
 */
export interface PieceMeshData extends MeshData {
    weather: Float32Array
}

export type V3 = [number, number, number]
export type V2 = [number, number]

/** A deterministic random stream in [0, 1) from a 32-bit seed (mulberry32): the jitter of a piece's parts */
export function pieceRandom(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** A number in [lo, hi) from a stream */
export function between(rand: () => number, lo: number, hi: number): number {
    return lo + (hi - lo) * rand()
}

/** A 32-bit hash of numbers and strings (FNV-1a over their text): seeds from positions and ids */
export function hash32(...parts: (number | string)[]): number {
    let h = 0x811c9dc5
    for (const ch of parts.join('|')) {
        h ^= ch.charCodeAt(0)
        h = Math.imul(h, 0x01000193) >>> 0
    }
    return h >>> 0
}

function normalize(v: V3): V3 {
    const l = Math.hypot(v[0], v[1], v[2])
    return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0]
}

function cross(a: V3, b: V3): V3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function sub(a: V3, b: V3): V3 {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/** The axes of a planar projection on the plane across `axis`: `u`'s axis, `v`'s, and `v`'s sign (−1 on y: it grows down) */
function planarAxes(axis: number, grain: number): [number, number, number] {
    const plane = [0, 1, 2].filter(k => k !== axis)
    const ua = plane.includes(grain) ? grain : plane[0]
    const va = plane[0] === ua ? plane[1] : plane[0]
    return [ua, va, va === 1 ? -1 : 1]
}

/**
 * UVs in metres by planar projection on the plane across `axis` (the face's normal axis): `u` along the grain axis
 * when it lies in that plane, else along the plane's first axis; `v` along the other, growing down (−y), as Bevy's.
 */
export function planarUv(p: V3, axis: number, grain: number, offset: V2 = [0, 0]): V2 {
    const [ua, va, vs] = planarAxes(axis, grain)
    // v grows down the face (Bevy's UV origin is the top-left): −y where y is the v axis, else the axis as it is
    return [p[ua] + offset[0], vs * p[va] + offset[1]]
}

/** The directions a planar projection's `u` and `v` grow along (planarUv's) */
export function planarDirections(axis: number, grain: number): [V3, V3] {
    const [ua, va, vs] = planarAxes(axis, grain)
    const u: V3 = [0, 0, 0], v: V3 = [0, 0, 0]
    u[ua] = 1
    v[va] = vs
    return [u, v]
}

/**
 * A vertex's tangent from the directions its UV's `u` and `v` grow along: ∂P/∂u on the surface, the direction that
 * keeps `v` (v = dv · P on a planar projection): n × dv, turned toward `du` (on a face across the projection that is
 * `du` itself; on a bevel's facet it leans with the facet, as mikktspace's from the triangles); `w` −1 when `v`'s
 * lies on the side of n × tangent, else +1: Bevy's sign, which negates mikktspace's (bevy_mesh's
 * `generate_tangents_for_mesh`, mikktspace.ts: "mikktspace seems to assume left-handedness"), as the pieces had
 * through it and three.ts expects.
 */
export function vertexTangent(n: V3, du: V3, dv: V3): [number, number, number, number] {
    let t = cross(n, dv)
    let l = Math.hypot(t[0], t[1], t[2])
    if (l < 1e-9) {
        // `v` along the normal: u's direction on the plane
        const d = n[0] * du[0] + n[1] * du[1] + n[2] * du[2]
        t = [du[0] - n[0] * d, du[1] - n[1] * d, du[2] - n[2] * d]
        l = Math.hypot(t[0], t[1], t[2]) || 1
    }
    const toward = t[0] * du[0] + t[1] * du[1] + t[2] * du[2] < 0 ? -1 : 1
    t = [toward * t[0] / l, toward * t[1] / l, toward * t[2] / l]
    const b = cross(n, t)
    return [t[0], t[1], t[2], b[0] * dv[0] + b[1] * dv[1] + b[2] * dv[2] >= 0 ? -1 : 1]
}

/** A placement of a part: a rotation (3×3, row-major) then a translation */
export interface PartMatrix {
    rotation: [V3, V3, V3]
    translation: V3
}

/** A rotation by `a` radians about Z (the face's normal: a turn in the face's plane) */
export function rotationZ(a: number, translation: V3 = [0, 0, 0]): PartMatrix {
    const c = Math.cos(a), s = Math.sin(a)
    return {rotation: [[c, -s, 0], [s, c, 0], [0, 0, 1]], translation}
}

/** A rotation by `a` radians about X (a tilt out of the face's plane) */
export function rotationX(a: number, translation: V3 = [0, 0, 0]): PartMatrix {
    const c = Math.cos(a), s = Math.sin(a)
    return {rotation: [[1, 0, 0], [0, c, -s], [0, s, c]], translation}
}

function applyMatrix(m: PartMatrix, p: V3): V3 {
    const r = m.rotation
    return [
        r[0][0] * p[0] + r[0][1] * p[1] + r[0][2] * p[2] + m.translation[0],
        r[1][0] * p[0] + r[1][1] * p[1] + r[1][2] * p[2] + m.translation[1],
        r[2][0] * p[0] + r[2][1] * p[1] + r[2][2] * p[2] + m.translation[2],
    ]
}

function rotate(m: PartMatrix, n: V3): V3 {
    const r = m.rotation
    return [r[0][0] * n[0] + r[0][1] * n[1] + r[0][2] * n[2], r[1][0] * n[0] + r[1][1] * n[1] + r[1][2] * n[2], r[2][0] * n[0] + r[2][1] * n[1] + r[2][2] * n[2]]
}

/**
 * A smooth change of a part's shape: the point moved, and the normal carried by the inverse transpose of the map's
 * Jacobian at the point (the exact normal of the moved surface)
 */
export interface Deform {
    point(p: V3): V3
    /** the normal at `p` (before the move) moved: J(p)^−T · n, any length */
    normal(p: V3, n: V3): V3
}

/** How a box's edges are bevelled, its grain and texture offset, and how it is moved */
export interface BoxOptions {
    /** the bevel's radius (metres), at most just under half the box's thinnest side; 0: sharp edges */
    radius?: number
    /** 1: a chamfer (flat, shaded flat); k ≥ 2: a round edge of k segments a quarter (made even: two faces share it) */
    segments?: number
    /** the axis the texture's `u` runs along (wood grain: a plank's length); default X */
    grain?: number
    /** added to the UVs (metres): parts of one material that do not all show the same patch of texture */
    uvOffset?: V2
    /** a change of shape before the placement */
    deform?: Deform
    /** the placement (after `deform`); default where it is */
    matrix?: PartMatrix
    /** faces left out, each with its bevel's half: ones nothing can see (a slab's back on a deck, a row's top under the next) */
    skip?: BoxFace[]
    /** the flat middle of each axis in this many parts (default 1): room for a `deform` that bends it */
    divisions?: V3
}

/** A face of a box: its normal's sign and axis */
export type BoxFace = '+x' | '-x' | '+y' | '-y' | '+z' | '-z'

/** The faces of a box: the normal's axis and sign, and the grid's axes U, V with U × V the outward normal */
const FACES: {axis: number, sign: 1 | -1, u: number, v: number}[] = [
    {axis: 0, sign: 1, u: 1, v: 2}, {axis: 0, sign: -1, u: 2, v: 1},
    {axis: 1, sign: 1, u: 2, v: 0}, {axis: 1, sign: -1, u: 0, v: 2},
    {axis: 2, sign: 1, u: 0, v: 1}, {axis: 2, sign: -1, u: 1, v: 0},
]

/**
 * The outline of a face a piece is made for (a terminal's face profile: a roof's triangle, trapezoid or hexagon), as
 * the piece's generators use it: `warp` maps the piece's rectangle (its box's X across [−w/2, w/2]) onto the outline
 * at each height, `widthAt` the outline's width at a height (tiles count their columns by it). Undefined for a
 * rectangle.
 */
export interface PieceShape {
    warp: Deform
    widthAt: (y: number) => number
}

/** A face profile's outline as points in [0, 1]² (X the eave's left to right, Y up), or undefined for a rectangle */
export function profileOutline(profile: FaceProfile | undefined): [number, number][] | undefined {
    if (!profile || typeof profile === 'string' || 'Taper' in profile) return undefined
    if ('Triangle' in profile) return [[0, 0], [1, 0], [profile.Triangle.peak_offset, 1]]
    if ('Trapezoid' in profile) {
        const {top_width: t, offset_x: o} = profile.Trapezoid
        return [[0, 0], [1, 0], [o + t, 1], [o, 1]]
    }
    return profile.Polygon.map(([x, y]) => [x, y])
}

/**
 * The shape of a piece of `size` made for a face of `profile` (PieceShape), or undefined for a rectangle: the outline's
 * left and right at a height are where a level line crosses it (its leftmost and rightmost crossings)
 */
export function pieceShape(profile: FaceProfile | undefined, size: readonly number[]): PieceShape | undefined {
    const outline = profileOutline(profile)
    if (!outline || outline.length < 3) return undefined
    const [sx, sy] = size
    const edges = (yIn: number): [number, number] => {
        // the height as a fraction of the face, kept inside it
        const t = Math.min(Math.max((yIn + sy / 2) / sy, 0), 1)
        let lo = Infinity, hi = -Infinity
        for (let i = 0; i < outline.length; i++) {
            const a = outline[i], b = outline[(i + 1) % outline.length]
            const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1])
            if (t < y0 - 1e-12 || t > y1 + 1e-12) continue
            const xs = Math.abs(b[1] - a[1]) < 1e-12 ? [a[0], b[0]] : [a[0] + (b[0] - a[0]) * (t - a[1]) / (b[1] - a[1])]
            for (const x of xs) {
                lo = Math.min(lo, x)
                hi = Math.max(hi, x)
            }
        }
        if (!(hi >= lo)) return [-sx / 2, sx / 2]
        return [-sx / 2 + lo * sx, -sx / 2 + hi * sx]
    }
    return {
        warp: smoothDeform(p => {
            const [l, r] = edges(p[1])
            return [l + (p[0] + sx / 2) / sx * (r - l), p[1], p[2]]
        }),
        widthAt: y => {
            const [l, r] = edges(y)
            return r - l
        },
    }
}

/** A mesh being built: vertices (position, normal, UV) and triangles */
export class PieceBuilder {
    readonly positions: V3[] = []
    readonly normals: V3[] = []
    readonly uvs: V2[] = []
    /** each vertex's place in a bevel band (0 flat, 1 the bevel's middle) */
    readonly edges: number[] = []
    /** each vertex's UV directions: where its `u` and `v` grow (for its tangent) */
    readonly uvDirections: [V3, V3][] = []
    readonly indices: number[] = []

    /** `shape`: the outline of the face the piece is made for (its warp applied to every vertex); none for a rectangle */
    constructor(readonly shape?: PieceShape) {}

    /**
     * A vertex: its position, normal, UV and the directions its UV's `u` and `v` grow along (`du`, `dv`: for its
     * tangent); `warped`: its position (and normal) already on the face's outline (addBox warps before its UVs)
     */
    vertex(p: V3, n: V3, uv: V2, du: V3, dv: V3, edge = 0, warped = false): number {
        if (this.shape && !warped) {
            n = this.shape.warp.normal(p, n)
            p = this.shape.warp.point(p)
        }
        this.positions.push(p)
        this.normals.push(normalize(n))
        this.uvDirections.push([du, dv])
        this.uvs.push(uv)
        this.edges.push(edge)
        return this.positions.length - 1
    }

    triangle(a: number, b: number, c: number): void {
        this.indices.push(a, b, c)
    }

    /**
     * A box from `min` to `max` (before `deform` and `matrix`) with bevelled edges: round ones smooth-shaded (each
     * vertex's normal the ball's direction), a chamfer and sharp edges shaded flat (each face's own vertices).
     */
    addBox(min: V3, max: V3, options: BoxOptions = {}): void {
        const half: V3 = [0, 1, 2].map(k => (max[k] - min[k]) / 2) as V3
        const centre: V3 = [0, 1, 2].map(k => (max[k] + min[k]) / 2) as V3
        const thinnest = Math.min(...half)
        if (!(thinnest > 0)) return
        // the radius leaves a sliver of flat face (a face of zero size would have no normal)
        const radius = Math.min(Math.max(options.radius ?? 0, 0), thinnest * 0.98)
        const segments = Math.max(1, Math.round(options.segments ?? 2))
        const chamfer = segments === 1
        // the steps from a face's normal to 45°, on each side of the face
        const steps = radius === 0 ? 0 : chamfer ? 1 : Math.ceil(segments / 2)
        const inner: V3 = half.map(h => h - radius) as V3
        const grain = options.grain ?? 0
        const offset = options.uvOffset ?? [0, 0]
        // the direction's tangent components along a face's axis: the low side (−1 → 0), then the high side (0 → 1)
        const ts: number[] = []
        for (let k = 0; k <= steps; k++) {
            const f = steps === 0 ? 0 : k / steps
            ts.push(chamfer ? f - 1 : Math.tan((f - 1) * Math.PI / 4))
        }
        // a grid line: its place across the inner box (−1 to 1) and the direction's tangent there; per axis, the flat
        // middle in `divisions` parts
        const rowsOf = (axis: number): {side: number, t: number}[] => {
            const m = Math.max(1, Math.round(options.divisions?.[axis] ?? 1))
            const middle = Array.from({length: m - 1}, (_, k) => ({side: -1 + 2 * (k + 1) / m, t: 0}))
            return [...ts.map(t => ({side: -1, t})), ...middle, ...ts.slice().reverse().map(t => ({side: 1, t: -t}))]
        }
        const axisRows = [rowsOf(0), rowsOf(1), rowsOf(2)]
        const flatShade = chamfer || radius === 0
        for (const face of FACES) {
            if (options.skip?.includes(`${face.sign > 0 ? '+' : '-'}${'xyz'[face.axis]}` as BoxFace)) continue
            const rowsU = axisRows[face.u], rowsV = axisRows[face.v]
            const grid: {p: V3, n: V3, edge: number}[][] = rowsU.map(ru => rowsV.map(rv => {
                const c: V3 = [0, 0, 0], d: V3 = [0, 0, 0]
                c[face.axis] = face.sign * inner[face.axis]
                d[face.axis] = face.sign
                c[face.u] = ru.side * inner[face.u]
                d[face.u] = ru.t
                c[face.v] = rv.side * inner[face.v]
                d[face.v] = rv.t
                const len = chamfer ? Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) : Math.hypot(d[0], d[1], d[2])
                const p: V3 = [0, 1, 2].map(k => centre[k] + c[k] + radius * d[k] / len) as V3
                // the edge band: 0 where the face is flat, 1 at the 45° line in the bevel's middle
                const edge = radius === 0 ? 0 : Math.max(Math.abs(ru.t), Math.abs(rv.t))
                return {p, n: normalize(d), edge}
            }))
            const moved = grid.map(row => row.map(({p, n, edge}) => {
                let q = p, m = n
                if (options.deform) {
                    m = options.deform.normal(p, n)
                    q = options.deform.point(p)
                }
                if (options.matrix) {
                    q = applyMatrix(options.matrix, q)
                    m = rotate(options.matrix, m)
                }
                // onto the face's outline, before the UVs (a texture follows the outline, not squeezed into it)
                if (this.shape) {
                    m = this.shape.warp.normal(q, m)
                    q = this.shape.warp.point(q)
                }
                return {p: q, n: normalize(m), edge}
            }))
            const nu = rowsU.length, nv = rowsV.length
            const [du, dv] = planarDirections(face.axis, grain)
            if (!flatShade) {
                const ids = moved.map(row => row.map(({p, n: nn, edge}) => this.vertex(p, nn, planarUv(p, face.axis, grain, offset), du, dv, edge, true)))
                for (let i = 0; i + 1 < nu; i++) {
                    for (let j = 0; j + 1 < nv; j++) {
                        // the flat middle of a face is one quad; the bevel's quads around it
                        this._quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1], moved[i][j].p, moved[i + 1][j].p, moved[i + 1][j + 1].p, moved[i][j + 1].p)
                    }
                }
                continue
            }
            for (let i = 0; i + 1 < nu; i++) {
                for (let j = 0; j + 1 < nv; j++) {
                    const quad = [moved[i][j], moved[i + 1][j], moved[i + 1][j + 1], moved[i][j + 1]]
                    this.flatTriangle(quad[0].p, quad[1].p, quad[2].p, face.axis, grain, offset, [quad[0].edge, quad[1].edge, quad[2].edge], true)
                    this.flatTriangle(quad[0].p, quad[2].p, quad[3].p, face.axis, grain, offset, [quad[0].edge, quad[2].edge, quad[3].edge], true)
                }
            }
        }
    }

    /** A quad of shared vertices as two triangles, leaving out a triangle of no area (the bevel's collapsed corners) */
    private _quad(a: number, b: number, c: number, d: number, pa: V3, pb: V3, pc: V3, pd: V3): void {
        if (area(pa, pb, pc) > 1e-14) this.triangle(a, b, c)
        if (area(pa, pc, pd) > 1e-14) this.triangle(a, c, d)
    }

    /** A triangle with its own vertices and its plane's normal (no triangle when it has no area) */
    flatTriangle(a: V3, b: V3, c: V3, axis: number, grain: number, offset: V2 = [0, 0], edges: V3 = [0, 0, 0], warped = false): void {
        if (this.shape && !warped) {
            a = this.shape.warp.point(a)
            b = this.shape.warp.point(b)
            c = this.shape.warp.point(c)
        }
        const n = cross(sub(b, a), sub(c, a))
        if (Math.hypot(n[0], n[1], n[2]) <= 1e-14) return
        const [du, dv] = planarDirections(axis, grain)
        const i = this.vertex(a, n, planarUv(a, axis, grain, offset), du, dv, edges[0], true)
        const j = this.vertex(b, n, planarUv(b, axis, grain, offset), du, dv, edges[1], true)
        const k = this.vertex(c, n, planarUv(c, axis, grain, offset), du, dv, edges[2], true)
        this.triangle(i, j, k)
    }

    /** The mesh: f32 arrays, each vertex's tangent (pieceTangents), the weather data */
    finish(): PieceMeshData {
        const n = this.positions.length
        const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = new Float32Array(n * 2)
        let lo = Infinity, hi = -Infinity
        for (let i = 0; i < n; i++) {
            const p = this.positions[i], q = this.normals[i], t = this.uvs[i]
            positions[i * 3] = p[0]
            positions[i * 3 + 1] = p[1]
            positions[i * 3 + 2] = p[2]
            normals[i * 3] = q[0]
            normals[i * 3 + 1] = q[1]
            normals[i * 3 + 2] = q[2]
            uvs[i * 2] = t[0]
            uvs[i * 2 + 1] = t[1]
            if (p[1] < lo) lo = p[1]
            if (p[1] > hi) hi = p[1]
        }
        const weather = new Float32Array(n * 2)
        for (let i = 0; i < n; i++) {
            weather[i * 2] = this.edges[i]
            weather[i * 2 + 1] = hi > lo ? (this.positions[i][1] - lo) / (hi - lo) : 0
        }
        return {positions, normals, uvs, tangents: pieceTangents(positions, normals, this.uvDirections, this.indices), indices: new Uint32Array(this.indices), weather}
    }
}

/**
 * The tangents of a piece's mesh, as mikktspace makes them for planar UVs, without its pass over the mesh (welding,
 * grouping: most of a piece's time): each triangle's ∂P/∂u (vertexTangent with the face's normal and the triangle's
 * UV directions), at each corner projected onto the vertex's normal and weighted by the corner's angle, summed per
 * vertex and normalised; `w` from the vertex's own directions (Bevy's sign). The vertices of a piece are shared exactly
 * where its UVs are continuous (a face's grid), as mikktspace's welding would share them. A vertex no triangle has
 * takes its own directions' tangent.
 */
function pieceTangents(p: Float32Array, nrm: Float32Array, dirs: [V3, V3][], indices: number[]): Float32Array {
    const n = p.length / 3
    const sum = new Float64Array(n * 3)
    const ids = [0, 0, 0]
    for (let k = 0; k < indices.length; k += 3) {
        ids[0] = indices[k]
        ids[1] = indices[k + 1]
        ids[2] = indices[k + 2]
        const a = ids[0] * 3, b = ids[1] * 3, c = ids[2] * 3
        const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2]
        const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2]
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
        const nl = Math.hypot(nx, ny, nz)
        if (nl === 0) continue
        nx /= nl
        ny /= nl
        nz /= nl
        // the triangle's UV directions: its corners' summed (equal on a planar face; along a post's ring, their mean)
        let ux = 0, uy = 0, uz = 0, vx = 0, vy = 0, vz = 0
        for (const i of ids) {
            const [du, dv] = dirs[i]
            ux += du[0]
            uy += du[1]
            uz += du[2]
            vx += dv[0]
            vy += dv[1]
            vz += dv[2]
        }
        // ∂P/∂u on the triangle: n × dv, toward du (vertexTangent's, inline)
        let sx = ny * vz - nz * vy, sy = nz * vx - nx * vz, sz = nx * vy - ny * vx
        let sl = Math.hypot(sx, sy, sz)
        if (sl < 1e-9) {
            const d = nx * ux + ny * uy + nz * uz
            sx = ux - nx * d
            sy = uy - ny * d
            sz = uz - nz * d
            sl = Math.hypot(sx, sy, sz) || 1
        }
        if (sx * ux + sy * uy + sz * uz < 0) sl = -sl
        sx /= sl
        sy /= sl
        sz /= sl
        for (let j = 0; j < 3; j++) {
            const o = ids[j] * 3, o1 = ids[(j + 1) % 3] * 3, o2 = ids[(j + 2) % 3] * 3
            const ax = p[o1] - p[o], ay = p[o1 + 1] - p[o + 1], az = p[o1 + 2] - p[o + 2]
            const bx = p[o2] - p[o], by = p[o2 + 1] - p[o + 1], bz = p[o2 + 2] - p[o + 2]
            const cos = (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1)
            const angle = Math.acos(cos > 1 ? 1 : cos < -1 ? -1 : cos)
            const mx = nrm[o], my = nrm[o + 1], mz = nrm[o + 2], d = mx * sx + my * sy + mz * sz
            const qx = sx - mx * d, qy = sy - my * d, qz = sz - mz * d, ql = Math.hypot(qx, qy, qz)
            if (ql === 0) continue
            sum[o] += qx / ql * angle
            sum[o + 1] += qy / ql * angle
            sum[o + 2] += qz / ql * angle
        }
    }
    const out = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
        const nv: V3 = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]
        const own = vertexTangent(nv, dirs[i][0], dirs[i][1])
        const tx = sum[i * 3], ty = sum[i * 3 + 1], tz = sum[i * 3 + 2], tl = Math.hypot(tx, ty, tz)
        if (tl === 0) out.set(own, i * 4)
        else {
            out[i * 4] = tx / tl
            out[i * 4 + 1] = ty / tl
            out[i * 4 + 2] = tz / tl
            out[i * 4 + 3] = own[3]
        }
    }
    return out
}

function area(a: V3, b: V3, c: V3): number {
    const n = cross(sub(b, a), sub(c, a))
    return Math.hypot(n[0], n[1], n[2]) / 2
}

/**
 * A move of the front (+Z) of a part, growing from nothing at its back (`zBack`) to all of it at its front
 * (`zFront`): `dz(x, y)` at the front, an affine function `a + bx · x + by · y` (a lean or a lift), so planes stay
 * planes. z′ = z + dz(x, y) · s(z), s = (z − zBack) / (zFront − zBack).
 */
export function frontShift(zBack: number, zFront: number, a: number, bx: number, by: number): Deform {
    const depth = zFront - zBack
    const s = (z: number) => (z - zBack) / depth
    const dz = (x: number, y: number) => a + bx * x + by * y
    return {
        point: p => [p[0], p[1], p[2] + dz(p[0], p[1]) * s(p[2])],
        normal: (p, n) => {
            // J = I + e_z · (bx·s, by·s, dz/depth)ᵀ; J^−T · n = n − (n_z / (1 + dz/depth)) · (bx·s, by·s, dz/depth) on the
            // z component's row, i.e. the cofactor form below
            const sv = s(p[2]), g = dz(p[0], p[1]) / depth
            const jzz = 1 + g
            return [n[0] - n[2] * bx * sv / jzz, n[1] - n[2] * by * sv / jzz, n[2] / jzz]
        },
    }
}

/** An affine map as a Deform: p′ = M · p + t (M row-major), the normal by M's inverse transpose (its cofactors) */
export function affine(m: [V3, V3, V3], t: V3 = [0, 0, 0]): Deform {
    const [[a, b, c], [d, e, f], [g, h, i]] = m
    // the cofactor matrix is det · M^−T: the same direction, no division
    const cof: [V3, V3, V3] = [
        [e * i - f * h, f * g - d * i, d * h - e * g],
        [c * h - b * i, a * i - c * g, b * g - a * h],
        [b * f - c * e, c * d - a * f, a * e - b * d],
    ]
    const det = a * cof[0][0] + b * cof[0][1] + c * cof[0][2]
    const s = det < 0 ? -1 : 1
    return {
        point: p => [a * p[0] + b * p[1] + c * p[2] + t[0], d * p[0] + e * p[1] + f * p[2] + t[1], g * p[0] + h * p[1] + i * p[2] + t[2]],
        normal: (_p, n) => [
            s * (cof[0][0] * n[0] + cof[0][1] * n[1] + cof[0][2] * n[2]),
            s * (cof[1][0] * n[0] + cof[1][1] * n[1] + cof[1][2] * n[2]),
            s * (cof[2][0] * n[0] + cof[2][1] * n[1] + cof[2][2] * n[2]),
        ],
    }
}

/**
 * A mesh moved and scaled on each axis so its bounds are exactly the box `[−size/2, size/2]` (normals by the inverse
 * scale, tangents by the scale). The generators build to the box; this takes out what a bevel leaves where a part is
 * leaned or lifted (a lift is measured at the part's end, where its bevel has already curved away: up to a few
 * millimetres) and f32's rounding. An axis whose mesh is more than `tolerance` of its side off is left as it is: there
 * the parameters leave the box's side empty (a frame of braces under a rail, with no posts or plate above), not
 * something to stretch.
 */
export function fitBox(mesh: MeshData, size: readonly number[], tolerance = 0.05): MeshData {
    const p = mesh.positions
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < p.length; i += 3) {
        for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], p[i + k])
            hi[k] = Math.max(hi[k], p[i + k])
        }
    }
    const fits = [0, 1, 2].map(k => Math.max(Math.abs(lo[k] + size[k] / 2), Math.abs(hi[k] - size[k] / 2)) <= tolerance * size[k])
    const scale = [0, 1, 2].map(k => fits[k] ? size[k] / (hi[k] - lo[k]) : 1)
    const base = [0, 1, 2].map(k => fits[k] ? lo[k] : -size[k] / 2)
    for (let i = 0; i < p.length; i += 3) {
        for (let k = 0; k < 3; k++) if (fits[k]) p[i + k] = -size[k] / 2 + (p[i + k] - base[k]) * scale[k]
    }
    // the exact sides (f32 rounding of the scaled values)
    for (let i = 0; i < p.length; i += 3) {
        for (let k = 0; k < 3; k++) {
            if (Math.abs(p[i + k] + size[k] / 2) < 1e-6 * size[k]) p[i + k] = Math.fround(-size[k] / 2)
            if (Math.abs(p[i + k] - size[k] / 2) < 1e-6 * size[k]) p[i + k] = Math.fround(size[k] / 2)
        }
    }
    // tangents are directions on the surface: they scale as positions do (the bitangent's sign is kept)
    const t = mesh.tangents
    for (let i = 0; i < t.length; i += 4) {
        const x = t[i] * scale[0], y = t[i + 1] * scale[1], z = t[i + 2] * scale[2]
        const l = Math.hypot(x, y, z) || 1
        t[i] = x / l
        t[i + 1] = y / l
        t[i + 2] = z / l
    }
    const n = mesh.normals
    for (let i = 0; i < n.length; i += 3) {
        const x = n[i] / scale[0], y = n[i + 1] / scale[1], z = n[i + 2] / scale[2]
        const l = Math.hypot(x, y, z) || 1
        n[i] = x / l
        n[i + 1] = y / l
        n[i + 2] = z / l
    }
    return mesh
}

/**
 * A mesh made along Y turned to stand along X ((x, y, z) → (y, −x, z)) or Z ((x, y, z) → (x, −z, y)): positions,
 * normals and tangents turned (a rotation: the winding and the bitangents' sign hold), the height in the piece taken
 * again from the turned positions
 */
export function turnMesh<M extends MeshData>(mesh: M, axis: 'x' | 'z'): M {
    const turn = (a: Float32Array, stride: number) => {
        for (let i = 0; i < a.length; i += stride) {
            const [x, y, z] = [a[i], a[i + 1], a[i + 2]]
            if (axis === 'x') [a[i], a[i + 1], a[i + 2]] = [y, -x, z]
            else [a[i], a[i + 1], a[i + 2]] = [x, -z, y]
        }
    }
    turn(mesh.positions, 3)
    turn(mesh.normals, 3)
    turn(mesh.tangents, 4)
    const weather = (mesh as Partial<PieceMeshData>).weather
    if (weather) {
        let lo = Infinity, hi = -Infinity
        for (let i = 1; i < mesh.positions.length; i += 3) {
            lo = Math.min(lo, mesh.positions[i])
            hi = Math.max(hi, mesh.positions[i])
        }
        for (let i = 0; i < weather.length / 2; i++) weather[i * 2 + 1] = hi > lo ? (mesh.positions[i * 3 + 1] - lo) / (hi - lo) : 0
    }
    return mesh
}

/** Two deforms, `first` then `second` */
export function composeDeforms(first: Deform, second: Deform): Deform {
    return {
        point: p => second.point(first.point(p)),
        normal: (p, n) => second.normal(first.point(p), first.normal(p, n)),
    }
}

/**
 * A smooth deform from its map alone: the normal by the inverse transpose of the map's Jacobian, taken by central
 * differences (a step of 1e-5 m: exact to ~1e-9 for the smooth maps the pieces use)
 */
export function smoothDeform(point: (p: V3) => V3): Deform {
    const e = 1e-5
    return {
        point,
        normal: (p, n) => {
            // the Jacobian's columns: ∂point/∂x, ∂point/∂y, ∂point/∂z
            const col = [0, 1, 2].map(k => {
                const a: V3 = [...p], b: V3 = [...p]
                a[k] += e
                b[k] -= e
                const pa = point(a), pb = point(b)
                return [0, 1, 2].map(r => (pa[r] - pb[r]) / (2 * e)) as V3
            })
            const m: [V3, V3, V3] = [[col[0][0], col[1][0], col[2][0]], [col[0][1], col[1][1], col[2][1]], [col[0][2], col[1][2], col[2][2]]]
            return affine(m).normal(p, n)
        },
    }
}
