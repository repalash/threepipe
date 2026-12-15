import {describe, expect, test} from 'vitest'
import {Vector3} from 'three'
import {decodeLightDepth, encodeLightDepth, lightDepthOf} from '../../plugins/volume/src/derived/lightDepth'
import {LightVolume} from '../../plugins/volume/src/derived/LightVolume'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'

// the light volume is an 8-bit texture: what a stored value reads back as
const byte = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 255) / 255

describe('the light volume keeps dense media (C1)', () => {
    test('8 bits keep the light the softer scattering orders see in a dense medium', () => {
        for (const tau of [0.5, 1, 3, 5, 10, 20, 50]) {
            const read = decodeLightDepth(byte(encodeLightDepth(tau)))
            // the transmittance and the third octave of multiple scattering, exp(-tau) and exp(-tau / 8)
            expect(Math.abs(Math.exp(-read) - Math.exp(-tau))).toBeLessThan(0.005)
            expect(Math.abs(Math.exp(-read / 8) - Math.exp(-tau / 8))).toBeLessThan(0.002)
        }
        // a stored transmittance rounds a cloud core (tau 10) to no light at all; the octave should still be 0.29
        expect(byte(Math.exp(-10))).toBe(0)
        expect(Math.exp(-decodeLightDepth(byte(encodeLightDepth(10))) / 8)).toBeCloseTo(0.2865, 3)
        // no light stays no light, full light stays full
        expect(Math.exp(-decodeLightDepth(0))).toBe(0)
        expect(decodeLightDepth(encodeLightDepth(0))).toBe(0)
    })

    test('a filtered texel keeps a penumbra half lit, and a dense one its depth', () => {
        // halfway between a lit texel (tau 0) and a dark one (tau 20), as the texture filter blends them
        const lit = [byte(1), byte(encodeLightDepth(0))], dark = [byte(Math.exp(-20)), byte(encodeLightDepth(20))]
        const mid = [(lit[0] + dark[0]) / 2, (lit[1] + dark[1]) / 2]
        // half the light gets through, as before the optical depth was stored
        expect(Math.exp(-lightDepthOf(mid[0], mid[1]))).toBeCloseTo(0.5, 2)
        // blending only the optical depth would give a fifth of it: shadows would creep into the lit side
        expect(Math.exp(-decodeLightDepth(mid[1]))).toBeLessThan(0.15)
        // dense texels: the transmittance is 0 in 8 bits, the optical depth is kept
        const a = [byte(Math.exp(-10)), byte(encodeLightDepth(10))], b = [byte(Math.exp(-12)), byte(encodeLightDepth(12))]
        expect(Math.exp(-lightDepthOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) / 8)).toBeCloseTo(Math.exp(-11 / 8), 2)
    })

    test('the sweep adds optical depth and the march reads it back as transmittance', () => {
        const lv = new LightVolume()
        lv.setParams({
            classify: {}, defines: {}, key: 'k', mode: 'transfer', iso: 0.5, density: 1, unitScale: [1, 1, 1],
            lightDirection: new Vector3(0, 1, 0), sourceSize: [8, 8, 8], scale: 1,
        })
        ;(lv as any)._createPasses({extensions: {has: () => true}} as any)
        const step = (lv as any)._step.material.fragmentShader as string
        expect(step).toMatch(/exp\(\s*-\s*\(\s*prev\s*\+\s*tau\s*\)\s*\)\s*,\s*volEncodeLightDepth\(\s*prev\s*\+\s*tau\s*\)/)
        expect(step).toMatch(/volLightDepth\(\s*texture\(\s*uPrev/)
        expect(step).toMatch(/volOpticalDepth\(/)
        const m = new VolumeMaterial()
        expect(m.fragmentShader).toMatch(/exp\(\s*-\s*volLightDepth\(\s*texture\(\s*uLightMap[^;]*\)\.rg\s*\)/)
        lv.dispose()
        m.dispose()
    })
})
