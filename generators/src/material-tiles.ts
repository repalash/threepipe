/** Tiles (material): glazed square tiles in recessed grout, each its own shade */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {mapsMaterial} from './lib/material.js'
import {fbm, permutation} from './lib/noise.js'
import {inset} from './lib/patterns.js'
import {hash2} from './lib/random.js'
import {rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'material-tiles',
    label: 'Tiles',
    output: 'material',
    version: '1',
    seed: 1,
    doc: 'Square tiles in recessed grout: glossy tiles (each its own shade, by the seed), rough grout; it tiles',
    params: {
        tiles: {type: 'number', default: 6, min: 1, max: 32, step: 1, doc: 'Tiles along each side'},
        grout: {type: 'number', default: 0.06, min: 0.01, max: 0.3, step: 0.01, label: 'Grout width', doc: 'Of a tile'},
        tile: {type: 'color', default: '#f2f0ea', label: 'Tile colour', group: 'look'},
        groutColor: {type: 'color', default: '#8f8b84', label: 'Grout colour', group: 'look'},
        variation: {type: 'number', default: 0.06, min: 0, max: 0.5, step: 0.01, doc: 'How much the tiles\' shades vary', group: 'look'},
        gloss: {type: 'number', default: 0.85, min: 0, max: 1, step: 0.01, doc: 'How glossy the tiles are', group: 'look'},
        depth: {type: 'number', default: 1, min: 0, max: 3, step: 0.05, doc: 'How deep the grout looks (the normal map)', group: 'look'},
        size: {type: 'number', default: 1024, min: 256, max: 2048, step: 256, label: 'Pixels', group: 'detail'},
    },
    presets: {terracotta: {tiles: 4, grout: 0.05, tile: '#b0563c', groutColor: '#d8d2c6', variation: 0.15, gloss: 0.3}, mosaic: {tiles: 24, grout: 0.12, tile: '#2a7fb0', variation: 0.25}},
    extras: {tags: ['material', 'tiles', 'procedural', 'tileable']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, n = params.tiles, perm = permutation(seed)
    const t = rgb(params.tile), g = rgb(params.groutColor)
    const color = new Uint8Array(size * size * 4), roughness = new Float32Array(size * size), height = new Float32Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size, v = (y + 0.5) / size, i = y * size + x
        const tx = u * n, ty = v * n, ci = Math.floor(tx), cj = Math.floor(ty)
        const inside = inset(tx - ci, ty - cj, params.grout, params.grout, 0.75 * n / size)
        const shade = 1 + (hash2(ci, cj, seed) - 0.5) * 2 * params.variation
        const grit = fbm('value', perm, seed, u * n * 8, v * n * 8, {octaves: 2, px: n * 8, py: n * 8})
        for (let k = 0; k < 3; k++) color[i * 4 + k] = Math.min(255, t[k] * shade * inside + g[k] * (0.9 + grit * 0.2) * (1 - inside))
        color[i * 4 + 3] = 255
        height[i] = inside + (1 - inside) * grit * 0.15
        roughness[i] = inside * (1 - params.gloss) * 0.9 + (1 - inside) * 0.92
    }
    return mapsMaterial(tp, {size, color, roughness, height, normalStrength: 5 * params.depth * size / 1024, name: 'Tiles'})
}
