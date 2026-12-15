import {describe, expect, test} from 'vitest'
import {scaleValue, unscaleValue, valueScaleGLSL, valueScales} from '../../plugins/volume/src/scaling'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {VolumeData} from '../../plugins/volume/src/VolumeData'
import {opacityKernelGLSL, opacityParamsKey} from '../../plugins/volume/src/derived/opacityParams'

describe('value scales', () => {
    test('DS9 formulas, ends kept, and the inverse', () => {
        expect(scaleValue(0.5, 'linear')).toBe(0.5)
        expect(scaleValue(-0.5, 'linear')).toBe(-0.5) // linear does not clamp (iso values outside the range)
        expect(scaleValue(0.1, 'log')).toBeCloseTo(Math.log10(101) / 3, 10)
        expect(scaleValue(0.1, 'log', 10)).toBeCloseTo(Math.log10(2) / 1, 10)
        expect(scaleValue(0.25, 'sqrt')).toBe(0.5)
        expect(scaleValue(0.1, 'asinh')).toBeCloseTo(Math.asinh(1) / 3, 10)
        for (const s of valueScales) {
            expect(scaleValue(0, s)).toBeCloseTo(0, 10)
            if (s !== 'linear') expect(scaleValue(2, s)).toBeCloseTo(scaleValue(1, s), 10) // clamped above
            for (const t of [0, 0.01, 0.3, 0.9, 1]) expect(unscaleValue(scaleValue(t, s), s)).toBeCloseTo(t, 9)
        }
        // faint values get more of the transfer function
        expect(scaleValue(0.01, 'log')).toBeGreaterThan(0.3)
    })

    test('the material uses the scale in the shader, the iso value and the lighting fields', () => {
        const m = new VolumeMaterial()
        expect(m.fragmentShader).toContain('float volScale(float t)')
        expect(m.fragmentShader).not.toContain('#include <vol_value_scale>')
        // the kernels scale as the march does: the shared voxel model
        expect(opacityKernelGLSL).toContain('float volScale(float t)')
        expect(opacityKernelGLSL).toMatch(/volClassify\(volScale\(raw\),\s*uvw\)\.a/)
        expect(valueScaleGLSL).toContain('asinh(10.0 * x) / 3.0')
        const field = new VolumeData({data: new Float32Array([0, 1, 2, 3, 4, 5, 6, 10]), size: [2, 2, 2]})
        m.range.set(0, 10)
        m.isoValue = 1
        const iso = (m as any)._isoCoordinate(field)
        expect(iso).toBeCloseTo(0.1)
        const keyLinear = opacityParamsKey((m as any)._derived._opacityParams(field))
        m.valueScale = 'log'
        expect((m as any)._isoCoordinate(field)).toBeCloseTo(Math.log10(101) / 3)
        expect(opacityParamsKey((m as any)._derived._opacityParams(field))).not.toBe(keyLinear)
        const c = m.clone()
        expect(c.valueScale).toBe('log')
        expect(m.toJSON(undefined, true).valueScale).toBe('log')
        m.dispose()
        field.dispose()
    })

    test('an iso value outside the range keeps its own threshold with a nonlinear scale (review fixes #250)', () => {
        const m = new VolumeMaterial()
        const field = new VolumeData({data: new Float32Array([0, 50, 100, 150, 200, 0, 0, 0]), size: [2, 2, 2]})
        m.mode = 'iso'
        m.valueScale = 'sqrt'
        m.range.set(0, 100)
        m.isoValue = 150
        // the colour coordinate is clamped, the crossing is not
        expect((m as any)._isoCoordinate(field)).toBeCloseTo(1)
        expect((m as any)._isoRaw(field)).toBeCloseTo(1.5)
        expect((m as any)._derived._opacityParams(field).iso).toBeCloseTo(1.5)
        expect(m.fragmentShader).toMatch(/volRawValue\(volWarp\(next\)\)[\s\S]*uIsoRaw/)
        expect(opacityKernelGLSL).toMatch(/smoothstep\(uIso\s*-\s*0\.005,\s*uIso\s*\+\s*0\.005,\s*raw\)/)
        m.dispose()
    })
})
