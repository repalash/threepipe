// Procedural pieces (threepipe's own): things of a yard. A stack of logs (a woodpile) and a grass tuft. Pure functions
// of a box size, their parameters and a seed; the box is centred on the origin, Y up.

import type {MeshData} from './mesh.js'
import {between, PieceBuilder, pieceRandom, type V3, type PieceShape} from './pieces-mesh.js'

/** The parameters of `logs` (metres) */
export interface LogsParams {
    /** a log's radius (the count across is the nearest that fits; the radius then fills the width) */
    radius: number
    /** the logs' length along Z or X */
    axis: 'z' | 'x'
    /** how much thinner a log may be (a fraction), and shorter at each end (metres, up to) */
    jitter: number
    jitterLength: number
    segments: number
}

/**
 * A woodpile: round logs lying along `axis`, in rows stacked as they settle (each row shifted half a log, one fewer
 * in a shifted row), filling the box: the logs of the widest row reach its sides, the rows spaced to reach its top.
 * Each log inside the stack a little thinner, and each shorter, at random (relative to the least: one reaches each end). The bark round
 * the log has `u` along it (its grain); the cut ends are planar.
 */
export function logs(size: V3, p: LogsParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    const rand = pieceRandom(seed)
    // in the piece's frame: across (a), up (y), along (l)
    const along = p.axis === 'x' ? 0 : 2, across = p.axis === 'x' ? 2 : 0
    const sa = size[across], sy = size[1], sl = size[along]
    const n = Math.max(1, Math.round(sa / (2 * p.radius)))
    const r = Math.min(sa / (2 * n), sy / 2)
    const rows = Math.max(1, Math.floor((sy - 2 * r) / (r * Math.sqrt(3))) + 1)
    const dy = rows > 1 ? (sy - 2 * r) / (rows - 1) : 0
    const parts: {a: number, y: number, r: number, start: number, end: number}[] = []
    for (let row = 0; row < rows; row++) {
        const shifted = row % 2 === 1 && n > 1
        const count = shifted ? n - 1 : n
        for (let i = 0; i < count; i++) {
            const a = -sa / 2 + r * (shifted ? 2 : 1) + i * 2 * r
            parts.push({a, y: -sy / 2 + r + row * dy, r: r * (1 - rand() * Math.min(p.jitter, 0.5)), start: rand() * p.jitterLength, end: rand() * p.jitterLength})
        }
    }
    // the bottom row's logs stand on the ground, the top row's reach the top and the outer ones the sides: they keep the
    // full radius
    const bottom = -sy / 2 + r, top = -sy / 2 + r + (rows - 1) * dy
    for (const q of parts) if (Math.abs(q.y - bottom) < 1e-9 || Math.abs(q.y - top) < 1e-9 || Math.abs(Math.abs(q.a) - (sa / 2 - r)) < 1e-9) q.r = r
    const leastStart = Math.min(...parts.map(q => q.start)), leastEnd = Math.min(...parts.map(q => q.end))
    const seg = Math.max(5, Math.round(p.segments))
    const place = (a: number, y: number, l: number): V3 => {
        const v: V3 = [0, 0, 0]
        v[across] = a
        v[1] = y
        v[along] = l
        return v
    }
    // the turn of a log's circle: counter-clockwise seen from +along
    const sign = along === 2 ? 1 : -1
    for (const q of parts) {
        const l0 = -sl / 2 + Math.min(q.start - leastStart, sl * 0.2), l1 = sl / 2 - Math.min(q.end - leastEnd, sl * 0.2)
        const ring: [number, number][] = Array.from({length: seg + 1}, (_, k) => {
            const t = k / seg * Math.PI * 2
            return [Math.cos(t), Math.sin(t)]
        })
        // the bark: u along the log, v round it
        const ids = [l0, l1].map(l => ring.map(([c, s], k) => b.vertex(place(q.a + q.r * c, q.y + q.r * s, l), place(c, s, 0),
            [l, k / seg * Math.PI * 2 * q.r], place(0, 0, 1), place(-s, c, 0))))
        for (let k = 0; k < seg; k++) {
            if (sign > 0) {
                b.triangle(ids[0][k], ids[0][k + 1], ids[1][k + 1])
                b.triangle(ids[0][k], ids[1][k + 1], ids[1][k])
            } else {
                b.triangle(ids[0][k], ids[1][k + 1], ids[0][k + 1])
                b.triangle(ids[0][k], ids[1][k], ids[1][k + 1])
            }
        }
        // the cut ends: fans, facing out along the log
        for (const [l, out] of [[l0, -1], [l1, 1]] as const) {
            const normal = place(0, 0, out)
            const c = b.vertex(place(q.a, q.y, l), normal, [q.a, q.y], place(1, 0, 0), place(0, 1, 0))
            const rim = ring.slice(0, seg).map(([cc, s]) => b.vertex(place(q.a + q.r * cc, q.y + q.r * s, l), normal, [q.a + q.r * cc, q.y + q.r * s],
                place(1, 0, 0), place(0, 1, 0)))
            for (let k = 0; k < seg; k++) {
                const k2 = (k + 1) % seg
                if (out * sign > 0) b.triangle(c, rim[k], rim[k2])
                else b.triangle(c, rim[k2], rim[k])
            }
        }
    }
    return b.finish()
}

/** The parameters of `tuft` */
export interface TuftParams {
    /** the blades, and a blade's width at its base (a fraction of the box's width) */
    blades: number
    width: number
    /** how far the blades lean out and bend (0 upright, 1 far) */
    lean: number
}

/**
 * A grass tuft: blades from a small patch in the middle of the box's floor, each a tapered strip of three segments
 * that leans out and bends over, double-sided (each side its own normal), turned at random about Y. The tuft is laid
 * out in its own units, then mapped onto the box: its tips reach the box's top and sides.
 */
export function tuft(size: V3, p: TuftParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    const rand = pieceRandom(seed)
    const n = Math.max(1, Math.round(p.blades))
    const lean = Math.min(Math.max(p.lean, 0), 1)
    const blades: {points: V3[], side: V3}[] = []
    for (let i = 0; i < n; i++) {
        const turn = (i + rand() * 0.8) / n * Math.PI * 2
        const dir: V3 = [Math.cos(turn), 0, Math.sin(turn)]
        const base: V3 = [dir[0] * between(rand, 0, 0.15), 0, dir[2] * between(rand, 0, 0.15)]
        const height = between(rand, 0.6, 1), out = lean * between(rand, 0.4, 1)
        // a curve up and out: x′ = out · t², y = height · (t − 0.25 · out · t³)
        const points = [0, 1 / 3, 2 / 3, 1].map(t => [base[0] + dir[0] * out * t * t, height * (t - 0.25 * out * t ** 3), base[2] + dir[2] * out * t * t] as V3)
        blades.push({points, side: [-dir[2], 0, dir[0]]})
    }
    // the layout's bounds, to map it onto the box
    const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]
    const halfW = p.width / 2
    for (const {points, side} of blades) {
        for (const q of points) {
            for (const s of [-1, 1]) {
                for (let k = 0; k < 3; k++) {
                    const v = q[k] + s * side[k] * halfW
                    lo[k] = Math.min(lo[k], v)
                    hi[k] = Math.max(hi[k], v)
                }
            }
        }
    }
    const map = (v: V3): V3 => [0, 1, 2].map(k => -size[k] / 2 + (v[k] - lo[k]) / (hi[k] - lo[k]) * size[k]) as V3
    for (const {points, side} of blades) {
        // the blade's two edges, tapering to its tip
        const left = points.map((q, j) => map([q[0] - side[0] * halfW * (1 - j / 3), q[1], q[2] - side[2] * halfW * (1 - j / 3)]))
        const right = points.map((q, j) => map([q[0] + side[0] * halfW * (1 - j / 3), q[1], q[2] + side[2] * halfW * (1 - j / 3)]))
        for (const face of [1, -1]) {
            for (let j = 0; j < 3; j++) {
                const quad = face > 0 ? [left[j], right[j], right[j + 1], left[j + 1]] : [right[j], left[j], left[j + 1], right[j + 1]]
                b.flatTriangle(quad[0], quad[1], quad[2], 2, 1)
                b.flatTriangle(quad[0], quad[2], quad[3], 2, 1)
            }
        }
    }
    return b.finish()
}
