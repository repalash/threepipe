/**
 * rock-kit noise (rocks-set.spec.md section 2.2, step 4): Blender's 3D Perlin noise, fBm, ridged multifractal and
 * Voronoi F1, copied from threepipe's own port of Blender's `blenlib/intern/noise.cc`
 * (plugins/procedural/src/blender/noise.ts and noiseTextures.ts: `hash3`, `hashPcg3dI`, `perlinSigned`, `perlinFbm`,
 * `perlinRidgedMultiFractal`, `voronoiF1N`), 3D only, with the same float32 rounding. A copy, because the builders run
 * in Node without a build of @threepipe/plugin-procedural (spec open question 3, answer (a)).
 */

const f32 = Math.fround

// ---- hashes (noise.ts: Jenkins lookup3 `hash_bit_final`, `hash_pcg3d_i`) ----
const rot = (x, k) => ((x << k) | (x >>> (32 - k))) >>> 0
const st = new Uint32Array(3)
function final(s) {
    s[2] ^= s[1]; s[2] -= rot(s[1], 14)
    s[0] ^= s[2]; s[0] -= rot(s[2], 11)
    s[1] ^= s[0]; s[1] -= rot(s[0], 25)
    s[2] ^= s[1]; s[2] -= rot(s[1], 16)
    s[0] ^= s[2]; s[0] -= rot(s[2], 4)
    s[1] ^= s[0]; s[1] -= rot(s[0], 14)
    s[2] ^= s[1]; s[2] -= rot(s[1], 24)
}
export function hash3(kx, ky, kz) {
    st[0] = st[1] = st[2] = 0xdeadbeef + (3 << 2) + 13
    st[2] += kz >>> 0
    st[1] += ky >>> 0
    st[0] += kx >>> 0
    final(st)
    return st[2]
}
function hashPcg3dI(x, y, z) {
    x = (Math.imul(x, 1664525) + 1013904223) | 0
    y = (Math.imul(y, 1664525) + 1013904223) | 0
    z = (Math.imul(z, 1664525) + 1013904223) | 0
    x = (x + Math.imul(y, z)) | 0
    y = (y + Math.imul(z, x)) | 0
    z = (z + Math.imul(x, y)) | 0
    x ^= x >> 16
    y ^= y >> 16
    z ^= z >> 16
    x = (x + Math.imul(y, z)) | 0
    y = (y + Math.imul(z, x)) | 0
    z = (z + Math.imul(x, y)) | 0
    return [x, y, z]
}
const intToFloat01 = k => f32(f32(k & 0x7fffffff) * 4.656612873077393e-10)

// ---- Perlin (noiseTextures.ts, noise.cc:365-685) ----
function mix3(v0, v1, v2, v3, v4, v5, v6, v7, x, y, z) {
    const x1 = f32(1.0 - x), y1 = f32(1.0 - y), z1 = f32(1.0 - z)
    const c0 = f32(f32(y1 * f32(f32(v0 * x1) + f32(v1 * x))) + f32(y * f32(f32(v2 * x1) + f32(v3 * x))))
    const c1 = f32(f32(y1 * f32(f32(v4 * x1) + f32(v5 * x))) + f32(y * f32(f32(v6 * x1) + f32(v7 * x))))
    return f32(f32(z1 * c0) + f32(z * c1))
}
const fade = t => f32(f32(f32(t * t) * t) * (t * (t * 6.0 - 15.0) + 10.0))
const negateIf = (value, condition) => (condition !== 0 ? -value : value)
function noiseGrad3(hash, x, y, z) {
    const h = hash & 15
    const u = h < 8 ? x : y
    const vt = h === 12 || h === 14 ? x : z
    const v = h < 4 ? y : vt
    return f32(negateIf(u, h & 1) + negateIf(v, h & 2))
}
const toInt = x => Math.trunc(x) | 0
function perlinNoise3(px, py, pz) {
    const xf = Math.floor(px), yf = Math.floor(py), zf = Math.floor(pz)
    const X = toInt(xf), Y = toInt(yf), Z = toInt(zf)
    const fx = f32(px - xf), fy = f32(py - yf), fz = f32(pz - zf)
    const u = fade(fx), v = fade(fy), w = fade(fz)
    const fx1 = f32(fx - 1), fy1 = f32(fy - 1), fz1 = f32(fz - 1)
    return mix3(
        noiseGrad3(hash3(X, Y, Z), fx, fy, fz),
        noiseGrad3(hash3(X + 1, Y, Z), fx1, fy, fz),
        noiseGrad3(hash3(X, Y + 1, Z), fx, fy1, fz),
        noiseGrad3(hash3(X + 1, Y + 1, Z), fx1, fy1, fz),
        noiseGrad3(hash3(X, Y, Z + 1), fx, fy, fz1),
        noiseGrad3(hash3(X + 1, Y, Z + 1), fx1, fy, fz1),
        noiseGrad3(hash3(X, Y + 1, Z + 1), fx, fy1, fz1),
        noiseGrad3(hash3(X + 1, Y + 1, Z + 1), fx1, fy1, fz1),
        u, v, w)
}
const precisionWrap = p => f32(f32(p % 100000.0) + (Math.abs(p) >= 1000000.0 ? 0.5 : 0))
const SCALE_3D = f32(0.9820)

/** `perlin_signed(float3)`: range about [-1, 1]. */
export function perlinSigned(p) {
    return f32(perlinNoise3(precisionWrap(p[0]), precisionWrap(p[1]), precisionWrap(p[2])) * SCALE_3D)
}

const scaled = (p, s) => [f32(s * p[0]), f32(s * p[1]), f32(s * p[2])]

/** `perlin_fbm` (noise.cc:687), 3D. `normalize` maps to [0, 1] as Blender's Noise Texture does. */
export function perlinFbm(p, detail, roughness, lacunarity, normalize) {
    let fscale = 1, amp = 1, maxamp = 0, sum = 0
    const n = toInt(detail)
    for (let i = 0; i <= n; i++) {
        const t = perlinSigned(scaled(p, fscale))
        sum = f32(sum + f32(t * amp))
        maxamp = f32(maxamp + amp)
        amp = f32(amp * roughness)
        fscale = f32(fscale * lacunarity)
    }
    const rmd = f32(detail - Math.floor(detail))
    const mix1 = (v0, v1, x) => f32(f32(f32(1 - x) * v0) + f32(x * v1))
    if (rmd !== 0) {
        const t = perlinSigned(scaled(p, fscale))
        const sum2 = f32(sum + f32(t * amp))
        return normalize
            ? mix1(f32(f32(f32(0.5 * sum) / maxamp) + 0.5), f32(f32(f32(0.5 * sum2) / f32(maxamp + amp)) + 0.5), rmd)
            : mix1(sum, sum2, rmd)
    }
    return normalize ? f32(f32(f32(0.5 * sum) / maxamp) + 0.5) : sum
}

/** `perlin_ridged_multi_fractal` (noise.cc:814), 3D. */
export function perlinRidged(pIn, detail, roughness, lacunarity, offset, gain) {
    const p = [pIn[0], pIn[1], pIn[2]]
    let pwr = roughness
    let signal = f32(offset - Math.abs(perlinSigned(p)))
    signal = f32(signal * signal)
    let value = signal, weight = 1
    const n = toInt(detail)
    for (let i = 1; i <= n; i++) {
        for (let k = 0; k < 3; k++) p[k] = f32(p[k] * lacunarity)
        weight = Math.min(Math.max(f32(signal * gain), 0), 1)
        signal = f32(offset - Math.abs(perlinSigned(p)))
        signal = f32(signal * signal)
        signal = f32(signal * weight)
        value = f32(value + f32(signal * pwr))
        pwr = f32(pwr * roughness)
    }
    return value
}

/**
 * `voronoi_f1(params, float3)` (noise.cc:1620), Euclidean: the distance to the nearest feature point and that
 * point's position (in noise space). `randomness` 0 to 1.
 */
export function voronoiF1(coord, randomness = 1) {
    const cf = coord.map(Math.floor), local = coord.map((c, k) => f32(c - cf[k])), cell = cf.map(toInt)
    let best = Infinity, bestPoint = null
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const h = hashPcg3dI((cell[0] + i) | 0, (cell[1] + j) | 0, (cell[2] + k) | 0)
        const pt = [f32(i + f32(intToFloat01(h[0]) * randomness)), f32(j + f32(intToFloat01(h[1]) * randomness)), f32(k + f32(intToFloat01(h[2]) * randomness))]
        const d = (pt[0] - local[0]) ** 2 + (pt[1] - local[1]) ** 2 + (pt[2] - local[2]) ** 2
        if (d < best) { best = d; bestPoint = pt }
    }
    return {distance: Math.sqrt(best), position: bestPoint.map((v, k) => f32(v + cf[k]))}
}
