/** Hexagons: hexagonal tiles in grout, each its own shade */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {hexagon} from './lib/patterns.js'
import {hash2} from './lib/random.js'
import {dataTexture, image, mix, rgb, smoothstep, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-hexagons',
    label: 'Hexagons',
    output: 'texture',
    version: '1',
    seed: 1,
    doc: 'Hexagonal tiles in grout; each tile its own shade (by the seed). It tiles across; up the texture, only where the rows fit',
    params: {
        count: {type: 'number', default: 6, min: 1, max: 32, step: 1, doc: 'Hexagons across'},
        grout: {type: 'number', default: 0.08, min: 0, max: 0.4, step: 0.01, label: 'Grout width', doc: 'Of a hexagon'},
        tile: {type: 'color', default: '#e8e4dc', label: 'Tile colour', group: 'look'},
        groutColor: {type: 'color', default: '#3d3d42', label: 'Grout colour', group: 'look'},
        variation: {type: 'number', default: 0.1, min: 0, max: 0.5, step: 0.01, doc: 'How much the tiles\' shades vary', group: 'look'},
        size: {type: 'number', default: 1024, min: 128, max: 2048, step: 128, label: 'Pixels', group: 'detail'},
    },
    presets: {honeycomb: {count: 8, grout: 0.12, tile: '#e3a51c', groutColor: '#7a4f07', variation: 0.12}},
    extras: {tags: ['pattern', 'hexagons', 'tiles', 'procedural']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, t = rgb(params.tile), g = rgb(params.groutColor)
    const soft = 1.5 * params.count / size
    const data = image(size, (u, v) => {
        const [d, q, r] = hexagon(u, v, params.count)
        const inside = smoothstep(params.grout - soft, params.grout + soft, d)
        const shade = 1 + (hash2(q, r, seed) - 0.5) * 2 * params.variation
        return mix(g, t.map(c => Math.min(255, c * shade)), inside)
    })
    return dataTexture(tp, data, size, true, 'Hexagons')
}
