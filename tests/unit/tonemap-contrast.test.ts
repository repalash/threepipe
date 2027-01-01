import {describe, expect, test} from 'vitest'
import shader from '../../src/plugins/postprocessing/shaders/TonemapPlugin.pars.glsl?raw'

/** The contrast of the shader as a function of one channel, in linear light: what it does is arithmetic, the same in JS */
function shaderContrast(contrast: number) {
    const body = /vec3 TonemappingContrast\(vec3 color\)\s*{([\s\S]*?)\n}/.exec(shader)![1]
        .replace(/\/\/.*$/gm, '')
        .replace(/vec3 (\w+) =/g, 'const $1 =')
        .replace(/vec3\(([^()]*)\)/g, '($1)')
        .replace(/\b(pow|max|min)\(/g, 'Math.$1(')
    return new Function('color', 'toneMappingContrast', body).bind(null) as (color: number, toneMappingContrast: number) => number
}
const toLinear = (shade: number) => shade > 10 ? ((shade / 255 + 0.055) / 1.055) ** 2.4 : shade / 255 / 12.92
const toShade = (c: number) => 255 * (c <= 0 ? 0 : c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
/** A shade of 0 to 255 on the screen, after the contrast */
const shown = (shade: number, contrast: number) => toShade(shaderContrast(contrast)(toLinear(shade), contrast))

describe('TonemapPlugin contrast', () => {
    test('1 changes nothing', () => {
        for (const shade of [0, 10, 40, 128, 200, 255]) expect(shown(shade, 1)).toBeCloseTo(shade, 1)
    })
    test('a little more keeps the dark colours: they get darker, not black', () => {
        expect(shown(40, 1.05)).toBeGreaterThan(30)
        expect(shown(40, 1.05)).toBeLessThan(40)
        expect(shown(20, 1.05)).toBeGreaterThan(5)
    })
    test('it turns around the middle grey of the screen', () => {
        for (const contrast of [0.5, 1.5, 2]) expect(Math.abs(shown(128, contrast) - 128)).toBeLessThan(3)
        expect(shown(200, 1.5)).toBeGreaterThan(200)
        expect(shown(60, 0.5)).toBeGreaterThan(60)
    })
})
