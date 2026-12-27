/** Bricks: a tiling wall of bricks in mortar, each brick its own shade */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {brick} from './lib/patterns.js'
import {hash2} from './lib/random.js'
import {dataTexture, image, mix, rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-bricks',
    label: 'Bricks',
    output: 'texture',
    version: '1',
    seed: 1,
    doc: 'Bricks in mortar, running bond; each brick its own shade (by the seed); it tiles',
    params: {
        columns: {type: 'number', default: 4, min: 1, max: 16, step: 1, doc: 'Bricks across'},
        rows: {type: 'number', default: 8, min: 2, max: 32, step: 2, doc: 'Courses (even, so it tiles)'},
        offset: {type: 'number', default: 0.5, min: 0, max: 1, step: 0.05, doc: 'Shift of every other course, of a brick'},
        mortar: {type: 'number', default: 0.012, min: 0, max: 0.05, step: 0.001, doc: 'Mortar width, of the texture'},
        brick: {type: 'color', default: '#9c4a32', label: 'Brick colour', group: 'look'},
        mortarColor: {type: 'color', default: '#cfc8bb', label: 'Mortar colour', group: 'look'},
        variation: {type: 'number', default: 0.2, min: 0, max: 0.6, step: 0.01, doc: 'How much the bricks\' shades vary', group: 'look'},
        size: {type: 'number', default: 1024, min: 128, max: 2048, step: 128, label: 'Pixels', group: 'detail'},
    },
    presets: {stack: {offset: 0}, white: {brick: '#e9e4da', mortarColor: '#9a958c', variation: 0.08}, long: {columns: 3, rows: 12}},
    extras: {tags: ['pattern', 'bricks', 'wall', 'procedural', 'tileable']},
}

export function generate({params, seed, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, a = rgb(params.brick), m = rgb(params.mortarColor)
    const data = image(size, (u, v) => {
        const [inside, col, row] = brick(u, v, params.columns, params.rows, params.offset, params.mortar, 0.5 / size)
        const shade = 1 + (hash2(col, row % params.rows, seed) - 0.5) * 2 * params.variation
        return mix(m, a.map(c => Math.min(255, c * shade)), inside)
    })
    return dataTexture(tp, data, size, true, 'Bricks')
}
