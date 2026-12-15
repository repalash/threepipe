import {describe, expect, test} from 'vitest'
import {Vector3} from 'three'
import {decodeLightDepth, encodeLightDepth} from '../../plugins/volume/src/derived/lightDepth'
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

    test('the sweep adds optical depth and the march reads it back as transmittance', () => {
        const lv = new LightVolume()
        lv.setParams({
            classify: {}, defines: {}, key: 'k', mode: 'transfer', iso: 0.5, density: 1, unitScale: [1, 1, 1],
            lightDirection: new Vector3(0, 1, 0), sourceSize: [8, 8, 8], scale: 1,
        })
        ;(lv as any)._createPasses({extensions: {has: () => true}} as any)
        const step = (lv as any)._step.material.fragmentShader as string
        expect(step).toMatch(/volEncodeLightDepth\(\s*prev\s*\+\s*tau\s*\)/)
        expect(step).toMatch(/volOpticalDepth\(/)
        const m = new VolumeMaterial()
        expect(m.fragmentShader).toMatch(/exp\(\s*-\s*volDecodeLightDepth\(\s*texture\(\s*uLightMap/)
        lv.dispose()
        m.dispose()
    })
})
