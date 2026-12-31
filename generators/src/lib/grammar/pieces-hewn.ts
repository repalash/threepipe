// Procedural pieces (threepipe's own): a hewn stone (a box whose edges and corners are cut off unevenly) and turned
// things (a jar, a bowl, a nozzle: an outline swept round). Pure functions of a box size, their parameters and a seed;
// the box is centred on the origin, X along the piece, Y up.

import type {MeshData} from './mesh.js'
import {between, PieceBuilder, pieceRandom, type V3, type PieceShape} from './pieces-mesh.js'

/** The parameters of `hewn` (metres) */
export interface HewnParams {
    /** how deep the edges are cut, at most (each by its own chance) */
    chip: number
    /** the corners' cuts, times the edges' */
    corners: number
    /** how much less is cut at the foot, where the stone lies on another (0: as much, 1: nothing) */
    foot: number
    /** how far the top may slope, as a rise along the stone (0.05: 5 cm a metre) */
    slope: number
}

interface Plane {n: V3, d: number}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** A convex solid's faces cut by a plane: what is on its inner side (n·p ≤ d), closed with a face on the plane */
export function cutConvex(faces: V3[][], {n, d}: Plane): V3[][] {
    const out: V3[][] = [], rim: V3[] = []
    for (const face of faces) {
        const kept: V3[] = []
        face.forEach((a, i) => {
            const b = face[(i + 1) % face.length], da = dot(n, a) - d, db = dot(n, b) - d
            if (da <= 1e-9) kept.push(a)
            if (da < -1e-9 && db > 1e-9 || da > 1e-9 && db < -1e-9) {
                const t = da / (da - db), p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
                kept.push(p)
                rim.push(p)
            } else if (Math.abs(da) <= 1e-9) rim.push(a)
        })
        if (kept.length > 2) out.push(kept)
    }
    // the new face: the rim's points once each, in order round their middle as seen from outside
    const points = rim.filter((p, i) => rim.findIndex(q => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6) === i)
    if (points.length < 3 || !faces.some(f => f.some(p => dot(n, p) - d > 1e-9))) return out
    const c = points.reduce((s, p) => [s[0] + p[0] / points.length, s[1] + p[1] / points.length, s[2] + p[2] / points.length] as V3, [0, 0, 0] as V3)
    const u: V3 = [points[0][0] - c[0], points[0][1] - c[1], points[0][2] - c[2]]
    const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
    const angle = (p: V3) => { const q: V3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return Math.atan2(dot(q, v), dot(q, u)) }
    return [...out, points.sort((a, b) => angle(a) - angle(b))]
}

/**
 * A stone cut by hand, long worn: the box with a plane through each edge and corner, each at its own depth and tilt, and
 * a top that slopes a little. Its sides stay where they are, so stones laid in a course meet.
 */
export function hewn(size: V3, p: HewnParams, seed: number, shape?: PieceShape): MeshData {
    const rand = pieceRandom(seed), h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2]
    const v = (x: number, y: number, z: number): V3 => [x * h[0], y * h[1], z * h[2]]
    let faces: V3[][] = [
        [v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)], [v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1)],
        [v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1)], [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)],
        [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)], [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)],
    ]
    // (never past the middle of a side: each side stays, and the stone as large as its box)
    const cut = (n: V3, depth: number) => { const l = Math.hypot(...n), d = Math.max(depth, ...n.map((c, i) => Math.abs(c) * h[i])); faces = cutConvex(faces, {n: [n[0] / l, n[1] / l, n[2] / l], d: d / l}) }
    // (never more than a third of the thinnest side)
    const chip = Math.min(p.chip, Math.min(...size) / 3)
    if (p.slope > 0) {
        const n: V3 = [between(rand, -1, 1) * p.slope, 1, between(rand, -1, 1) * p.slope]
        cut(n, Math.abs(n[0]) * h[0] + h[1] + Math.abs(n[2]) * h[2] - 2 * (Math.abs(n[0]) * h[0] + Math.abs(n[2]) * h[2]) * 0.5)
    }
    for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
        const n: V3 = [0, 0, 0], foot = a === 1 && sa < 0 || b === 1 && sb < 0
        n[a] = sa * between(rand, 0.6, 1.5)
        n[b] = sb
        // (one edge in a while is broken deeper)
        const deep = chip * (foot ? 1 - p.foot : 1) * (rand() < 0.18 ? between(rand, 1, 1.8) : between(rand, 0.2, 1))
        const other = 3 - a - b
        n[other] = between(rand, -0.12, 0.12)
        cut(n, Math.abs(n[a]) * h[a] + h[b] - deep - Math.abs(n[other]) * h[other] * 0.2)
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        const n: V3 = [x * between(rand, 0.6, 1.4), y * between(rand, 0.6, 1.4), z * between(rand, 0.6, 1.4)]
        cut(n, Math.abs(n[0]) * h[0] + Math.abs(n[1]) * h[1] + Math.abs(n[2]) * h[2] - chip * p.corners * (y < 0 ? 1 - p.foot : 1) * between(rand, 0.6, 2.4))
    }
    const b = new PieceBuilder(shape), offset: [number, number] = [between(rand, 0, 5), between(rand, 0, 5)]
    for (const face of faces) {
        // the plane's own axis for its texture: the one it faces most
        const m = face.length, n: V3 = [0, 0, 0]
        face.forEach((p0, i) => {
            const q = face[(i + 1) % m]
            n[0] += (p0[1] - q[1]) * (p0[2] + q[2]); n[1] += (p0[2] - q[2]) * (p0[0] + q[0]); n[2] += (p0[0] - q[0]) * (p0[1] + q[1])
        })
        const a = n.map(Math.abs), axis = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2
        const flat = a[axis] / Math.hypot(...n), edge = flat > 0.98 ? 0 : 1
        for (let i = 1; i + 1 < m; i++) b.flatTriangle(face[0], face[i], face[i + 1], axis, 0, offset, [edge, edge, edge])
    }
    return b.finish()
}

/** The outlines of `turned`: radii (of 1) and heights (0 to 1), from the foot up; the jar's turn in again: its hollow */
export const TURNED = {
    jar: [[0.42, 0], [0.5, 0.04], [0.8, 0.2], [0.98, 0.42], [1, 0.55], [0.86, 0.72], [0.55, 0.84], [0.5, 0.9], [0.66, 0.97], [0.68, 1], [0.56, 0.99], [0.42, 0.88], [0.4, 0.7]],
    bowl: [[0.4, 0], [0.45, 0.06], [0.8, 0.4], [1, 0.95], [0.98, 1], [0.9, 0.96], [0.68, 0.45], [0.3, 0.2], [0, 0.18]],
    nozzle: [[1, 0], [0.98, 0.03], [0.82, 0.3], [0.64, 0.6], [0.5, 0.85], [0.46, 1], [0, 1]],
    nose: [[1, 0], [0.98, 0.15], [0.9, 0.36], [0.74, 0.58], [0.5, 0.79], [0.24, 0.94], [0.08, 0.99], [0, 1]],
    wheel: [[0.62, 0], [0.7, 0.1], [0.93, 0.1], [1, 0.22], [1, 0.78], [0.93, 0.9], [0.7, 0.9], [0.62, 1], [0.3, 1], [0.24, 0.82], [0, 0.82]],
} satisfies Record<string, [number, number][]>

/** The parameters of `turned` */
export interface TurnedParams {
    outline: keyof typeof TURNED
    /** the sides round */
    segments: number
    /** the axis it is turned about */
    axis: 'x' | 'y' | 'z'
}

/** A turned thing filling the box: an outline swept round its axis, smooth, its texture once per half metre round */
export function turned(size: V3, p: TurnedParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape), rand = pieceRandom(seed), n = Math.max(3, Math.round(p.segments)), line = TURNED[p.outline] ?? TURNED.jar
    const up = p.axis === 'x' ? 0 : p.axis === 'z' ? 2 : 1, u = (up + 1) % 3, w = (up + 2) % 3, turn = between(rand, 0, 5)
    const rounds = Math.max(1, Math.round(Math.PI * Math.max(size[u], size[w]) / 0.5))
    const ids: number[][] = []
    let along = 0
    // a point of the outline has its own normal on each side of it where it bends sharply: rows doubled there
    const rows: {r: number, y: number, nr: number, ny: number, v: number}[] = []
    const normal = (i: number) => { const [r0, y0] = line[i], [r1, y1] = line[i + 1], a = (y1 - y0) * size[up], c = -(r1 - r0) * size[u] / 2, l = Math.hypot(a, c) || 1; return [a / l, c / l] }
    line.forEach(([r, y], i) => {
        if (i) along += Math.hypot((r - line[i - 1][0]) * size[u] / 2, (y - line[i - 1][1]) * size[up])
        const before = i ? normal(i - 1) : undefined, after = i + 1 < line.length ? normal(i) : undefined
        if (before && after && before[0] * after[0] + before[1] * after[1] > 0.7) rows.push({r, y, nr: before[0] + after[0], ny: before[1] + after[1], v: along})
        else for (const s of [before, after]) if (s) rows.push({r, y, nr: s[0], ny: s[1], v: along})
    })
    for (const {r, y, nr, ny, v} of rows) {
        ids.push(Array.from({length: n + 1}, (_, k) => {
            const a = k / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), at: V3 = [0, 0, 0], m: V3 = [0, 0, 0], du: V3 = [0, 0, 0], dv: V3 = [0, 0, 0]
            at[up] = (y - 0.5) * size[up]; at[u] = r * c * size[u] / 2; at[w] = r * s * size[w] / 2
            m[up] = ny; m[u] = nr * c; m[w] = nr * s
            du[u] = -s; du[w] = c
            dv[up] = nr; dv[u] = -ny * c; dv[w] = -ny * s
            return b.vertex(at, m, [k / n * rounds * 0.5 + turn, v], du, dv)
        }))
    }
    for (let i = 0; i + 1 < rows.length; i++) {
        if (Math.abs(rows[i].v - rows[i + 1].v) < 1e-9) continue
        for (let k = 0; k < n; k++) {
            if (rows[i].r > 1e-6) b.triangle(ids[i][k], ids[i][k + 1], ids[i + 1][k])
            if (rows[i + 1].r > 1e-6) b.triangle(ids[i][k + 1], ids[i + 1][k + 1], ids[i + 1][k])
        }
    }
    return b.finish()
}
