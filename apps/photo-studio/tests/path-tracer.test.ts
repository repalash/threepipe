// @ts-expect-error it is not in the library's types
import {PhysicalPathTracingMaterial} from 'three-gpu-pathtracer'
import {expect, test} from 'vitest'
import {patchMaterial} from '../src/path-tracer.js'

// Each patch throws when the line it replaces is gone: this fails with an update of the library, and not in someone's render.
test('the path tracer has the lines the studio replaces in its shader', () => {
    const material = new PhysicalPathTracingMaterial()
    patchMaterial(material)
    expect(material.fragmentShader).toContain('beamMask')
    expect(material.uniforms.pupil.value).toHaveLength(8)
})
