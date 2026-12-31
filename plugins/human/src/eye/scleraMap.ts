import {ClampToEdgeWrapping, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RGBAFormat, SRGBColorSpace, UnsignedByteType} from 'threepipe'
import {gaussian, periodicNoise, seededRandom} from '../utils/random'
import {GENERATED} from '../utils/generated'
import {finish, type Steps} from '../utils/steps'
import {EYE} from './eyeShape'

export interface ScleraOptions {
    /** How red the veins are: 0 none, 1 normal, 3 bloodshot */
    veins?: number
    /** How yellow the white is, 0 to 1: more with age */
    yellow?: number
    /** Another number, other veins */
    seed?: number
    /** Where the nose is: 1 at +x, for the right eye of a person who looks along +z, -1 for the left one */
    nose?: 1 | -1
    /** Texels on a side */
    size?: number
}

/** Half of the width of the map, mm */
const HALF = 18
const {smoothstep, clamp} = MathUtils
/** Way along the surface from the middle of the iris to its edge, mm */
const EDGE = 11.6 * Math.asin(EYE.irisRadius / 11.6)
/** What the veins at the surface, below it and deep down take from red, green and blue */
const TAKES = [[0.55, 3.2, 2.9], [0.4, 1.9, 1.7], [0.3, 0.42, 0.22]]

/** Veins for a seed: the same for each strength, so that a slider does not grow them again */
const grown = new Map<string, Float32Array[]>()

/**
 * Makes `scleraMap` for {@link EyeSettings}: the white of an eye with veins that run from the corners to the iris and part on the way, at
 * three depths, and yellow spots beside it.
 *
 * Ported from src/goz/damar.ts of "nobody" by Ediz Ege Mercan (MIT, see NOTICE).
 */
export function createScleraMap(options: ScleraOptions = {}) { return finish(createScleraMapSteps(options)) }

/** {@link createScleraMap} in small pieces */
export function *createScleraMapSteps({veins = 1, yellow = 0.15, seed = 1, nose = 1, size = 1024}: ScleraOptions = {}): Steps<DataTexture> {
    const key = [seed, size].join(), layers = grown.get(key) ?? (yield *grow(seed, size))
    grown.delete(key)
    grown.set(key, layers)
    if (grown.size > 4) grown.delete(grown.keys().next().value!)
    // clouds are soft: one value for 4 x 4 texels is enough
    const cloud = periodicNoise(seededRandom(seed ^ 0x77), 64, 64), pixels = new Uint8Array(size * size * 4).fill(255), white = new Color('#e6e3e0').toArray(), mm = 2 * HALF / size, coarse = Math.ceil(size / 4)
    const old = new Float32Array(coarse * coarse), grey = new Float32Array(coarse * coarse)
    for (let j = 0, o = 0; j < coarse; j++) {
        for (let i = 0; i < coarse; i++, o++) {
            const x = (4 * i + 2) * mm - HALF, y = (4 * j + 2) * mm - HALF
            // the yellow spot of older eyes, between the iris and the nose
            const spot = Math.exp(-(((x - nose * 9.6) / 1.3) ** 2) - ((y + 0.6) / 0.9) ** 2)
            old[o] = yellow * (0.55 + 0.35 * cloud(x * 0.8 + 32, y * 0.8 + 32) + 0.2 * cloud(x * 2.3 + 32, y * 2.3 + 32) + 0.8 * spot)
            grey[o] = 0.05 * cloud(x * 1.1 + 9, y * 1.1 + 40)
        }
    }
    yield
    // from the light that is taken away (in steps of 1/256) to the colour in sRGB
    const [a, b, d] = layers, c = new Color(), shades = white.map(w => Uint8Array.from({length: 2048}, (_, k) => Math.round(255 * clamp(c.setRGB(w * Math.exp(0.25 - k / 256), 0, 0).convertLinearToSRGB().r, 0, 1))))
    for (let k = 0; k < 3; k++) {
        const [ta, tb, td] = TAKES.map(t => 256 * veins * t[k]), yellows = 256 * [0.08, 0.2, 0.62][k], shade = shades[k]
        for (let j = 0, o = 0; j < size; j++) {
            if (j % 64 === 63) yield
            const row = coarse * (j >> 2)
            for (let i = 0; i < size; i++, o++) {
                const q = row + (i >> 2)
                pixels[4 * o + k] = shade[Math.min(2047, Math.max(0, 64.5 + ta * a[o] + tb * b[o] + td * d[o] + yellows * old[q] + 256 * grey[q])) | 0]
            }
        }
    }
    const map = new DataTexture(pixels, size, size, RGBAFormat, UnsignedByteType)
    map.wrapS = map.wrapT = ClampToEdgeWrapping
    map.magFilter = LinearFilter
    map.minFilter = LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = 8
    map.colorSpace = SRGBColorSpace
    map.name = 'sclera'
    map.needsUpdate = true
    GENERATED.add(map)
    return map
}

/** Three layers of veins: at the surface, a bit below, and deep down and soft */
function *grow(seed: number, size: number): Steps<Float32Array[]> {
    const random = seededRandom(seed ^ 0x5a17), scale = size / (2 * HALF), layers = [0, 1, 2].map(() => new Float32Array(size * size)), SOFT = [0, 0.07, 0.3]
    let steps = 0
    // a line with soft edges. Where lines cross, the darker one counts
    const line = (K: Float32Array, x0: number, y0: number, x1: number, y1: number, wide: number, strength: number, soft: number) => {
        const R = Math.hypot(wide / 2, soft) * scale, g = strength * Math.min(1, wide / 2 / Math.hypot(wide / 2, soft) * 1.6)
        const ax = (x0 + HALF) * scale, ay = (y0 + HALF) * scale, dx = (x1 - x0) * scale, dy = (y1 - y0) * scale, L = dx * dx + dy * dy || 1, p = R * 1.7 + 1.2
        for (let j = Math.max(0, Math.floor(Math.min(ay, ay + dy) - p)); j <= Math.min(size - 1, Math.max(ay, ay + dy) + p); j++) {
            for (let i = Math.max(0, Math.floor(Math.min(ax, ax + dx) - p)); i <= Math.min(size - 1, Math.max(ax, ax + dx) + p); i++) {
                const t = clamp(((i - ax) * dx + (j - ay) * dy) / L, 0, 1), d = Math.hypot(i - ax - t * dx, j - ay - t * dy)
                const k = soft > 0 ? Math.exp(-1.6 * d * d / (R * R)) : R < 0.7 ? Math.max(0, 1 - d / 1.2) * R / 0.7 : clamp(R + 0.5 - d, 0, 1) * (0.65 + 0.35 * Math.sqrt(Math.max(0, 1 - (d / (R + 0.5)) ** 2)))
                const o = j * size + i
                if (g * k > K[o]) K[o] = g * k
            }
        }
    }
    // a vein goes to the iris and may lean to a side, so that there are no loops. At the iris it goes around it
    const vein = (layer: number, x: number, y: number, a: number, wide: number, strength: number, winding: number, depth: number) => {
        const f1 = 0.5 + 0.7 * random(), side = random() < 0.5 ? 1 : -1
        let phase = random() * 50, speed = 0, lean = a - Math.atan2(-y, -x)
        lean -= Math.round(lean / (2 * Math.PI)) * 2 * Math.PI
        for (let s = 0; s < 160 && wide > 0.012 && steps < 60000; s++) {
            steps++
            const q = Math.hypot(x, y)
            if (q < EDGE + 0.25) break
            const near = 1 - smoothstep(q, EDGE + 0.4, EDGE + 2.6), most = 1.5 - 0.95 * smoothstep(q, 8, 10.8)
            speed = speed * 0.82 + 0.1 * gaussian(random)
            lean = (lean + speed * winding) * 0.975
            phase += 0.15 * f1 * 2 * Math.PI / 1.3
            a = Math.atan2(-y, -x) + clamp(lean, -most, most) + 0.42 * winding * Math.sin(phase + 1.3 * Math.sin(phase * 0.37)) + side * near * 0.75
            const x1 = x + 0.15 * Math.cos(a), y1 = y + 0.15 * Math.sin(a)
            line(layers[layer], x, y, x1, y1, wide, strength * (0.35 + 0.65 * smoothstep(q, EDGE + 0.2, EDGE + 3.6)) * (0.8 + 0.2 * Math.sin(phase)), SOFT[layer])
            x = x1
            y = y1
            // thinner towards the iris: else there is a red ring
            wide *= 0.9965 - 0.012 * near
            if (depth < 3 && random() < (layer ? 0.02 : 0.045) && wide > 0.018) {
                // what flows in flows out: the cubes of the widths add up
                const share = 0.25 + 0.45 * random(), way = random() < 0.5 ? 1 : -1, b = (25 + 20 * random()) * Math.PI / 180, part = wide * Math.cbrt(share)
                wide *= Math.cbrt(1 - share)
                vein(layer, x, y, a + way * b, part, strength * 0.88, winding * 1.15, depth + 1)
                lean -= way * b * 0.35
            }
        }
    }
    for (const [layer, count, wide, strength] of [[2, 8, 0.22, 0.7], [1, 12, 0.075, 0.7], [0, 11, 0.075, 0.85], [0, 12, 0.032, 0.55]]) {
        for (let i = 0; i < count; i++) {
            yield
            // most come from the two corners, where the muscles are
            const flat = random() < 0.78, a = flat ? (random() < 0.5 ? Math.PI : 0) + gaussian(random) * 0.42 : (random() < 0.5 ? 1 : -1) * Math.PI / 2 + gaussian(random) * 0.6, q = 16.5 + 2.5 * random()
            vein(layer, q * Math.cos(a), q * Math.sin(a), a + Math.PI + gaussian(random) * 0.35, wide * (0.7 + 0.6 * random()), strength * (0.6 + 0.6 * random()), 0.8 + 0.5 * random(), 0)
        }
    }
    // fine loops around the iris
    for (let i = 0; i < 64; i++) {
        const a = random() * 2 * Math.PI, q = EDGE + 0.9 + 0.6 * random()
        if (Math.abs(Math.sin(a)) < 0.9 || random() < 0.5) vein(0, q * Math.cos(a), q * Math.sin(a), a + Math.PI + gaussian(random) * 0.8, 0.017 + 0.008 * random(), 0.36, 1.6, 3)
    }
    return layers
}
