import {describe, expect, it} from 'vitest'
import {NeuralShader} from '../../src/utils/NeuralShader'

describe('NeuralShader', () => {
    it('packs output-major weights into GLSL columns without crossing a partial row', () => {
        const net = new NeuralShader({inputs: 5, layers: [
            {weights: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], biases: [-1, 1]},
        ]})
        expect(net.evaluate([1, 2, 3, 4, 5])).toEqual([54, 131])
        expect(net.inputVectors).toBe(2)
        expect(net.outputVectors).toBe(1)
        const glsl = net.compile({name: 'shadeTest'})
        expect(glsl).toContain('void shadeTest(in vec4 x[2], out vec4 y[1])')
        expect(glsl).toContain('mat4(1.0,6.0,0.0,0.0,2.0,7.0,0.0,0.0,3.0,8.0,0.0,0.0,4.0,9.0,0.0,0.0) * x[0]')
        expect(glsl).toContain('mat4(5.0,10.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0) * x[1]')
    })

    it('chains nonlinear layers and zeroes unused output channels after sigmoid', () => {
        const net = new NeuralShader({inputs: 1, layers: [
            {weights: [2, -2], biases: [0, 0], activation: 'relu'},
            {weights: [1, -1], biases: [0], activation: 'softsign'},
            {weights: [2], biases: [0], activation: 'tanh'},
            {weights: [1, 2, 3, 4, 5], biases: [0, 0, 0, 0, 0], activation: 'sigmoid'},
        ]})
        expect(net.outputs).toBe(5)
        expect(net.compile()).toContain('h3_1.yzw = vec3(0.0)')
        expect(net.compile()).toContain('y[1] = h3_1')
        expect(net.evaluate([-.5])[4]).toBeCloseTo(1 / (1 + Math.exp(5 * Math.tanh(1))))
    })

    it('rejects invalid shapes, activations, literals and names', () => {
        const layer = {weights: [1], biases: [0]}
        const build = (weights: number[]) => new NeuralShader({inputs: 1, layers: [{...layer, weights}]})
        expect(() => new NeuralShader({inputs: 1, layers: []})).toThrow()
        expect(() => new NeuralShader({inputs: 1, layers: [{...layer, activation: 'bad' as never}]})).toThrow()
        expect(() => build([])).toThrow()
        expect(() => build([Infinity])).toThrow()
        expect(() => build([1e100])).toThrow()
        const net = build([1e-7])
        expect(net.compile()).toContain('1e-7,')
        expect(() => net.evaluate([])).toThrow()
        for (const name of ['main', 'gl_bad', 'bad__name', 'bad()', '0bad']) expect(() => net.compile({name})).toThrow()
    })
})
