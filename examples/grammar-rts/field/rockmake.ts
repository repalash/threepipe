// The rock of a wall one has made in the land: not a picture on a slope but a body. Around the slope a solid is carved: beds of its
// layers, the hard ones standing out, the soft ones drawn back under them; along two joints that run one way through all of it the
// beds part into blocks, each a little farther out or in; now and then a fissure from top to foot. Its skin is laid through a grid
// four to the metre (surface nets: Gibson 1998, as Mikola Lysenko wrote it up). Where the land lies flatter the solid sinks
// under it, so the turf runs up to the rock's lip. At its foot lies what fell off it. All by place alone: the same rock every time.

// (It knows nothing of the page: a worker makes it, rockwork.ts, so that the hand that shapes the land never waits.)

/** a piece of land so wide (samples) is made at once */
export const PIECE = 32
const V = 0.25, PAD = 2
/** how much of the land about a piece is needed to make it (samples on each side) */
export const ROUND = 20, WINDOW = PIECE + 2 * ROUND
const NEAR = 8, E = ROUND - PAD
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647 ^ 0x5bd1e995) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 }
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b }

/** The rock's own picture (textures/cliff-carve.png): how far out it stands, 0 to 1; so many metres across, and up */
export interface Carve {at: Float32Array, n: number}
export const ACROSS = 6
/** where in the picture a height is, and how far it is moved along there: it lies a little aslant, and is another stretch of it every six metres up */
const lies = (x: number, y: number, z: number): [up: number, along: number] => { const v = (y + 0.10 * x + 0.055 * z + 0.45 * noise(x * 0.23, z * 0.23)) / ACROSS + 0.13; return [v, hash(Math.floor(v), 31)] }
function carved({at, n}: Carve, u: number, v: number): number {
    const a = (u - Math.floor(u)) * n - 0.5, b = (1 - v + Math.floor(v)) * n - 0.5, i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, g = (i_: number, j_: number) => at[(j_ + n) % n * n + (i_ + n) % n]
    return (g(i, j) * (1 - p) + g(i + 1, j) * p) * (1 - q) + (g(i, j + 1) * (1 - p) + g(i + 1, j + 1) * p) * q
}
const at_ = [0, 0] as [number, number]
/** how far out the rock stands at a place, and how much light gets there. `side`: how much the wall looks along x (1) or along z (0) */
function stone(carve: Carve, x: number, y: number, z: number, side: number): [out: number, tone: number] {
    const [v, off] = lies(x, y, z), k = smooth(0.32, 0.68, side), h = (k < 1 ? carved(carve, x / ACROSS + off, v) * (1 - k) : 0) + (k > 0 ? carved(carve, z / ACROSS + off, v) * k : 0)
    // (fissures through all beds, here and there; and it swells and draws back over many metres)
    const U = (x * 0.88 + z * 0.47) / 8.7 + 0.35 * noise(x * 0.11, z * 0.11), W = (z * 0.86 - x * 0.51) / 9.3 + 0.35 * noise(z * 0.11, x * 0.11), split = Math.min((0.5 - Math.abs(U - Math.floor(U) - 0.5)) * 8.7, (0.5 - Math.abs(W - Math.floor(W) - 0.5)) * 9.3)
    const back = 0.75 * (1 - smooth(0.05, 0.6, split)), swell = 0.75 * (noise(x * 0.17 + 9, z * 0.17) - 0.5) + 0.5 * (noise(y * 0.42 + 3, x * 0.05 + z * 0.05) - 0.5)
    // (never so far back that the slope itself is seen)
    at_[0] = Math.max(0.2, 0.12 + 1.02 * h + swell - back)
    at_[1] = Math.min(1.08, 0.62 + 0.52 * h) * (1 - 0.5 * back)
    return at_
}
/** The same for a dot of the picture: where it is in the rock's pictures (rockface.ts). It has to say what `stone` says */
export const STONE_GLSL = /* glsl */`
uniform sampler2D rkFace, rkRelief, rkTop;
float rkHash(int a, int b, int c) { uint h = uint(a) * 374761393u + uint(b) * 668265263u + uint(c) * ${(0x7fffffff ^ 0x5bd1e995) >>> 0}u; h = (h ^ (h >> 13)) * 1274126177u; return float(h ^ (h >> 16)) / 4294967296.0; }
float rkNoise(vec2 p) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p), s = f * f * (3.0 - 2.0 * f); return mix(mix(rkHash(i.x, i.y, 0), rkHash(i.x + 1, i.y, 0), s.x), mix(rkHash(i.x, i.y + 1, 0), rkHash(i.x + 1, i.y + 1, 0), s.x), s.y); }
// (its slopes are asked for beside the jumps in it: else a line of wrong dots lies along each)
vec4 rkOf(sampler2D t, vec3 p, float side, out vec4 other, vec3 dx, vec3 dy) {
    float v = (p.y + 0.10 * p.x + 0.055 * p.z + 0.45 * rkNoise(p.xz * 0.23)) / ${ACROSS}.0 + 0.13, off = rkHash(int(floor(v)), 31, 0);
    vec2 gx = vec2(0.0, dx.y) / ${ACROSS}.0, gy = vec2(0.0, dy.y) / ${ACROSS}.0;
    other = side > 0.0 ? textureGrad(t, vec2(p.z / ${ACROSS}.0 + off, v), gx + vec2(dx.z / ${ACROSS}.0, 0.0), gy + vec2(dy.z / ${ACROSS}.0, 0.0)) : vec4(0.5);
    return side < 1.0 ? textureGrad(t, vec2(p.x / ${ACROSS}.0 + off, v), gx + vec2(dx.x / ${ACROSS}.0, 0.0), gy + vec2(dy.x / ${ACROSS}.0, 0.0)) : vec4(0.5);
}`

/** corners, which way they look, and (`c`) how much light gets there, how much the wall looks along x, whether it lies there loose */
export interface Face {p: Float32Array, n: Float32Array, c: Float32Array}
/** a stone's corners, for what lies at the foot (block.ts) */
export interface Stone {p: Float32Array, n: Float32Array, c: Float32Array}
/** What a piece is made from: the heights of its window, where hands moved the ground there (0 or 1), its first sample, half the land's samples, the sea's height */
export interface Ask {h: Float32Array, by: Uint8Array, i0: number, j0: number, half: number, sea: number}
/** The rock of one piece of the land; null: there is none */
export function rockFace({h, by: hands, i0, j0, half, sea}: Ask, stones: Stone[], carve: Carve): Face | null {
    const W = WINDOW, N = PIECE + PAD * 2, NN = N * N, H = (i: number, j: number) => h[(j + E) * W + i + E], lim = (v: number) => clamp(v, -E, N + E - 1)
    // where the land is a wall, also a little about the piece
    const B = N + 2 * NEAR, walls = new Float32Array(B * B), wall = new Float32Array(NN), slope = new Float32Array(NN), G = new Float32Array(NN * 2)
    let some = false
    for (let j = -NEAR; j < N + NEAR; j++) for (let i = -NEAR; i < N + NEAR; i++) {
        const gx = (H(i + 2, j) - H(i - 2, j)) / (4 * V), gz = (H(i, j + 2) - H(i, j - 2)) / (4 * V), g = Math.hypot(gx, gz), inside = i >= 0 && j >= 0 && i < N && j < N, o = j * N + i
        if (inside) { slope[o] = 1 / Math.sqrt(1 + g * g); G[o * 2] = gx; G[o * 2 + 1] = gz }
        if (g < 0.4 || !hands[(j + E) * W + i + E]) continue
        const dx = gx / g, dz = gz / g, far = (m: number) => H(lim(Math.round(i + dx * m)), lim(Math.round(j + dz * m))) - H(lim(Math.round(i - dx * m)), lim(Math.round(j - dz * m)))
        const w = Math.max(smooth(0.8, 1.15, g) * smooth(1.1, 1.8, far(4)), smooth(0.5, 0.75, g) * smooth(2.8, 4.2, far(9)))
        if (w > 0) { walls[(j + NEAR) * B + i + NEAR] = w; some = true; if (inside) wall[o] = w }
    }
    if (!some) return null
    // (the rock has room about it: a metre and a half, less and less)
    const soft = new Float32Array(NN)
    let lo = Infinity, hi = -Infinity
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let near = 0
        for (let b = -NEAR; b <= NEAR; b++) for (let a = -NEAR; a <= NEAR; a++) { const w = walls[(j + b + NEAR) * B + i + a + NEAR]; if (w > near) { const v = w * FALL[(b + NEAR) * (2 * NEAR + 1) + a + NEAR]; if (v > near) near = v } }
        soft[j * N + i] = near
        if (near > 0) { const y = H(i, j); if (y < lo) lo = y; if (y > hi) hi = y }
    }
    if (lo > hi) return null
    const k0 = Math.floor((lo - 1.5) / V), M = Math.ceil((hi + 1) / V) - k0 + 1, f = new Float32Array(NN * M).fill(1)
    // (which way the wall looks there: along x or along z)
    const looks = new Float32Array(NN)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let x = 0, z = 0; if (soft[j * N + i] > 0) for (let b = -NEAR; b <= NEAR; b += 2) for (let a = -NEAR; a <= NEAR; a += 2) { const p = Math.abs(H(i + a + 1, j + b) - H(i + a - 1, j + b)), q = Math.abs(H(i + a, j + b + 1) - H(i + a, j + b - 1)); x += p * p; z += q * q } looks[j * N + i] = x + z > 0 ? x / (x + z) : 0.5 }
    // (how high the rock may stand at each place: beside a wall as high as its top, on the turf not at all)
    const top = new Float32Array(N * N)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let t = -Infinity; const own = H(i, j); if (soft[j * N + i] > 0) for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) if (a * a + b * b < 27) { const y = H(i + a, j + b); if (y > t) t = y } top[j * N + i] = own - 0.1 + (t + 0.08 - own) * smooth(0.35, 0.95, t - own) }
    // (how far a place is from the ground, truly, also beside a wall: layer by layer, first along one way, then along the other)
    const R = 8, L = N + 2 * R, row = new Float32Array(N * L), ups = new Float32Array(L * L), over = new Float32Array(NN), under = new Float32Array(NN)
    const dist = (y: number, sign: number, out: Float32Array) => {
        for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) { const d = Math.max(0, sign * (y - H(i - R, j - R))) / V; ups[j * L + i] = d * d }
        for (let j = 0; j < L; j++) for (let i = 0; i < N; i++) { let m = Infinity; for (let a = -R; a <= R; a++) { const d = ups[j * L + i + R + a] + a * a; if (d < m) m = d } row[j * N + i] = m }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { if (soft[j * N + i] <= 0) continue; let m = Infinity; for (let b = -R; b <= R; b++) { const d = row[(j + R + b) * N + i] + b * b; if (d < m) m = d } out[j * N + i] = Math.sqrt(m) * V }
    }
    for (let k = 0; k < M; k++) {
        const y = (k0 + k) * V
        dist(y, 1, over)
        dist(y, -1, under)
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const o = j * N + i, w = soft[o], q = k * NN + o
            if (w <= 0) { f[q] = (y - H(i, j)) * slope[o] + 0.7; continue }
            const d = over[o] - under[o]
            if (d < -1.1) { f[q] = -1; continue }
            if (d > 1.9) { f[q] = 1; continue }
            const t = stone(carve, (i0 - PAD + i - half) * V, y, (j0 - PAD + j - half) * V, looks[o])
            f[q] = Math.max(d - (-0.55 + (t[0] + 0.55) * smooth(0, 0.6, w)), y - top[o])
        }
    }
    // ── its skin: a point in every cell it goes through, a face over every edge it cuts
    const P: number[] = [], to: number[] = [], id = new Int32Array(N * N * M).fill(-1)
    for (let k = 0; k < M - 1; k++) for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
        const o = (k * N + j) * N + i
        let mask = 0
        for (let c = 0; c < 8; c++) if (f[o + (c & 1) + (c >> 1 & 1) * N + (c >> 2) * NN] < 0) mask |= 1 << c
        if (!mask || mask === 255) continue
        let x = 0, y = 0, z = 0, n = 0
        for (let e = 0; e < 12; e++) {
            const [a, b] = EDGES[e]
            if (!((mask >> a ^ mask >> b) & 1)) continue
            const fa = f[o + (a & 1) + (a >> 1 & 1) * N + (a >> 2) * NN], fb = f[o + (b & 1) + (b >> 1 & 1) * N + (b >> 2) * NN], t = fa / (fa - fb)
            x += (a & 1) + ((b & 1) - (a & 1)) * t; z += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; y += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++
        }
        id[o] = P.length / 3
        to.push(looks[j * N + i])
        P.push((i0 - PAD + i + x / n - half) * V, (k0 + k + y / n) * V, (j0 - PAD + j + z / n - half) * V)
    }
    // (how far back a point lies in the rock: dark there)
    const dark = Array.from({length: P.length / 3}, (_, v) => stone(carve, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], to[v])[1])
    const quads: number[] = []
    for (let k = 1; k < M - 1; k++) for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
        // (where no wall is near the solid only lies deep in the ground: that is not drawn)
        if (soft[j * N + i] <= 0) continue
        const o = (k * N + j) * N + i, s = f[o] < 0
        for (let ax = 0; ax < 3; ax++) {
            const step = ax === 0 ? 1 : ax === 1 ? N : NN, u = ax === 0 ? N : ax === 1 ? NN : 1, v = ax === 0 ? NN : ax === 1 ? 1 : N
            if (s === f[o + step] < 0) continue
            const a = id[o - u - v], b = id[o - v], c = id[o], d = id[o - u]
            if (a < 0 || b < 0 || c < 0 || d < 0) continue
            if (s) quads.push(d, c, b, a, i, j); else quads.push(a, b, c, d, i, j)
        }
    }
    const faces = quads.length / 6
    if (!faces) return null
    const fn = new Float32Array(faces * 3), by: number[][] = Array.from({length: P.length / 3}, () => [])
    for (let q = 0; q < faces; q++) {
        const [a, , c] = [quads[q * 6] * 3, 0, quads[q * 6 + 2] * 3], b = quads[q * 6 + 1] * 3, d = quads[q * 6 + 3] * 3
        const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[b], vy = P[d + 1] - P[b + 1], vz = P[d + 2] - P[b + 2]
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1
        fn.set([nx / l, ny / l, nz / l], q * 3)
        for (let e = 0; e < 4; e++) by[quads[q * 6 + e]].push(q)
    }
    const p: number[] = [], n: number[] = [], col: number[] = []
    for (let q = 0; q < faces; q++) {
        const i = quads[q * 6 + 4], j = quads[q * 6 + 5]
        if (i < PAD || j < PAD || i >= PAD + PIECE || j >= PAD + PIECE) continue
        for (const e of [0, 1, 2, 0, 2, 3]) {
            const v = quads[q * 6 + e], X = fn[q * 3], Y = fn[q * 3 + 1], Z = fn[q * 3 + 2]
            // (rounded with those that look the same way, an edge to the others)
            let x = 0, y = 0, z = 0
            for (const o of by[v]) { const a = fn[o * 3], b = fn[o * 3 + 1], c = fn[o * 3 + 2]; if (a * X + b * Y + c * Z > 0.66) { x += a; y += b; z += c } }
            const l = Math.hypot(x, y, z) || 1
            p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); n.push(x / l, y / l, z / l); col.push(dark[v], to[v], 0)
        }
    }
    // ── what fell off it, at its foot
    for (let j = PAD; j < PAD + PIECE; j += 2) for (let i = PAD; i < PAD + PIECE; i += 2) {
        const o = j * N + i, gi = i0 - PAD + i, gj = j0 - PAD + j, r = hash(gi, gj, 77)
        if (r > 0.42 || wall[o] > 0.5 || !stones.length) continue
        const gx = G[o * 2], gz = G[o * 2 + 1], g = Math.hypot(gx, gz) || 1
        // (a wall within a few steps above it)
        let above = 0
        for (let a = 0; a < 8 && !above; a++) for (const far of [4, 8, 12]) { const c = Math.cos(a * 0.785), s = Math.sin(a * 0.785), up = H(lim(Math.round(i + c * far)), lim(Math.round(j + s * far))) - H(i, j); if (up > 1.1 + far * V * 0.8) above = 1 - far / 16 }
        if (!above || r > 0.42 * above || g > 1.4 || H(i, j) < sea - 3) continue
        const w = 0.16 + 0.95 * hash(gi, gj, 5) ** 3.2, g_ = stones[Math.floor(hash(gi, gj, 9) * stones.length)], turn = hash(gi, gj, 3) * 6.28, tip = (hash(gi, gj, 1) - 0.5) * 0.9, c = Math.cos(turn), s = Math.sin(turn), ct = Math.cos(tip), st = Math.sin(tip)
        const sx = w * (0.9 + 0.5 * hash(gi, gj, 6)), sy = w * (0.7 + 0.4 * hash(gi, gj, 7)), X = (gi + hash(gi, gj, 15) * 2 - 1 - half) * V, Y = H(i, j) + w * 0.14, Z = (gj + hash(gi, gj, 16) * 2 - 1 - half) * V
        const turned = (x: number, y: number, z: number) => { const a = y * ct - z * st, b = y * st + z * ct; return [c * x + s * b, a, c * b - s * x] }
        for (let e = 0; e < g_.p.length; e += 3) {
            const at = turned(g_.p[e] * sx, g_.p[e + 1] * sy, g_.p[e + 2] * w), nn = turned(g_.n[e], g_.n[e + 1], g_.n[e + 2]), k = g_.c[e] * 0.95
            p.push(at[0] + X, at[1] + Y, at[2] + Z)
            n.push(...nn)
            col.push(k, 0, 1)
        }
    }
    return {p: new Float32Array(p), n: new Float32Array(n), c: new Float32Array(col)}
}
/** by how far from a wall (samples) */
const FALL = Float32Array.from({length: (2 * NEAR + 1) ** 2}, (_, k) => 1 - smooth(5, 8.3, Math.hypot(k % (2 * NEAR + 1) - NEAR, Math.floor(k / (2 * NEAR + 1)) - NEAR)))
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const
