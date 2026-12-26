import {describe, expect, test} from 'vitest'
import {iMaterialCommons, PhysicalMaterial, RenderManager} from 'threepipe'
import {setShadowNoiseFrame, shadowNoiseTurn, turnShadowNoise} from '../../src/three/utils/shadowNoise'

// the noise of the PCF shadows (three.js r182) turns in each accumulated frame, so its dots converge

const count = (s: string, part: string) => s.split(part).length - 1

describe('shadow noise', () => {
    test('a material gets the shared uniform, and the shadow shader uses it for every light type', () => {
        const chunk = () => RenderManager.ShaderChunk.shadowmap_pars_fragment
        for (let i = 0; i < 2; i++) { // the second time does not change the chunk again
            const shader: any = {uniforms: {}, defines: {}, vertexShader: '', fragmentShader: ''}
            iMaterialCommons.onBeforeCompile.call(new PhysicalMaterial(), shader, {} as any)
            expect(shader.uniforms.shadowNoiseTurn).toBeDefined()
            expect(count(chunk(), 'uniform float shadowNoiseTurn;')).toBe(1)
            expect(count(chunk(), '( interleavedGradientNoise( gl_FragCoord.xy ) + shadowNoiseTurn ) * PI2')).toBe(2) // directional and spot, point
            expect(count(chunk(), 'interleavedGradientNoise( gl_FragCoord.xy )')).toBe(2)
        }
        const a = {uniforms: {} as any}, b = {uniforms: {} as any}
        turnShadowNoise(a)
        turnShadowNoise(b)
        expect(a.uniforms.shadowNoiseTurn).toBe(b.uniforms.shadowNoiseTurn)
        expect(a.uniforms.shadowNoiseTurn).toBe(shadowNoiseTurn)
    })

    test('the first frame has the noise of three.js, the next ones spread evenly over a turn', () => {
        setShadowNoiseFrame(0)
        expect(shadowNoiseTurn.value).toBe(0)
        const turns = Array.from({length: 32}, (_, i) => {
            setShadowNoiseFrame(i)
            return shadowNoiseTurn.value
        }).sort((x, y) => x - y)
        const gaps = turns.map((t, i) => (turns[i + 1] ?? 1) - t)
        expect(Math.max(...gaps)).toBeLessThan(2.5 / 32)
        setShadowNoiseFrame(0)
    })
})
