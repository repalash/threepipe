/**
 * Unit test for getTexelDecoding and ExtendedShaderMaterial's texture decodes: an sRGB video texture is decoded in the
 * shader (three.js uploads videos linear), an 8-bit sRGB image is not (the GPU decodes SRGB8_ALPHA8).
 */
import {describe, expect, it} from 'vitest'
import {LinearSRGBColorSpace, SRGBColorSpace, Texture, Vector2} from 'three'
import {getTexelDecoding} from '../../src/three/utils/encoding'
import {ExtendedShaderMaterial} from '../../src/core/material/ExtendedShaderMaterial'

describe('getTexelDecoding', () => {
    it('decodes nothing for linear and for sRGB images', () => {
        expect(getTexelDecoding('tDiffuse', LinearSRGBColorSpace)).toBe('#define tDiffuseTexelToLinear( value )  ( value )\n')
        expect(getTexelDecoding('tDiffuse', SRGBColorSpace)).toBe('#define tDiffuseTexelToLinear( value )  ( value )\n')
    })

    it('decodes sRGB video textures with three.js\'s DECODE_VIDEO_TEXTURE formula, as a function', () => {
        const code = getTexelDecoding('tDiffuse', SRGBColorSpace, true)
        expect(code).toContain('vec4 tDiffuseTexelToLinear( vec4 value )')
        expect(code).toContain('pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) )')
        expect(getTexelDecoding('tDiffuse', LinearSRGBColorSpace, true)).toBe('#define tDiffuseTexelToLinear( value )  ( value )\n')
    })
})

describe('ExtendedShaderMaterial texture decodes', () => {
    const compile = (texture: Texture) => {
        const material = new ExtendedShaderMaterial({
            uniforms: {tDiffuse: {value: texture}, tDiffuseSize: {value: new Vector2()}},
            vertexShader: 'void main() { gl_Position = vec4(0.0); }',
            fragmentShader: 'void main() { gl_FragColor = tDiffuseTexelToLinear(texture2D(tDiffuse, vec2(0.5))); }',
        }, ['tDiffuse'])
        const version = material.version
        material.onBeforeRender({getRenderTarget: () => null, getSize: (v: Vector2) => v.set(4, 4)} as any, null as any, null as any, null as any, null as any, null as any)
        const shader = {fragmentShader: material.fragmentShader, vertexShader: material.vertexShader, uniforms: material.uniforms} as any
        material.onBeforeCompile(shader, null as any)
        return {fragment: shader.fragmentShader as string, key: material.customProgramCacheKey(), recompiles: material.version !== version}
    }

    it('decodes an sRGB video texture in the shader, and compiles again for it', () => {
        const video = new Texture({width: 4, height: 4} as any)
        video.colorSpace = SRGBColorSpace
        ;(video as any).isVideoTexture = true
        const image = new Texture({width: 4, height: 4} as any)
        image.colorSpace = SRGBColorSpace

        const v = compile(video), i = compile(image)
        expect(v.fragment).toContain('vec4 tDiffuseTexelToLinear( vec4 value )')
        expect(i.fragment).toContain('#define tDiffuseTexelToLinear( value )  ( value )')
        expect(v.recompiles).toBe(true)
        expect(v.key).not.toBe(i.key)
    })
})
