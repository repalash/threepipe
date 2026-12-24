// The pairs of scopes of the golden `obb` mode (Rust's `obb_overlap`): random boxes, rotated, thin (zero sizes),
// apart, touching and overlapping, from a seeded generator. `obbPairs()` gives them (the test calls it); run as a
// script, it writes them to obb-cases.json next to this file, for the golden crate.
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

let a = 12345
const random = () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const quat = () => {
    if (random() < 0.25) return [0, 0, 0, 1]
    const q = [random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5]
    const l = Math.hypot(...q)
    return q.map(v => v / l)
}
const size = () => [0, 1, 2].map(() => random() < 0.1 ? 0 : random() * 3)
// The separating-axis test with query.ts's arithmetic (no transcendental functions, so Rust computes the same bits):
// the 15 tests' |projection| and radius, to find pairs that touch exactly on one axis
function qmul(q, v) {
    const [x, y, z, w] = q
    const b2 = x * x + y * y + z * z
    const dot = v[0] * x + v[1] * y + v[2] * z
    const c = [y * v[2] - v[1] * z, z * v[0] - v[2] * x, x * v[1] - v[0] * y]
    const s1 = w * w - b2
    return [0, 1, 2].map(i => v[i] * s1 + [x, y, z][i] * (dot * 2) + c[i] * (w * 2))
}
function obb(s) {
    const half = s.size.map(v => Math.max(v * 0.5, 0.5e-6))
    const lc = qmul(s.rotation, s.size.map(v => v * 0.5))
    return {centre: [0, 1, 2].map(i => s.position[i] + lc[i]), half, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => qmul(s.rotation, e))}
}
const dot3 = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
function tests(sa, sb) {
    const A = obb(sa), B = obb(sb)
    const r = [0, 1, 2].map(i => [0, 1, 2].map(j => dot3(A.axes[i], B.axes[j])))
    const ar = r.map(row => row.map(v => Math.abs(v) + 1e-9))
    const tw = [0, 1, 2].map(i => B.centre[i] - A.centre[i])
    const t = A.axes.map(ax => dot3(tw, ax))
    const ah = A.half, bh = B.half
    const out = []
    for (let i = 0; i < 3; i++) out.push([Math.abs(t[i]), ah[i] + (bh[0] * ar[i][0] + bh[1] * ar[i][1] + bh[2] * ar[i][2])])
    for (let j = 0; j < 3; j++) {
        out.push([Math.abs(t[0] * r[0][j] + t[1] * r[1][j] + t[2] * r[2][j]), ah[0] * ar[0][j] + ah[1] * ar[1][j] + ah[2] * ar[2][j] + bh[j]])
    }
    const cross = [
        [ah[1] * ar[2][0] + ah[2] * ar[1][0], bh[1] * ar[0][2] + bh[2] * ar[0][1], t[2] * r[1][0] - t[1] * r[2][0]],
        [ah[1] * ar[2][1] + ah[2] * ar[1][1], bh[0] * ar[0][2] + bh[2] * ar[0][0], t[2] * r[1][1] - t[1] * r[2][1]],
        [ah[1] * ar[2][2] + ah[2] * ar[1][2], bh[0] * ar[0][1] + bh[1] * ar[0][0], t[2] * r[1][2] - t[1] * r[2][2]],
        [ah[0] * ar[2][0] + ah[2] * ar[0][0], bh[1] * ar[1][2] + bh[2] * ar[1][1], t[0] * r[2][0] - t[2] * r[0][0]],
        [ah[0] * ar[2][1] + ah[2] * ar[0][1], bh[0] * ar[1][2] + bh[2] * ar[1][0], t[0] * r[2][1] - t[2] * r[0][1]],
        [ah[0] * ar[2][2] + ah[2] * ar[0][2], bh[0] * ar[1][1] + bh[1] * ar[1][0], t[0] * r[2][2] - t[2] * r[0][2]],
        [ah[0] * ar[1][0] + ah[1] * ar[0][0], bh[1] * ar[2][2] + bh[2] * ar[2][1], t[1] * r[0][0] - t[0] * r[1][0]],
        [ah[0] * ar[1][1] + ah[1] * ar[0][1], bh[0] * ar[2][2] + bh[2] * ar[2][0], t[1] * r[0][1] - t[0] * r[1][1]],
        [ah[0] * ar[1][2] + ah[1] * ar[0][2], bh[0] * ar[2][1] + bh[1] * ar[2][0], t[1] * r[0][2] - t[0] * r[1][2]],
    ]
    for (const [ra, rb, tt] of cross) out.push([Math.abs(tt), ra + rb])
    return out
}
function nextUp(x, n) {
    const b = new DataView(new ArrayBuffer(8))
    b.setFloat64(0, x)
    b.setBigUint64(0, b.getBigUint64(0) + BigInt(n))
    return b.getFloat64(0)
}
/** b moved along `dir` by s; the s (by ulps around the first separation of test k) where test k is exactly touching
 * and no other test separates */
function touching(sa, sb, dir, k) {
    const at = s => ({...sb, position: [0, 1, 2].map(i => sb.position[i] + dir[i] * s)})
    const sep = s => tests(sa, at(s)).some(([p, r]) => p > r)
    let lo = 0, hi = 10
    if (sep(lo) || !sep(hi)) return undefined
    for (let it = 0; it < 200; it++) {
        const mid = (lo + hi) / 2
        if (sep(mid)) hi = mid
        else lo = mid
    }
    for (let n = -20000; n <= 20000; n++) {
        const s = nextUp(lo, n)
        if (!(s > 0)) continue
        const ts = tests(sa, at(s))
        if (ts[k][0] === ts[k][1] && ts.every(([p, r], i) => i === k || p < r)) return [sa, at(s)]
    }
    return undefined
}
function edgePairs() {
    const unit = (position, extent = [1, 1, 1], rotation = [0, 0, 0, 1]) => ({position, rotation, size: extent})
    const pairs = []
    // Gaps around EPS (1e-9 per unit extent) and the thin half-extent (0.5e-6)
    for (const g of [0, 1e-9, 1.5e-9, 3e-9, 5e-9, 1e-8, 2e-8, 5e-7, 9.9e-7, 1e-6, 1.01e-6, 1.05e-6, 1.1e-6, 1.2e-6]) {
        pairs.push([unit([0, 0, 0]), unit([1 + g, 0, 0])])
        pairs.push([unit([0, 0, 0], [1, 1, 0]), unit([0, 0, g], [1, 1, 0])])
        pairs.push([unit([0, 0, 0], [0, 1, 1]), unit([g, 0, 0], [1, 1, 1])])
    }
    // Exactly touching on one test of each family: A's axes, B's axes, a cross product
    const q45z = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)]
    for (const [sa, sb, dir, k] of [
        [unit([0, 0, 0]), unit([0, 0, 0]), [1, 0, 0], 0],
        [unit([0, 0, 0]), unit([0, 0, 0], [1, 1, 1], q45z), [Math.SQRT1_2, Math.SQRT1_2, 0], 3],
        [unit([0, 0, 0], [1, 1, 1], q45z), unit([0, 0, 0]), [Math.SQRT1_2, Math.SQRT1_2, 0], 0],
    ]) {
        const p = touching(sa, sb, dir, k)
        if (p) pairs.push(p)
    }
    // A cross-product axis: edge-on boxes, searched among seeded random orientations and directions
    a = 777
    let found = 0
    for (let n = 0; n < 400 && found < 2; n++) {
        const sa = unit([0, 0, 0], [0.3 + random(), 0.3 + random(), 0.3 + random()], quat())
        const sb = unit([0, 0, 0], [0.3 + random(), 0.3 + random(), 0.3 + random()], quat())
        const d = [random() - 0.5, random() - 0.5, random() - 0.5]
        const l = Math.hypot(...d)
        const dir = d.map(v => v / l)
        for (let k = 6; k < 15; k++) {
            const p = touching(sa, sb, dir, k)
            if (p) {
                pairs.push(p)
                found++
                break
            }
        }
    }
    return pairs
}

/** 6000 random pairs of scopes, then the edge pairs, the same on every call */
export function obbPairs() {
    a = 12345
    const pairs = []
    for (let i = 0; i < 6000; i++) {
        const s1 = {position: [random() * 2, random() * 2, random() * 2], rotation: quat(), size: size()}
        const s2 = {position: [random() * 6 - 2, random() * 6 - 2, random() * 6 - 2], rotation: quat(), size: size()}
        pairs.push([s1, s2])
    }
    return pairs.concat(edgePairs())
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const pairs = obbPairs()
    writeFileSync(join(import.meta.dirname, 'obb-cases.json'), JSON.stringify(pairs))
    console.log(pairs.length, 'pairs')
}
