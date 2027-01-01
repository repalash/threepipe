// Procedural pieces (threepipe's own): a round post or column along Y (posts, columns, chimney pots, logs stood
// up). A pure function of a box size, its parameters and a seed; the box is centred on the origin.

import type {MeshData} from './mesh.js'
import {PieceBuilder, type PieceShape, turnMesh, type V3} from './pieces-mesh.js'

/** The parameters of `post` */
export interface PostParams {
    /** the sides around (with flutes: at least 6 a flute) */
    segments: number
    /** how much narrower the top is than the bottom (a fraction: 0 straight, 0.2 a fifth narrower) */
    taper: number
    /** concave flutes around (0: none) and their depth (a fraction of the radius) */
    flutes: number
    fluteDepth: number
    /** how much wider the middle is than the ends (a fraction: a barrel's 0.12); the middle fills the box */
    bulge: number
    /** the axis it stands along: Y (a post), X or Z (a wheel, a log) */
    axis: 'y' | 'x' | 'z'
}

/**
 * A post: an elliptic cylinder filling the box (its bottom's radii half the box's X and Z), narrowing to the top by
 * `taper`, with `flutes` concave channels (a cosine profile, carved along the ellipse's normal, never deeper than its
 * curvature allows); flat caps. Smooth-shaded sides, the normal from the surface's partial derivatives. The radii are
 * set so the ring's widest points reach the box's sides; with a `bulge`, its middle's (a barrel).
 * UVs in metres: `u` up the post (its grain), `v` around.
 */
export function post(sizeIn: V3, p: PostParams, seed: number, shape?: PieceShape): MeshData {
    // along X or Z: made along Y in the box turned to it, then turned back (a rotation: the winding holds)
    if (p.axis === 'x') return turnMesh(post([sizeIn[1], sizeIn[0], sizeIn[2]], {...p, axis: 'y'}, seed), 'x')
    if (p.axis === 'z') return turnMesh(post([sizeIn[0], sizeIn[2], sizeIn[1]], {...p, axis: 'y'}, seed), 'z')
    const b = new PieceBuilder(shape)
    const size = sizeIn
    const [sx, sy, sz] = size
    const flutes = Math.max(0, Math.round(p.flutes))
    let n = flutes > 0 ? flutes * Math.max(6, Math.ceil(p.segments / flutes)) : Math.max(3, Math.round(p.segments))
    n = Math.ceil(n / 4) * 4
    const taper = Math.min(Math.max(p.taper, 0), 0.95)
    const bulge = Math.min(Math.max(p.bulge ?? 0, 0), 0.5)
    // the taper toward the top, and a bulge (a sine over the height) whose middle is the full radius
    const radius = (y: number) => {
        const t = (y + sy / 2) / sy
        return (1 - taper * t) * (1 - bulge + bulge * Math.sin(Math.PI * t))
    }
    // the section: an ellipse of radii a, c, the flutes carved along its normal by a cosine channel, at most a fraction
    // of the smaller radius and less than the ellipse's tightest curvature (c² / a): a flute never folds the outline
    const section = (a: number, c: number) => {
        const lo = Math.min(a, c), hi = Math.max(a, c)
        const carve = flutes > 0 ? Math.min(Math.min(Math.max(p.fluteDepth, 0), 0.5) * lo, 0.9 * lo * lo / hi) : 0
        return (t: number): [number, number] => {
            const ex = a * Math.cos(t), ez = c * Math.sin(t)
            const nx = c * Math.cos(t), nz = a * Math.sin(t), nl = Math.hypot(nx, nz)
            const d = carve * (0.5 - 0.5 * Math.cos(flutes * t))
            return [ex - d * nx / nl, ez - d * nz / nl]
        }
    }
    // the ring's widest points on X and Z (the arrises need not fall on the axes), for the radii that make them reach
    let [rx, rz] = [sx / 2, sz / 2]
    for (let pass = 0; pass < 3; pass++) {
        const f = section(rx, rz)
        let mx = 0, mz = 0
        for (let i = 0; i < n; i++) {
            const [x, z] = f(i / n * Math.PI * 2)
            mx = Math.max(mx, Math.abs(x))
            mz = Math.max(mz, Math.abs(z))
        }
        rx *= sx / 2 / mx
        rz *= sz / 2 / mz
    }
    const ring = section(rx, rz)
    const at = (a: number, y: number): V3 => {
        const [x, z] = ring(a)
        return [x * radius(y), y, z * radius(y)]
    }
    const normalAt = (a: number, y: number): V3 => {
        const e = 1e-5
        const pa = at(a + e, y), pb = at(a - e, y), qa = at(a, y + e), qb = at(a, y - e)
        const da: V3 = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]], dy: V3 = [qa[0] - qb[0], qa[1] - qb[1], qa[2] - qb[2]]
        // ∂p/∂y × ∂p/∂a points outward (a grows from +X toward +Z)
        return [dy[1] * da[2] - dy[2] * da[1], dy[2] * da[0] - dy[0] * da[2], dy[0] * da[1] - dy[1] * da[0]]
    }
    const meanR = (rx + rz) / 2
    const ids: number[][] = []
    // a bulge is curved up the post: rows enough to follow it
    const rows = bulge > 0 ? 8 : 1
    for (const y of Array.from({length: rows + 1}, (_, r) => -sy / 2 + sy * r / rows)) {
        const row: number[] = []
        for (let i = 0; i <= n; i++) {
            const a = i / n * Math.PI * 2
            // u up the post, v round it (its tangent along the ring: ∂p/∂a)
            const e = 1e-5, pa = at(a + e, y), pb = at(a - e, y)
            row.push(b.vertex(at(a, y), normalAt(a, y), [y, a * meanR * radius(y)], [0, 1, 0], [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]]))
        }
        ids.push(row)
    }
    for (let r = 0; r < rows; r++) {
        for (let i = 0; i < n; i++) {
            b.triangle(ids[r][i], ids[r + 1][i + 1], ids[r][i + 1])
            b.triangle(ids[r][i], ids[r + 1][i], ids[r + 1][i + 1])
        }
    }
    // the caps: fans from the centre
    for (const [y, up] of [[-sy / 2, -1], [sy / 2, 1]] as const) {
        const c = b.vertex([0, y, 0], [0, up, 0], [0, 0], [1, 0, 0], [0, 0, 1])
        const rim: number[] = []
        for (let i = 0; i < n; i++) {
            const q = at(i / n * Math.PI * 2, y)
            rim.push(b.vertex(q, [0, up, 0], [q[0], q[2]], [1, 0, 0], [0, 0, 1]))
        }
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n
            if (up > 0) b.triangle(c, rim[j], rim[i])
            else b.triangle(c, rim[i], rim[j])
        }
    }
    return b.finish()
}
