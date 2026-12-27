/**
 * Gablecrown's camera and the wheel (view/camera.ts): a trackpad's two-finger scroll (fractions of a pixel, a sideways
 * part) pans with the fingers, a pinch (ctrlKey) zooms, a mouse wheel (lines, or whole notches of ≥ 50 px) zooms; a
 * small whole step goes by the device last told apart for sure; Settings' Scroll wheel overrides it.
 */
import {describe, expect, test, vi} from 'vitest'
vi.mock('../../../examples/grammar-rts/view/camera.js', () => import('../../../examples/grammar-rts/view/camera.ts'))
import {RtsCamera} from '../../../examples/grammar-rts/view/camera.js'

const make = () => {
    const canvas = {addEventListener: () => undefined, getBoundingClientRect: () => ({left: 0, top: 0, right: 800, bottom: 600})} as unknown as HTMLCanvasElement
    const cam = new RtsCamera({position: {set: () => undefined}, target: {set: () => undefined}, setDirty: () => undefined} as any, canvas, 256, 128, 128)
    cam.wheelDevice = null
    return cam
}
const ev = (deltaY: number, o: Partial<{deltaX: number, deltaMode: number, ctrlKey: boolean}> = {}) => ({deltaY, deltaX: o.deltaX ?? 0, deltaMode: o.deltaMode ?? 0, ctrlKey: !!o.ctrlKey})

describe('the wheel', () => {
    test('a trackpad scroll pans, the ground following the fingers; the zoom stays', () => {
        const c = make(), d0 = c.goal.distance, x0 = c.goal.x, z0 = c.goal.z
        c.wheel(ev(12.5, {deltaX: -7.25}))
        expect(c.goal.distance).toBe(d0)
        expect(Math.hypot(c.goal.x - x0, c.goal.z - z0)).toBeGreaterThan(0.5)
        expect(c.wheelDevice).toBe('trackpad')
        // a small whole step after it: still the trackpad
        const x1 = c.goal.x, z1 = c.goal.z
        c.wheel(ev(4))
        expect(c.goal.distance).toBe(d0)
        expect(Math.hypot(c.goal.x - x1, c.goal.z - z1)).toBeGreaterThan(0)
    })
    test('a pinch zooms (in for a negative delta), whatever the device', () => {
        const c = make(), d0 = c.goal.distance
        c.wheel(ev(-8.3, {ctrlKey: true}))
        expect(c.goal.distance).toBeLessThan(d0)
        c.wheel(ev(20, {ctrlKey: true}))
        expect(c.goal.distance).toBeGreaterThan(d0 * 0.9)
    })
    test('a mouse wheel zooms: lines, or whole notches', () => {
        const c = make(), d0 = c.goal.distance, x0 = c.goal.x
        c.wheel(ev(3, {deltaMode: 1}))
        expect(c.goal.distance).toBeGreaterThan(d0)
        expect(c.wheelDevice).toBe('mouse')
        const d1 = c.goal.distance
        c.wheel(ev(-100))
        expect(c.goal.distance).toBeLessThan(d1)
        expect(c.goal.x).toBe(x0)
        // a small whole step now: the mouse (last known for sure)
        const d2 = c.goal.distance
        c.wheel(ev(4))
        expect(c.goal.distance).not.toBe(d2)
    })
    test('Settings\' Scroll wheel: always zoom, always pan', () => {
        const c = make(), d0 = c.goal.distance
        c.wheelMode = 'zoom'
        c.wheel(ev(12.5, {deltaX: 3}))
        expect(c.goal.distance).toBeGreaterThan(d0)
        c.wheelMode = 'pan'
        const d1 = c.goal.distance, x1 = c.goal.x, z1 = c.goal.z
        c.wheel(ev(100))
        expect(c.goal.distance).toBe(d1)
        expect(Math.hypot(c.goal.x - x1, c.goal.z - z1)).toBeGreaterThan(1)
    })
})
