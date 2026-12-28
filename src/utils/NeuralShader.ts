export type NeuralActivation = 'linear' | 'relu' | 'softsign' | 'sigmoid' | 'tanh'

export interface NeuralLayer {
    /** Dense weights in [output, input] order, flattened by row (torch.nn.Linear). */
    weights: readonly number[]
    /** One bias per output neuron. */
    biases: readonly number[]
    activation?: NeuralActivation
}

export interface NeuralNetwork {
    inputs: number
    layers: readonly NeuralLayer[]
}

const activations = {
    linear: {cpu: (x: number) => x, glsl: (v: string) => v},
    relu: {cpu: (x: number) => Math.max(x, 0), glsl: (v: string) => `max(${v}, 0.0)`},
    softsign: {cpu: (x: number) => x / (1 + Math.abs(x)), glsl: (v: string) => `${v} / (1.0 + abs(${v}))`},
    sigmoid: {cpu: (x: number) => 1 / (1 + Math.exp(-x)), glsl: (v: string) => `1.0 / (1.0 + exp(-${v}))`},
    tanh: {cpu: Math.tanh, glsl: (v: string) => `tanh(${v})`},
}

function literal(n: number): string {
    const s = String(n)
    return /[.e]/.test(s) ? s : s + '.0'
}

/**
 * Compile a small, fixed dense network to a GLSL ES 3 function. Call the function
 * with two vec4 arrays (input, output), channels in xyzw order. Pad the last
 * input with zeros. No uniforms, GPU resources or ML runtime are needed.
 */
export class NeuralShader {
    readonly inputs: number
    readonly outputs: number
    readonly inputVectors: number
    readonly outputVectors: number
    private readonly _layers: NeuralLayer[]

    constructor({inputs, layers}: NeuralNetwork) {
        if (!Number.isSafeInteger(inputs) || inputs < 1 || !Array.isArray(layers) || !layers.length) {
            throw new Error('NeuralShader needs a positive input width and at least one layer')
        }
        this.inputs = inputs
        let width = inputs
        this._layers = layers.map(({weights, biases, activation = 'linear'}: NeuralLayer, i) => {
            if (!Array.isArray(weights) || !Array.isArray(biases) || !biases.length || weights.length !== width * biases.length) {
                throw new Error(`NeuralShader layer ${i}: expected ${width} weights per bias`)
            }
            if (typeof activation !== 'string' || !Object.prototype.hasOwnProperty.call(activations, activation)) {
                throw new Error(`NeuralShader layer ${i}: unknown activation`)
            }
            for (const values of [weights, biases]) {
                for (const value of values) {
                    if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value))) {
                        throw new Error(`NeuralShader layer ${i}: expected a finite float`)
                    }
                }
            }
            width = biases.length
            return {weights: [...weights], biases: [...biases], activation}
        })
        this.outputs = width
        this.inputVectors = Math.ceil(inputs / 4)
        this.outputVectors = Math.ceil(width / 4)
    }

    /** Reference evaluation on the CPU using unpadded scalar channels. */
    evaluate(input: readonly number[]): number[] {
        if (input.length !== this.inputs) throw new Error(`NeuralShader expected ${this.inputs} inputs`)
        let x = input
        for (const {weights, biases, activation = 'linear'} of this._layers) {
            const prev = x
            x = biases.map((bias, row) => {
                let sum = bias
                for (let i = 0; i < prev.length; i++) sum += prev[i] * weights[row * prev.length + i]
                return activations[activation].cpu(sum)
            })
        }
        return [...x]
    }

    /** Supply a unique GLSL function name when combining several networks. */
    compile({name = 'tpNeural'} = {}): string {
        if (name === 'main' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || name.startsWith('gl_') || name.includes('__')) {
            throw new Error('Invalid neural shader function name')
        }
        const lines = [`void ${name}(in vec4 x[${this.inputVectors}], out vec4 y[${this.outputVectors}]) {`]
        let width = this.inputs
        this._layers.forEach(({weights, biases, activation = 'linear'}, layer) => {
            for (let row = 0; row < biases.length; row += 4) {
                const v = `h${layer}_${row / 4}`
                const terms: string[] = []
                for (let col = 0; col < width; col += 4) {
                    // GLSL mat4 arguments fill columns. Pad incomplete blocks on both axes.
                    const block = []
                    for (let j = col; j < col + 4; j++) {
                        for (let i = row; i < row + 4; i++) block.push(literal(i < biases.length && j < width ? weights[i * width + j] : 0))
                    }
                    const src = layer ? `h${layer - 1}_${col / 4}` : `x[${col / 4}]`
                    terms.push(`mat4(${block.join(',')}) * ${src}`)
                }
                const bias = [0, 1, 2, 3].map(i => literal(biases[row + i] ?? 0))
                terms.push(`vec4(${bias.join(',')})`)
                lines.push(`    vec4 ${v} = ${terms.join(' +\n        ')};`)
                if (activation !== 'linear') lines.push(`    ${v} = ${activations[activation].glsl(v)};`)
                if (layer === this._layers.length - 1) {
                    const padding = 'xyzw'.slice(biases.length - row)
                    if (padding) lines.push(`    ${v}.${padding} = ${padding.length === 1 ? '0.0' : `vec${padding.length}(0.0)`};`)
                    lines.push(`    y[${row / 4}] = ${v};`)
                }
            }
            width = biases.length
        })
        return [...lines, '}'].join('\n')
    }
}
