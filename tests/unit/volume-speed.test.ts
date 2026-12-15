import {describe, expect, test} from 'vitest'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {applyCloudMaterial} from '../../plugins/volume/src/clouds/generateCloud'
import {cloudDetailGLSL} from '../../plugins/volume/src/clouds/CloudDetailExtension'

// whitespace out: the build minifies the shaders
const flat = (s: string) => s.replace(/\s+/g, '')

describe('VolumeMaterial.stepGrowth', () => {
    test('its define is on only in composite mode with a growth above 0', () => {
        const m = new VolumeMaterial()
        expect(m.defines.VOL_STEP_GROWTH).toBeUndefined()
        m.stepGrowth = 0.04
        expect(m.defines.VOL_STEP_GROWTH).toBe(1)
        m.mode = 'mip'
        expect(m.defines.VOL_STEP_GROWTH).toBeUndefined()
        m.mode = 'composite'
        expect(m.defines.VOL_STEP_GROWTH).toBe(1)
        m.stepGrowth = 0
        expect(m.defines.VOL_STEP_GROWTH).toBeUndefined()
    })

    test('copy and serialization keep it; clouds take Cloud Lab\'s 0.04 per km', () => {
        const a = new VolumeMaterial()
        a.stepGrowth = 0.02
        expect(new VolumeMaterial().copy(a).stepGrowth).toBe(0.02)
        expect(new VolumeMaterial().fromJSON(a.toJSON(undefined, true), undefined, true)!.stepGrowth).toBe(0.02)
        expect(applyCloudMaterial(new VolumeMaterial(), 'cumulus').stepGrowth).toBe(0.04)
    })

    // the lattice of volume.frag.glsl in JavaScript: k(n) in base steps, and the first n at or past a skip's exit
    function lattice(g: number, dt: number, viewPerT: number, tEnter: number, offset: number) {
        const b = Math.max(g * dt * viewPerT, 1e-7), C = dt / b, T0 = tEnter + offset * dt + C, L = Math.log(1 + b)
        const k = (n: number) => (T0 * Math.exp(n * L) - C - tEnter) / dt - offset
        const nAt = (kExit: number) => Math.ceil(Math.log((tEnter + (offset + kExit) * dt + C) / T0) / L - 1e-4)
        return {k, nAt}
    }

    test('the steps are Cloud Lab\'s, dt (1 + g d) with d the distance from the camera', () => {
        // a cloud 8 km away, 45 m steps, 4% per km; t in km from the camera
        const g = 0.04, dt = 0.045, tEnter = 8, offset = 0.37
        const {k} = lattice(g, dt, 1, tEnter, offset)
        let t = tEnter + offset * dt
        for (let n = 0; n < 400; n++) {
            expect(tEnter + (offset + k(n)) * dt).toBeCloseTo(t, 6)
            t += dt * (1 + g * t)
        }
        // past 20 km a step is 1.8 times the base one
        const n20 = Array.from({length: 2000}, (_, i) => i).find(i => tEnter + (offset + k(i)) * dt > 20)!
        expect((k(n20 + 1) - k(n20))).toBeCloseTo(1 + g * (tEnter + (offset + k(n20)) * dt), 2)
    })

    test('a skip lands on the first sample at or past the exit, as the march without skipping reads it', () => {
        const {k, nAt} = lattice(0.04, 0.045, 1.3, 3.2, 0.81)
        for (const kExit of [0.5, 3, 17.25, 40, 123.9, 300]) {
            const n = nAt(kExit)
            // the 1e-4 margin may land one sample early (an empty sample, read for nothing), never one late
            expect(k(n)).toBeGreaterThanOrEqual(kExit - 1e-3)
            expect(k(n - 1)).toBeLessThan(kExit)
            if (k(n) < kExit) expect(k(n + 1)).toBeGreaterThanOrEqual(kExit)
        }
    })

    test('the march keeps a fixed step without it and corrects the opacity for each grown step', () => {
        const s = flat(new VolumeMaterial().fragmentShader)
        expect(s).toContain('#ifVOLUME_MODE==0&&defined(VOL_STEP_GROWTH)')
        expect(s).toContain('pow(max(1.0-s.a,0.0),opacityExp*(VOL_GROW_K(n+1.0)-k))')
        expect(s).toContain('if(kExit>k){k=ceil(kExit);continue;}')
    })
})

describe('Cloud Lab\'s taps toward the sun', () => {
    test('the cloud light reads the first tap with the coarse detail and the second from the stored field', () => {
        const s = flat(new VolumeMaterial().fragmentShader)
        expect(s).toContain('floatvolSampleDetail=1.0;')
        expect(s).toContain('volSampleDetail=0.5;floatnear=volSigma(uvw+st*0.3)*0.67;volSampleDetail=0.0;near=(near+volSigma(uvw+st*1.11)*1.11)*uCloudSunUnits;volSampleDetail=1.0;')
    })

    test('the cloud detail follows the level: stored field, coarse erosion near the surface, all of it', () => {
        const s = flat(cloudDetailGLSL)
        expect(s).toContain('if(volSampleDetail<=0.0)returnv;')
        expect(s).toContain('if(volSampleDetail<1.0)returnuCloudFine>0.5&&abs(d)<0.28?cloudBoundary(cloudKm(uvw),d,false)+0.5:v;')
    })
})
