import {Matrix4, Vector3} from 'threepipe'
import type {Part} from './models.js'

// Parts that run into each other, as if modelled from one piece: their distance fields blended (Inigo Quilez' smooth
// minimum) and the surface laid by naive surface nets (S. Gibson): one point a cell the surface goes through, one
// four-sided face an edge it crosses. Parts of one colour blend; colours meet in a clean line.

/** How far a point is from a part (below 0: inside), in the part's own place; h: half its size */
function distance(k: Part['k'], x: number, y: number, z: number, h: Vector3) {
    if (k === 'ball') {
        const a = Math.hypot(x / h.x, y / h.y, z / h.z), b = Math.hypot(x / (h.x * h.x), y / (h.y * h.y), z / (h.z * h.z))
        return b < 1e-6 ? -Math.min(h.x, h.y, h.z) : a * (a - 1) / b
    }
    if (k === 'box') {
        const r = Math.min(h.x, h.y, h.z) * 0.45, qx = Math.abs(x) - h.x + r, qy = Math.abs(y) - h.y + r, qz = Math.abs(z) - h.z + r
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r
    }
    const flat = Math.min(h.x, h.z), round = Math.hypot(x / h.x, z / h.z), r = flat * 0.35
    const side = (round - (k === 'tube' ? 1 : Math.max(0, (1 - y / h.y) / 2))) * flat * (k === 'tube' ? 1 : 0.85) + r, end = Math.abs(y) - h.y + r
    return Math.hypot(Math.max(side, 0), Math.max(end, 0)) + Math.min(Math.max(side, end), 0) - r
}

/** The skin of some parts as triangles: calls `face` with three corners and their normals */
export function skin(parts: Part[], matrixOf: (p: Part) => Matrix4, blend: number, cells: number, more: number, face: (p: Vector3[], n: Vector3[]) => void) {
    const list = parts.map(p => ({k: p.k, m: matrixOf(p).invert().elements, h: new Vector3(...p.s).multiplyScalar(0.5).addScalar(more)}))
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new Vector3()
    for (const p of parts) {
        const m = matrixOf(p)
        for (let i = 0; i < 8; i++) {
            v.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(new Vector3(...p.s).multiplyScalar(0.5).addScalar(more)).applyMatrix4(m)
            lo.min(v)
            hi.max(v)
        }
    }
    const field = (x: number, y: number, z: number) => {
        let d = 1e3
        for (const {k, m, h} of list) {
            const e = distance(k, m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], h)
            const t = Math.max(blend - Math.abs(d - e), 0) / blend
            d = Math.min(d, e) - t * t * blend * 0.25
        }
        return d
    }
    // (no finer than a thirtieth of a tile: small things need fewer)
    const long = Math.max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z), size = Math.max(long / cells, Math.min(0.032, long / 7))
    lo.subScalar(size * 1.6)
    const n = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z].map(d => Math.ceil(d / size) + 3), at = (x: number, y: number, z: number) => x + n[0] * (y + n[1] * z)
    const grid = new Float32Array(n[0] * n[1] * n[2])
    for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) grid[at(x, y, z)] = field(lo.x + x * size, lo.y + y * size, lo.z + z * size)
    const points = new Map<number, Vector3>(), normals = new Map<number, Vector3>(), e = size * 0.35
    for (let z = 0; z < n[2] - 1; z++) for (let y = 0; y < n[1] - 1; y++) for (let x = 0; x < n[0] - 1; x++) {
        let count = 0, sx = 0, sy = 0, sz = 0
        const c = (i: number) => grid[at(x + (i & 1), y + (i >> 1 & 1), z + (i >> 2 & 1))]
        for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) {
            if (i & b) continue
            const p = c(i), q = c(i | b)
            if (p < 0 === q < 0) continue
            const t = p / (p - q)
            sx += (i & 1) + (b === 1 ? t : 0)
            sy += (i >> 1 & 1) + (b === 2 ? t : 0)
            sz += (i >> 2 & 1) + (b === 4 ? t : 0)
            count++
        }
        if (!count) continue
        const p = new Vector3(lo.x + (x + sx / count) * size, lo.y + (y + sy / count) * size, lo.z + (z + sz / count) * size), k = at(x, y, z)
        points.set(k, p)
        normals.set(k, new Vector3(field(p.x + e, p.y, p.z) - field(p.x - e, p.y, p.z), field(p.x, p.y + e, p.z) - field(p.x, p.y - e, p.z), field(p.x, p.y, p.z + e) - field(p.x, p.y, p.z - e)).normalize())
    }
    const step = [1, n[0], n[0] * n[1]]
    for (let z = 1; z < n[2] - 1; z++) for (let y = 1; y < n[1] - 1; y++) for (let x = 1; x < n[0] - 1; x++) {
        const k = at(x, y, z)
        for (let a = 0; a < 3; a++) {
            const p = grid[k] < 0, q = grid[k + step[a]] < 0
            if (p === q) continue
            const u = step[(a + 1) % 3], w = step[(a + 2) % 3], four = [k, k - u, k - u - w, k - w]
            if (!four.every(i => points.has(i))) continue
            const [i0, i1, i2, i3] = p ? four : [...four].reverse()
            for (const t of [[i0, i1, i2], [i0, i2, i3]]) face(t.map(i => points.get(i)!), t.map(i => normals.get(i)!))
        }
    }
}
