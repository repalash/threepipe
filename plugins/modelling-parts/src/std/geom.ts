/**
 * Shared geometry of the standard parts: closed shells built from rings of a 2D outline (lofts), hollow lofts
 * (tubes), revolutions and sweeps, merged into one `MeshData` with named face groups. Every shell is oriented so its
 * faces wind outwards (positive signed volume), so a part is a closed, outward solid whatever the order its
 * outline came in.
 *
 * Units are metres. Outlines are 2D point lists `[u, v]`, counter-clockwise; a {@link Frame} places them in 3D:
 * world = u * A + v * B + c * C.
 */

import {MeshData, primitiveSweep} from '@threepipe/mesh-kernel'
import type {Vec3} from '../types'
import {revolve} from '../revolve'

export type Pt = [number, number]

export interface Frame {A: Vec3, B: Vec3, C: Vec3}

/** Outlines in the ground plane, extruded up +y: u is x, v is -z, so a counter-clockwise outline faces +y. */
export const PLAN_Y: Frame = {A: [1, 0, 0], B: [0, 0, -1], C: [0, 1, 0]}
/** Sections in the x-y plane, extruded along +z. */
export const SECTION_Z: Frame = {A: [1, 0, 0], B: [0, 1, 0], C: [0, 0, 1]}
/** Sections in the z-y plane, extruded along +x (a board lying along x). */
export const SECTION_X: Frame = {A: [0, 0, 1], B: [0, 1, 0], C: [1, 0, 0]}

export interface Shell {
    positions: number[]
    faces: number[][]
    /** Face group of every face of this shell (a part's named sets: `top`, `knuckle`, `thread` ...). */
    group?: string
}

/** Detail per level of detail: `pick(lod, [a, b, c])`. */
export function pick<T>(lod: number | undefined, values: [T, T, T]): T {
    return values[Math.max(0, Math.min(2, Math.round(lod ?? 0)))]
}

export function place(pts: Pt[], f: Frame, c: number, shift: (p: Pt, i: number) => number = () => 0): Vec3[] {
    return pts.map((p, i) => {
        const cc = c + shift(p, i)
        return [p[0] * f.A[0] + p[1] * f.B[0] + cc * f.C[0], p[0] * f.A[1] + p[1] * f.B[1] + cc * f.C[1], p[0] * f.A[2] + p[1] * f.B[2] + cc * f.C[2]]
    })
}

/**
 * Rings of the same point count bridged by quads, in order; the first and last rings closed by n-gons (`caps`).
 * With `loop`, the last ring bridges back to the first (a torus-like closed loop) and nothing is capped.
 */
export function loft(rings: Vec3[][], o: {caps?: boolean, loop?: boolean, group?: string} = {}): Shell {
    const n = rings[0].length
    const positions: number[] = []
    for (const r of rings) {
        if (r.length !== n) throw new Error('loft: every ring needs the same number of points')
        for (const p of r) positions.push(p[0], p[1], p[2])
    }
    const faces: number[][] = []
    const bands = o.loop ? rings.length : rings.length - 1
    for (let k = 0; k < bands; k++) {
        const a = k * n, b = ((k + 1) % rings.length) * n
        for (let i = 0; i < n; i++) {
            const i2 = (i + 1) % n
            faces.push([a + i, a + i2, b + i2, b + i])
        }
    }
    const closed = o.loop || (o.caps ?? true)
    if (closed && !o.loop) {
        faces.push(Array.from({length: n}, (_, i) => n - 1 - i))
        faces.push(Array.from({length: n}, (_, i) => (rings.length - 1) * n + i))
    }
    // only a closed shell has a meaningful volume to orient by; an open one is returned as built
    return closed ? orient({positions, faces, group: o.group}) : {positions, faces, group: o.group}
}

/**
 * A hollow loft: outer rings and inner rings of the same point count, the wall between them closed at both ends by
 * quads (a tube with its bore open).
 */
export function hollowLoft(outer: Vec3[][], inner: Vec3[][], group?: string): Shell {
    if (outer.length !== inner.length) throw new Error('hollowLoft: as many inner rings as outer')
    const n = outer[0].length
    const o = loft(outer, {caps: false}), i = loft(inner, {caps: false})
    // both walls are built the same way round; the inner one faces into the bore, so it is reversed
    const iFaces = i.faces.map(f => [...f].reverse())
    const positions = [...o.positions, ...i.positions]
    const off = o.positions.length / 3
    const faces = [...o.faces, ...iFaces.map(f => f.map(v => v + off))]
    const last = (outer.length - 1) * n
    for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n
        faces.push([k2, k, off + k, off + k2]) // start end
        faces.push([last + k, last + k2, off + last + k2, off + last + k]) // far end
    }
    return orient({positions, faces, group})
}

/** A surface of revolution about +y (see {@link revolve}), closed: profile `[radius, y]` from the axis to the axis. */
export function revolved(profile: Pt[], segments: number, group?: string): Shell {
    return orient({...fromMesh(revolve({profile, segments, caps: true}).mesh), group})
}

/** A section swept along a path ({@link primitiveSweep}), the open ends capped. */
export function swept(path: Vec3[], profile: Pt[], o: {closed?: boolean, group?: string} = {}): Shell {
    const mesh = primitiveSweep({path, profile, closed: o.closed, capEnds: !o.closed})
    return orient({...fromMesh(mesh), group: o.group})
}

export function fromMesh(mesh: MeshData): Shell {
    const positions = Array.from(mesh.positions)
    const faces: number[][] = []
    const off = mesh.faceOffsets, cv = mesh.cornerVerts
    for (let f = 0; f < mesh.facesNum; f++) {
        const face: number[] = []
        for (let c = off[f]; c < off[f + 1]; c++) face.push(cv[c])
        faces.push(face)
    }
    return {positions, faces}
}

/** Signed volume by the divergence theorem over a fan of each face: positive when the faces wind outwards. */
export function signedVolume(s: Shell): number {
    const P = s.positions
    let v = 0
    for (const f of s.faces) {
        const a = 3 * f[0]
        for (let k = 1; k < f.length - 1; k++) {
            const b = 3 * f[k], c = 3 * f[k + 1]
            v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6
        }
    }
    return v
}

/** Flip every face when the shell winds inwards. */
export function orient(s: Shell): Shell {
    return signedVolume(s) < 0 ? {...s, faces: s.faces.map(f => [...f].reverse())} : s
}

export function transformShell(s: Shell, m: (p: Vec3) => Vec3): Shell {
    const positions: number[] = []
    for (let i = 0; i < s.positions.length; i += 3) positions.push(...m([s.positions[i], s.positions[i + 1], s.positions[i + 2]]))
    return orient({...s, positions})
}

export const translate = (s: Shell, t: Vec3) => transformShell(s, p => [p[0] + t[0], p[1] + t[1], p[2] + t[2]])

/** Rotation about +y by `a` radians (x towards -z for positive a, right-handed). */
export const rotateY = (s: Shell, a: number) => transformShell(s, p => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)])

/** Merge shells into one mesh; `groups[name].faces` lists the faces of the shells with that group. */
export function assemble(shells: Shell[]): {mesh: MeshData, groups: Record<string, {faces: number[]}>} {
    const positions: number[] = []
    const faces: number[][] = []
    const groups: Record<string, {faces: number[]}> = {}
    for (const s of shells) {
        const off = positions.length / 3
        positions.push(...s.positions)
        for (const f of s.faces) {
            if (s.group) (groups[s.group] ??= {faces: []}).faces.push(faces.length)
            faces.push(f.map(v => v + off))
        }
    }
    return {mesh: MeshData.fromFaces({positions, faces}), groups}
}

// ---- outlines (counter-clockwise)

export function circle(r: number, n: number, phase = 0): Pt[] {
    return Array.from({length: n}, (_, i) => {
        const a = phase + i / n * Math.PI * 2
        return [r * Math.cos(a), r * Math.sin(a)] as Pt
    })
}

/** A rounded rectangle centred on the origin, `n` + 1 points per corner (n 0: sharp corners, 4 points). */
export function rect(w: number, h: number, r = 0, n = 4): Pt[] {
    r = Math.max(0, Math.min(r, w / 2 - 1e-9, h / 2 - 1e-9))
    if (r === 0 || n === 0) return [[w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2]]
    const out: Pt[] = []
    const corners: [number, number, number][] = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]]
    for (const [cx, cy, a0] of corners) {
        for (let k = 0; k <= n; k++) {
            const a = (a0 + 90 * k / n) * Math.PI / 180
            out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
        }
    }
    return out
}

/** A regular polygon with `sides` corners, a flat side facing +u when `flat` (a hex nut seen from above). */
export function polygon(sides: number, acrossFlats: number, flat = true): Pt[] {
    const R = acrossFlats / 2 / Math.cos(Math.PI / sides)
    return circle(R, sides, flat ? Math.PI / sides : 0)
}

/** A quarter arc from angle a0 to a1 (degrees) round (cx, cy), `n` segments, both ends included. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number): Pt[] {
    if (r <= 0 || n <= 0) return [[cx, cy]]
    return Array.from({length: n + 1}, (_, k) => {
        const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt
    })
}

/**
 * An equal or unequal angle (L) section: legs `a` along u and `b` along v from the heel at the origin, thickness
 * `t`, root radius `r1`, toe radius `r2`.
 */
export function angleSection(a: number, b: number, t: number, r1: number, r2: number, n: number): Pt[] {
    return [
        [0, 0], [a, 0],
        ...arc(a - r2, t - r2, r2, 0, 90, n),
        ...arc(t + r1, t + r1, r1, 270, 180, n),
        ...arc(t - r2, b - r2, r2, 0, 90, n),
        [0, b],
    ].filter((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-9) as Pt[]
}

/** A channel (C) section opening towards +u: height `h` along v, flange width `b`, web `tw`, flange `tf`, root `r`. */
export function channelSection(h: number, b: number, tw: number, tf: number, r: number, n: number): Pt[] {
    const y0 = -h / 2, y1 = h / 2
    return [
        [0, y0], [b, y0], [b, y0 + tf],
        ...arc(tw + r, y0 + tf + r, r, 270, 180, n),
        ...arc(tw + r, y1 - tf - r, r, 180, 90, n),
        [b, y1 - tf], [b, y1], [0, y1],
    ]
}

/** An I section (IPE, HE): height `h` along v, flange width `b`, web `tw`, flange `tf`, root radius `r`. */
export function iSection(h: number, b: number, tw: number, tf: number, r: number, n: number): Pt[] {
    const x = tw / 2, y0 = -h / 2, y1 = h / 2
    return [
        [-b / 2, y0], [b / 2, y0], [b / 2, y0 + tf],
        ...arc(x + r, y0 + tf + r, r, 270, 180, n),
        ...arc(x + r, y1 - tf - r, r, 180, 90, n),
        [b / 2, y1 - tf], [b / 2, y1], [-b / 2, y1], [-b / 2, y1 - tf],
        ...arc(-x - r, y1 - tf - r, r, 90, 0, n),
        ...arc(-x - r, y0 + tf + r, r, 0, -90, n),
        [-b / 2, y0 + tf],
    ]
}

/**
 * A polyline with its inner corners replaced by arcs of `radius` (clamped to half the shorter neighbouring segment),
 * `steps` segments per arc. A handrail, a hairpin leg, a D handle.
 */
export function filletPath(points: Vec3[], radius: number, steps: number): Vec3[] {
    if (points.length < 3 || radius <= 0 || steps <= 0) return points
    const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
    const out: Vec3[] = [points[0]]
    for (let i = 1; i < points.length - 1; i++) {
        const p = points[i], a = sub(points[i - 1], p), b = sub(points[i + 1], p)
        const la = len(a), lb = len(b)
        const ua: Vec3 = [a[0] / la, a[1] / la, a[2] / la], ub: Vec3 = [b[0] / lb, b[1] / lb, b[2] / lb]
        const cos = Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2]))
        const theta = Math.acos(cos) // the angle between the two legs
        if (theta > Math.PI - 1e-6) { out.push(p); continue } // straight
        // the arc tangent to both legs: its tangent points d from the corner, its centre on the bisector
        const d = Math.min(radius / Math.tan(theta / 2), la / 2, lb / 2)
        const r = d * Math.tan(theta / 2) // the radius that fits when the legs are short
        const p0: Vec3 = [p[0] + ua[0] * d, p[1] + ua[1] * d, p[2] + ua[2] * d]
        const bis: Vec3 = [ua[0] + ub[0], ua[1] + ub[1], ua[2] + ub[2]]
        const lbis = len(bis)
        const h = r / Math.sin(theta / 2)
        const c: Vec3 = [p[0] + bis[0] / lbis * h, p[1] + bis[1] / lbis * h, p[2] + bis[2] / lbis * h]
        const e0: Vec3 = [(p0[0] - c[0]) / r, (p0[1] - c[1]) / r, (p0[2] - c[2]) / r] // from the centre to the arc's start
        const turn = Math.PI - theta // the arc's angle
        // e1: in the bend's plane, perpendicular to e0, pointing along the travel at p0 (towards the corner)
        const e1: Vec3 = [-ua[0], -ua[1], -ua[2]]
        for (let k = 0; k <= steps; k++) {
            const a = k / steps * turn
            out.push([c[0] + r * (e0[0] * Math.cos(a) + e1[0] * Math.sin(a)), c[1] + r * (e0[1] * Math.cos(a) + e1[1] * Math.sin(a)), c[2] + r * (e0[2] * Math.cos(a) + e1[2] * Math.sin(a))])
        }
    }
    out.push(points[points.length - 1])
    return out
}

/** Bounds of a mesh: [min, max]. */
export function bounds(mesh: MeshData): [Vec3, Vec3] {
    const P = mesh.positions
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], P[i + k]); max[k] = Math.max(max[k], P[i + k]) }
    return [min, max]
}

/** Rotation about +z by `a` radians (x towards +y for positive a). */
export const rotateZ = (s: Shell, a: number) => transformShell(s, p => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]])

/** Rotation about +x by `a` radians (y towards +z for positive a). */
export const rotateX = (s: Shell, a: number) => transformShell(s, p => [p[0], p[1] * Math.cos(a) - p[2] * Math.sin(a), p[1] * Math.sin(a) + p[2] * Math.cos(a)])

export function shellBounds(s: Shell): [Vec3, Vec3] {
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < s.positions.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], s.positions[i + k]); max[k] = Math.max(max[k], s.positions[i + k]) }
    return [min, max]
}

/** Move a shell so its bounds' centre lands on `c` (only the axes given as numbers). */
export function centreAt(s: Shell, c: [number | null, number | null, number | null]): Shell {
    const [min, max] = shellBounds(s)
    const t: Vec3 = [0, 1, 2].map(k => c[k] === null ? 0 : (c[k] as number) - (min[k] + max[k]) / 2) as Vec3
    return translate(s, t)
}

/**
 * A regular polygon's outline with `per` points on each side (corners included once), counter-clockwise from the
 * first corner, so it can be bridged to a circle of `sides x per` points (a nut round its bore).
 */
export function polygonRing(sides: number, acrossFlats: number, per: number): Pt[] {
    const corners = polygon(sides, acrossFlats)
    const out: Pt[] = []
    for (let i = 0; i < sides; i++) {
        const a = corners[i], b = corners[(i + 1) % sides]
        for (let k = 0; k < per; k++) out.push([a[0] + (b[0] - a[0]) * k / per, a[1] + (b[1] - a[1]) * k / per])
    }
    return out
}

export const scaled = (pts: Pt[], k: number): Pt[] => pts.map(p => [p[0] * k, p[1] * k])
