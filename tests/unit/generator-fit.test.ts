import {expect, test} from 'vitest'
import type {GeneratorInfo, IObject3D, RuntimeGeneratorPlugin} from 'threepipe'
import {controls, fitGenerator} from '../../examples/generator-fit/fit'
import type {Pose} from '../../examples/reference-fit/camera-fit'

const generator: GeneratorInfo = {name: 'steps', params: {
    Count: {type: 'number', min: 1, max: 8, step: 1, default: 2},
    shift: {type: 'number', min: -0.3, max: 0.55, step: 0.1, default: 0.1, label: 'Offset'},
    fixed: {type: 'number', default: 9},
    style: {type: 'string', default: 'stone'},
}}
const pose: Pose = {position: [0, 0, 8], rotation: [0, 0, 0], fov: 30}
function frame(n: number) {
    return {width: 12, height: 1, data: new Uint8Array(48), mask: new Uint8Array(12).fill(1, 0, n)}
}
function setup() {
    const params = {Count: 2, shift: 0.1, fixed: 12, style: 'clay'}
    const object = {userData: {generator: {url: 'steps.js', params, seed: 71}}} as unknown as IObject3D
    const changes: Record<string, number>[] = []
    const plugin = {
        module: async() => ({generator}),
        regenerate: async(target: IObject3D, patch: {params: Record<string, number>}) => {
            expect(target).toBe(object)
            changes.push(patch.params)
            Object.assign(params, patch.params)
        },
    } as unknown as RuntimeGeneratorPlugin
    return {object, plugin, params, changes}
}

test('uses metadata and one live recipe per unique trial across both observations', async() => {
    expect(controls(generator).map(c => c.name)).toEqual(['Count', 'shift'])
    const {plugin, object, params, changes} = setup()
    const views = [frame(6), frame(8)].map(image => ({image, pose}))
    let captures = 0
    const result = await fitGenerator(plugin, object, ['Count', 'shift'], views, async(camera, i) => {
        expect(camera).toEqual(pose)
        expect(i).toBe(captures++ % 2)
        expect(Number.isInteger(params.Count)).toBe(true)
        expect(params.shift).toBeLessThanOrEqual(0.5)
        expect(params.shift * 10).toBeCloseTo(Math.round(params.shift * 10))
        return frame(i ? Math.round(params.shift * 10) + 3 : params.Count)
    })
    expect(result.best.overlap).toEqual([1, 1])
    expect(result.outcome).toBe('matched')
    expect(params).toEqual({Count: 6, shift: 0.5, fixed: 12, style: 'clay'})
    expect(changes).toHaveLength(result.trials + 1)
    expect(new Set(result.history.map(t => JSON.stringify(t.params))).size).toBe(result.trials)
    expect(captures).toBe(2 * result.trials)
    expect(result.msPerTrial).toBeGreaterThanOrEqual(0)
})

test('one poor view flags a mismatch even if the average passes', async() => {
    const {plugin, object, params, changes} = setup()
    const result = await fitGenerator(plugin, object, ['Count'], [frame(4), frame(10)].map(image => ({image, pose})),
        async(_, i) => frame(i ? 8 : params.Count))
    expect(result.best.loss).toBeCloseTo(0.1)
    expect(result.best.overlap).toEqual([1, 0.8])
    expect(result.outcome).toBe('shape-mismatch')
    expect(changes.every(p => Object.keys(p).join() === 'Count')).toBe(true)
})

test('rejects unknown controls and empty targets, restores the recipe on capture failure', async() => {
    const {plugin, object, params, changes} = setup()
    const attempt = (names: string[], n: number) => fitGenerator(plugin, object, names, [{image: frame(n), pose}], async() => {
        if (params.Count !== 2) throw new Error('interrupted')
        return frame(2)
    })
    await expect(attempt(['fixed'], 1)).rejects.toThrow(/bounded/)
    await expect(attempt(['Count'], 0)).rejects.toThrow(/mask/)
    expect(changes).toHaveLength(0)
    await expect(attempt(['Count'], 6)).rejects.toThrow(/interrupted/)
    expect(params.Count).toBe(2)
})

test('paired steps escape a plateau where neither single control helps', async() => {
    const {plugin, object, params} = setup()
    const result = await fitGenerator(plugin, object, ['Count', 'shift'], [{image: frame(8), pose}], async() => {
        const sum = params.Count + Math.round(params.shift * 10)
        return frame(sum === 3 ? Math.min(8, params.Count + 5) : 1)
    })
    expect(result.best.params).toEqual({Count: 3, shift: 0})
    expect(result.best.loss).toBe(0)
})
