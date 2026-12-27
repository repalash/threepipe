/** Tiles: a tiling grid of square tiles in grout, each tile its own shade */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {inset} from './lib/patterns.js'
import {hash2} from './lib/random.js'
import {dataTexture, image, mix, rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-tiles',
    label: 'Tiles',
    output: 'texture',
    version: '1',
    seed: 1,
    doc: 'Square tiles in grout; each tile its own shade (by the seed); it tiles',
    params: {
        tiles: {type: 'number', default: 6, min: 1, max: 32, step: 1, doc: 'Tiles along each side'},
        grout: {type: 'number', default: 0.06, min: 0, max: 0.3, step: 0.01, label: 'Grout width', doc: 'Of a tile'},
        tile: {type: 'color', default: '#f2f0ea', label: 'Tile colour', group: 'look'},
        groutColor: {type: 'color', default: '#8f8b84', label: 'Grout colour', group: 'look'},
        variation: {type: 'number', default: 0.06, min: 0, max: 0.5, step: 0.01, doc: 'How much the tiles\' shades vary', group: 'look'},
        size: {type: 'number', default: 1024, min: 128, max: 2048, step: 128, label: 'Pixels', group: 'detail'},
    },
    presets: {terracotta: {tiles: 4, grout: 0.05, tile: '#b0563c', groutColor: '#d8d2c6', variation: 0.15}, mosaic: {tiles: 24, grout: 0.12, tile: '#2a7fb0', variation: 0.25}},
    extras: {tags: ['pattern', 'tiles', 'procedural', 'tileable']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, n = params.tiles, t = rgb(params.tile), g = rgb(params.groutColor)
    const data = image(size, (u, v) => {
        const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y)
        const inside = inset(x - i, y - j, params.grout, params.grout, 0.5 * n / size)
        const shade = 1 + (hash2(i, j, seed) - 0.5) * 2 * params.variation
        return mix(g, t.map(c => Math.min(255, c * shade)), inside)
    })
    return dataTexture(tp, data, size, true, 'Tiles')
}
