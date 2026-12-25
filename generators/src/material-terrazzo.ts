/** Terrazzo (material): stone chips of a few colours set in a polished binder, in the cells of cellular noise */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {mapsMaterial} from './lib/material.js'
import {hash2} from './lib/random.js'
import {rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'material-terrazzo',
    label: 'Terrazzo',
    output: 'material',
    version: '1',
    seed: 1,
    doc: 'Terrazzo: chips of three colours in a polished binder, one chip a cell, their size and colour by the seed; it tiles',
    params: {
        chips: {type: 'number', default: 14, min: 4, max: 96, step: 1, doc: 'Chips across'},
        chipSize: {type: 'number', default: 0.45, min: 0.1, max: 0.7, step: 0.01, label: 'Chip size', doc: 'Of a cell'},
        binder: {type: 'color', default: '#ece7df', label: 'Binder colour', group: 'look'},
        chipA: {type: 'color', default: '#2d4a6b', label: 'Chip colour 1', group: 'look'},
        chipB: {type: 'color', default: '#c96f4a', label: 'Chip colour 2', group: 'look'},
        chipC: {type: 'color', default: '#9a9a92', label: 'Chip colour 3', group: 'look'},
        polish: {type: 'number', default: 0.8, min: 0, max: 1, step: 0.01, doc: 'How polished it is', group: 'look'},
        size: {type: 'number', default: 1024, min: 256, max: 2048, step: 256, label: 'Pixels', group: 'detail'},
    },
    presets: {dark: {binder: '#2b2b2e', chipA: '#e9e4da', chipB: '#c9a227', chipC: '#6c6f75'}, pastel: {binder: '#f4ece6', chipA: '#e7a9a1', chipB: '#9cc5b8', chipC: '#f0d58c'}},
    extras: {tags: ['material', 'terrazzo', 'stone', 'procedural', 'tileable']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, n = params.chips
    const binder = rgb(params.binder), chipColors = [rgb(params.chipA), rgb(params.chipB), rgb(params.chipC)]
    const color = new Uint8Array(size * size * 4), roughness = new Float32Array(size * size), height = new Float32Array(size * size)
    const soft = 1.2 * n / size
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, v = (y + 0.5) / size, i = y * size + x
        const cx = u * n, cy = v * n, ix = Math.floor(cx), iy = Math.floor(cy)
        // the nearest chip of the 3 x 3 cells around: each cell's chip at a seeded point, of a seeded size (cells wrap: it tiles)
        let best = 0, bestCell = -1
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
            const gx = ((ix + a) % n + n) % n, gy = ((iy + b) % n + n) % n
            const px = ix + a + 0.2 + 0.6 * hash2(gx, gy, seed), py = iy + b + 0.2 + 0.6 * hash2(gy, gx, seed + 1)
            const r = params.chipSize * (0.35 + 0.65 * hash2(gx, gy, seed + 2))
            // an irregular, rounded chip: its radius varies gently around it (two lobes and three, at seeded phases)
            const ang = Math.atan2(cy - py, cx - px)
            const rr = r * (1 + 0.12 * Math.sin(ang * 2 + hash2(gx, gy, seed + 3) * 6.28) + 0.08 * Math.sin(ang * 3 + hash2(gx, gy, seed + 4) * 6.28))
            const inside = 1 - Math.min(1, Math.max(0, (Math.hypot(cx - px, cy - py) - rr) / soft + 0.5))
            if (inside > best) { best = inside; bestCell = gy * n + gx }
        }
        const chip = bestCell >= 0 ? chipColors[Math.floor(hash2(bestCell, 7, seed) * 3)] : binder
        for (let k = 0; k < 3; k++) color[i * 4 + k] = chip[k] * best + binder[k] * (1 - best)
        color[i * 4 + 3] = 255
        height[i] = best * 0.02
        roughness[i] = (1 - params.polish) * 0.8 + 0.05
    }
    return mapsMaterial(tp, {size, color, roughness, height, normalStrength: 1, name: 'Terrazzo'})
}
