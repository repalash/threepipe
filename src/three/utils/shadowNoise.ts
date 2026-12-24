import {ShaderChunk} from 'three'
import {shaderReplaceString} from '../../utils/shader-helpers'

/**
 * The turn (0 to 1) of the shadow noise in this frame, shared by the materials of all viewers: the renderer sets it before
 * it draws a frame. The golden ratio spreads the turns of any number of frames evenly. It is 0 in the first frame after a
 * change, so the shadows of a moving scene do not flicker.
 */
export const shadowNoiseTurn = {value: 0}

export function setShadowNoiseFrame(frameCount: number) {
    shadowNoiseTurn.value = frameCount * 0.6180339887498949 % 1
}

const noise = 'interleavedGradientNoise( gl_FragCoord.xy )'
const noiseFunction = 'float interleavedGradientNoise( vec2 position ) {'

/**
 * Turns the noise of the PCF shadows of a material in each frame, for its `onBeforeCompile`. three.js r182 samples a soft
 * shadow at 5 points, turned by a noise that is the same in every frame, so accumulated frames (ProgressivePlugin) kept its
 * dots on the shadow edges. Now they converge. A material that does not call this has the noise of three.js: the uniform is 0.
 */
export function turnShadowNoise(shader: {uniforms: Record<string, any>}) {
    if (!ShaderChunk.shadowmap_pars_fragment.includes('shadowNoiseTurn')) {
        ShaderChunk.shadowmap_pars_fragment = shaderReplaceString(
            shaderReplaceString(ShaderChunk.shadowmap_pars_fragment, noise, `( ${noise} + shadowNoiseTurn )`, {replaceAll: true}),
            noiseFunction, `uniform float shadowNoiseTurn;\n\t\t${noiseFunction}`)
    }
    shader.uniforms.shadowNoiseTurn = shadowNoiseTurn
}
