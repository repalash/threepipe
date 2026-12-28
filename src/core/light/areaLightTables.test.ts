import {beforeEach, describe, expect, test, vi} from 'vitest'

// the tables are state of the module (and of three.js), so each test starts with fresh ones
async function fresh() {
    vi.resetModules()
    const three = await import('three') // not reset with the other modules
    for (const k of ['LTC_FLOAT_1', 'LTC_FLOAT_2', 'LTC_HALF_1', 'LTC_HALF_2']) delete (three.UniformsLib as any)[k]
    const {RectAreaLight2} = await import('./RectAreaLight2')
    const {loadAreaLightTables} = await import('./areaLightTables')
    const {iObjectCommons} = await import('../object/iObjectCommons')
    return {three, lib: three.UniformsLib as any, RectAreaLight2, loadAreaLightTables, iObjectCommons}
}

describe('tables for the highlights of area lights', () => {
    let m: Awaited<ReturnType<typeof fresh>>
    beforeEach(async() => {
        m = await fresh()
    })

    test('nothing is loaded before the first area light', () => {
        expect(m.lib.LTC_FLOAT_1).toBeUndefined()
    })

    test('the first area light makes the textures at once, without a highlight, and fills the same ones later', async() => {
        const light = new m.RectAreaLight2(0xffffff, 1)
        const {LTC_FLOAT_1: a, LTC_FLOAT_2: b, LTC_HALF_1: c, LTC_HALF_2: d} = m.lib
        expect(Array.from(a.image.data.slice(4, 8))).toEqual([1, 0, 0, 1])
        expect(b.image.data.every((v: number) => v === 0)).toBe(true)
        const versions = [a, b, c, d].map(t => t.version)
        const setDirty = vi.spyOn(light, 'setDirty')
        await m.loadAreaLightTables()
        await Promise.resolve()
        expect([m.lib.LTC_FLOAT_1, m.lib.LTC_FLOAT_2, m.lib.LTC_HALF_1, m.lib.LTC_HALF_2]).toEqual([a, b, c, d])
        ;[a, b, c, d].forEach((t, i) => expect(t.version).toBeGreaterThan(versions[i]))
        expect(b.image.data.some((v: number) => v > 0.5)).toBe(true)
        // the half float ones are the same tables, each its own (three.js's init() mixes them up)
        for (const [full, half] of [[a, c], [b, d]]) {
            for (const i of [0, 5000, 9002, 16380]) expect(m.three.DataUtils.fromHalfFloat(half.image.data[i])).toBe(full.image.data[i])
        }
        expect(setDirty).toHaveBeenCalledTimes(1)
        expect(m.loadAreaLightTables()).toBeUndefined()
    })

    test('a plain three.js light loads them when it is upgraded, as when it is added to the scene', async() => {
        const light = new m.three.RectAreaLight(0xffffff, 1)
        expect(m.lib.LTC_FLOAT_1).toBeUndefined()
        m.iObjectCommons.upgradeObject3D.call(light as any)
        expect(m.lib.LTC_FLOAT_1).toBeDefined()
        await m.loadAreaLightTables()
        expect(m.lib.LTC_FLOAT_2.image.data.some((v: number) => v > 0.5)).toBe(true)
    })

    test('the tables are those of three.js, as half floats', async() => {
        const {RectAreaLightTexturesLib} = await import('three/examples/jsm/lights/RectAreaLightTexturesLib.js')
        const {areaLightTables} = await import('./areaLightTables.data')
        const {decodeAreaLightTable} = await import('./areaLightTables')
        RectAreaLightTexturesLib.init()
        areaLightTables.forEach((t, k) => {
            const data = (RectAreaLightTexturesLib as any)['LTC_FLOAT_' + (k + 1)].image.data as Float32Array
            expect(decodeAreaLightTable(t)).toEqual(Uint16Array.from(data, m.three.DataUtils.toHalfFloat))
        })
    })

    test('tables that are there already are kept', () => {
        const mine = {}
        m.lib.LTC_FLOAT_1 = mine
        new m.RectAreaLight2(0xffffff, 1)
        expect(m.lib.LTC_FLOAT_1).toBe(mine)
    })
})
