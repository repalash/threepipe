/**
 * How light spreads in skin: Burley's normalized diffusion profile, as a weighted sum of Gaussian blurs.
 *
 * - B. Burley, Extending the Disney BRDF to a BSDF with Integrated Subsurface Scattering, SIGGRAPH 2015 course: the profile
 * - P. Christensen, B. Burley, Approximate Reflectance Profiles for Efficient Subsurface Scattering, Pixar 2015: `s`
 * - H. W. Jensen et al., A Practical Model for Subsurface Light Transport, SIGGRAPH 2001, figure 5: the measured skin
 */

/** Standard deviations of the blurred light maps, in mm. The weights are fitted to them, see {@link fitDiffusion}. */
export const SKIN_BLUR_SIGMAS = [0.5, 1.4, 4] as const

/** The light that is not blurred, then a weight for each of {@link SKIN_BLUR_SIGMAS}. They add up to 1. */
export type DiffusionWeights = [number, number, number, number]

/** Measured skin ("skin1" of Jensen 2001): diffuse reflectance and diffuse mean free path (mm) for red, green and blue. */
export const MEASURED_SKIN = {
    reflectance: [0.44, 0.22, 0.13],
    meanFreePath: [3.67, 1.37, 0.68],
} as const

/**
 * The scatter distance `d` (mm) of the diffusion profile, from a diffuse mean free path (mm) and a diffuse reflectance
 * (Christensen and Burley 2015, equation 8: `d = l / s`, `s = 3.5 + 100 (A - 0.33)^4`).
 */
export function scatterDistance(meanFreePath: number, reflectance: number): number {
    return meanFreePath / (3.5 + 100 * (reflectance - 0.33) ** 4)
}

/** Share of the light that leaves the skin within `r` mm of where it entered, for the scatter distance `d`. */
export function diffusionCdf(r: number, d: number): number {
    return d <= 0 ? 1 : 1 - 0.25 * Math.exp(-r / d) - 0.75 * Math.exp(-r / (3 * d))
}

/** The same share for a 2D Gaussian blur. */
export function gaussianCdf(r: number, sigma: number): number {
    return sigma <= 0 ? 1 : 1 - Math.exp(-r * r / (2 * sigma * sigma))
}

// The fit is on 0.3 to 20 mm: nearer than that the light maps can't resolve it (a texel is about 0.2 to 0.5 mm).
const RADII = Array.from({length: 64}, (_, i) => 0.3 * (20 / 0.3) ** (i / 63))
const BASIS = RADII.map(r => [0, ...SKIN_BLUR_SIGMAS].map(s => gaussianCdf(r, s)))
const GRAM = BASIS[0].map((_, i) => BASIS[0].map((_1, j) => BASIS.reduce((t, b) => t + b[i] * b[j], 0)))

/**
 * Weights of the blurred light maps for the scatter distance `d` (mm): non-negative least squares on the cumulative
 * profile, by multiplicative updates (Lee and Seung 2001), which keep the weights positive.
 */
export function fitDiffusion(d: number): DiffusionWeights {
    if (!(d > 0.01)) return [1, 0, 0, 0]
    const n = BASIS[0].length
    const target = BASIS[0].map((_, i) => BASIS.reduce((t, b, k) => t + b[i] * diffusionCdf(RADII[k], d), 0))
    const w = new Array(n).fill(1 / n)
    for (let it = 0; it < 1500; it++) {
        for (let i = 0; i < n; i++) {
            let g = 1e-12
            for (let j = 0; j < n; j++) g += GRAM[i][j] * w[j]
            w[i] *= target[i] / g
        }
    }
    const sum = w.reduce((a, b) => a + b, 0)
    return w.map(v => v / sum) as DiffusionWeights
}
