/** Bricks (material): a tiling brick wall, the mortar set back and rough, each brick its own shade and wear */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {mapsMaterial} from './lib/material.js'
import {fbm, permutation} from './lib/noise.js'
import {brick} from './lib/patterns.js'
import {hash2} from './lib/random.js'
import {rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'material-bricks',
    label: 'Bricks',
    output: 'material',
    version: '1',
    seed: 1,
    doc: 'A brick wall: bricks in recessed mortar, each its own shade (by the seed), with noise for wear; it tiles',
    params: {
        columns: {type: 'number', default: 4, min: 1, max: 16, step: 1, doc: 'Bricks across'},
        rows: {type: 'number', default: 8, min: 2, max: 32, step: 2, doc: 'Courses (even, so it tiles)'},
        offset: {type: 'number', default: 0.5, min: 0, max: 1, step: 0.05, doc: 'Shift of every other course, of a brick'},
        mortar: {type: 'number', default: 0.012, min: 0.002, max: 0.05, step: 0.001, doc: 'Mortar width, of the texture'},
        brick: {type: 'color', default: '#9c4a32', label: 'Brick colour', group: 'look'},
        mortarColor: {type: 'color', default: '#cfc8bb', label: 'Mortar colour', group: 'look'},
        variation: {type: 'number', default: 0.2, min: 0, max: 0.6, step: 0.01, doc: 'How much the bricks\' shades vary', group: 'look'},
        wear: {type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, doc: 'Noise in the bricks\' colour and surface', group: 'look'},
        depth: {type: 'number', default: 1, min: 0, max: 3, step: 0.05, doc: 'How deep the mortar looks (the normal map)', group: 'look'},
        size: {type: 'number', default: 1024, min: 256, max: 2048, step: 256, label: 'Pixels', group: 'detail'},
    },
    presets: {stack: {offset: 0}, white: {brick: '#e9e4da', mortarColor: '#9a958c', variation: 0.08}, old: {wear: 1, variation: 0.35}},
    extras: {tags: ['material', 'bricks', 'wall', 'procedural', 'tileable']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, perm = permutation(seed)
    const b = rgb(params.brick), m = rgb(params.mortarColor)
    const color = new Uint8Array(size * size * 4), roughness = new Float32Array(size * size), height = new Float32Array(size * size)
    const period = 8 // the wear noise repeats 8 times across: whole, so the material tiles
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, v = (y + 0.5) / size, i = y * size + x
        const [inside, col, row, edge] = brick(u, v, params.columns, params.rows, params.offset, params.mortar, 0.75 / size)
        const shade = 1 + (hash2(col, row % params.rows, seed) - 0.5) * 2 * params.variation
        const n = fbm('perlin', perm, seed, u * period, v * period, {octaves: 5, px: period, py: period})
        const wear = 1 + (n - 0.5) * params.wear
        const c = inside > 0 ? b.map(k => k * shade * wear) : m
        for (let k = 0; k < 3; k++) color[i * 4 + k] = Math.min(255, Math.max(0, c[k] * inside + m[k] * (1 - inside)))
        color[i * 4 + 3] = 255
        // the brick's face rounds off near its edge; the mortar is set back
        const bevel = Math.min(1, edge * size * 0.25)
        height[i] = inside * (0.6 + 0.4 * bevel) + (n - 0.5) * 0.15 * params.wear
        roughness[i] = inside ? 0.78 + (n - 0.5) * 0.2 : 0.95
    }
    return mapsMaterial(tp, {size, color, roughness, height, normalStrength: 6 * params.depth * size / 1024, name: 'Bricks'})
}
