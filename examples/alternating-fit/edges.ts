import {Euler, Matrix4, Quaternion, Vector3, VisualFrame} from 'threepipe'
import {Pose} from '../reference-fit/camera-fit.js'
import {Picture} from '../automatic-landmarks/match.js'

type Bytes = Uint8ClampedArray | Uint8Array
interface Edge {
    x: number
    y: number
    o: number
    u: number
    v: number
    w: number
    used?: boolean
}
export interface Surface {
    gray: Uint8ClampedArray
    z: Float32Array
}
export const view = {width: 640, height: 480}
export function surface(frame: VisualFrame, near: number, far: number): Surface {
    if (
        !frame.depth ||
        !frame.mask ||
        !frame.normals ||
        frame.width !== 640 ||
        frame.height !== 480 ||
        !(near > 0 && near < far)
    )
        throw new Error('Need a 640 × 480 G-buffer with fixed clipping planes')
    const z = new Float32Array(640 * 480),
        gray = new Uint8ClampedArray(z.length * 4)
    for (let i = 0; i < z.length; i++) {
        if (frame.mask[i]) z[i] = near + frame.depth[i] * (far - near)
        const val = z[i]
            ? 145 + 42 * frame.normals[3 * i] + 72 * frame.normals[3 * i + 1] + 18 * frame.normals[3 * i + 2]
            : 34
        gray[i * 4] = gray[i * 4 + 1] = gray[i * 4 + 2] = val
        gray[i * 4 + 3] = 255
    }
    return {gray, z}
}
// All image features use a 2px grid, with unsigned directions.
const W = 320,
    H = 240,
    N = W * H,
    B = 12
const {sin, cos, sqrt, abs, atan2, round, min, PI} = Math
function gradients(data: Bytes, threshold: number, model: boolean): Edge[] {
    const l = new Float32Array(N),
        mag = l.slice(),
        gx = l.slice(),
        gy = l.slice()
    for (let y = 0, k = 0; y < H; y++)
        for (let x = 0; x < W; x++, k++) {
            const j = 8 * (y * 640 + x)
            for (const t of [j, j + 4, j + 2560, j + 2564]) l[k] += (data[t] + 2 * data[t + 1] + data[t + 2]) / 16
        }
    for (let i = W + 1; i < N - W - 1; i++) {
        const a = l[i + W + 1] - l[i - W - 1],
            b = l[i - W + 1] - l[i + W - 1]
        const u = (gx[i] = (a + b + 2 * (l[i + 1] - l[i - 1])) / 4),
            v = (gy[i] = (a - b + 2 * (l[i + W] - l[i - W])) / 4)
        mag[i] = sqrt(u * u + v * v)
    }
    const edges: Edge[] = []
    for (let y = 3; y < H - 3; y++)
        for (let x = 3; x < W - 3; x++) {
            const i = y * W + x,
                m = mag[i]
            if (m < threshold) continue
            const u = gx[i] / m,
                v = gy[i] / m,
                d = round(u) + W * round(v)
            if (m < mag[i - d] || m <= mag[i + d]) continue
            const o = round((B * atan2(v, u)) / PI + B) % B
            let len = 0
            for (const sign of [-1, 1]) {
                for (let k = 2; k <= 14; k += 2) {
                    const j = i + round(-v * k * sign) + W * round(u * k * sign)
                    let hit = false
                    for (let dl = -1; dl <= 1; dl++) {
                        const t = j + d * dl
                        if (mag[t] > threshold * 0.6 && abs(gx[t] * u + gy[t] * v) > mag[t] * 0.94) hit = true
                    }
                    if (!hit) break
                    len++
                }
            }
            if (len < (model ? 2 : 4)) continue
            edges.push({x, y, o, u, v, w: (0.3 + (0.7 * len) / 14) * min(1, m / (threshold * 2))})
        }
    return edges
}
function fields(data: Bytes, threshold: number) {
    const edges = gradients(data, threshold, false)
    // Approximate oriented chamfer maps in 12 directions
    const D = new Float32Array(N * B).fill(80)
    for (const {x, y, o, w} of edges) {
        for (let j = -1; j <= 1; j++) {
            const k = x + y * W + ((o + j + B) % B) * N
            D[k] = min(D[k], (1 - w) * 2.5 + abs(j) * 2)
        }
    }
    for (let b = 0; b < B; b++) {
        const a = b * N
        for (let i = a + W + 1; i < a + N - W - 1; i++)
            D[i] = min(D[i], D[i - 1] + 1, D[i - W] + 1, min(D[i - W - 1], D[i - W + 1]) + 1.414)
        for (let i = a + N - W - 2; i > a + W; i--)
            D[i] = min(D[i], D[i + 1] + 1, D[i + W] + 1, min(D[i + W - 1], D[i + W + 1]) + 1.414)
    }
    return D
}
function samples({gray, z}: Surface) {
    const edges = gradients(gray, 11, true)
    const out = [],
        cells = new Set<number>()
    for (const e of edges.sort((a, b) => b.w - a.w)) {
        const {x, y, o, w} = e
        const k = (x >> 2) + (y >> 2) * W
        if (cells.has(k)) continue
        const i = 2 * x + 2 * y * 640
        let depth = 1e6
        for (const j of [i - 1280 - 2, i - 1280 + 2, i + 1280 + 2, i + 1280 - 2, i])
            if (z[j] > 0) depth = min(depth, z[j])
        if (depth === 1e6) continue
        cells.add(k)
        out.push({x: x - 159.5, y: y - 119.5, z: depth, o: o * N, w})
    }
    return out
}
// r = camera frame change (Y, X, Z), then translation in CV coordinates
function matrix([y, x, z]: number[]) {
    const c = cos(y),
        s = sin(y),
        a = cos(x),
        b = sin(x),
        d = cos(z),
        e = sin(z)
    return [d * c - e * b * s, -e * a, d * s + e * b * c, e * c + d * b * s, d * a, e * s - d * b * c, -a * s, b, a * c]
}
// Reuse the same reference fields for the camera and fixed-camera shape steps.
export function reference(photo: Picture, depth?: Picture) {
    for (const pic of [photo, depth])
        if (pic && (pic.width !== 640 || pic.height !== 480 || pic.data.length !== 640 * 480 * 4))
            throw new Error('Expected 640 × 480 RGBA')
    const rgb = fields(photo.data, 18)
    const da = depth ? fields(depth.data, 5) : undefined
    const table = new Float32Array(321)
    function kernel(width: number) {
        for (let i = 0; i < table.length; i++) table[i] = 1 / (1 + ((i * 0.25) / width) ** 2)
    }
    function agreement(j: number) {
        const a = table[round(rgb[j] * 4)]
        return da ? 0.55 * a + 0.45 * table[round(da[j] * 4)] : a
    }
    function measure(frame: Surface) {
        kernel(1.5)
        const pts = samples(frame)
        let sum = 0,
            total = 0,
            horizontal = 0,
            vertical = 0
        const cells = new Set<number>()
        for (const {x, y, o, w} of pts) {
            const a = agreement(x + 159.5 + (y + 119.5) * W + o)
            sum += w * a
            total += w
            if (a < 0.4) continue
            cells.add(Math.floor((x + 160) / 80) + 4 * Math.floor((y + 120) / 60))
            if (abs(sin((PI * o) / N / B)) > 0.707) horizontal++
            else vertical++
        }
        return {score: total ? sum / total : 0, cells: cells.size, horizontal, vertical}
    }
    function propose(frame: Surface, initial: Pose) {
        const f = 120 / Math.tan((initial.fov * PI) / 360),
            pts = samples(frame)
        const inverse = rotation(initial).invert()
        const axes = [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
        ].map(a =>
            new Vector3(...a)
                .applyQuaternion(inverse)
                .multiply(new Vector3(1, -1, -1))
                .toArray(),
        )
        if (pts.length < 15) return null
        const orient = directions(photo.data, f, axes)
        const med = pts.map(p => p.z).sort((a, b) => a - b)[pts.length >> 1]
        const wsum = pts.reduce((s, p) => s + p.w, 0)

        function score(p: number[]) {
            const R = matrix(p),
                tx = p[3],
                ty = p[4],
                tz = p[5]
            let sum = 0
            for (const {x, y, z, o, w} of pts) {
                const g = f / z,
                    s = f / (R[6] * x + R[7] * y + R[8] * f + tz * g)
                if (!(s > 0)) continue
                const u = round((R[0] * x + R[1] * y + R[2] * f + tx * g) * s + 159.5)
                const v = round((R[3] * x + R[4] * y + R[5] * f + ty * g) * s + 119.5)
                if (u < 2 || u >= W - 2 || v < 2 || v >= H - 2) continue
                const j = u + v * W + o
                sum += w * agreement(j)
            }
            return sum / wsum
        }
        function prior(p: number[]) {
            const dir = orient
                ? (0.018 * ((p[0] - orient[0]) ** 2 + (p[1] - orient[1]) ** 2 + (p[2] - orient[2]) ** 2)) / 0.012 ** 2
                : 0
            return (
                dir +
                0.009 *
                    ((p[0] ** 2 + p[1] ** 2 + p[2] ** 2) / 0.045 ** 2 +
                        (p[3] ** 2 + p[4] ** 2 + p[5] ** 2) / (0.04 * med) ** 2)
            )
        }
        const seeds = []
        kernel(5)
        for (let x = -48; x <= 48; x += 4)
            for (let y = -36; y <= 36; y += 4) {
                const p = orient
                    ? [...orient.slice(0, 3), (med * x) / f, (med * y) / f, 0]
                    : [(x / f) * 0.5, (-y / f) * 0.5, 0, ((med * x) / f) * 0.5, ((med * y) / f) * 0.5, 0]
                seeds.push({p, s: score(p) - prior(p), x, y})
            }
        seeds.sort((a, b) => b.s - a.s)
        const keep: typeof seeds = []
        for (const a of seeds)
            if (keep.length < 5 && !keep.some(b => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 9 ** 2)) keep.push(a)
        function refine(seed: number[]) {
            let p = seed.slice()
            for (const [step, width] of [
                [4, 5],
                [2, 3],
                [1, 2],
                [0.5, 1.5],
                [0.25, 1.5],
            ]) {
                kernel(width)
                const delta = step / f,
                    rot = step / 150
                const dirs = [
                    [delta, 0, 0, 0, 0, 0],
                    [0, delta, 0, 0, 0, 0],
                    [0, 0, rot, 0, 0, 0],
                    [0, 0, 0, med * delta, 0, 0],
                    [0, 0, 0, 0, med * delta, 0],
                    [0, 0, 0, 0, 0, med * rot],
                    [rot, 0, 0, -med * rot, 0, 0],
                    [0, rot, 0, 0, med * rot, 0],
                ]
                let best = score(p) - prior(p)
                for (let pass = 0; pass < 4; pass++) {
                    let changed = false
                    for (const dir of dirs) {
                        const base = p
                        for (const sign of [-1, 1]) {
                            const q = base.map((a, j) => a + sign * dir[j])
                            const value = score(q) - prior(q)
                            if (value > best) {
                                p = q
                                best = value
                                changed = true
                            }
                        }
                    }
                    if (!changed) break
                }
            }
            return {p, s: score(p) - prior(p), raw: score(p)}
        }
        const results = keep.map(a => refine(a.p)).sort((a, b) => b.s - a.s)
        return results.map(r => ({pose: solution(r.p, initial), support: r.raw}))
    }
    return {measure, propose}
}
// Grow aligned contrast regions, then estimate each segment by total least squares.
function segments(edges: Edge[]) {
    const grid = new Int32Array(N).fill(-1)
    edges.forEach(({x, y}, i) => (grid[x + y * W] = i))
    const lines = []
    for (const e of edges) {
        if (e.used) continue
        const group = [e]
        e.used = true
        let u = e.u,
            v = e.v
        for (const {x, y} of group) {
            for (const s of [-1, 1])
                for (let r = 1; r <= 2; r++) {
                    const base = x + round(s * r * v) + (y - round(s * r * u)) * W,
                        off = round(u) + W * round(v)
                    for (let k = -1; k <= 1; k++) {
                        const o = edges[grid[base + k * off]]
                        if (!o || o.used || o.u * u + o.v * v < 0.948) continue
                        o.used = true
                        group.push(o)
                        u += (o.u - u) / group.length
                        v += (o.v - v) / group.length
                        const norm = sqrt(u * u + v * v)
                        u /= norm
                        v /= norm
                    }
                }
        }
        if (group.length < 15) continue
        let x = 0,
            y = 0,
            xx = 0,
            xy = 0,
            yy = 0
        for (const p of group) {
            x += p.x
            y += p.y
            xx += p.x * p.x
            yy += p.y * p.y
            xy += p.x * p.y
        }
        const n = group.length
        x /= n
        y /= n
        xx -= n * x * x
        xy -= n * x * y
        yy -= n * y * y
        const ang = 0.5 * atan2(-2 * xy, yy - xx)
        u = cos(ang)
        v = sin(ang)
        const err = (u * u * xx + 2 * u * v * xy + v * v * yy) / n
        const length = sqrt((12 * (xx + yy)) / n)
        if (err > 0.48 || length < 19 || length > n * 2) continue
        lines.push({u, v, x: x - 159.5, y: y - 119.5, length})
    }
    return lines.sort((a, b) => b.length - a.length).slice(0, 80)
}
function directions(photo: Bytes, f: number, axes: number[][]) {
    const lines = segments(gradients(photo, 18, false))
    if (lines.length < 6) return undefined
    function cost(p: number[]) {
        const R = matrix(p)
        const dirs = axes.map(([x, y, z]) => [
            R[0] * x + R[1] * y + R[2] * z,
            R[3] * x + R[4] * y + R[5] * z,
            R[6] * x + R[7] * y + R[8] * z,
        ])
        let score = 0
        for (const {x, y, u, v, length} of lines) {
            let best = 1
            for (const [a, b, c] of dirs) {
                const dx = a * f - x * c,
                    dy = b * f - y * c
                const err = u * dx + v * dy
                best = min(best, (err * err) / (dx * dx + dy * dy + 1e-5))
            }
            const width = 0.006 + 0.7 / length
            score += min(2, length / 60) / (1 + best / (width * width))
        }
        return score - (0.08 * (p[0] ** 2 + p[1] ** 2 + p[2] ** 2)) / 0.04 ** 2
    }

    let p = [0, 0, 0],
        s = cost(p)
    for (let x = -2; x <= 2; x++)
        for (let y = -2; y <= 2; y++)
            for (let z = -2; z <= 2; z++) {
                const q = [x * 0.03, y * 0.03, z * 0.03],
                    v = cost(q)
                if (v > s) {
                    p = q
                    s = v
                }
            }
    for (const step of [0.032, 0.016, 0.008, 0.004, 0.002, 0.001, 0.0005]) {
        for (let iter = 0; iter < 5; iter++) {
            let changed = false
            for (let j = 0; j < 3; j++) {
                const base = p
                for (const sign of [-1, 1]) {
                    const q = base.slice()
                    q[j] += step * sign
                    const score = cost(q)
                    if (score > s) {
                        s = score
                        p = q
                        changed = true
                    }
                }
            }
            if (!changed) break
        }
    }
    return p
}
export function rotation(p: Pose) {
    return new Quaternion().setFromEuler(new Euler(...p.rotation, 'YXZ'))
}
function solution(p: number[], initial: Pose): Pose {
    const [a, b, c, d, e, f, g, h, i] = matrix(p)
    const q = rotation(initial).multiply(
        new Quaternion()
            .setFromRotationMatrix(new Matrix4().set(a, -b, -c, 0, -d, e, f, 0, -g, h, i, 0, 0, 0, 0, 1))
            .invert(),
    )
    const v = new Vector3(-p[3], p[4], p[5]).applyQuaternion(q).add(new Vector3(...initial.position))
    const E = new Euler().setFromQuaternion(q, 'YXZ')
    return {position: v.toArray(), rotation: [E.x, E.y, E.z], fov: initial.fov}
}
