/**
 * The bake's light of AdvancedGroundPlugin stands in the middle of the scene and turns, so its shadow camera must see
 * what is around it at any size: with a near plane in front of the light, small models left no baked shadow.
 */
import {beforeAll, describe, expect, it} from 'vitest'

let RandomizedDirectionalLight: any, tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('../../src/index') as any
    RandomizedDirectionalLight = (await import('../../plugins/webgi-plugins/src/utils/RandomizedDirectionalLight')).RandomizedDirectionalLight
}, 60_000)

describe('RandomizedDirectionalLight shadow camera', () => {
    it.each([0.2, 1, 4, 100])('sees both sides of the light with a frustum of %d', size => {
        const light = new RandomizedDirectionalLight(0xffffff, 1, {near: 1.5, far: 20, frustumSize: size}, {
            direction: new tp.Vector3(0.2, 1, 0.2).normalize(), normalDirection: new tp.Vector3(0, 1, 0), spread: 0.9, focus: 1,
        })
        for (let i = 0; i < 20; i++) {
            light.randomizePosition(i)
            const {near, far} = light.shadow.camera
            expect(near).toBeCloseTo(-0.75 * size)
            expect(far).toBeCloseTo(10 * size)
        }
    })
})
