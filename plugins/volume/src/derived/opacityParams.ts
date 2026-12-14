import type {DataTexture, Data3DTexture} from 'threepipe'
import samplingGLSL from '../shaders/sampling.glsl'

/**
 * How the lighting fields ({@link LightVolume}, {@link AmbientOcclusionVolume}) find the opacity of the volume:
 * as the material does, from the transfer function, or, for `iso`, as an opaque solid above the iso value.
 */
export interface VolumeOpacityParams {
    /**
     * The texture of the field.
     */
    source: Data3DTexture
    /**
     * The baked transfer function.
     */
    transferTexture: DataTexture
    /**
     * Texture value to transfer function coordinate: `t * valueMap[0] + valueMap[1]`.
     */
    valueMap: [number, number]
    /**
     * `transfer`: the opacity of the transfer function. `iso`: opaque above {@link iso}, as a surface seen from outside.
     */
    mode: 'transfer' | 'iso'
    /**
     * Iso value on the transfer function coordinate.
     */
    iso: number
    /**
     * Opacity multiplier, as {@link VolumeMaterial.density}.
     */
    density: number
    /**
     * Length of one texel of the source texture along x, y, z, in opacity unit distances
     * ({@link VolumeMaterial.opacityUnitDistance}): the transfer function opacity is for one unit.
     */
    unitScale: [number, number, number]
    /**
     * The reconstruction of the field, as the material samples it: the `VOL_CUBIC` and `VOL_FETCH_LINEAR` defines of
     * shaders/sampling.glsl. Default: none (the texture's own filtering).
     */
    samplingDefines?: Record<string, number>
    /**
     * The crop box in texture coordinates ({@link VolumeMaterial.cropMin}, {@link VolumeMaterial.cropMax}): the
     * volume outside it is not drawn, so it neither shadows nor occludes. Default: the whole field.
     */
    cropMin?: [number, number, number]
    cropMax?: [number, number, number]
}

export function opacityParamsKey(p: VolumeOpacityParams) {
    return [p.source.uuid, p.source.version, p.transferTexture.uuid, p.transferTexture.version, p.valueMap[0], p.valueMap[1], p.mode,
        p.mode === 'iso' ? p.iso : '', p.density, p.unitScale.join('x'), JSON.stringify(p.samplingDefines ?? {}),
        (p.cropMin ?? [0, 0, 0]).join('x'), (p.cropMax ?? [1, 1, 1]).join('x')].join(',')
}

/**
 * GLSL for the kernels: `volOpacity(uvw)`, the opacity at a texture coordinate (per opacity unit distance), and
 * `volTransmittance(alpha, units)`, what passes through a segment `units` opacity unit distances long with it.
 */
export const opacityKernelGLSL = `
${samplingGLSL}
uniform sampler3D uSource;
uniform sampler2D uTransfer;
uniform vec2 uValueMap;
uniform int uOpacityMode;   // 0 transfer function, 1 solid above the iso value
uniform float uIso;
uniform float uDensity;
uniform vec3 uCropMin;
uniform vec3 uCropMax;
float volOpacity(vec3 uvw) {
    if (any(lessThan(uvw, uCropMin)) || any(greaterThan(uvw, uCropMax))) return 0.0;
    float v = volReconstruct(uSource, uvw) * uValueMap.x + uValueMap.y;
    if (uOpacityMode == 1) return smoothstep(uIso - 0.005, uIso + 0.005, v);
    // at the texel positions the material uses (TransferFunction.bake)
    float w = float(textureSize(uTransfer, 0).x);
    return texture(uTransfer, vec2((clamp(v, 0.0, 1.0) * (w - 1.0) + 0.5) / w, 0.5)).a;
}
float volTransmittance(float alpha, float units) {
    return pow(max(1.0 - alpha, 0.0), uDensity * units);
}
`

export function opacityUniforms() {
    return {
        uSource: {value: null},
        uTransfer: {value: null},
        uValueMap: {value: [1, 0]},
        uOpacityMode: {value: 0},
        uIso: {value: 0.5},
        uDensity: {value: 1},
        uCropMin: {value: [0, 0, 0]},
        uCropMax: {value: [1, 1, 1]},
    }
}

export function setOpacityUniforms(uniforms: Record<string, {value: any}>, p: VolumeOpacityParams) {
    uniforms.uSource.value = p.source
    uniforms.uTransfer.value = p.transferTexture
    uniforms.uValueMap.value = p.valueMap
    uniforms.uOpacityMode.value = p.mode === 'iso' ? 1 : 0
    uniforms.uIso.value = p.iso
    uniforms.uDensity.value = p.density
    uniforms.uCropMin.value = p.cropMin ?? [0, 0, 0]
    uniforms.uCropMax.value = p.cropMax ?? [1, 1, 1]
}

/**
 * Sets the sampling defines of {@link VolumeOpacityParams.samplingDefines} on the kernels that read the opacity.
 */
export function setOpacityDefines(kernels: ({material: {defines: Record<string, any>, needsUpdate: boolean}} | undefined)[], p: VolumeOpacityParams) {
    const want = p.samplingDefines ?? {}
    for (const k of kernels) {
        if (!k) continue
        const d = k.material.defines
        let changed = false
        for (const name of ['VOL_CUBIC', 'VOL_FETCH_LINEAR']) {
            if (!!d[name] === !!want[name]) continue
            if (want[name]) d[name] = 1
            else delete d[name]
            changed = true
        }
        if (changed) k.material.needsUpdate = true
    }
}
