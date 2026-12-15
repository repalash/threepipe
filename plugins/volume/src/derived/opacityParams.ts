import {getOrCall, MaterialExtender, type MaterialExtension, Vector4} from 'threepipe'
import {voxelModelGLSL} from '../shaders/voxelModel'

/**
 * What the lighting fields ({@link LightVolume}, {@link AmbientOcclusionVolume}) need to find the opacity of a volume
 * as the material draws it: the voxel model of `shaders/classify.glsl` with the material's own values, defines and
 * hook extensions (made by the material, see `VolumeMaterial`), or, for `iso`, an opaque solid above the iso value.
 */
export interface VolumeOpacityParams {
    /**
     * The values of the uniforms of classify.glsl (`volumeMap`, `transferMap`, `uValueMap`, the crop, the value scale,
     * the labels) for the field and the volume drawn: those the march draws with.
     */
    classify: Record<string, any>
    /**
     * The defines of the voxel model the material draws with (`VOL_TF_WIDTH`, `VOL_CUBIC`, `VOL_FETCH_LINEAR`,
     * `VOL_VALUE_SCALE`, `VOL_LABELS`, `VOLUME_MODE`, the `VOL_CUSTOM_*` of its hooks).
     */
    defines: Record<string, number | string>
    /**
     * The material extensions that replace `volSample` or `volClassify` (with `lightingKernels`): applied to the kernels
     * as to the material, by the core `MaterialExtender`. Default: none.
     */
    extensions?: MaterialExtension[]
    /**
     * A key of {@link classify}, {@link defines} and {@link extensions} (with their uniform values), made by the
     * material: the fields are built again when it changes.
     */
    key: string
    /**
     * `transfer`: the opacity of the voxel model. `iso`: opaque above {@link iso}, as a surface seen from outside.
     */
    mode: 'transfer' | 'iso'
    /**
     * Iso value on the transfer function coordinate before the value scale (not clamped).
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
     * The shear of a slanted box (`VolumeObject.boxShear`, column major): a step along the texture axes scaled by
     * {@link unitScale} is `shear * step` long. Default: none (a square grid).
     */
    shear?: number[]
    /**
     * The clip planes in texture coordinates (`nx, ny, nz, constant` each, a point is cut where `n . p + constant < 0`,
     * as three.js): the first `unionCount` cut on their own (the renderer's global planes, and the material's without
     * `clipIntersection`), the others only all together (the material's with `clipIntersection`). Default: none.
     */
    clip?: {planes: number[], intersection: boolean, unionCount?: number}
}

export function opacityParamsKey(p: VolumeOpacityParams) {
    return [p.key, p.mode, p.mode === 'iso' ? p.iso : '', p.density, p.unitScale.join('x'), p.shear?.map(v => v.toFixed(6)).join(' ') ?? '',
        p.clip ? (p.clip.intersection ? 'and:' : 'or:') + (p.clip.unionCount ?? '') + ':' + p.clip.planes.map(v => v.toFixed(5)).join(' ') : ''].join(',')
}

/**
 * GLSL for the kernels: `volOpacity(uvw)`, the opacity at a texture coordinate (per opacity unit distance) of the voxel
 * model (classify.glsl, the code the march uses), and `volTransmittance(alpha, units)`, what passes through a segment
 * `units` opacity unit distances long with it (`volOpticalDepth(alpha, units)`, its optical depth).
 */
export const opacityKernelGLSL = `
${voxelModelGLSL}
uniform int uOpacityMode;   // 0 the voxel model, 1 solid above the iso value
uniform float uIso;
uniform float uDensity;
#ifdef VOL_CLIP_PLANES
uniform vec4 uClipPlanes[VOL_CLIP_PLANES];
uniform int uClipUnion;      // the first uClipUnion planes cut on their own, the others only all together
// cut as three.js does: by any of the first uClipUnion planes, or by all the others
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
float volOpacity(vec3 uvw) {
    if (volCropped(uvw)) return 0.0;
    #ifdef VOL_CLIP_PLANES
    if (volClipped(uvw)) return 0.0;
    #endif
    float raw = volRawValue(uvw);
    // iso: on the value before the scale (uIso is too: the scale clamps to the range)
    if (uOpacityMode == 1) return smoothstep(uIso - 0.005, uIso + 0.005, raw);
    return volClassify(volScale(raw), uvw).a;
}
float volTransmittance(float alpha, float units) {
    return pow(max(1.0 - alpha, 0.0), uDensity * units);
}
// the optical depth of the same segment: volTransmittance = exp(-volOpticalDepth); an opaque sample is finite (about
// 14 per opacity unit distance), so the depth stays a number
float volOpticalDepth(float alpha, float units) {
    return -uDensity * units * log(max(1.0 - alpha, 1e-6));
}
`

/**
 * The uniforms of {@link opacityKernelGLSL} (the classify ones are added from {@link VolumeOpacityParams.classify}).
 */
export function opacityUniforms() {
    return {
        uOpacityMode: {value: 0},
        uIso: {value: 0.5},
        uDensity: {value: 1},
        uClipPlanes: {value: [] as Vector4[]},
        uClipUnion: {value: 0},
    }
}

export function setOpacityUniforms(uniforms: Record<string, {value: any}>, p: VolumeOpacityParams) {
    for (const [name, value] of Object.entries(p.classify)) {
        if (!uniforms[name]) uniforms[name] = {value}
        else uniforms[name].value = value
    }
    uniforms.uOpacityMode.value = p.mode === 'iso' ? 1 : 0
    uniforms.uIso.value = p.iso
    uniforms.uDensity.value = p.density
    const planes = p.clip?.planes ?? []
    uniforms.uClipPlanes.value = Array.from({length: planes.length / 4}, (_, i) => new Vector4(planes[i * 4], planes[i * 4 + 1], planes[i * 4 + 2], planes[i * 4 + 3]))
    uniforms.uClipUnion.value = p.clip ? p.clip.unionCount ?? (p.clip.intersection ? 0 : planes.length / 4) : 0
}

/**
 * Texture reads of one {@link VolumeOpacityParams} opacity lookup, for the build budget of the kernels.
 */
export function opacityReadCost(p: VolumeOpacityParams) {
    const d = p.defines
    return d.VOL_CUBIC ? d.VOL_FETCH_LINEAR ? 64 : 8 : d.VOL_FETCH_LINEAR ? 8 : 1
}

interface OpacityKernel {
    material: {defines: Record<string, any>, needsUpdate: boolean}
    extensions: MaterialExtension[]
    readonly baseDefines: Record<string, any>
    // the extensions' program keys and versions the kernel was last compiled with
    extensionsKey?: string
}

/**
 * Sets the program of the kernels that read the opacity: the defines of the material
 * ({@link VolumeOpacityParams.defines}), the clip planes, and the hook extensions (applied when the kernel compiles).
 */
export function setOpacityProgram(kernels: (OpacityKernel | undefined)[], p: VolumeOpacityParams) {
    const want: Record<string, any> = {...p.defines}
    if (p.clip?.planes.length) want.VOL_CLIP_PLANES = p.clip.planes.length / 4
    const exts = p.extensions ?? []
    // the defines the extensions set when the kernel compiles (as updateMaterialDefines stores them), so they count as
    // the kernel's
    for (const e of exts) for (const [n, v] of Object.entries(e.extraDefines ?? {})) {
        const val = getOrCall(v)
        if (val !== undefined) want[n] = typeof val === 'boolean' ? +val : val
    }
    for (const k of kernels) {
        if (!k) continue
        // all from the kernel's own and these: a define of a removed extension goes too
        const defines = {...k.baseDefines, ...want}
        const d = k.material.defines
        // an extension whose code changed (its program key, or its version after setDirty) compiles the kernel again,
        // as it does the material: three.js reads the program key only after needsUpdate
        const extensionsKey = exts.map(e => MaterialExtender.CacheKeyForExtension(k.material as any, e) + ':' + (e.updateVersion ?? 0)).join('|')
        const same = Object.keys(d).length === Object.keys(defines).length && Object.entries(defines).every(([n, v]) => d[n] === v) &&
            exts.length === k.extensions.length && exts.every((e, i) => k.extensions[i] === e) && k.extensionsKey === extensionsKey
        if (same) continue
        for (const n of Object.keys(d)) delete d[n]
        Object.assign(d, defines)
        k.extensions = exts
        k.extensionsKey = extensionsKey
        k.material.needsUpdate = true
    }
}
