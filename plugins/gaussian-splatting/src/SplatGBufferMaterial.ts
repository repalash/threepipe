import {GBufferMaterial, NoBlending, ShaderMaterial, shaderReplaceString, WebGLProgramParametersWithUniforms, WebGLRenderer} from 'threepipe'
import type {SparkRenderer} from '@sparkjsdev/spark'

/**
 * The `GBufferMaterial` that `GBufferPlugin` draws a Spark `SparkRenderer` with (its `customGBufferMaterial`), as it
 * draws fat lines with theirs: the vertex stage is Spark's own (`splatVertex`, the same splats, sizes and order as the
 * colour pass, from the same uniforms object, which Spark fills in its `onBeforeRender` before every draw), and the
 * fragment is the GBuffer material's, after the Gaussian alpha of Spark's fragment shader. Pixels where the alpha of a
 * splat is under {@link alphaThreshold} are not written.
 *
 * The plugin uses it to write the GBuffer flags of the splats (`userData.renderToFlags` on Spark's material, no depth and
 * no normal), so that `TonemapPlugin` can leave them out of tone mapping. The normal it writes is the view direction.
 *
 * Spark's shaders and uniform names are those of the Spark version the plugin is built with (an exact version).
 */
export class SplatGBufferMaterial extends GBufferMaterial {
    readonly isSplatGBufferMaterial = true

    /**
     * Pixels of a splat with a lower alpha (after its Gaussian falloff) are not written: the edges of the splats, which
     * the colour pass blends with what is behind.
     */
    get alphaThreshold(): number {
        return this.uniforms.splatAlphaThreshold.value
    }
    set alphaThreshold(v: number) {
        this.uniforms.splatAlphaThreshold.value = v
    }

    /**
     * @param spark - the Spark renderer whose splats it draws: its material gives the vertex shader and the uniforms
     * @param alphaThreshold - see {@link alphaThreshold}
     */
    /**
     * Spark's own material, kept from the constructor: while the GBuffer pass draws the renderer with this material
     * (`forcedOverrideMaterial`), the `material` of the upgraded renderer is this one.
     */
    readonly sparkMaterial: ShaderMaterial

    constructor(readonly spark: SparkRenderer, alphaThreshold = 0.5) {
        super(true, {blending: NoBlending, transparent: false})
        this.sparkMaterial = spark.material as ShaderMaterial
        this.uniforms.splatAlphaThreshold = {value: alphaThreshold}
        this.defines.SPARK_SPLATS = '1'
        this.name = 'SplatGBufferMaterial'
    }

    customProgramCacheKey(): string {
        return super.customProgramCacheKey() + ';sparkSplats'
    }

    onBeforeCompile(shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) {
        const sparkMaterial = this.sparkMaterial
        // the same uniform objects: Spark sets their values on the renderer before each draw
        for (const [k, u] of Object.entries(sparkMaterial.uniforms)) shader.uniforms[k] = u
        shader.uniforms.splatAlphaThreshold = this.uniforms.splatAlphaThreshold
        shader.vertexShader = splatVertexShader(sparkMaterial.vertexShader)
        shader.fragmentShader = splatFragmentShader(shader.fragmentShader)
        // the GBuffer material's own steps (material extensions, removing the #glMarker lines)
        super.onBeforeCompile(shader, renderer)
    }
}

/**
 * Spark's vertex shader, with the outputs that the GBuffer fragment reads: the view-space position (`vViewPosition`,
 * the splat's center, for the depth) and a normal facing the camera, and the clip position for clipping planes.
 */
export function splatVertexShader(sparkVertexShader: string) {
    let s = shaderReplaceString(sparkVertexShader, 'void main() {', '\n' + [
        'out vec3 vNormal;',
        'out vec3 vViewPosition;',
        '#include <clipping_planes_pars_vertex>',
        '',
    ].join('\n'), {prepend: true})
    s = shaderReplaceString(s, 'void main() {', '\n' + [
        '    vNormal = vec3(0.0, 0.0, 1.0);',
        '    vViewPosition = vec3(0.0, 0.0, 1.0);',
        '    #if NUM_CLIPPING_PLANES > 0',
        '    vClipPosition = vec3(0.0, 0.0, 1.0);',
        '    #endif',
        '',
    ].join('\n'), {append: true})
    // the center of the splat in view space, once Spark has computed it
    const viewCenter = /vec3 viewCenter = [^;]+;/.exec(s)?.[0]
    if (!viewCenter) throw new Error('SplatGBufferMaterial: viewCenter not found in Spark\'s vertex shader')
    s = shaderReplaceString(s, viewCenter, '\n' + [
        '    vViewPosition = -viewCenter;',
        '    #if NUM_CLIPPING_PLANES > 0',
        '    vClipPosition = -viewCenter;',
        '    #endif',
        '',
    ].join('\n'), {append: true})
    return s
}

/**
 * The GBuffer fragment shader, which first computes the alpha of the splat as Spark's fragment shader does (the
 * Gaussian falloff of `splatFragment`) and leaves out the pixels under the threshold.
 */
export function splatFragmentShader(gBufferFragmentShader: string) {
    let s = shaderReplaceString(gBufferFragmentShader, 'void main()', '\n' + [
        'in vec4 vRgba;',
        'in vec2 vSplatUv;',
        'flat in float adjustedStdDev;',
        'uniform float minAlpha;',
        'uniform float falloff;',
        'uniform float splatAlphaThreshold;',
        '',
    ].join('\n'), {prepend: true})
    s = shaderReplaceString(s, '#glMarker mainStart', '\n' + [
        // as Spark's splatFragment.glsl
        '    float splatZ2 = dot(vSplatUv, vSplatUv);',
        '    if (splatZ2 > adjustedStdDev * adjustedStdDev) discard;',
        '    float splatAlpha = vRgba.a;',
        '    if (splatAlpha <= 1.0) {',
        '        splatAlpha = mix(splatAlpha, splatAlpha * exp(-0.5 * splatZ2), falloff);',
        '    } else {',
        '        float splatA = exp((splatAlpha * splatAlpha - 1.0) / 2.718281828459045);',
        '        splatAlpha = mix(1.0, 1.0 - pow(1.0 - exp(-0.5 * splatZ2), splatA), falloff);',
        '    }',
        '    if (splatAlpha < max(minAlpha, splatAlphaThreshold)) discard;',
        '',
    ].join('\n'), {append: true})
    return s
}
