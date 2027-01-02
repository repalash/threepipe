/**
 * The Peaks game's sun (examples/peaks/kit/look.ts): its shadow map has the size of the level, and its shadow box moves
 * in whole texels. A map that kept its first size held only a corner of the shadows, drawn over the whole scene: the
 * shade jumped as the box moved with the truck.
 */
import {expect, test, vi} from 'vitest'
import {Vector3} from 'threepipe'

vi.mock('@threepipe/webgi-plugins', () => ({}))
const {Sun} = await import('../../examples/peaks/kit/look.js')
const make = () => {
    const sun = new Sun({scene: {addObject: () => undefined}} as any)
    // the map of the first frame, drawn before the stage has loaded
    let disposed = 0
    sun.light.shadow.map = {width: 512, dispose: () => { disposed++ }} as any
    sun.set({azimuth: -52, elevation: 41, intensity: 1, kelvin: 5000}, 2048)
    return {sun, disposed: () => disposed}
}

test('the sun drops the shadow map it has when the size changes', () => {
    const {sun, disposed} = make()
    expect(sun.light.shadow.mapSize.x).toBe(2048)
    expect(sun.light.shadow.map).toBeNull()
    expect(disposed()).toBe(1)
})

test('the shadow box moves in whole texels, and its direction stays', () => {
    const {sun} = make()
    const texel = sun.light.shadowFrustum / 2048, right = new Vector3(0, 1, 0).cross(sun.dir).normalize(), up = new Vector3().crossVectors(sun.dir, right)
    for (const x of [0, 0.013, 1.7, 151.33, 540.2]) {
        sun.follow(x, 3.21, -4)
        const p = sun.light.target.position
        for (const axis of [right, up]) expect(Math.abs(p.dot(axis) / texel - Math.round(p.dot(axis) / texel))).toBeLessThan(1e-6)
        expect(p.distanceTo(new Vector3(x, 3.21, -4))).toBeLessThan(texel)
        expect(sun.light.position.clone().sub(p).normalize().distanceTo(sun.dir)).toBeLessThan(1e-6)
    }
})
