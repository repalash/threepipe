import {
    ClampToEdgeWrapping,
    Color,
    DataTexture,
    DataUtils,
    HalfFloatType,
    LinearFilter,
    LinearMipmapLinearFilter,
    MathUtils,
    RedFormat,
    RepeatWrapping,
    RGBAFormat,
    SRGBColorSpace,
    UnsignedByteType,
} from 'threepipe'
import {gaussian, periodicNoise, seededRandom} from '../utils/random'
import {EYE} from './eyeShape'
import {GENERATED} from '../utils/generated'
import {finish, type Steps} from '../utils/steps'

export interface IrisOptions {
    /** Colour of the fibres, in the outer part */
    color?: Color | string | number
    /** Colour of the ring around the pupil */
    ring?: Color | string | number
    /** How much of the ring colour there is, 0 to 1 */
    ringAmount?: number
    /** 1: the fibres stand out, as in blue and grey eyes. 0: pigment fills the space between them, as in dark brown ones */
    fibres?: number
    /** Another number, another iris */
    seed?: number
    /** Texels around the iris, a quarter of it from the pupil to the edge */
    size?: number
}

/** Colours to start from */
export const IRIS_COLORS = {
    blue: {color: '#7f9db3', ring: '#a99a7c', ringAmount: 0.45, fibres: 1},
    grey: {color: '#8d979b', ring: '#9c947f', ringAmount: 0.4, fibres: 0.9},
    green: {color: '#80826a', ring: '#95784d', ringAmount: 0.65, fibres: 0.8},
    hazel: {color: '#7a6a42', ring: '#8a5526', ringAmount: 0.85, fibres: 0.65},
    brown: {color: '#5b371f', ring: '#7f5128', ringAmount: 0.7, fibres: 0.5},
    dark: {color: '#36211a', ring: '#4b2e1c', ringAmount: 0.6, fibres: 0.3},
} satisfies Record<string, IrisOptions>

const TAU = 2 * Math.PI
/** Radius of the pupil that the maps are drawn for, mm */
const PUPIL = 1.65
const DEPTH = EYE.irisRadius - PUPIL
const {smoothstep, clamp, lerp} = MathUtils

export interface IrisMaps {irisMap: DataTexture, irisHeightMap: DataTexture, irisColor: string}

/**
 * Makes the maps of an iris for {@link EyeSettings}: colour with openness to light in alpha, and height in mm. Three layers
 * of fibres that flow around pits, the frill around the pupil, and a ring of another colour.
 *
 * A shorter version of the one in "nobody" by Ediz Ege Mercan (MIT, see NOTICE).
 */
export function createIrisMaps(options: IrisOptions = {}) { return finish(createIrisMapsSteps(options)) }

const made = new Map<string, WeakRef<IrisMaps>>()
/** {@link createIrisMaps}, once for all eyes that are alike */
export function irisMapsOf(options: IrisOptions): IrisMaps {
    const key = JSON.stringify(Object.entries(options).sort((a, b) => a[0] < b[0] ? -1 : 1))
    let maps = made.get(key)?.deref()
    if (!maps) made.set(key, new WeakRef(maps = createIrisMaps(options)))
    return maps
}

/** {@link createIrisMaps} in small pieces */
export function *createIrisMapsSteps({color = IRIS_COLORS.green.color, ring = IRIS_COLORS.green.ring, ringAmount = 0.7, fibres = 0.8, seed = 1, size = 1024}: IrisOptions = {}): Steps<IrisMaps> {
    const W = size, H = size / 4, random = seededRandom(seed), texel = TAU / W
    const base = new Color(color as any).toArray(), inner = new Color(ring as any).toArray()
    const C = new Float32Array(W * H * 3), Y = new Float32Array(W * H)
    const noise = (nx: number, ny: number) => {
        const f = periodicNoise(random, nx, ny)
        return (t: number, rho: number) => f(t / TAU * nx, rho * ny)
    }
    const radius = (rho: number) => PUPIL + rho * DEPTH

    // the frill (collarette): a wavy line at a third of the way, with pits (crypts) around it and small ones at the edge
    const frill1 = noise(11, 1), frill2 = noise(46, 1)
    const frill = (t: number) => 0.3 + 0.055 * frill1(t, 0) + 0.018 * frill2(t, 0)
    const pits: {t: number, rho: number, long: number, wide: number, deep: number}[] = []
    for (let i = 0, n = 9 + Math.floor(random() * 5); i < n; i++) {
        const t = (i + 0.7 * random()) / n * TAU
        pits.push({t, rho: frill(t) + 0.06 + 0.1 * random(), long: 0.15 + 0.28 * random(), wide: 0.08 + 0.1 * random(), deep: 0.07 + 0.05 * random()})
    }
    for (let i = 0; i < 18; i++) pits.push({t: random() * TAU, rho: 0.8 + 0.13 * random(), long: 0.07 + 0.12 * random(), wide: 0.05 + 0.06 * random(), deep: 0.05})
    const around = (a: number, b: number) => {
        const d = (a - b) / TAU
        return (d - Math.round(d)) * TAU
    }
    const sway = [noise(46, 3), noise(18, 2), noise(110, 5)]
    // where a fibre that starts at the angle t is at rho: it sways, and goes around the pits
    const flow = (t: number, rho: number) => {
        let q = t + 0.05 * sway[0](t, rho) + 0.045 * sway[1](t, rho) + 0.014 * sway[2](t, rho)
        const m = radius(rho)
        for (const p of pits) {
            const y = (rho - p.rho) * DEPTH / p.long
            if (Math.abs(y) > 1.6) continue
            const x = around(q, p.t) * m / p.wide
            if (Math.abs(x) < 3) q += Math.sign(x || 1) * p.wide / m * Math.exp(-1.2 * y * y) * (1 - (y / 1.6) ** 2) * Math.exp(-0.9 * Math.abs(x)) * (1 - Math.abs(x) / 3) * 0.95
        }
        return q
    }

    // the dark layer under the fibres
    const cloud = noise(30, 6), cloud2 = noise(120, 18), fill = 1.1 * (1 - fibres)
    for (let j = 0, o = 0; j < H; j++) {
        if (j % 16 === 15) yield
        for (let i = 0; i < W; i++, o++) {
            const t = i * texel, rho = (j + 0.5) / H
            const b = (0.62 + 0.25 * cloud(t, rho) + 0.16 * cloud2(t, rho)) * (1 + 0.7 * (1 - smoothstep(rho, 0.22, 0.36)))
            for (let k = 0; k < 3; k++) C[o * 3 + k] = base[k] * ([0.4, 0.44, 0.56][k] + fill) * b
            Y[o] = -0.07 + 0.012 * cloud2(t, rho)
        }
    }

    const fibre = (t0: number, from: number, to: number, wide: number, high: number, light: number, opacity: number, own: number) => {
        const g = periodicNoise(random, 16, 1), phase = random() * 16, often = 2 + 3 * random()
        const k = 1 + (light - 1) * fibres, tint = 1 + 0.3 * fibres * gaussian(random)
        for (let j = Math.max(0, Math.floor(from * H)); j < Math.min(H, to * H); j++) {
            const rho = (j + 0.5) / H, m = radius(rho), ends = smoothstep(rho, from, from + 0.07) * (1 - smoothstep(rho, to - 0.12, to))
            const c = flow(t0 + own * g(rho * often + phase, 0), rho) / texel
            const real = wide * (0.75 + 0.35 * g(rho * 5 + phase, 0)) * (0.35 + 0.65 * ends) * 0.5 / (m * texel), half = Math.max(real, 0.75)
            const a0 = opacity * ends * Math.min(1, real / half), shine = 1 + 0.35 * g(rho * 9 + phase, 0)
            for (let i = Math.ceil(c - half - 1); i <= c + half + 1; i++) {
                const u = (i - c) / half, cover = clamp((1 - Math.abs(u)) * half + 0.5, 0, 1)
                if (cover <= 0) continue
                const o = j * W + (i % W + W) % W, round = Math.sqrt(Math.max(0, 1 - u * u)), a = a0 * cover
                for (let q = 0; q < 3; q++) C[o * 3 + q] = lerp(C[o * 3 + q], base[q] * k * tint * (0.62 + 0.38 * round) * shine, a)
                Y[o] = Math.max(Y[o], lerp(Y[o], Y[o] * 0.45 + high * round, a))
            }
        }
    }
    for (const [n, wide, high, light, opacity, own] of [[150, 0.085, 0.01, 0.95, 0.7, 0.02], [230, 0.05, 0.035, 1.35, 0.72, 0.022], [300, 0.026, 0.055, 1.75, 0.66, 0.026]]) {
        for (let i = 0; i < n; i++) {
            if (i % 8 === 7) yield
            const t = (i + random()) / n * TAU, short = random() < 0.35, from = short ? frill(t) + 0.5 * random() : frill(t) - 0.02 * random()
            fibre(t, from, Math.min(1.12, short ? from + 0.25 + 0.45 * random() : 0.97 + 0.12 * random()), wide * (0.6 + 0.9 * random()), high * (0.7 + 0.6 * random()), light * (0.7 + 0.7 * random()), opacity, own)
        }
    }
    // fine straight ones from the pupil to the frill
    for (let i = 0; i < 260; i++) {
        if (i % 16 === 15) yield
        const t = (i + random()) / 260 * TAU
        fibre(t, 0.005, frill(t) + 0.02 + 0.06 * random(), 0.02 + 0.05 * random(), 0.008 + 0.024 * random(), 0.75 + 0.7 * random(), 0.3 + 0.35 * random(), 0.01)
    }
    for (const p of pits) {
        yield
        const ly = p.long / DEPTH * H, lx = p.wide / (radius(p.rho) * texel), cj = p.rho * H, ci = p.t / texel, edge = periodicNoise(random, 9, 1)
        for (let j = Math.max(0, Math.floor(cj - ly * 1.5)); j < Math.min(H, cj + ly * 1.5); j++) {
            for (let i = Math.floor(ci - lx * 1.5); i < ci + lx * 1.5; i++) {
                const u = (i - ci) / lx, v = (j - cj) / ly
                const a = 1 - smoothstep(Math.abs(u) ** 1.3 + Math.abs(v) ** 1.5 + 0.22 * edge(Math.atan2(v, u) / TAU * 9, 0), 0.45, 1)
                if (a <= 0) continue
                const o = j * W + (i % W + W) % W
                for (let q = 0; q < 3; q++) C[o * 3 + q] *= 1 - 0.55 * a
                Y[o] = lerp(Y[o], -p.deep, a)
            }
        }
    }

    // the ring of the other colour, with the brightness of the fibres, large spots, and the dark seam of the pupil
    const ring1 = noise(7, 1), ring2 = noise(38, 3), spots = noise(5, 4), seam = noise(52, 1)
    const luma = (c: ArrayLike<number>, o = 0) => 0.3 * c[o] + 0.6 * c[o + 1] + 0.1 * c[o + 2]
    for (let j = 0, o = 0; j < H; j++) {
        if (j % 16 === 15) yield
        for (let i = 0; i < W; i++, o++) {
            const t = i * texel, rho = (j + 0.5) / H, light = luma(C, 3 * o) / luma(base)
            const a = ringAmount * (1 - smoothstep(rho + 0.13 * ring1(t, 0.3) + 0.06 * ring2(t, rho), 0.16, 0.52))
            const s = 1 - smoothstep(rho * DEPTH - 0.028 * seam(t, 0), 0.045, 0.085)
            for (let k = 0; k < 3; k++) C[3 * o + k] = lerp(lerp(C[3 * o + k], inner[k] * light, a) * (1 + 0.16 * spots(t, rho)), [0.016, 0.008, 0.005][k], s)
            Y[o] = lerp(Y[o], 0.035, s)
        }
    }

    // how deep a place is between its neighbours, at two sizes
    yield
    const smooth = blur(Y, W, H, 1, 1)
    for (let o = 0; o < Y.length; o++) Y[o] = 0.35 * Y[o] + 0.65 * smooth[o]
    yield
    const near = blur(Y, W, H, Math.round(W / 400), Math.round(H / 73)), far = blur(Y, W, H, Math.round(W / 114), Math.round(H / 21))
    const pixels = new Uint8Array(W * H * 4), c = new Color()
    for (let o = 0; o < W * H; o++) {
        if (o % 16384 === 16383) yield
        c.setRGB(clamp(C[3 * o], 0, 1), clamp(C[3 * o + 1], 0, 1), clamp(C[3 * o + 2], 0, 1)).convertLinearToSRGB()
        pixels.set([c.r * 255, c.g * 255, c.b * 255, 255 * clamp(1 - 9 * Math.max(0, near[o] - Y[o]) - 5 * Math.max(0, far[o] - Y[o]), 0.18, 1)], 4 * o)
    }
    const texture = <T extends Uint8Array | Uint16Array>(data: T, half: boolean) => {
        const m = new DataTexture(data as any, W, H, half ? RedFormat : RGBAFormat, half ? HalfFloatType : UnsignedByteType)
        m.wrapS = RepeatWrapping
        m.wrapT = ClampToEdgeWrapping
        m.magFilter = LinearFilter
        m.minFilter = LinearMipmapLinearFilter
        m.generateMipmaps = true
        m.anisotropy = 8
        m.needsUpdate = true
        return m
    }
    const irisMap = texture(pixels, false), irisHeightMap = texture(Uint16Array.from(Y, v => DataUtils.toHalfFloat(v)), true)
    irisMap.colorSpace = SRGBColorSpace
    irisMap.name = 'iris'
    irisHeightMap.name = 'irisHeight'
    // the colour is in the map
    GENERATED.add(irisMap).add(irisHeightMap)
    return {irisMap, irisHeightMap, irisColor: '#ffffff'}
}

/** Mean of a box, `rx` texels to each side around the iris and `ry` along it */
function blur(a: Float32Array, W: number, H: number, rx: number, ry: number) {
    const b = new Float32Array(a.length), c = new Float32Array(a.length)
    for (let j = 0; j < H; j++) {
        let s = 0
        for (let i = -rx; i <= rx; i++) s += a[j * W + (i + W) % W]
        for (let i = 0; i < W; i++) {
            b[j * W + i] = s / (2 * rx + 1)
            s += a[j * W + (i + rx + 1) % W] - a[j * W + (i - rx + W) % W]
        }
    }
    for (let i = 0; i < W; i++) {
        const at = (j: number) => b[clamp(j, 0, H - 1) * W + i]
        let s = 0
        for (let j = -ry; j <= ry; j++) s += at(j)
        for (let j = 0; j < H; j++) {
            c[j * W + i] = s / (2 * ry + 1)
            s += at(j + ry + 1) - at(j - ry)
        }
    }
    return c
}
