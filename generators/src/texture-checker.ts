/** Checker: a tiling board of two colours */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {dataTexture, image, mix, rgb, smoothstep, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-checker',
    label: 'Checker',
    output: 'texture',
    version: '1',
    doc: 'A checker board of two colours; it tiles',
    params: {
        squares: {type: 'number', default: 8, min: 1, max: 64, step: 1, doc: 'Squares along each side (even, so it tiles)'},
        colorA: {type: 'color', default: '#e8e2d4', label: 'Colour A', group: 'look'},
        colorB: {type: 'color', default: '#2f333b', label: 'Colour B', group: 'look'},
        size: {type: 'number', default: 512, min: 64, max: 2048, step: 64, label: 'Pixels', group: 'detail'},
    },
    presets: {uv: {squares: 16, colorA: '#ffffff', colorB: '#ff3d7f'}, chess: {squares: 8, colorA: '#f0d9b5', colorB: '#b58863'}},
    extras: {tags: ['pattern', 'checker', 'procedural', 'tileable']},
}

export function generate({params, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const n = Math.max(2, Math.round(params.squares / 2) * 2), size = params.size
    const a = rgb(params.colorA), b = rgb(params.colorB)
    const soft = 0.5 * n / size // half a pixel, in squares
    const data = image(size, (u, v) => {
        // a soft edge between squares: the product of the two square waves, each smoothed at its steps
        const sx = Math.sin(Math.PI * u * n), sy = Math.sin(Math.PI * v * n)
        const t = smoothstep(-soft * Math.PI, soft * Math.PI, sx * sy)
        return mix(b, a, t)
    })
    return dataTexture(tp, data, size, true, 'Checker')
}
