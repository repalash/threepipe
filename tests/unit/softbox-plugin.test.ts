import {describe, expect, it} from 'vitest'
import {RenderManager} from '../../src'
import {SoftboxPlugin} from '../../plugins/webgi-plugins/src/plugins/lighting/SoftboxPlugin'

const compile = (plugin: SoftboxPlugin, extra = '') => {
    const shader = {fragmentShader: `${extra}\n#include <lights_physical_pars_fragment>\nvoid main() {}`, vertexShader: ''}
    plugin.materialExtension.shaderExtender!(shader as any, {userData: {}} as any, {} as any)
    return shader.fragmentShader
}

describe('SoftboxPlugin', () => {
    it('changes the highlights of a lamp, not its diffuse light', () => {
        const before = RenderManager.ShaderChunk.lights_physical_pars_fragment, after = compile(new SoftboxPlugin())
        expect(before).toContain('fresnel * LTC_Evaluate( normal')
        expect(after).toContain('fresnel * softboxEvaluate( normal')
        expect(after).toContain('LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords )')
        // the function itself stays, once
        expect(after.match(/vec3 LTC_Evaluate\(/g)).toHaveLength(1)
        expect(after.indexOf('vec3 softboxEvaluate(')).toBeLessThan(after.indexOf('fresnel * softboxEvaluate('))
    })
    it('works on the highlights that other extensions add', () => {
        expect(compile(new SoftboxPlugin(), 'vec3 own() { return LTC_Evaluate(normal, viewDir, position, mInv, rectCoords); }')).toContain('return softboxEvaluate(normal, viewDir, position, mInv, rectCoords)')
    })
    it('does nothing when it is off', () => {
        const plugin = new SoftboxPlugin()
        plugin.enabled = false
        expect(compile(plugin)).not.toContain('softbox')
        expect(plugin.materialExtension.computeCacheKey!({} as any)).toBe('0')
    })
})
