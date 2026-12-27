/** Stripes: tiling stripes of two colours, at an angle that keeps them tiling */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {dataTexture, image, mix, rgb, smoothstep, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-stripes',
    label: 'Stripes',
    output: 'texture',
    version: '1',
    doc: 'Stripes of two colours; across, up or diagonal, so they tile',
    params: {
        stripes: {type: 'number', default: 8, min: 1, max: 64, step: 1, doc: 'Pairs of stripes across the texture'},
        direction: {type: 'string', default: 'diagonal', options: {'Across': 'across', 'Up': 'up', 'Diagonal': 'diagonal'}},
        width: {type: 'number', default: 0.5, min: 0.05, max: 0.95, step: 0.01, doc: 'Of a pair, the first colour\'s share'},
        colorA: {type: 'color', default: '#f2c230', label: 'Colour A', group: 'look'},
        colorB: {type: 'color', default: '#1e1e1e', label: 'Colour B', group: 'look'},
        size: {type: 'number', default: 512, min: 64, max: 2048, step: 64, label: 'Pixels', group: 'detail'},
    },
    presets: {hazard: {stripes: 6, direction: 'diagonal'}, pinstripe: {stripes: 24, width: 0.1, direction: 'up', colorA: '#d0d0d0', colorB: '#2a2f45'}},
    extras: {tags: ['pattern', 'stripes', 'procedural', 'tileable']},
}

export function generate({params, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, a = rgb(params.colorA), b = rgb(params.colorB), n = params.stripes
    const soft = 0.75 * n / size
    const data = image(size, (u, v) => {
        // a diagonal of u + v repeats every 1/n in both u and v: it tiles
        const x = params.direction === 'across' ? v * n : params.direction === 'up' ? u * n : (u + v) * n
        const f = x - Math.floor(x)
        // the first colour up to `width` of a pair, then the second, back to the first at the pair's end (soft steps)
        const t = smoothstep(params.width - soft, params.width + soft, f) * (1 - smoothstep(1 - soft, 1, f))
        return mix(a, b, t)
    })
    return dataTexture(tp, data, size, true, 'Stripes')
}
