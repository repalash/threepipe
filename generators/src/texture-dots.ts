/** Dots: a tiling grid of round dots, straight or staggered */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {dataTexture, image, mix, rgb, smoothstep, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-dots',
    label: 'Dots',
    output: 'texture',
    version: '1',
    doc: 'Round dots on a ground, in a grid or staggered; it tiles',
    params: {
        dots: {type: 'number', default: 8, min: 1, max: 64, step: 1, doc: 'Dots across'},
        radius: {type: 'number', default: 0.3, min: 0.02, max: 0.5, step: 0.01, doc: 'Of a cell'},
        staggered: {type: 'boolean', default: true, doc: 'Every other row shifted by half a dot (an even count tiles)'},
        dot: {type: 'color', default: '#e64a3c', label: 'Dot colour', group: 'look'},
        ground: {type: 'color', default: '#f5efe2', label: 'Ground colour', group: 'look'},
        size: {type: 'number', default: 512, min: 64, max: 2048, step: 64, label: 'Pixels', group: 'detail'},
    },
    presets: {polka: {dots: 6, radius: 0.22}, perforated: {dots: 16, radius: 0.32, staggered: false, dot: '#1a1a1a', ground: '#b8bcc2'}},
    extras: {tags: ['pattern', 'dots', 'procedural', 'tileable']},
}

export function generate({params, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, n = params.dots, d = rgb(params.dot), g = rgb(params.ground)
    const soft = 0.75 * n / size
    const data = image(size, (u, v) => {
        const y = v * n, row = Math.floor(y)
        const x = u * n + (params.staggered && row % 2 ? 0.5 : 0)
        const dist = Math.hypot(x - Math.floor(x) - 0.5, y - row - 0.5)
        return mix(d, g, smoothstep(params.radius - soft, params.radius + soft, dist))
    })
    return dataTexture(tp, data, size, true, 'Dots')
}
