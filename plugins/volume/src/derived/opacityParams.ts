import {type DataTexture, type Data3DTexture, type IUniform, Vector4} from 'threepipe'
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
     * shaders/sampling.glsl, with the texture filtered as the material sets it. Default: none (the texture's own
     * filtering).
     */
    samplingDefines?: Record<string, number>
    /**
     * The `volSample` and `volClassify` of material extensions that replace them (`VOL_CUSTOM_SAMPLE`,
     * `VOL_CUSTOM_CLASSIFY`), so the kernels read the opacity the march draws. Default: none.
     */
    hooks?: VolumeKernelHooks
    /**
     * The filter of the source texture when the kernels read it (the material sets it before they run): a change of
     * the material's interpolation builds the fields again. Default `linear`.
     */
    filter?: 'linear' | 'nearest'
    /**
     * The crop box in texture coordinates ({@link VolumeMaterial.cropMin}, {@link VolumeMaterial.cropMax}): the
     * volume outside it is not drawn, so it neither shadows nor occludes. Default: the whole field.
     */
    cropMin?: [number, number, number]
    cropMax?: [number, number, number]
    /**
     * The clip planes in texture coordinates (`nx, ny, nz, constant` each, a point is cut where `n . p + constant < 0`,
     * as three.js): the first `unionCount` cut on their own (the renderer's global planes, and the material's without
     * `clipIntersection`), the others only all together (the material's with `clipIntersection`). Default: none.
     */
    clip?: {planes: number[], intersection: boolean, unionCount?: number}
}

export function opacityParamsKey(p: VolumeOpacityParams) {
    // (the source by its uuid: VolumeData makes a new texture when its data changes, and its version also counts filter
    // changes, made by the materials sharing it)
    return [p.source.uuid, p.transferTexture.uuid, p.transferTexture.version, p.valueMap[0], p.valueMap[1], p.mode,
        p.mode === 'iso' ? p.iso : '', p.density, p.unitScale.join('x'), JSON.stringify(p.samplingDefines ?? {}), p.filter ?? 'linear',
        (p.cropMin ?? [0, 0, 0]).join('x'), (p.cropMax ?? [1, 1, 1]).join('x'),
        p.hooks?.key ?? '',
        p.clip ? (p.clip.intersection ? 'and:' : 'or:') + (p.clip.unionCount ?? '') + ':' + p.clip.planes.map(v => v.toFixed(5)).join(' ') : ''].join(',')
}

/**
 * GLSL for the kernels: `volOpacity(uvw)`, the opacity at a texture coordinate (per opacity unit distance), and
 * `volTransmittance(alpha, units)`, what passes through a segment `units` opacity unit distances long with it.
 */
const KERNEL_HOOKS_MARKER = '// VOL_KERNEL_HOOKS'

/**
 * The `volSample` and `volClassify` replacements of material extensions, for the lighting kernels
 * ({@link VolumeOpacityParams.hooks}): GLSL with the same functions as in the march (`volumeMap` and `transferMap`
 * stand for the kernel's textures), the uniforms it reads, the `VOL_CUSTOM_*` defines, and a key that changes with the
 * code and the uniform values, so the lighting fields are built again.
 */
export interface VolumeKernelHooks {
    snippet: string
    uniforms: Record<string, IUniform>
    defines: Record<string, number>
    key: string
}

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
#ifdef VOL_CLIP_PLANES
uniform vec4 uClipPlanes[VOL_CLIP_PLANES];
uniform int uClipUnion;      // the first uClipUnion planes cut on their own, the others only all together
// cut by the clip planes of the material, as three.js: by any of them, or with clipIntersection by all
bool volClipped(vec3 uvw) {
    bool cutByAll = true;
    for (int i = 0; i < VOL_CLIP_PLANES; i++) {
        bool c = dot(uClipPlanes[i].xyz, uvw) + uClipPlanes[i].w < 0.0;
        if (i < uClipUnion) { if (c) return true; }
        else cutByAll = cutByAll && c;
    }
    return uClipUnion < VOL_CLIP_PLANES && cutByAll;
}
#endif
// the hooks of material extensions (VolumeKernelHooks): their code is written for the march, so the names of its
// textures stand for the kernel's
#define volumeMap uSource
#define transferMap uTransfer
#ifndef VOL_TF_WIDTH
#define VOL_TF_WIDTH float(textureSize(uTransfer, 0).x)
#endif
${KERNEL_HOOKS_MARKER}
float volOpacity(vec3 uvw) {
    if (any(lessThan(uvw, uCropMin)) || any(greaterThan(uvw, uCropMax))) return 0.0;
    #ifdef VOL_CLIP_PLANES
    if (volClipped(uvw)) return 0.0;
    #endif
    #ifdef VOL_CUSTOM_SAMPLE
    float v = volSample(uvw) * uValueMap.x + uValueMap.y;
    #else
    float v = volReconstruct(uSource, uvw) * uValueMap.x + uValueMap.y;
    #endif
    if (uOpacityMode == 1) return smoothstep(uIso - 0.005, uIso + 0.005, v);
    #ifdef VOL_CUSTOM_CLASSIFY
    return volClassify(v, uvw).a;
    #else
    // at the texel positions the material uses (TransferFunction.bake)
    float w = VOL_TF_WIDTH;
    return texture(uTransfer, vec2((clamp(v, 0.0, 1.0) * (w - 1.0) + 0.5) / w, 0.5)).a;
    #endif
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
        uClipPlanes: {value: [] as Vector4[]},
        uClipUnion: {value: 0},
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
    const planes = p.clip?.planes ?? []
    uniforms.uClipPlanes.value = Array.from({length: planes.length / 4}, (_, i) => new Vector4(planes[i * 4], planes[i * 4 + 1], planes[i * 4 + 2], planes[i * 4 + 3]))
    uniforms.uClipUnion.value = p.clip ? p.clip.unionCount ?? (p.clip.intersection ? 0 : planes.length / 4) : 0
}

/**
 * Texture reads of one {@link VolumeOpacityParams} opacity lookup, for the build budget of the kernels.
 */
export function opacityReadCost(p: VolumeOpacityParams) {
    const d = p.samplingDefines ?? {}
    return d.VOL_CUBIC ? d.VOL_FETCH_LINEAR ? 64 : 8 : d.VOL_FETCH_LINEAR ? 8 : 1
}

/**
 * Sets the sampling defines of {@link VolumeOpacityParams.samplingDefines} on the kernels that read the opacity.
 */
interface OpacityKernel {material: {defines: Record<string, any>, needsUpdate: boolean, fragmentShader: string, uniforms: Record<string, IUniform>}}
// the fragment shader of each kernel before the hooks were put in
const _baseFragments = new WeakMap<object, string>()

/**
 * Sets the sampling defines of {@link VolumeOpacityParams.samplingDefines}, the clip planes and the hooks
 * ({@link VolumeOpacityParams.hooks}: their code, defines and uniforms) on the kernels that read the opacity.
 */
export function setOpacityDefines(kernels: (OpacityKernel | undefined)[], p: VolumeOpacityParams) {
    const want: Record<string, number> = {...p.samplingDefines, ...p.hooks?.defines}
    if (p.clip?.planes.length) want.VOL_CLIP_PLANES = p.clip.planes.length / 4
    for (const k of kernels) {
        if (!k) continue
        const m = k.material
        const d = m.defines
        let changed = false
        for (const name of ['VOL_CUBIC', 'VOL_FETCH_LINEAR', 'VOL_CLIP_PLANES', 'VOL_CUSTOM_SAMPLE', 'VOL_CUSTOM_CLASSIFY']) {
            if ((d[name] ?? 0) === (want[name] ?? 0)) continue
            if (want[name]) d[name] = want[name]
            else delete d[name]
            changed = true
        }
        let base = _baseFragments.get(m)
        if (base === undefined) _baseFragments.set(m, base = m.fragmentShader)
        const fragment = p.hooks ? base.replace(KERNEL_HOOKS_MARKER, p.hooks.snippet) : base
        if (m.fragmentShader !== fragment) {
            m.fragmentShader = fragment
            changed = true
        }
        // shared with the extension, so its values are those the march draws with
        for (const [name, u] of Object.entries(p.hooks?.uniforms ?? {})) m.uniforms[name] = u
        if (changed) m.needsUpdate = true
    }
}
