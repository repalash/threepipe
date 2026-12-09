/**
 * The blur of TransmissionBlurPass's chain as the transmission shader samples it: transmissionBlurVariance
 * against a simulation of the pass in one dimension (the blur is separable, the same in x and y), with the samplers of
 * WebGL (LINEAR, clamp to edge) and three's textureBicubic; and transmissionBlurLod as its inverse.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any
beforeAll(async() => {
    // through the package entry: importing the pass module alone runs into an import cycle
    tp = await import('../../../index')
}, 60_000)
const gaussianKernelRadius = (sigma: number): number => tp.gaussianKernelRadius(sigma)
const transmissionBlurStepVariance = (sigma: number): number => tp.transmissionBlurStepVariance(sigma)
const transmissionBlurVariance = (lod: number, stepVariance: number): number => tp.transmissionBlurVariance(lod, stepVariance)
const transmissionBlurLod = (variance: number, stepVariance: number, maxLod: number): number => tp.transmissionBlurLod(variance, stepVariance, maxLod)

// A LINEAR texture lookup at the normalized coordinate t (texel centres at (i + 0.5) / n), clamp to edge.
function sampleLinear(level: Float64Array, t: number): number {
    const n = level.length
    const x = t * n - 0.5
    const i = Math.floor(x)
    const f = x - i
    const at = (k: number) => level[Math.min(n - 1, Math.max(0, k))]
    return (1 - f) * at(i) + f * at(i + 1)
}

// transmissionBlurShader.glsl along one axis: level i from level i - 1, at half the size.
function blurLevel(src: Float64Array, sigma: number): Float64Array {
    const radius = gaussianKernelRadius(sigma)
    const out = new Float64Array(src.length / 2)
    for (let j = 0; j < out.length; j++) {
        const t = (j + 0.5) / out.length
        let sum = 0
        let weights = 0
        for (let k = -radius; k <= radius; k++) {
            const w = Math.exp(-0.5 * k * k / (sigma * sigma)) // gaussianPdf without its constant factor
            sum += w * sampleLinear(src, t + k / src.length)
            weights += w
        }
        out[j] = sum / weights
    }
    return out
}

// three's bicubic (transmission_pars_fragment) along one axis.
const w0 = (a: number) => (1 / 6) * (a * (a * (-a + 3) - 3) + 1)
const w1 = (a: number) => (1 / 6) * (a * a * (3 * a - 6) + 4)
const w2 = (a: number) => (1 / 6) * (a * (a * (-3 * a + 3) + 3) + 1)
const w3 = (a: number) => (1 / 6) * (a * a * a)
function sampleBicubic(level: Float64Array, t: number): number {
    const n = level.length
    const uv = t * n + 0.5
    const iuv = Math.floor(uv)
    const f = uv - iuv
    const g0 = w0(f) + w1(f)
    const g1 = w2(f) + w3(f)
    const h0 = -1 + w1(f) / (w0(f) + w1(f))
    const h1 = 1 + w3(f) / (w2(f) + w3(f))
    return g0 * sampleLinear(level, (iuv + h0 - 0.5) / n) + g1 * sampleLinear(level, (iuv + h1 - 0.5) / n)
}

// The chain of a delta at texel m of level 0.
function chainOfDelta(size: number, m: number, levels: number, sigma: number): Float64Array[] {
    const chain: Float64Array[] = [new Float64Array(size)]
    chain[0][m] = 1
    for (let i = 1; i < levels; i++) chain.push(blurLevel(chain[i - 1], sigma))
    return chain
}

// Variance (texels^2 of level 0) of the kernel textureBicubic(chain, t, lod) applies to level 0, averaged over the
// sub-texel position of t across one texel of level ceil(lod).
function simulatedVariance(lod: number, sigma: number): number {
    const size = 1024
    const levels = Math.ceil(lod) + 1
    const deltas: Float64Array[][] = []
    for (let m = 0; m < size; m++) deltas.push(chainOfDelta(size, m, levels, sigma))
    const fl = Math.floor(lod)
    const cl = Math.ceil(lod)
    const phases = 16
    const period = Math.pow(2, cl) / size
    let total = 0
    for (let p = 0; p < phases; p++) {
        const t = 0.5 + (p + 0.5) / phases * period
        let sum = 0
        let mean = 0
        let moment = 0
        const kernel: number[] = []
        for (let m = 0; m < size; m++) {
            const fSample = sampleBicubic(deltas[m][fl], t)
            const cSample = sampleBicubic(deltas[m][cl], t)
            const k = fSample + (cSample - fSample) * (lod - fl)
            kernel.push(k)
            sum += k
            mean += k * (m + 0.5)
        }
        mean /= sum
        for (let m = 0; m < size; m++) moment += kernel[m] * (m + 0.5 - mean) * (m + 0.5 - mean)
        expect(Math.abs(mean - t * size) < 1e-6, `kernel centred on the sample (${mean} vs ${t * size})`).toBe(true)
        total += moment / sum
    }
    return total / phases
}

test('transmissionBlurStepVariance: discrete Gaussian + the 2-tap box of the half-size sampling', () => {
    expect(Math.abs(transmissionBlurStepVariance(1) - (0.99 + 0.25)) < 0.02).toBe(true) // truncated at 3 sigma: 0.989
    expect(Math.abs(transmissionBlurStepVariance(2) - (4 + 0.25)) < 0.05).toBe(true)
    expect(transmissionBlurStepVariance(0.5) < 0.25 + 0.25).toBe(true) // below sigma 1 the sampled Gaussian is narrower
})

for (const sigma of [0.5, 1, 2]) {
    test(`transmissionBlurVariance matches the simulated pass, sigma ${sigma}`, () => {
        const step = transmissionBlurStepVariance(sigma)
        for (const lod of [0, 1, 2, 3, 4, 1.5, 2.25, 3.75]) {
            const expected = transmissionBlurVariance(lod, step)
            const simulated = simulatedVariance(lod, sigma)
            expect(Math.abs(simulated - expected) <= 1e-6 * expected, `lod ${lod}: simulated ${simulated.toFixed(6)}, formula ${expected.toFixed(6)}`).toBe(true)
        }
    })
}

test('transmissionBlurLod is the inverse of transmissionBlurVariance, clamped', () => {
    for (const sigma of [0.5, 1, 3]) {
        const step = transmissionBlurStepVariance(sigma)
        for (const lod of [0, 0.3, 1, 1.7, 2.5, 5, 8.9]) {
            const back = transmissionBlurLod(transmissionBlurVariance(lod, step), step, 10)
            expect(Math.abs(back - lod) < 1e-9, `sigma ${sigma}, lod ${lod}: ${back}`).toBe(true)
        }
        expect(transmissionBlurLod(0.1, step, 10)).toBe(0) // sharper than level 0 can be
        expect(transmissionBlurLod(1e12, step, 9)).toBe(9)
    }
})
