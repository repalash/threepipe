/**
 * Marble (material): veins of a sine bent by turbulence (Ken Perlin's marble, "An Image Synthesizer", SIGGRAPH 1985:
 * sin(x + turbulence)), polished
 */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {mapsMaterial} from './lib/material.js'
import {fbm, permutation} from './lib/noise.js'
import {mix, rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'material-marble',
    label: 'Marble',
    output: 'material',
    version: '1',
    seed: 1,
    doc: 'Polished marble: veins of a sine bent by turbulence (Perlin, 1985); it tiles',
    params: {
        veins: {type: 'number', default: 2, min: 1, max: 12, step: 1, doc: 'Pairs of veins across (whole, so it tiles)'},
        turbulence: {type: 'number', default: 0.9, min: 0, max: 4, step: 0.05, doc: 'How much the veins wander'},
        sharpness: {type: 'number', default: 10, min: 2, max: 40, step: 0.5, doc: 'How thin the veins are'},
        base: {type: 'color', default: '#f2f0eb', label: 'Stone colour', group: 'look'},
        vein: {type: 'color', default: '#5d5f66', label: 'Vein colour', group: 'look'},
        polish: {type: 'number', default: 0.9, min: 0, max: 1, step: 0.01, doc: 'How polished (glossy) it is', group: 'look'},
        size: {type: 'number', default: 1024, min: 256, max: 2048, step: 256, label: 'Pixels', group: 'detail'},
    },
    presets: {nero: {base: '#1c1c1f', vein: '#e8e6e0', sharpness: 14}, verde: {base: '#2f5c48', vein: '#d6e3d6', turbulence: 1.4}, rosso: {base: '#8c3b33', vein: '#e6cfc5'}},
    extras: {tags: ['material', 'marble', 'stone', 'procedural', 'tileable']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, perm = permutation(seed)
    const base = rgb(params.base), vein = rgb(params.vein)
    const color = new Uint8Array(size * size * 4), roughness = new Float32Array(size * size), height = new Float32Array(size * size)
    const period = 2
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, v = (y + 0.5) / size, i = y * size + x
        // Perlin's turbulence (the sum of |noise|), periodic so the marble tiles; the sine runs `veins` times across u
        // and the turbulence bends it: the veins are where it crosses zero
        const turb = fbm('perlin', perm, seed, u * period, v * period, {octaves: 5, px: period, py: period, turbulence: true})
        const s = Math.sin((u * params.veins + turb * params.turbulence) * Math.PI * 2)
        // a sharp vein in a soft halo
        const c0 = 1 - Math.abs(s)
        const t = Math.max(Math.pow(c0, params.sharpness), 0.3 * Math.pow(c0, params.sharpness / 5))
        const cloud = fbm('perlin', perm, seed + 3, u * 8, v * 8, {octaves: 4, px: 8, py: 8})
        const c = mix(base.map(k => k * (0.94 + cloud * 0.08)), vein, t)
        color[i * 4] = c[0]; color[i * 4 + 1] = c[1]; color[i * 4 + 2] = c[2]; color[i * 4 + 3] = 255
        height[i] = t * 0.05
        roughness[i] = (1 - params.polish) * 0.8 + t * 0.05
    }
    return mapsMaterial(tp, {size, color, roughness, height, normalStrength: 1, name: 'Marble'})
}
