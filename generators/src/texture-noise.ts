/**
 * Noise: a tiling texture of fractal noise between two colours. Perlin (classic gradient), value, cellular (Worley:
 * the distance to the nearest point, or the cells' edges) and simplex noise (which doesn't tile); octaves of finer
 * noise (fBm), ridged folds, and domain warping (the noise bent by more noise: marble and smoke shapes).
 */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {fbm, type NoiseKind, permutation} from './lib/noise.js'
import {clamp01, dataTexture, image, mix, rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-noise',
    label: 'Noise',
    output: 'texture',
    version: '1',
    seed: 1,
    doc: 'Fractal noise between two colours; it tiles (except simplex)',
    params: {
        kind: {type: 'string', default: 'perlin', doc: 'The noise', options: {'Perlin': 'perlin', 'Value': 'value', 'Cellular': 'cellular',
            'Cellular edges': 'cellular-edges', 'Simplex (does not tile)': 'simplex'}},
        scale: {type: 'number', default: 4, min: 1, max: 32, step: 1, doc: 'Cells across the texture (a whole number, so it tiles)'},
        octaves: {type: 'number', default: 5, min: 1, max: 8, step: 1, doc: 'Layers of finer noise'},
        lacunarity: {type: 'number', default: 2, min: 1, max: 4, step: 1, doc: 'How much finer each layer is (whole, so it tiles)'},
        gain: {type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, doc: 'How much weaker each layer is'},
        ridged: {type: 'boolean', default: false, doc: 'Fold each layer: sharp ridges'},
        warp: {type: 'number', default: 0, min: 0, max: 2, step: 0.01, doc: 'Bend the noise by more noise'},
        contrast: {type: 'number', default: 1, min: 0.2, max: 4, step: 0.05, group: 'look', doc: 'Around the middle grey'},
        colorA: {type: 'color', default: '#141414', label: 'Low colour', group: 'look'},
        colorB: {type: 'color', default: '#f0f0f0', label: 'High colour', group: 'look'},
        size: {type: 'number', default: 512, min: 64, max: 2048, step: 64, label: 'Pixels', group: 'detail'},
    },
    presets: {
        clouds: {kind: 'perlin', scale: 3, octaves: 6, gain: 0.55, colorA: '#4a78b5', colorB: '#ffffff'},
        cells: {kind: 'cellular', scale: 8, octaves: 1, colorA: '#ffffff', colorB: '#202020'},
        cracks: {kind: 'cellular-edges', scale: 6, octaves: 2, contrast: 2.5, colorA: '#1a1a1a', colorB: '#d8d2c4'},
        marble: {kind: 'perlin', scale: 2, octaves: 6, warp: 1.2, contrast: 1.6, colorA: '#3b3b40', colorB: '#f2f0eb'},
        ridges: {kind: 'perlin', scale: 3, octaves: 6, ridged: true, gain: 0.6, colorA: '#2b1d10', colorB: '#d9b77a'},
    },
    extras: {tags: ['noise', 'procedural', 'tileable']},
}

/** The noise at u, v in 0..1 (the texture's square), warped and with contrast */
export function noiseAt(params: Record<string, any>, perm: Uint8Array<ArrayBuffer>, seed: number, u: number, v: number): number {
    const kind = params.kind as NoiseKind
    const tiles = kind !== 'simplex'
    const s = params.scale, period = tiles ? s : 0
    const opts = {octaves: params.octaves, lacunarity: params.lacunarity, gain: params.gain, ridged: params.ridged, px: period, py: period}
    let x = u * s, y = v * s
    if (params.warp > 0) {
        // the offsets are noise of the same period, so the warped texture still tiles
        const wx = fbm(kind === 'simplex' ? 'simplex' : 'perlin', perm, seed + 11, x + 5.2, y + 1.3, opts) - 0.5
        const wy = fbm(kind === 'simplex' ? 'simplex' : 'perlin', perm, seed + 23, x + 1.7, y + 9.2, opts) - 0.5
        x += wx * params.warp * 2
        y += wy * params.warp * 2
    }
    const n = fbm(kind, perm, seed, x, y, opts)
    return clamp01((n - 0.5) * params.contrast + 0.5)
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const perm = permutation(seed)
    const a = rgb(params.colorA), b = rgb(params.colorB)
    const size = params.size
    const data = image(size, (u, v) => mix(a, b, noiseAt(params, perm, seed, u, v)))
    return dataTexture(tp, data, size, true, 'Noise')
}
