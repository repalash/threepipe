/** Gradient: a linear or radial blend of two colours (with an optional middle colour) */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {clamp01, dataTexture, image, mix, rgb, type Threepipe} from './lib/pixels.js'

export const generator: GeneratorInfo = {
    name: 'texture-gradient',
    label: 'Gradient',
    output: 'texture',
    version: '1',
    doc: 'A linear or radial gradient of two or three colours',
    params: {
        shape: {type: 'string', default: 'linear', options: {'Linear': 'linear', 'Radial': 'radial'}},
        angle: {type: 'number', default: 90, min: 0, max: 360, step: 1, doc: 'Of a linear gradient, degrees from the right'},
        colorA: {type: 'color', default: '#1b2a4a', label: 'Start colour', group: 'look'},
        colorB: {type: 'color', default: '#f2a65a', label: 'End colour', group: 'look'},
        middle: {type: 'boolean', default: false, label: 'Middle colour', doc: 'A third colour in the middle', group: 'look'},
        colorM: {type: 'color', default: '#c94f6d', label: 'Middle', group: 'look'},
        size: {type: 'number', default: 512, min: 64, max: 2048, step: 64, label: 'Pixels', group: 'detail'},
    },
    presets: {sunset: {colorA: '#1b2a4a', colorB: '#f2a65a', middle: true, colorM: '#c94f6d'}, vignette: {shape: 'radial', colorA: '#ffffff', colorB: '#202020'}},
    extras: {tags: ['gradient', 'procedural']},
}

export function generate({params, provided}: GenerateContext) {
    const tp = provided.threepipe as Threepipe
    const size = params.size, a = rgb(params.colorA), b = rgb(params.colorB), m = rgb(params.colorM)
    const rad = params.angle * Math.PI / 180, cx = Math.cos(rad), cy = Math.sin(rad)
    // a linear gradient runs over the square's extent along the angle
    const extent = Math.abs(cx) + Math.abs(cy)
    const data = image(size, (u, v) => {
        const t = params.shape === 'radial' ? clamp01(Math.hypot(u - 0.5, v - 0.5) / Math.SQRT1_2) : clamp01(((u - 0.5) * cx + (v - 0.5) * cy) / extent + 0.5)
        return params.middle ? (t < 0.5 ? mix(a, m, t * 2) : mix(m, b, t * 2 - 1)) : mix(a, b, t)
    })
    return dataTexture(tp, data, size, true, 'Gradient')
}
