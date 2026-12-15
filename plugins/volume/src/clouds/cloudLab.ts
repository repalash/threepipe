import {DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, LinearSRGBColorSpace, RGBAFormat, type ToneMapping, type TonemapCurve} from 'threepipe'

/**
 * Clouds from Cloud Lab (lovisdotio/cloud-lab, MIT License, Copyright (c) 2026 Lovis Odin): its catalog of cloud
 * forms and lighting rigs (engine/library.mjs), the seeded scaffold of ellipsoids for each form (engine/forms.mjs),
 * its tileable noise tile (engine/noise.mjs) and the shaping of the scaffold into a cloud (engine/volume.glsl), ported
 * as they are. All distances are in kilometres.
 */

/**
 * A cloud form of the catalog: its box (`span`, km), the height of its centre, the view Cloud Lab frames it with and
 * its extinction per km at full density.
 */
export interface CloudForm {
    kind: number
    name: string
    span: [number, number, number]
    center: number
    focus: [number, number, number]
    distance: number
    pitch: number
    fov: number
    extinction: number
}

export type CloudFormName = 'cumulus' | 'cumulonimbus' | 'cirrus' | 'lenticular' | 'mammatus' | 'stratocumulus' | 'supercell' | 'sea'

/**
 * The 8 cloud forms of Cloud Lab.
 */
export const cloudForms: Record<CloudFormName, CloudForm> = {
    cumulus: {kind: 0, name: 'Cumulus', span: [11.6, 7.5, 11.6], center: 2, focus: [0.17, 1.94, 0], distance: 9.27, pitch: 0.035, fov: 40.5, extinction: 36},
    cumulonimbus: {kind: 1, name: 'Cumulonimbus', span: [21, 14, 17], center: 5, focus: [-0.35, 5.18, 0], distance: 20, pitch: 0.025, fov: 40, extinction: 24},
    cirrus: {kind: 2, name: 'Cirrus', span: [24, 9, 17], center: 3, focus: [0, 2.86, 0], distance: 13.1, pitch: 0.25, fov: 42, extinction: 2.25},
    lenticular: {kind: 3, name: 'Lenticular', span: [16, 8, 12], center: 2, focus: [0, 2.12, 0], distance: 11.5, pitch: 0.16, fov: 36, extinction: 19},
    mammatus: {kind: 4, name: 'Mammatus', span: [21, 9, 21], center: 2.2, focus: [0, 2.13, -1.97], distance: 6.45, pitch: 0.48, fov: 59, extinction: 19},
    stratocumulus: {kind: 5, name: 'Stratocumulus', span: [21, 6, 21], center: 1.1, focus: [0, 1.25, 0], distance: 7.6, pitch: -0.39, fov: 51, extinction: 20},
    supercell: {kind: 6, name: 'Supercell', span: [23, 12, 21], center: 3.3, focus: [0, 3.85, 0], distance: 17.1, pitch: 0.079, fov: 42, extinction: 27},
    sea: {kind: 7, name: 'Sea of clouds', span: [24, 7, 24], center: 1.3, focus: [0, 1.94, 0], distance: 6.9, pitch: -0.17, fov: 50, extinction: 21},
}

/**
 * A lighting rig of the catalog, linear RGB: the sun's bearing (degrees from +z toward +x) and elevation, the sky
 * at the zenith, the horizon and below, the sun's light (`direct`), the sky light on the cloud (`sky`), the light from
 * below (`bounce`), the haze (`mist`) and the glow around the sun (`halo`).
 */
export interface CloudLightingRig {
    name: string
    bearing: number
    elevation: number
    zenith: [number, number, number]
    horizon: [number, number, number]
    below: [number, number, number]
    direct: [number, number, number]
    sky: [number, number, number]
    bounce: [number, number, number]
    mist: number
    halo: number
}

export type CloudLightingName = 'alpine' | 'silver' | 'dawn' | 'gold' | 'ember' | 'storm' | 'moon'

/**
 * The 7 lighting rigs of Cloud Lab.
 */
export const cloudLightingRigs: Record<CloudLightingName, CloudLightingRig> = {
    alpine: {name: 'High altitude', bearing: 73, elevation: 38, zenith: [0.006, 0.062, 0.215], horizon: [0.52, 0.89, 1.32], below: [0.076, 0.22, 0.47],
        direct: [2.68, 2.53, 2.32], sky: [0.32, 0.52, 0.83], bounce: [0.13, 0.16, 0.23], mist: 0.62, halo: 0.32},
    silver: {name: 'Silver lining', bearing: -11, elevation: 12.4, zenith: [0.008, 0.029, 0.082], horizon: [0.17, 0.26, 0.38], below: [0.042, 0.076, 0.135],
        direct: [2.44, 2.43, 2.36], sky: [0.29, 0.4, 0.6], bounce: [0.072, 0.092, 0.14], mist: 0.77, halo: 1.06},
    dawn: {name: 'Pastel dawn', bearing: -54, elevation: 7, zenith: [0.049, 0.135, 0.38], horizon: [1.35, 0.77, 0.62], below: [0.167, 0.137, 0.29],
        direct: [3.45, 1.49, 0.93], sky: [0.62, 0.52, 0.91], bounce: [0.21, 0.147, 0.24], mist: 0.86, halo: 0.67},
    gold: {name: 'Golden hour', bearing: 56, elevation: 13, zenith: [0.009, 0.061, 0.185], horizon: [0.96, 0.69, 0.49], below: [0.047, 0.121, 0.248],
        direct: [4.84, 2.27, 0.89], sky: [0.24, 0.37, 0.65], bounce: [0.089, 0.105, 0.152], mist: 1.04, halo: 0.92},
    ember: {name: 'Afterglow', bearing: -19, elevation: 2, zenith: [0.012, 0.015, 0.056], horizon: [1.17, 0.228, 0.071], below: [0.061, 0.024, 0.064],
        direct: [5.85, 1.04, 0.25], sky: [0.255, 0.153, 0.34], bounce: [0.112, 0.039, 0.056], mist: 1.15, halo: 1.14},
    storm: {name: 'Storm light', bearing: 32, elevation: 9, zenith: [0.01, 0.025, 0.041], horizon: [0.257, 0.334, 0.34], below: [0.022, 0.051, 0.077],
        direct: [1.71, 1.64, 1.29], sky: [0.11, 0.19, 0.26], bounce: [0.056, 0.076, 0.1], mist: 1.32, halo: 0.745},
    moon: {name: 'Moonlight', bearing: 21, elevation: 11.5, zenith: [0.002, 0.004, 0.016], horizon: [0.037, 0.08, 0.16], below: [0.003, 0.009, 0.034],
        direct: [0.292, 0.51, 0.84], sky: [0.047, 0.093, 0.2], bounce: [0.011, 0.021, 0.041], mist: 0.78, halo: 0.52},
}

/**
 * A point or a direction of Cloud Lab in three.js coordinates. Cloud Lab is left handed (x right, y up, z away from the
 * viewer); three.js is right handed (z toward the viewer): z is negated. The clouds of {@link generateCloudVolume} are
 * baked so.
 */
export function cloudLabToThree(v: readonly number[]): [number, number, number] {
    return [v[0], v[1], -v[2]]
}

/**
 * Cloud Lab's direction for a bearing and an elevation (radians), in three.js coordinates ({@link cloudLabToThree}):
 * Cloud Lab's +z (forward) at bearing 0, toward +x as it grows, y up.
 */
export function cloudLabDirection(yaw: number, pitch: number): [number, number, number] {
    return cloudLabToThree([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)])
}

/**
 * Cloud Lab's seeded random numbers (a mulberry32), 0 to 1.
 */
export function cloudLabRandom(seed: number) {
    let n = seed >>> 0
    return () => {
        n = (n + 0x6D2B79F5) >>> 0
        let v = Math.imul(n ^ (n >>> 15), 1 | n)
        v ^= v + Math.imul(v ^ (v >>> 7), 61 | v)
        return ((v ^ (v >>> 14)) >>> 0) / 4294967296
    }
}

/**
 * Voxels of the scaffold of a cloud form.
 */
export const cloudScaffoldGrid: [number, number, number] = [112, 80, 112]

type Puff = (x: number, y: number, z: number, rx: number, ry: number, rz: number, k?: number) => void
interface RecipeContext {
    puff: Puff
    rand: () => number
    jitter: (amount: number) => number
}

// Splats ellipsoidal distance fields into a coarse scaffold once per seed; the edge width is in km so that tiny lobes
// can break into mist. Stored as 127.5 + gain * distance (km), positive inside.
function scaffold({span, center}: CloudForm) {
    const [nx, ny, nz] = cloudScaffoldGrid
    const data = new Uint8Array(nx * ny * nz), lobes: number[] = []
    const [sx, sy, sz] = span.map((s, i) => cloudScaffoldGrid[i] / s)
    const puff: Puff = (x, y, z, rx, ry, rz, k = 0.095) => {
        lobes.push(x, y, z, rx, ry, rz, k)
        const r = Math.min(rx, ry, rz)
        const gain = 127.5 / 0.84, rel = 1 + Math.min(0.86, 0.49 / r)
        const cx = x * sx + nx * 0.5 - 0.5, cy = (y - center) * sy + ny * 0.5 - 0.5, cz = z * sz + nz * 0.5 - 0.5
        const ax = rx * sx, ay = ry * sy, az = rz * sz
        const x0 = Math.max(0, Math.floor(cx - ax * rel)), x1 = Math.min(nx, Math.ceil(cx + ax * rel) + 1)
        const y0 = Math.max(0, Math.floor(cy - ay * rel)), y1 = Math.min(ny, Math.ceil(cy + ay * rel) + 1)
        const z0 = Math.max(0, Math.floor(cz - az * rel)), z1 = Math.min(nz, Math.ceil(cz + az * rel) + 1)
        const width = k * gain
        for (let l = z0; l < z1; l++) {
            const dz = ((l - cz) / az) ** 2
            for (let j = y0; j < y1; j++) {
                const d = dz + ((j - cy) / ay) ** 2
                if (d > rel * rel) continue
                let i = (l * ny + j) * nx + x0
                for (let m = x0; m < x1; m++, i++) {
                    const dist = d + ((m - cx) / ax) ** 2
                    if (dist > rel * rel) continue
                    const v = 127.5 + gain * r * (1 - Math.sqrt(dist))
                    const b = data[i]
                    // a smooth maximum of the lobes (a polynomial blend of width k)
                    const t = Math.max(0, width - Math.abs(b - v))
                    data[i] = Math.min(255, Math.max(v, b) + 0.25 * t * t / width + 0.5)
                }
            }
        }
    }
    return {data, puff, lobes}
}

function cumulus({puff, rand, jitter}: RecipeContext) {
    const tilt = jitter(0.17)
    const crown = jitter(0.42)
    function head(x: number, y: number, z: number, r: number, h: number, d: number, n: number) {
        puff(x, y, z, r, h, d)
        for (let i = 0; i < n; i++) {
            const a = rand() * Math.PI * 2, v = rand() * 1.44 - 0.52, u = Math.sqrt(1 - v * v)
            const size = 0.19 + rand() * 0.34
            const spread = 1 - size * 0.67 + rand() * 0.23
            const b = r * size
            puff(x + r * spread * u * Math.cos(a), y + h * v * spread, z + d * u * Math.sin(a) * spread,
                b, b * (0.78 + rand() * 0.51), b * (0.84 + rand() * 0.3), 0.063)
        }
    }
    // a low horizontal shelf, then a series of updrafts of unequal age
    puff(0, 0.48, 0.05, 2.9, 0.63, 1.63)
    for (let i = 0; i < 23; i++) {
        const x = jitter(3.12), r = 0.38 + rand() * 0.65
        const z = jitter(1.35) * Math.sqrt(1 - (x / 3.5) ** 2)
        puff(x, 0.32 + rand() * 0.28, z, r * 1.33, 0.36 + r * 0.25, r * 0.96)
    }
    for (const [x, y, z, r, h, d, n] of [
        [-2.47, 0.84, 0.07, 0.83, 0.68, 0.83, 13], [-1.84, 1.27, 0.35, 0.85, 0.84, 0.89, 12],
        [-1.25, 1.18, -0.61, 0.77, 0.90, 0.83, 13], [-0.72, 1.87, 0.11, 1.16, 1.46, 1.15, 19],
        [-0.58, 3, 0.22, 1.02, 1.12, 0.97, 18], [0.47, 1.85, 0.43, 1.27, 1.54, 1.34, 18],
        [0.75, 2.78, 0.53, 0.86, 0.91, 0.98, 15], [0.17, 1.21, -1.03, 1.03, 1.14, 0.89, 17],
        [1.51, 1.5, -0.44, 1.06, 1.11, 0.96, 17], [2.3, 1, 0.3, 0.88, 0.89, 0.72, 14],
        [3.1, 0.6, 0.25, 0.62, 0.48, 0.57, 8],
    ]) {
        const s = 1 + jitter(0.135)
        head(x + jitter(0.23) + tilt * y, y + jitter(0.15) + crown * Math.max(0, y - 1) * 0.5, z + jitter(0.26), r * s, h * s, d * s, n)
    }
    for (let i = 0; i < 26; i++) {
        const a = rand() * Math.PI * 2
        const b = 0.16 + 0.43 * rand()
        puff(3.57 * Math.cos(a) + jitter(0.46), rand() * 0.76, 1.92 * Math.sin(a) + jitter(0.32), b, 0.47 * b, b * 0.7)
    }
}

function cumulonimbus({puff, rand, jitter}: RecipeContext) {
    // plumes overshoot the stable layer while the ice cap spreads downwind
    const shear = 0.86 + jitter(0.58)
    puff(-0.72, 0.91, 0, 5.08, 1.19, 3.02)
    for (let i = 0; i < 34; i++) {
        const x = jitter(4.6), z = jitter(1.96)
        const h = 0.75 + rand() ** 2 * 3.57
        puff(x, 0.61 * h, z, 0.72 + rand(), 0.63 * h, 0.67 + rand())
    }
    for (let i = 0; i < 17; i++) {
        const a = i * 2.399, w = rand() * 2.37
        const x = -1.9 + w * Math.cos(a), z = w * Math.sin(a)
        const h = 8.69 - w * 0.84 + jitter(1.26)
        const r = 1.03 + jitter(0.34)
        puff(x + shear * 0.5, h * 0.51, z, r, h * 0.51, r)
        for (let j = 0; j < 14; j++) {
            const y = 1.06 + rand() * (h - 0.72), b = 0.46 + rand() * 0.69
            puff(x + shear * y * 0.137 + jitter(r), y, z + jitter(r), b, b * 1.21, b, 0.17)
        }
    }
    puff(0.67, 8.3, 0.49, 7.12, 1.07, 3.6, 0.2)
    for (let i = 0; i < 26; i++) {
        const x = jitter(5.86) + 0.78
        const r = rand() * 0.91 + 0.53
        puff(x, 8.26 + jitter(0.42), jitter(2.18), r * 2, r * 0.58, r, 0.14)
    }
    puff(-1.33, 9.03, -0.35, 2.3, 1.23, 1.74)
}

function cirrus({puff, jitter, rand}: RecipeContext) {
    // guides drawn out into ice fibres by the shear field in the shader
    for (let i = 0; i < 17; i++) {
        const x = jitter(4.1), y = 3 + jitter(1.51), z = jitter(4.2)
        const l = 2.24 + rand() * 3.7
        puff(x, y, z, l, 0.27 + rand() * 0.24, 0.57 + rand() * 1.51)
        puff(x - l * 0.64, y - 0.04, z, l * 0.62, 0.24, 0.6)
    }
}

function lenticular({puff, rand, jitter}: RecipeContext) {
    const layers = 4 + Math.floor(2 * rand())
    const shift = jitter(0.62)
    for (let i = 0; i < layers; i++) {
        const t = i / (layers - 1)
        const r = 4.2 - t * 1.17 + 0.79 * Math.sin(t * 4.64) + jitter(0.31)
        const y = 1.02 + 2.41 * t
        const x = shift * (i - 1) + jitter(0.28)
        puff(x, y, jitter(0.24), r, 0.25 + (1 - t) * 0.16, r * 0.67)
        puff(x + 0.12, y - 0.12, jitter(0.15), r * 0.84, 0.21, r * 0.56)
    }
}

function mammatus({puff, jitter, rand}: RecipeContext) {
    puff(0, 4.23, 1.44, 8.82, 1.10, 7.42)
    // a suspended cellular canopy with pendant lobes of varying depth
    for (let j = -3; j <= 6; j++) for (let i = -5; i <= 5; i++) {
        const x = 1.57 * (i + 0.5 * (j & 1)) + jitter(0.34)
        const z = j * 1.42 + jitter(0.39)
        if (Math.hypot(x * 0.93, z - 1.7) > 7.95 + jitter(0.8)) continue
        const r = 0.70 + rand() * 0.4
        const h = 1.17 + rand() * 1.09 + 0.18 * Math.sin(i * 0.9 + j * 0.64)
        puff(x, 3.29 + jitter(0.23), z, r, h, r * 0.96, 0.14)
        if (rand() < 0.32) puff(x + 0.57, 3.18, z - 0.51, r * 0.58, h * 0.78, r * 0.52, 0.15)
    }
}

function stratocumulus({puff, rand, jitter}: RecipeContext) {
    // rows of shallow cells alternate with clear slots
    for (let i = -5; i <= 5; i++) for (let j = -6; j <= 6; j++) {
        if (rand() < 0.21) continue
        const x = i * 2.12 + jitter(0.73)
        const z = j * 1.86 + 0.48 * Math.sin(x * 0.92 + j * 0.8) + jitter(0.23)
        const r = 0.66 + rand() * 0.84
        puff(x, 0.83 + jitter(0.13), z, 1.36 * r, 0.54 * r, 0.75 * r, 0.14)
        puff(x - 0.63, 0.94 + jitter(0.24), z + 0.16, r, 0.47 * r, 0.57 * r)
    }
}

function supercell({puff, rand, jitter}: RecipeContext) {
    // a low wall cloud, a flared mesocyclone and spiral bands of scud
    puff(-0.53, 3.7, 0, 3.9, 3, 3.7)
    puff(0.24, 6.3, 0.34, 8.64, 1.45, 6.23)
    puff(-1.21, 1.23, -0.6, 2.07, 1.14, 1.86)
    for (let i = 0; i < 90; i++) {
        const a = i * 0.37, h = 0.5 + rand() * 5.32
        const w = 1.19 + h * 0.9 + jitter(0.43), b = 0.51 + rand() * 1.04
        puff(-1 + h * 0.22 + Math.cos(a) * w, h, Math.sin(a) * w * 0.83, b * 1.36, b * 0.53, b * 1.23, 0.12)
    }
    for (let i = 0; i < 22; i++) {
        const a = i * 0.22
        puff(-0.48 + 2.97 * Math.cos(a), 1.15 + jitter(0.43), 2.67 * Math.sin(a), 0.77, 0.46 + rand() * 0.51, 0.81)
    }
}

function sea({puff, rand, jitter}: RecipeContext) {
    // the long swell is in the shader; these towers breach its surface
    for (let i = 0; i < 138; i++) {
        const x = jitter(12), z = jitter(12), r = 0.34 + rand() * 1.42
        const h = 0.52 + rand() ** 3 * 1.74
        puff(x, 1.05, z, r, h, r, 0.21)
        puff(x + 0.59, 1.08 + h * 0.35, z + 0.34, r * 0.61, h * 0.59, r * 0.6)
    }
}

const recipes: Record<CloudFormName, (c: RecipeContext) => void> = {cumulus, cumulonimbus, cirrus, lenticular, mammatus, stratocumulus, supercell, sea}

/**
 * The scaffold of a cloud form for a seed: a smooth union of ellipsoids as a distance field on
 * {@link cloudScaffoldGrid} (bytes, `127.5 + 151.8 * distance in km`, positive inside), the random offset of the
 * noise for the seed, and the ellipsoids (centre, radii, blend width: 7 numbers each). As Cloud Lab's `buildForm`.
 */
export function buildCloudScaffold(form: CloudFormName, seed: number) {
    const rand = cloudLabRandom(seed)
    const jitter = (amount: number) => (2 * rand() - 1) * amount
    const {data, puff, lobes} = scaffold(cloudForms[form])
    const offset: [number, number, number] = [rand(), rand(), rand()]
    recipes[form]({puff, rand, jitter})
    return {data, offset, lobes: Float32Array.from(lobes)}
}

let _noiseTile: Uint8Array<ArrayBuffer> | undefined

/**
 * Side of Cloud Lab's noise tile, in voxels.
 */
export const CLOUD_NOISE_SIZE = 96

/**
 * Cloud Lab's seamless noise tile, 96³ RGBA bytes (made once, then cached): red a value-noise sum (periods 4, 8, 16
 * and 32 per tile), green, blue and alpha inverted Worley noise (periods 5, 11 and 23). As `node engine/noise.mjs`
 * writes `cells.dat`, from the same seed. Read with repeat wrapping, one tile per km at frequency 1.
 */
export function cloudNoiseTile(): Uint8Array<ArrayBuffer> {
    if (_noiseTile) return _noiseTile
    let seed = 773134
    const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
    const smooth = (t: number) => t * t * (3 - 2 * t)
    const lerp = (a: number, b: number, t: number) => a + t * (b - a)
    const wrap = (i: number, n: number) => (i + n) % n
    function lattice(n: number, channels: number) {
        const a = Float32Array.from({length: n * n * n * channels}, random)
        const index = (x: number, y: number, z: number) => channels * (wrap(x, n) + n * (wrap(y, n) + n * wrap(z, n)))
        if (channels === 1) return (x: number, y: number, z: number) => {
            const i = Math.floor(x *= n), j = Math.floor(y *= n), k = Math.floor(z *= n)
            const u = smooth(x - i), v = smooth(y - j), w = smooth(z - k)
            const l = (jj: number, kk: number) => lerp(a[index(i, jj, kk)], a[index(i + 1, jj, kk)], u)
            return lerp(lerp(l(j, k), l(j + 1, k), v), lerp(l(j, k + 1), l(j + 1, k + 1), v), w)
        }
        return (x: number, y: number, z: number) => {
            const i = Math.floor(x *= n), j = Math.floor(y *= n), k = Math.floor(z *= n)
            let r = 1
            for (let c = k - 1; c <= k + 1; ++c) for (let b = j - 1; b <= j + 1; ++b) for (let d = i - 1; d <= i + 1; ++d) {
                const q = index(d, b, c)
                const px = d - x + a[q], py = b - y + a[q + 1], pz = c - z + a[q + 2]
                r = Math.min(r, px * px + py * py + pz * pz)
            }
            return 1 - Math.sqrt(r)
        }
    }
    const f = [4, 8, 16, 32].map(n => lattice(n, 1))
    const w = [5, 11, 23].map(n => lattice(n, 3))
    const N = CLOUD_NOISE_SIZE
    const data = new Uint8ClampedArray(N ** 3 * 4)
    for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const q = (x + 0.5) / N, r = (y + 0.5) / N, s = (z + 0.5) / N
        data[i++] = (0.58 * f[0](q, r, s) + 0.25 * f[1](q, r, s) + 0.12 * f[2](q, r, s) + 0.05 * f[3](q, r, s)) * 255
        for (let j = 0; j < 3; j++) data[i++] = w[j](q, r, s) * 255
    }
    _noiseTile = new Uint8Array(data.buffer)
    return _noiseTile
}

/**
 * GLSL shared by Cloud Lab's shapes and its render-time detail (engine/volume.glsl): the uniforms of a cloud's box and
 * noise (`uCloudCells`, `uCloudSpan`, `uCloudOrigin`, `uCloudOffset`, `uCloudErosion`, `uCloudKind`), and
 * `cloudNoise3`, `cloudCell`, `cloudMask`, `cloudCoord` (km to Cloud Lab's box coordinate), `cloudWorld`.
 */
export const cloudCommonGLSL = /* glsl */`
uniform highp sampler3D uCloudCells;  // the noise tile, repeat wrapping
uniform vec3 uCloudSpan;              // the box, km
uniform vec3 uCloudOrigin;            // its centre, km
uniform vec3 uCloudOffset;            // of the noise, per seed
uniform float uCloudErosion;          // edge breakup and porosity, 0.25 to 2.2
uniform int uCloudKind;
bool cloudBlanket() { return uCloudKind == 5 || uCloudKind == 7; }
float cloudTextureStrength() {
    if (uCloudKind == 3) return 0.132;
    if (uCloudKind == 2) return 0.55;
    if (uCloudKind == 4) return 0.305;
    return 1.0;
}
float cloudSat(float v) { return clamp(v, 0.0, 1.0); }
vec4 cloudNoise3(vec3 p) { return textureLod(uCloudCells, p + uCloudOffset, 0.0); }
vec3 cloudCoord(vec3 p) { return (p - uCloudOrigin) / uCloudSpan + 0.5; }
vec3 cloudWorld(vec3 uv) { return (uv - 0.5) * uCloudSpan + uCloudOrigin; }
float cloudMask(float d) { return smoothstep(-0.018, 0.181, d); }
float cloudCell(vec4 a) { return dot(a.gba, vec3(0.64, 0.265, 0.095)) - 0.485; }
`

/**
 * GLSL of Cloud Lab's cloud shapes (engine/volume.glsl): `float structure(vec3 p)`, a distance-like value in km
 * (positive inside) at a point in km, from the scaffold (`uCloudForm`), the noise tile (`uCloudCells`) and the form's
 * box. `float cloudMask(float d)` turns it into density, 0 to 1. Includes {@link cloudCommonGLSL}.
 */
export const cloudShapeGLSL = /* glsl */`
${cloudCommonGLSL}
uniform highp sampler3D uCloudForm;   // the scaffold
float cloudMacro(vec3 p) { return (textureLod(uCloudForm, cloudCoord(p), 0.0).x - 0.5) * 1.68; }
float structure(vec3 p) {
    float base = cloudMacro(p);
    int kind = uCloudKind;
    if (base < -0.61 && kind != 7 && kind != 6 && kind != 2 && kind != 3) return -0.5;
    vec4 m = cloudNoise3(p * 0.077);
    vec4 a = cloudNoise3(0.147 * p + 0.064 * (m.brg - 0.5));
    vec4 b = cloudNoise3(0.359 * p + 0.046 * (a.rab - 0.5));
    vec4 c = cloudNoise3(0.782 * p + 0.041 * (b.rga - 0.5));
    if (kind == 2) {
        float curve = 0.24 * sin(0.75 * p.x + 0.48 * p.z + uCloudOffset.z * 4.0) + 0.27 * sin(p.z * 0.8);
        vec3 pos = p - vec3(0.0, curve + 0.13 * p.x - 0.019 * p.x * p.x, 0.21 * p.x);
        vec4 tails = cloudNoise3(pos * vec3(0.052, 0.61, 0.239) + 0.069 * (m.rga - 0.5));
        vec4 fibres = cloudNoise3(pos * vec3(0.076, 1.41, 0.61) + 0.041 * (tails.rgb - 0.5));
        float lines = 0.48 * (tails.r - 0.5) + 0.26 * cloudCell(tails) + 0.18 * cloudCell(fibres) + 0.16 * (fibres.r - 0.5);
        return 0.44 * cloudMacro(pos + 0.31 * (m.brg - 0.5)) + uCloudErosion * lines - 0.131;
    }
    if (kind == 3) {
        vec3 q = p;
        q.y += 0.019 * p.x * p.x + 0.01 * p.z * p.z + 0.032 * sin(p.x * 1.72 + uCloudOffset.y * 6.0);
        float d = cloudMacro(q + 0.09 * (a.rgb - 0.5));
        return d + uCloudErosion * (0.079 * (m.r - 0.5) + 0.049 * cloudCell(b) + 0.033 * cloudCell(c));
    }
    if (kind == 4) {
        return cloudMacro(p + 0.235 * (m.gbr - 0.5) + 0.133 * (a.rgb - 0.5)) +
               0.25 * (m.r - 0.5) + uCloudErosion * (0.106 * cloudCell(a) + 0.06 * cloudCell(b) + 0.053 * cloudCell(c));
    }
    vec3 q = p + 0.49 * (a.rbg - 0.5) + 0.28 * (m.gbr - 0.5);
    float d = cloudMacro(q);
    if (kind == 6) {
        vec2 axis = p.xz - vec2(-1.04 + p.y * 0.24, -0.23) + 0.44 * (m.gb - 0.5);
        float radius = length(axis * vec2(0.96, 1.14));
        float spin = atan(axis.y, axis.x) + uCloudOffset.x * 6.28;
        float band = p.y + 0.17 * radius + 0.39 * sin(spin * 2.0 + radius * 0.61) + 0.49 * (m.r - 0.5);
        float shelf = 0.32 - abs(fract(0.81 * band + 0.13 * sin(spin)) - 0.5);
        float wall = 1.67 + 0.96 * p.y + 0.79 * sin(band * 4.9) + 0.63 * sin(spin * 3.0 - p.y) + 0.53 * (a.g - 0.5) - radius;
        float lathe = min(min(wall, 0.65 * shelf), min(p.y - 1.27, 6.2 - p.y));
        d = max(d - 0.28, lathe * 2.32);
        return d + 0.38 * (a.r - 0.5) + uCloudErosion * (0.28 * cloudCell(b) + 0.182 * cloudCell(c) + 0.21 * (b.r - 0.5) - 0.018);
    }
    if (kind == 7) {
        float sea = 1.26 + 1.22 * (m.r - 0.5) + 0.91 * cloudCell(a) - p.y;
        d = max(d, min(sea, p.y + 0.6));
    }
    if (kind == 1 && p.y > 7.0) {
        vec4 ice = cloudNoise3(p * vec3(0.038, 0.58, 0.21) + 0.044 * (a.grb - 0.5));
        d += smoothstep(7.0, 8.3, p.y) * (0.53 * (ice.r - 0.5) + 0.39 * cloudCell(ice));
    }
    d += 0.58 * (m.r - 0.5) + 0.52 * cloudCell(a) + 0.23 * (a.r - 0.5);
    d += uCloudErosion * (0.43 * cloudCell(b) + 0.275 * cloudCell(c) + 0.24 * (b.r - 0.5) - 0.045);
    if (kind != 0) return min(d, p.y + 0.08 + 0.14 * (m.g - 0.5) + 0.15 * cloudCell(b));
    // dry air entrained between rising columns leaves irregular, connected low-density pockets: they let sunlight
    // well inside the formation
    vec3 axis = vec3(0.48 + 0.27 * sin(1.8 * p.z + uCloudOffset.y * 5.0), 1.99 + 0.24 * sin(1.47 * p.z + 0.3) + 0.15 * p.x, 0.0);
    vec2 gap = (p.xy - axis.xy) + 0.57 * (m.br - 0.5) + 0.33 * (a.rb - 0.5);
    float ch = length(gap * vec2(0.91, 1.24)) - 0.54 - 0.18 * sin(p.z * 2.1 + uCloudOffset.x * 6.0);
    float cleft = length(vec2(p.y - axis.y + 0.26 * (a.g - 0.5), p.z - 0.6 * p.x + 0.34 * (m.r - 0.5))) - 0.48;
    d = min(d, min(ch, cleft) + 0.56 * (a.r - 0.5) + 0.31 * cloudCell(b) + 0.17 * cloudCell(c));
    // the condensation level flattens only the underside
    d = min(d, p.y + 0.095 + 0.18 * (m.g - 0.5) + 0.11 * cloudCell(b));
    return d;
}
// the field of a box coordinate (Cloud Lab's BUILD_FIELD bake): the shape, faded to clear air at the walls. The box
// coordinate is Cloud Lab's, z away from the viewer: flip z for a three.js box (generateCloudVolume does)
float cloudField(vec3 uv) {
    float f = structure(cloudWorld(uv));
    vec3 edge = abs(uv - 0.5);
    float wall = cloudBlanket() ? edge.y : max(max(edge.x, edge.z), edge.y);
    return mix(f, -0.5, smoothstep(0.456, 0.498, wall));
}
`

/**
 * Cloud Lab's sky for a lighting rig (engine/trace.glsl `skyLight`, without its streaks of vapour), as an
 * equirectangular half float texture in three.js coordinates: a soft horizon over the whole lower half, the glow
 * around the sun (`halo`). For the background of a cloud lit by the rig; the rig's `sky` and `bounce` are the light
 * on the cloud (`VolumeMaterial.cloudSkyLight`, `cloudGroundLight`).
 */
export function cloudSkyTexture(rig: CloudLightingRig, width = 1024): DataTexture {
    const w = Math.max(8, Math.round(width)), h = Math.max(4, Math.round(w / 2))
    const data = new Uint16Array(w * h * 4)
    const yaw = rig.bearing * Math.PI / 180, pitch = rig.elevation * Math.PI / 180
    // in Cloud Lab's coordinates, as the sky is written
    const sun = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]
    const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((x, k) => x + (b[k] - x) * t)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        // three.js equirectangular: u = atan(z, x) / 2 pi + 0.5, v = asin(y) / pi + 0.5
        const phi = ((i + 0.5) / w - 0.5) * 2 * Math.PI, lat = ((j + 0.5) / h - 0.5) * Math.PI
        const d = [Math.cos(phi) * Math.cos(lat), Math.sin(lat), -Math.sin(phi) * Math.cos(lat)]
        const y = d[1] + 0.047, fall = Math.sqrt(0.0009 + y * y)
        const high = mix(rig.zenith, rig.horizon, Math.exp(-9.1 * fall))
        const low = mix(rig.below, rig.horizon, Math.exp(-6.5 * fall))
        const t = Math.min(1, Math.max(0, (y + 0.09) / 0.15))
        let color = mix(low, high, t * t * (3 - 2 * t))
        const a = Math.max(0, 1 - (d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2]))
        const glow = 0.028 * Math.exp(-4.9 * a) + 0.152 * Math.exp(-30 * a) + 0.34 * Math.exp(-170 * a) + 1.5 * Math.exp(-1470 * a)
        color = color.map((x, k) => x + rig.direct[k] * rig.halo * glow)
        const o = (j * w + i) * 4
        for (let k = 0; k < 3; k++) data[o + k] = DataUtils.toHalfFloat(color[k])
        data[o + 3] = DataUtils.toHalfFloat(1)
    }
    const texture = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
    texture.mapping = EquirectangularReflectionMapping
    texture.minFilter = texture.magFilter = LinearFilter
    texture.colorSpace = LinearSRGBColorSpace
    texture.name = `cloud-sky-${rig.name}`
    texture.needsUpdate = true
    return texture
}

/**
 * A view of Cloud Lab: a position (km, Cloud Lab's coordinates), a yaw and a pitch (radians; the camera looks along
 * `cloudLabDirection(yaw, pitch)` once turned to three.js), and a vertical field of view (degrees).
 */
export interface CloudLabView {
    position: [number, number, number]
    yaw: number
    pitch: number
    fov: number
}

function orbitView(target: readonly number[], distance: number, yaw: number, pitch: number, fov: number): CloudLabView {
    const f = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]
    return {position: target.map((x, i) => x - distance * f[i]) as [number, number, number], yaw, pitch, fov}
}

/**
 * Cloud Lab's view of a cloud form (engine/library.mjs `frame`): from its focus, back along its z, widened for a narrow
 * canvas.
 */
export function cloudLabFrame(form: CloudFormName, aspect = 16 / 9): CloudLabView {
    const {focus, distance, pitch, fov} = cloudForms[form]
    return orbitView(focus, distance * Math.pow(Math.max(1, 1.53 / aspect), 0.68), 0, pitch, fov)
}

/**
 * Seconds of one of Cloud Lab's flights round a cloud ({@link cloudLabFlight}).
 */
export const CLOUD_FLIGHT_DURATION = 54

/**
 * Cloud Lab's flight round a cloud form at a time (examples/camera.mjs `flight`): a Catmull-Rom path through 12 keys
 * that grazes the lit edge, enters a gap and circles home, with its own corridors for the towers, the shelf and the
 * decks. Loops every {@link CLOUD_FLIGHT_DURATION} seconds.
 */
export function cloudLabFlight(form: CloudFormName, time: number, aspect = 16 / 9): CloudLabView {
    const {focus: [x, y, z], distance, pitch, fov} = cloudForms[form]
    const home = cloudLabFrame(form, aspect)
    const s = distance / 9.27
    const low = form === 'mammatus', layer = form === 'sea' || form === 'stratocumulus'
    const lift = low ? -0.82 : layer ? 0.77 : 1
    const under = low ? -0.87 : layer ? 0.4 : 0
    const tilt = low ? 0.3 : layer ? -0.24 : 0.08
    // position, unwrapped yaw, elevation and vertical field of view
    const keys: number[][] = [
        [...home.position, 0, pitch, fov],
        [x - 0.42 * s, y - 0.42 * s * lift, z - 5.76 * s, 0.14, pitch * 0.63, 48],
        [x - 0.28 * s, y + 0.51 * s * lift, z - 3.45 * s, 0.38, tilt * 0.22, 56],
        [x + 0.19 * s, y + 0.03 * s + under, z - 1.26 * s, 0.53, tilt, 65],
        [x + 0.58 * s, y + 0.31 * s * lift, z + 0.34 * s, -0.48, tilt + 0.075, 66],
        [x + 2.05 * s, y + 0.67 * s * lift, z + 1.67 * s, -2.04, -0.095 * lift, 61],
        [x + 3.54 * s, y + 1.1 * s * lift, z + 4.7 * s, -2.47, -0.16 * lift, 54],
        [x + 0.81 * s, y + 1.8 * s * lift, z + 7.3 * s, -3.01, -0.29 * lift, 49],
        [x - 4.8 * s, y + 2.84 * s * lift, z + 5.84 * s, -3.83, -0.39 * lift, 51],
        [x - 7.94 * s, y + 2.55 * s * lift, z + 0.07 * s, -4.71, -0.31 * lift, 47],
        [x - 6.78 * s, y + 1.14 * s * lift, z - 4.85 * s, -5.32, -0.13 * lift, 45],
        [x - 3.74 * s, y - 0.3 * s * lift, z - 8 * s, -5.84, pitch * 0.81, 43],
    ]
    // the clear corridors of some forms: across a tower at its outer wall, under a shelf, over the decks
    const routes: Partial<Record<CloudFormName, number[][]>> = {
        cumulonimbus: [[0.8, 5, -11, 0.12, 0.035], [1.72, 5.38, -6, 0.19, 0.17], [2.34, 5.1, -2.8, 0.48, 0.21], [2.66, 5.6, 0.19, -0.79, 0.18], [3.88, 6.03, 3.1, -2.13, 0.11]],
        supercell: [[0.2, 1.06, -11.4, 0.06, 0.19], [1.5, 0.38, -7.36, 0.16, 0.24], [2.13, 0.58, -3.91, 0.37, 0.26], [2.82, 1.1, -1.59, -0.72, 0.22], [3.81, 1.68, 2.29, -2.16, 0.21]],
        mammatus: [[-0.55, -0.75, -6.86, 0.2, 0.47], [-0.12, 0.11, -4.61, 0.48, 0.38], [0.4, 0.77, -2.94, 0.51, 0.32], [0.68, 0.51, -1.16, -0.29, 0.29], [1.85, 0.14, 1.34, -1.92, 0.34], [2.59, -0.12, 3.5, -2.51, 0.38]],
        lenticular: [[-0.34, 2.61, -7.6, 0.17, 0.04], [0.32, 2.08, -4.6, 0.24, 0.08], [0.76, 2.18, -1.95, 0.33, 0.045], [1.19, 2.2, -0.03, -0.57, 0.015], [2.95, 2.55, 1.97, -2.08, 0.1]],
        stratocumulus: [[0.09, 3.17, -5.35, 0.14, -0.31], [0.4, 2.24, -3.76, 0.38, -0.17]],
        sea: [[0.19, 3.22, -5.02, 0.17, -0.17], [0.29, 2.69, -3.26, 0.21, -0.11]],
    }
    routes[form]?.forEach((v, i) => {
        keys[i + 1] = [...v, keys[i + 1][5]]
    })
    const d = CLOUD_FLIGHT_DURATION
    const k = ((time % d + d) % d) * keys.length / d
    const i = Math.floor(k), t = k - i
    const at = (j: number, l: number) => keys[(j + keys.length) % keys.length][l] - (l === 3 ? 2 * Math.PI * Math.floor(j / keys.length) : 0)
    const values = keys[i].map((b, l) => {
        const a = at(i - 1, l), c = at(i + 1, l), e = at(i + 2, l)
        return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a)))
    })
    return {position: values.slice(0, 3) as [number, number, number], yaw: values[3], pitch: values[4], fov: values[5]}
}

/**
 * One of Cloud Lab's six motion presets (examples/experiences.mjs): a form, a light, the motion, and the camera: a
 * flight ahead by `lead` seconds, or a slow pan round the form (`pan`, radians of swing).
 */
export interface CloudLabExperience {
    name: string
    form: CloudFormName
    lighting: CloudLightingName
    wind: number
    lift?: number
    shear?: number
    swirl?: number
    bearing?: number
    elevation?: number
    exposure?: number
    lead?: number
    pan?: number
}

/**
 * Cloud Lab's six motion presets.
 */
export const cloudLabExperiences: Record<string, CloudLabExperience> = {
    passage: {name: 'Sun gate', form: 'cumulus', lighting: 'gold', wind: 1.6, lift: 0.6, lead: 7.4},
    thermal: {name: 'Updraft', form: 'cumulonimbus', lighting: 'dawn', wind: 18, lift: 1.85, shear: 1.6, swirl: 0.75, pan: 0.31},
    vortex: {name: 'Mesocyclone', form: 'supercell', lighting: 'storm', bearing: -55, elevation: 15, exposure: 0.52, wind: 10, lift: 0.42, swirl: 1.85, shear: 0.7, pan: -0.45},
    tide: {name: 'Solar tide', form: 'sea', lighting: 'ember', wind: 4.6, lift: 1.36, shear: 1.78, swirl: 0.19, lead: 1.8},
    wave: {name: 'Standing wave', form: 'lenticular', lighting: 'moon', wind: 8, lift: 1.7, swirl: 0.7, shear: 0.6, lead: 2},
    vault: {name: 'Cathedral', form: 'mammatus', lighting: 'gold', wind: 2.5, lift: 0.85, swirl: 1.3, shear: 0.5, lead: 3.7},
}

/**
 * The camera of a Cloud Lab experience at a time: its pan round the form, or its flight `lead` seconds ahead.
 */
export function cloudLabExperienceView(id: string, time: number, aspect = 16 / 9): CloudLabView {
    const e = cloudLabExperiences[id]
    if (e.pan === undefined) return cloudLabFlight(e.form, time + (e.lead ?? 0), aspect)
    const home = cloudLabFrame(e.form, aspect), f = cloudForms[e.form]
    const phase = time * Math.PI / 27
    const dist = Math.hypot(...home.position.map((x, i) => x - f.focus[i]))
    return orbitView(f.focus, dist * (0.97 + 0.048 * Math.cos(phase)), e.pan * Math.sin(phase), home.pitch + 0.063 * Math.sin(phase), home.fov)
}

/**
 * The `toneMapping` value of Cloud Lab's film curve ({@link cloudLabFilm}) in `TonemapPlugin`, registered by
 * {@link VolumePlugin}.
 */
export const CloudLabFilmToneMapping = 1001 as number as ToneMapping

/**
 * Cloud Lab's tone curve (engine/trace.glsl `film`): a rational shoulder, then a gamma of 0.48 to the screen. As a
 * `TonemapPlugin` curve ({@link CloudLabFilmToneMapping}): the screen pass encodes to sRGB after it, so it returns the
 * linear value of Cloud Lab's screen value. The exposure is Cloud Lab's `exp2(exposure)`.
 */
export const cloudLabFilm: TonemapCurve = {
    name: 'Cloud Lab film',
    functionName: 'CloudLabFilm',
    glsl: /* glsl */`
vec3 CloudLabFilm(vec3 x) {
    x = max(x, vec3(0.0)) * toneMappingExposure;
    vec3 v = x * (1.32 * x + 0.159) / (x * (1.32 * x + 0.95) + 0.224);
    vec3 screen = pow(max(v, vec3(0.0)), vec3(0.48));
    return mix(screen / 12.92, pow((screen + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), screen));
}
`,
}
