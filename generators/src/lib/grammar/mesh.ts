// Ported from bevy_symbios_shape 0.11.0 src/mesh.rs (MIT, TheJanusStream; LICENSE-bevy_symbios_shape), lines 1–726:
// the procedural meshes of terminals without a registered asset. `build_tapered_cuboid` (boxes, frusta, pyramids),
// `build_round_prism` (cylinders, frusta, cones), the flat faces (`build_triangle_face`, `build_trapezoid_face`,
// `build_polygon_face` with its ear-clipper) and the dispatch on the face profile (`build_profiled_mesh_with`).
//
// Meshes are in unit-mesh space ([−0.5, 0.5] on each axis) and get the scope's extents from the placement's scale
// (transform.ts). `size` only scales the UVs, so one UV unit is one world unit (unless the UVs are stretched).
//
// The data is Bevy's, unconverted: Y up, right-handed, counter-clockwise front faces (three.js's too), and UV
// (0, 0) at the texture's top-left (wgpu's): V grows down the faces. three.ts flips V for three.js's textures.
// All arithmetic is f32, as in Rust (`Math.fround` after every operation); sin and cos are f32 (`libm.sinf`,
// `libm.cosf`), as Rust's `f32::sin_cos`.

import {libm} from './math.js'
import {generateTangentsForMesh} from './mikktspace.js'
import type {FaceProfile} from './model.js'

const f = Math.fround

/** f32 constants as Rust has them: `std::f32::consts::TAU` and `PI` */
const TAU_F32 = f(Math.PI * 2)
const PI_F32 = f(Math.PI)

type V3 = [number, number, number]
type V2 = [number, number]

/**
 * A triangle-list mesh: positions, normals, UVs and tangents per vertex (f32 values), and the indices. `tangents` is
 * `[x, y, z, w]`, `w` the bitangent's sign, as Bevy's `ATTRIBUTE_TANGENT`.
 */
export interface MeshData {
    positions: Float32Array
    normals: Float32Array
    uvs: Float32Array
    tangents: Float32Array
    indices: Uint32Array
}

function meshData(positions: V3[], normals: V3[], uvs: V2[], tangents: [number, number, number, number][], indices: number[]): MeshData {
    return {
        positions: new Float32Array(positions.flat()),
        normals: new Float32Array(normals.flat()),
        uvs: new Float32Array(uvs.flat()),
        tangents: new Float32Array(tangents.flat()),
        indices: new Uint32Array(indices),
    }
}

/** `f32::clamp` (NaN stays NaN; Rust panics when min > max, which no caller here can give) */
function clamp(x: number, lo: number, hi: number): number {
    if (x < lo) x = lo
    if (x > hi) x = hi
    return x
}

/** `f32::max`, `f32::min`: NaN loses */
function maxF32(a: number, b: number): number {
    if (Number.isNaN(a)) return b
    if (Number.isNaN(b)) return a
    return a > b ? a : b
}

function sub3(a: V3, b: V3): V3 {
    return [f(a[0] - b[0]), f(a[1] - b[1]), f(a[2] - b[2])]
}

/** glam's `Vec3::cross` */
function cross3(a: V3, b: V3): V3 {
    return [f(f(a[1] * b[2]) - f(b[1] * a[2])), f(f(a[2] * b[0]) - f(b[2] * a[0])), f(f(a[0] * b[1]) - f(b[0] * a[1]))]
}

function dot3(a: V3, b: V3): number {
    return f(f(f(a[0] * b[0]) + f(a[1] * b[1])) + f(a[2] * b[2]))
}

/** glam's `length_recip`: `1 / sqrt(dot)` */
function lengthRecip(v: V3): number {
    return f(1 / f(Math.sqrt(dot3(v, v))))
}

/** glam's `Vec3::normalize`: `v * length_recip()` */
function normalize(v: V3): V3 {
    const r = lengthRecip(v)
    return [f(v[0] * r), f(v[1] * r), f(v[2] * r)]
}

/** glam's `Vec3::normalize_or_zero` */
function normalizeOrZero(v: V3): V3 {
    const r = lengthRecip(v)
    if (Number.isFinite(r) && r > 0) return [f(v[0] * r), f(v[1] * r), f(v[2] * r)]
    return [0, 0, 0]
}

/**
 * The outward normal of a quad with counter-clockwise vertices (seen from outside): `(b − a) × (c − a)`, normalized.
 * The fourth vertex is unused.
 */
function faceNormal(a: V3, b: V3, c: V3, _d: V3): V3 {
    return normalize(cross3(sub3(b, a), sub3(c, a)))
}

/** Tangents from mikktspace (`Mesh::generate_tangents`), or `[1, 0, 0, 1]` for every vertex when any is NaN */
function withGeneratedTangents(positions: V3[], normals: V3[], uvs: V2[], indices: number[]): MeshData {
    let tangents = generateTangentsForMesh(positions, normals, uvs, indices)
    if (tangents.some(t => t.some(x => Number.isNaN(x)))) tangents = positions.map(() => [1, 0, 0, 1])
    return meshData(positions, normals, uvs, tangents, indices)
}

/**
 * A tapered prism in the unit box (`build_tapered_cuboid`): `taper` 0 is a box, 1 a pyramid (the top corners meet at
 * the apex), between them a frustum. 24 vertices (4 per face, for flat normals); 36 indices, or 18 for a pyramid (its
 * degenerate triangles are left out: mikktspace would give NaN tangents on the apex). UVs: one unit per world unit
 * (`size`), or [0, 1] stretched; U runs left to right as seen from outside each face, V from the top (0) down.
 */
export function buildTaperedCuboid(taperIn: number, size: V3, stretchUvs: boolean): MeshData {
    const taper = clamp(f(taperIn), 0, 1)
    // how much each top corner moves inward on X and Z
    const shrink = f(taper * 0.5)
    const b0: V3 = [-0.5, -0.5, -0.5] // front-left
    const b1: V3 = [0.5, -0.5, -0.5] // front-right
    const b2: V3 = [0.5, -0.5, 0.5] // back-right
    const b3: V3 = [-0.5, -0.5, 0.5] // back-left
    const t0: V3 = [f(-0.5 + shrink), 0.5, f(-0.5 + shrink)]
    const t1: V3 = [f(0.5 - shrink), 0.5, f(-0.5 + shrink)]
    const t2: V3 = [f(0.5 - shrink), 0.5, f(0.5 - shrink)]
    const t3: V3 = [f(-0.5 + shrink), 0.5, f(0.5 - shrink)]
    const normalBottom: V3 = [0, -1, 0] // Vec3::NEG_Y
    const normalTop: V3 = [0, 1, 0]
    const frontN = faceNormal(b1, b0, t0, t1) // −Z
    const backN = faceNormal(b3, b2, t2, t3) // +Z
    const leftN = faceNormal(b0, b3, t3, t0) // −X
    const rightN = faceNormal(b2, b1, t1, t2) // +X
    const positions: V3[] = [
        b0, b1, b2, b3, // bottom, counter-clockwise from below
        t0, t3, t2, t1, // top, from above
        b1, b0, t0, t1, // front (−Z)
        b3, b2, t2, t3, // back (+Z)
        b0, b3, t3, t0, // left (−X)
        b2, b1, t1, t2, // right (+X)
    ].map(p => [...p] as V3)
    const normals: V3[] = [normalBottom, normalTop, frontN, backN, leftN, rightN].flatMap(n => [n, n, n, n]).map(n => [...n] as V3)
    const [w, h, d] = stretchUvs ? [1, 1, 1] : [f(size[0]), f(size[1]), f(size[2])]
    const s = shrink
    const uvs: V2[] = [
        [0, 0], [w, 0], [w, d], [0, d], // bottom: U→X, V→Z
        [0, 0], [0, d], [w, d], [w, 0], // top
        [0, h], [w, h], [f(f(1 - s) * w), 0], [f(s * w), 0], // front: the top narrows with the taper
        [0, h], [w, h], [f(f(1 - s) * w), 0], [f(s * w), 0], // back
        [0, h], [d, h], [f(f(1 - s) * d), 0], [f(s * d), 0], // left
        [0, h], [d, h], [f(f(1 - s) * d), 0], [f(s * d), 0], // right
    ]
    // a pyramid: the top face is a point and each side's second triangle a line
    const isPyramid = taper >= f(1 - f(1e-5))
    const indices: number[] = []
    for (let face = 0; face < 6; face++) {
        const b = face * 4
        // the top face: completely degenerate; a side: only its valid triangle; else (the bottom too) the quad
        if (isPyramid && face === 1) continue
        if (isPyramid && face >= 2) indices.push(b, b + 1, b + 2)
        else indices.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
    return withGeneratedTangents(positions, normals, uvs, indices)
}

/** The mesh of a terminal's face profile with box sections (`build_profiled_mesh`). */
export function buildProfiledMesh(profile: FaceProfile, size: V3, stretchUvs: boolean): MeshData {
    return buildProfiledMeshWith(profile, size, stretchUvs, 0)
}

/**
 * The mesh of a terminal's face profile (`build_profiled_mesh_with`). `roundSegments` ≥ 3 makes the volume profiles
 * (`Rectangle`, `Taper`) round: an elliptical prism inscribed in the scope (a cylinder, a frustum, a cone at taper 1);
 * 0 (or 1, 2) keeps boxes. The flat profiles (`Triangle`, `Trapezoid`, `Polygon`) ignore it.
 */
export function buildProfiledMeshWith(profile: FaceProfile, size: V3, stretchUvs: boolean, roundSegments: number): MeshData {
    if (roundSegments >= 3) {
        if (profile === 'Rectangle') return buildRoundPrism(0, size, stretchUvs, roundSegments)
        if (typeof profile !== 'string' && 'Taper' in profile) return buildRoundPrism(f(profile.Taper), size, stretchUvs, roundSegments)
    }
    if (profile === 'Rectangle') return buildTaperedCuboid(0, size, stretchUvs)
    if ('Taper' in profile) return buildTaperedCuboid(f(profile.Taper), size, stretchUvs)
    if ('Triangle' in profile) return buildTriangleFace(f(profile.Triangle.peak_offset), size, stretchUvs)
    if ('Trapezoid' in profile) return buildTrapezoidFace(f(profile.Trapezoid.top_width), f(profile.Trapezoid.offset_x), size, stretchUvs)
    return buildPolygonFace(profile.Polygon, size, stretchUvs)
}

/**
 * An elliptical prism (cylinder, frustum, cone) inscribed in the unit box (`build_round_prism`): `taper` 0 a
 * cylinder, 1 a cone; `segments` clamped to [3, 256]. Side U runs around the circumference (its length in metres by
 * Ramanujan's ellipse perimeter), V from the top (0) down; the caps are planar (x, z) in metres. The seam vertex is
 * doubled. Tangents are its own (not mikktspace).
 */
export function buildRoundPrism(taperIn: number, size: V3, stretchUvs: boolean, segmentsIn: number): MeshData {
    const taper = clamp(f(taperIn), 0, 1)
    const segments = Math.min(Math.max(segmentsIn, 3), 256)
    const topScale = f(1 - taper)
    const apex = topScale <= f(1e-6)
    // radii in unit space; the world extents come from the placement's scale
    const r = 0.5
    const rxWorld = f(Math.abs(f(size[0])) * 0.5), rzWorld = f(Math.abs(f(size[2])) * 0.5)
    // Ramanujan's ellipse perimeter: the U span that keeps the texel density of flat walls
    let perimeter: number
    {
        const a = rxWorld, b = rzWorld
        if (a <= 0 && b <= 0) perimeter = 0
        else {
            const ab = f(a + b)
            const h = f(f(f(a - b) * f(a - b)) / maxF32(f(ab * ab), f(1e-12)))
            const t = f(f(3 * h) / f(10 + f(Math.sqrt(f(4 - f(3 * h))))))
            perimeter = f(f(PI_F32 * ab) * f(1 + t))
        }
    }
    const [uSpan, vSpan] = stretchUvs ? [1, 1] : [perimeter, Math.abs(f(size[1]))]
    const positions: V3[] = [], normals: V3[] = [], uvs: V2[] = [], tangents: [number, number, number, number][] = [], indices: number[] = []
    // ── the side: the silhouette's slope tilts the normals up
    const slopeY = f(r * taper)
    const sideBase = 0
    for (let i = 0; i <= segments; i++) {
        const fr = f(i / segments)
        const ang = f(fr * TAU_F32)
        const sinA = libm.sinf(ang), cosA = libm.cosf(ang)
        const bx = f(r * cosA), bz = f(r * sinA)
        const tx = f(bx * topScale), tz = f(bz * topScale)
        let n = normalizeOrZero([cosA, slopeY, sinA])
        if (dot3(n, n) < f(1e-12)) n = [cosA, 0, sinA]
        // the circumferential tangent (the way U grows)
        const t: V3 = [-sinA, 0, cosA]
        // bottom then top, so the quads index in pairs
        positions.push([bx, -0.5, bz])
        normals.push([...n] as V3)
        uvs.push([f(fr * uSpan), vSpan])
        tangents.push([t[0], t[1], t[2], 1])
        positions.push([tx, 0.5, tz])
        normals.push([...n] as V3)
        uvs.push([f(fr * uSpan), 0])
        tangents.push([t[0], t[1], t[2], 1])
    }
    for (let i = 0; i < segments; i++) {
        const b0 = sideBase + i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3
        // counter-clockwise from outside, as the normals
        if (apex) indices.push(b0, t0, b1)
        else indices.push(b0, t1, b1, b0, t0, t1)
    }
    // ── the caps
    const pushCap = (y: number, capScale: number, up: boolean) => {
        if (capScale <= f(1e-6)) return
        const base = positions.length
        const n = up ? 1 : -1
        // the centre, then the ring
        positions.push([0, y, 0])
        normals.push([0, n, 0])
        uvs.push([0, 0])
        tangents.push([1, 0, 0, 1])
        for (let i = 0; i <= segments; i++) {
            const ang = f(f(i / segments) * TAU_F32)
            const sinA = libm.sinf(ang), cosA = libm.cosf(ang)
            positions.push([f(f(r * cosA) * capScale), y, f(f(r * sinA) * capScale)])
            normals.push([0, n, 0])
            uvs.push(stretchUvs
                ? [f(0.5 + f(f(cosA * 0.5) * capScale)), f(0.5 + f(f(sinA * 0.5) * capScale))]
                : [f(f(cosA * rxWorld) * capScale), f(f(sinA * rzWorld) * capScale)])
            tangents.push([1, 0, 0, 1])
        }
        for (let i = 0; i < segments; i++) {
            const a = base + 1 + i, b = base + 2 + i
            // counter-clockwise from the side the cap faces
            if (up) indices.push(base, b, a)
            else indices.push(base, a, b)
        }
    }
    pushCap(-0.5, 1, false)
    pushCap(0.5, topScale, true)
    return meshData(positions, normals, uvs, tangents, indices)
}

/**
 * A flat triangle in the XY plane (`build_triangle_face`): the eave corners (±0.5, −0.5) and the apex
 * (`peakOffset` − 0.5, 0.5); a front (+Z) and a back (−Z) face. U 0…`size.x` left to right, V 0 at the apex.
 */
export function buildTriangleFace(peakOffsetIn: number, size: V3, stretchUvs: boolean): MeshData {
    const peakOffset = clamp(f(peakOffsetIn), 0, 1)
    const [w, h] = stretchUvs ? [1, 1] : [f(size[0]), f(size[1])]
    const v0: V3 = [-0.5, -0.5, 0], v1: V3 = [0.5, -0.5, 0], v2: V3 = [f(peakOffset - 0.5), 0.5, 0]
    const positions = [v0, v1, v2, v0, v1, v2]
    const nf: V3 = [0, 0, 1], nb: V3 = [0, 0, -1]
    const normals = [nf, nf, nf, nb, nb, nb]
    const u0: V2 = [0, h], u1: V2 = [w, h], u2: V2 = [f(peakOffset * w), 0]
    const uvs = [u0, u1, u2, u0, u1, u2]
    // front: 0→1→2 (counter-clockwise from +Z); back: 3→5→4
    const indices = [0, 1, 2, 3, 5, 4]
    // U along +X and V down: the front's handedness is −1, the back's +1
    const tangents: [number, number, number, number][] = [[1, 0, 0, -1], [1, 0, 0, -1], [1, 0, 0, -1], [1, 0, 0, 1], [1, 0, 0, 1], [1, 0, 0, 1]]
    return meshData(positions, normals, uvs, tangents, indices)
}

/**
 * A flat trapezoid in the XY plane (`build_trapezoid_face`, hip slopes): the eave (±0.5, −0.5) and the ridge from
 * `offsetX` − 0.5 to `offsetX` + `topWidth` − 0.5 at 0.5; a front and a back face.
 */
export function buildTrapezoidFace(topWidthIn: number, offsetXIn: number, size: V3, stretchUvs: boolean): MeshData {
    const topWidth = clamp(f(topWidthIn), 0, 1)
    const offsetX = clamp(f(offsetXIn), 0, maxF32(f(1 - topWidth), 0))
    const [w, h] = stretchUvs ? [1, 1] : [f(size[0]), f(size[1])]
    const v0: V3 = [-0.5, -0.5, 0] // bottom-left eave
    const v1: V3 = [0.5, -0.5, 0] // bottom-right eave
    const v2: V3 = [f(f(offsetX + topWidth) - 0.5), 0.5, 0] // top-right ridge
    const v3: V3 = [f(offsetX - 0.5), 0.5, 0] // top-left ridge
    const positions = [v0, v1, v2, v3, v0, v1, v2, v3]
    const nf: V3 = [0, 0, 1], nb: V3 = [0, 0, -1]
    const normals = [nf, nf, nf, nf, nb, nb, nb, nb]
    const uv0: V2 = [0, h], uv1: V2 = [w, h], uv2: V2 = [f(f(offsetX + topWidth) * w), 0], uv3: V2 = [f(offsetX * w), 0]
    const uvs = [uv0, uv1, uv2, uv3, uv0, uv1, uv2, uv3]
    // front: [0,1,2, 0,2,3]; back (reversed): [4,6,5, 4,7,6]
    const indices = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]
    const tangents: [number, number, number, number][] = [...Array(4).fill([1, 0, 0, -1]), ...Array(4).fill([1, 0, 0, 1])]
    return meshData(positions, normals, uvs, tangents, indices)
}

/**
 * A flat polygon from points in normalized scope coordinates ([0, 1]², X the eave's left to right, Y the eave up)
 * (`build_polygon_face`): made counter-clockwise, ear-clipped, a front and a back face. Fewer than 3 points, or no
 * triangles, gives the box (`buildTaperedCuboid(0, …)`).
 */
export function buildPolygonFace(pts: readonly (readonly [number, number])[], size: V3, stretchUvs: boolean): MeshData {
    if (pts.length < 3) return buildTaperedCuboid(0, size, stretchUvs)
    const [w, h] = stretchUvs ? [1, 1] : [f(size[0]), f(size[1])]
    const scopePts: V2[] = pts.map(p => [f(p[0]), f(p[1])])
    // counter-clockwise for the ear-clipper (Rust's f32 sum starts at −0.0)
    let area = -0
    for (let i = 0; i < scopePts.length; i++) {
        const j = (i + 1) % scopePts.length
        area = f(area + f(f(scopePts[i][0] * scopePts[j][1]) - f(scopePts[j][0] * scopePts[i][1])))
    }
    area = f(area * 0.5)
    const ccw = area < 0 ? scopePts.slice().reverse() : scopePts.slice()
    const tris = earClip(ccw)
    if (tris.length === 0) return buildTaperedCuboid(0, size, stretchUvs)
    const n = ccw.length
    const positions: V3[] = [...ccw, ...ccw].map(p => [f(p[0] - 0.5), f(p[1] - 0.5), 0])
    const normals: V3[] = [...Array(n).fill([0, 0, 1]), ...Array(n).fill([0, 0, -1])]
    // U = x · w, V = (1 − y) · h: 0 at the ridge, h at the eave
    const uvs: V2[] = [...ccw, ...ccw].map(p => [f(p[0] * w), f(f(1 - p[1]) * h)])
    const tangents: [number, number, number, number][] = [...Array(n).fill([1, 0, 0, -1]), ...Array(n).fill([1, 0, 0, 1])]
    const indices = [...tris.flat(), ...tris.flatMap(([a, b, c]) => [a + n, c + n, b + n])]
    return meshData(positions, normals, uvs, tangents, indices)
}

/** The 2-D cross product */
function cross2(a: V2, b: V2): number {
    return f(f(a[0] * b[1]) - f(a[1] * b[0]))
}

function sub2(a: V2, b: V2): V2 {
    return [f(a[0] - b[0]), f(a[1] - b[1])]
}

/** Whether `p` is strictly inside the counter-clockwise triangle (a, b, c) */
function pointInTri(p: V2, a: V2, b: V2, c: V2): boolean {
    return cross2(sub2(b, a), sub2(p, a)) > 0 && cross2(sub2(c, b), sub2(p, b)) > 0 && cross2(sub2(a, c), sub2(p, c)) > 0
}

/**
 * O(n²) ear-clipping of a simple counter-clockwise polygon (`ear_clip`): triangles as index triples, counter-
 * clockwise. A degenerate polygon stops the clipping rather than looping.
 */
export function earClip(verts: V2[]): [number, number, number][] {
    const n = verts.length
    if (n < 3) return []
    if (n === 3) return [[0, 1, 2]]
    const active = verts.map((_, i) => i)
    const tris: [number, number, number][] = []
    let safety = n * n + n // against an endless loop on degenerate input
    while (active.length > 3 && safety > 0) {
        safety--
        const m = active.length
        let clipped = false
        for (let i = 0; i < m; i++) {
            const ia = active[(i + m - 1) % m], ib = active[i], ic = active[(i + 1) % m]
            const a = verts[ia], b = verts[ib], c = verts[ic]
            // reflex (right-turning) vertices are not ears
            if (cross2(sub2(b, a), sub2(c, b)) <= 0) continue
            // an ear has no other active vertex strictly inside it
            const isEar = !active.some(j => j !== ia && j !== ib && j !== ic && pointInTri(verts[j], a, b, c))
            if (!isEar) continue
            tris.push([ia, ib, ic])
            active.splice(i, 1)
            clipped = true
            break
        }
        // a degenerate polygon: stop rather than loop forever
        if (!clipped) break
    }
    if (active.length === 3) tris.push([active[0], active[1], active[2]])
    return tris
}

/**
 * The mesh of a scope's footprint (threepipe's, not bevy_symbios_shape's; `Scope.footprint`, points `[u, w]` in
 * normalized [0, 1]², counter-clockwise seen from above), in the unit box like the others: a prism of the polygon
 * (`size.y` > 0), its caps ear-clipped and a flat quad per edge, or with `taperIn` > 0 a frustum of it (the top
 * scaled to the polygon's centroid, a pyramid at 1: the sides then triangles, no top); a flat polygon at y = 0 seen
 * from both sides when `size.y` is 0. UVs in metres (or [0, 1] stretched): the caps planar (U along X, V along Z, as
 * `buildTaperedCuboid`'s top), the sides U around the perimeter (so a texture runs on round a curved outline), V from
 * the top (0) down. Normals flat per face; tangents along U (the caps' X, each side's edge). Fewer than 3 points or no
 * cap triangles: the box.
 */
export function buildFootprintMesh(fp: readonly (readonly [number, number])[], taperIn: number, size: V3, stretchUvs: boolean): MeshData {
    if (fp.length < 3) return buildTaperedCuboid(taperIn, size, stretchUvs)
    // the caps' triangles: the ear-clipper takes counter-clockwise points in its plane, (u, −w) here
    const tris = earClip(fp.map(([u, w]) => [f(u), f(-w)] as V2))
    if (tris.length === 0) return buildTaperedCuboid(taperIn, size, stretchUvs)
    const n = fp.length
    const sx = Math.abs(size[0]), sy = Math.abs(size[1]), sz = Math.abs(size[2])
    const [cw, cd] = stretchUvs ? [1, 1] : [sx, sz]
    const positions: V3[] = [], normals: V3[] = [], uvs: V2[] = [], tangents: [number, number, number, number][] = [], indices: number[] = []
    const cap = (y: number, up: boolean, ring: V2[]) => {
        const base = positions.length
        for (const [u, w] of ring) {
            positions.push([f(u - 0.5), y, f(w - 0.5)])
            normals.push([0, up ? 1 : -1, 0])
            uvs.push([f(u * cw), f(w * cd)])
            tangents.push([1, 0, 0, up ? -1 : 1])
        }
        for (const [a, b, c] of tris) indices.push(...up ? [base + a, base + b, base + c] : [base + a, base + c, base + b])
    }
    const ring: V2[] = fp.map(([u, w]) => [u, w])
    if (!(sy > 0)) {
        cap(0, true, ring)
        cap(0, false, ring)
        return meshData(positions, normals, uvs, tangents, indices)
    }
    const taper = clamp(taperIn, 0, 1)
    const scale = 1 - taper
    const apex = scale <= 1e-5
    // the area centroid, for the taper's top
    let a2 = 0, cx = 0, cz = 0
    for (let i = 0; i < n; i++) {
        const [u0, w0] = fp[i], [u1, w1] = fp[(i + 1) % n]
        const cr = u0 * w1 - u1 * w0
        a2 += cr
        cx += (u0 + u1) * cr
        cz += (w0 + w1) * cr
    }
    const [mu, mw] = Math.abs(a2) > 1e-12 ? [cx / (3 * a2), cz / (3 * a2)] : [0.5, 0.5]
    const top: V2[] = ring.map(([u, w]) => [mu + (u - mu) * scale, mw + (w - mw) * scale])
    cap(-0.5, false, ring)
    if (!apex) cap(0.5, true, top)
    // the sides: U the perimeter run in metres, each side planar
    const world = (u: number, y: number, w: number): V3 => [u * sx, y * sy, w * sz]
    let run = 0
    let perimeter = 0
    for (let i = 0; i < n; i++) {
        const [u0, w0] = fp[i], [u1, w1] = fp[(i + 1) % n]
        perimeter += Math.hypot((u1 - u0) * sx, (w1 - w0) * sz)
    }
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const b0 = ring[i], b1 = ring[j], t0 = top[i], t1 = top[j]
        const p0: V3 = [b0[0] - 0.5, -0.5, b0[1] - 0.5], p1: V3 = [b1[0] - 0.5, -0.5, b1[1] - 0.5]
        const q0: V3 = [t0[0] - 0.5, 0.5, t0[1] - 0.5], q1: V3 = [t1[0] - 0.5, 0.5, t1[1] - 0.5]
        const w0 = world(b0[0], 0, b0[1]), w1 = world(b1[0], 0, b1[1])
        const len = Math.hypot(w1[0] - w0[0], w1[2] - w0[2])
        if (len <= 1e-12) continue
        // the edge's direction in metres, for U along it; the slant height for V
        const ex = (w1[0] - w0[0]) / len, ez = (w1[2] - w0[2]) / len
        const along = (p: V2) => {
            const q = world(p[0], 0, p[1])
            return (q[0] - w0[0]) * ex + (q[2] - w0[2]) * ez
        }
        const mid = world((t0[0] + t1[0]) / 2, 1, (t0[1] + t1[1]) / 2), mid0 = world((b0[0] + b1[0]) / 2, 0, (b0[1] + b1[1]) / 2)
        const slant = Math.hypot(mid[0] - mid0[0], mid[1] - mid0[1], mid[2] - mid0[2])
        const uScale = stretchUvs ? (perimeter > 0 ? 1 / perimeter : 0) : 1
        const vMax = stretchUvs ? 1 : slant
        const normal = normalizeOrZero(cross3(sub3(p1, p0), sub3(q0, p0)))
        // the tangent: the edge's direction in the unit box
        const tan = normalizeOrZero(sub3(p1, p0))
        const base = positions.length
        const corners: [V3, number, number][] = apex
            ? [[p0, run, vMax], [p1, run + len, vMax], [q0, run + along(t0), 0]]
            : [[p0, run, vMax], [p1, run + len, vMax], [q1, run + along(t1), 0], [q0, run + along(t0), 0]]
        for (const [p, u, v] of corners) {
            positions.push([f(p[0]), f(p[1]), f(p[2])])
            normals.push(normal)
            uvs.push([f(u * uScale), f(v)])
            tangents.push([tan[0], tan[1], tan[2], -1])
        }
        if (apex) indices.push(base, base + 1, base + 2)
        else indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
        run += len
    }
    return meshData(positions, normals, uvs, tangents, indices)
}
